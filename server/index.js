import 'dotenv/config';
import express from 'express';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Server } from 'socket.io';
import { pool, initDb } from './db.js';
import { emptyBoard, playMove } from './game.js';

const app = express();
const httpServer = createServer(app);
const clientOrigin = process.env.CLIENT_ORIGIN || (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : 'http://localhost:5173');
const io = new Server(httpServer, { cors: { origin: clientOrigin } });
const port = Number(process.env.PORT || 3001);
const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const cleanName = (value) => typeof value === 'string' ? value.trim().slice(0, 24) : '';
const cleanCode = (value) => typeof value === 'string' ? value.trim().toUpperCase() : '';
const roomChannel = (code) => `room:${code}`;
const presence = new Map();

function publicRoom(room) {
  return {
    code: room.code, board: room.board, status: room.status, turn: room.turn,
    winner: room.winner, winningLine: room.winning_line,
    players: { X: room.host_name, O: room.guest_name },
  };
}

async function getRoom(code) {
  const { rows } = await pool.query('SELECT * FROM rooms WHERE code = $1', [code]);
  return rows[0];
}

function onlinePlayers(code, room) {
  const connected = presence.get(code);
  return {
    X: Boolean(connected?.get(room.host_token)?.size),
    O: Boolean(room.guest_token && connected?.get(room.guest_token)?.size),
  };
}

async function broadcastRoom(code) {
  const room = await getRoom(code);
  if (room) io.to(roomChannel(code)).emit('room:state', { ...publicRoom(room), online: onlinePlayers(code, room) });
}

function addPresence(code, token, socketId) {
  if (!presence.has(code)) presence.set(code, new Map());
  const players = presence.get(code);
  if (!players.has(token)) players.set(token, new Set());
  players.get(token).add(socketId);
}

function removePresence(code, token, socketId) {
  const players = presence.get(code);
  const sockets = players?.get(token);
  sockets?.delete(socketId);
  if (sockets?.size === 0) players.delete(token);
  if (players?.size === 0) presence.delete(code);
}

app.use(express.json({ limit: '10kb' }));
app.get('/api/health', async (_request, response) => {
  try { await pool.query('SELECT 1'); response.json({ ok: true }); }
  catch { response.status(503).json({ ok: false }); }
});

app.post('/api/rooms', async (request, response) => {
  const name = cleanName(request.body?.name);
  const token = request.body?.token;
  if (!name || !isUuid(token)) return response.status(400).json({ error: 'Enter your name to create a room.' });
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomBytes(3).toString('hex').toUpperCase();
      const result = await pool.query(
        'INSERT INTO rooms (code, host_token, host_name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING code',
        [code, token, name],
      );
      if (result.rowCount) return response.status(201).json({ code });
    }
    response.status(503).json({ error: 'Could not create a room. Try again.' });
  } catch (error) {
    console.error(error);
    response.status(503).json({ error: 'Database unavailable. Check that PostgreSQL is running.' });
  }
});

io.on('connection', (socket) => {
  socket.on('room:join', async (payload, reply = () => {}) => {
    const code = cleanCode(payload?.code);
    const name = cleanName(payload?.name);
    const token = payload?.token;
    if (!/^[0-9A-F]{6}$/.test(code) || !name || !isUuid(token)) return reply({ error: 'Invalid room or player details.' });
    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT * FROM rooms WHERE code = $1 FOR UPDATE', [code]);
      const room = rows[0];
      if (!room) { await client.query('ROLLBACK'); return reply({ error: 'Room not found. Check the code and try again.' }); }
      let symbol;
      if (room.host_token === token) symbol = 'X';
      else if (room.guest_token === token) symbol = 'O';
      else if (!room.guest_token) {
        symbol = 'O';
        await client.query('UPDATE rooms SET guest_token = $1, guest_name = $2, status = $3 WHERE code = $4', [token, name, 'playing', code]);
      } else { await client.query('ROLLBACK'); return reply({ error: 'This room is full.' }); }
      await client.query('COMMIT');
      if (socket.data.code && socket.data.token) {
        socket.leave(roomChannel(socket.data.code));
        removePresence(socket.data.code, socket.data.token, socket.id);
        await broadcastRoom(socket.data.code);
      }
      socket.data = { code, token, symbol };
      socket.join(roomChannel(code));
      addPresence(code, token, socket.id);
      const messages = await pool.query(
        'SELECT id, sender_name AS sender, body, created_at FROM messages WHERE room_code = $1 ORDER BY id DESC LIMIT 100', [code],
      );
      reply({ symbol, messages: messages.rows.reverse() });
      await broadcastRoom(code);
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch {}
      console.error(error);
      reply({ error: 'Could not join the room right now.' });
    } finally { client?.release(); }
  });

  socket.on('game:move', async (index, reply = () => {}) => {
    const { code, token, symbol } = socket.data;
    if (!code) return reply({ error: 'Join a room first.' });
    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT * FROM rooms WHERE code = $1 FOR UPDATE', [code]);
      const room = rows[0];
      if (!room || (symbol === 'X' ? room.host_token : room.guest_token) !== token) throw new Error('Player session is invalid.');
      const next = playMove(room.board, index, symbol, room.turn, room.status);
      await client.query(
        'UPDATE rooms SET board = $1, turn = $2, status = $3, winner = $4, winning_line = $5 WHERE code = $6',
        [JSON.stringify(next.board), next.turn, next.status, next.winner, JSON.stringify(next.winningLine), code],
      );
      await client.query('COMMIT');
      reply({ ok: true });
      await broadcastRoom(code);
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch {}
      reply({ error: error.message || 'Move failed.' });
    } finally { client?.release(); }
  });

  socket.on('game:restart', async (_payload, reply = () => {}) => {
    const { code } = socket.data;
    if (!code) return reply({ error: 'Join a room first.' });
    try {
      const result = await pool.query(
        'UPDATE rooms SET board = $1, turn = $2, status = $3, winner = NULL, winning_line = NULL WHERE code = $4 AND guest_token IS NOT NULL RETURNING code',
        [JSON.stringify(emptyBoard()), 'X', 'playing', code],
      );
      if (!result.rowCount) return reply({ error: 'Room not found.' });
      reply({ ok: true });
      await broadcastRoom(code);
    } catch (error) { console.error(error); reply({ error: 'Could not start a new round.' }); }
  });

  socket.on('chat:send', async (rawBody, reply = () => {}) => {
    const { code, token, symbol } = socket.data;
    const body = typeof rawBody === 'string' ? rawBody.trim().slice(0, 500) : '';
    if (!code || !body) return reply({ error: 'Write a message first.' });
    try {
      const room = await getRoom(code);
      const sender = symbol === 'X' ? room?.host_name : room?.guest_name;
      if (!sender || (symbol === 'X' ? room.host_token : room.guest_token) !== token) return reply({ error: 'Player session is invalid.' });
      const { rows } = await pool.query(
        'INSERT INTO messages (room_code, player_token, sender_name, body) VALUES ($1, $2, $3, $4) RETURNING id, sender_name AS sender, body, created_at',
        [code, token, sender, body],
      );
      io.to(roomChannel(code)).emit('chat:message', rows[0]);
      reply({ ok: true });
    } catch (error) { console.error(error); reply({ error: 'Message could not be sent.' }); }
  });

  socket.on('disconnect', async () => {
    const { code, token } = socket.data;
    if (code && token) {
      removePresence(code, token, socket.id);
      try { await broadcastRoom(code); } catch (error) { console.error(error); }
    }
  });
});

const dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(dirname, '../dist');
app.use(express.static(dist));
app.get('*', (request, response) => response.sendFile(path.join(dist, 'index.html')));

initDb().then(() => {
  httpServer.listen(port, () => console.log(`CrossBo server running on http://localhost:${port}`));
}).catch((error) => {
  console.error('Could not connect to PostgreSQL:', error.message);
  process.exit(1);
});
