import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';

const url = process.env.SMOKE_URL || 'http://localhost:3001';
const hostToken = randomUUID();
const guestToken = randomUUID();
const sockets = [];
const connect = () => new Promise((resolve, reject) => {
  const socket = io(url, { reconnection: false, timeout: 3000 });
  sockets.push(socket);
  socket.once('connect', () => resolve(socket));
  socket.once('connect_error', reject);
});
const emit = (socket, event, payload) => new Promise((resolve, reject) => {
  socket.timeout(3000).emit(event, payload, (error, response) => error ? reject(error) : resolve(response));
});
const waitFor = (socket, event, predicate = () => true) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => { socket.off(event, listener); reject(new Error(`Timed out waiting for ${event}`)); }, 3000);
  const listener = (value) => { if (predicate(value)) { clearTimeout(timeout); socket.off(event, listener); resolve(value); } };
  socket.on(event, listener);
});

try {
  const response = await fetch(`${url}/api/rooms`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alex', token: hostToken }),
  });
  assert.equal(response.status, 201);
  const { code } = await response.json();
  const host = await connect();
  assert.equal((await emit(host, 'room:join', { code, name: 'Alex', token: hostToken })).symbol, 'X');
  const guest = await connect();
  assert.equal((await emit(guest, 'room:join', { code, name: 'Sam', token: guestToken })).symbol, 'O');
  assert.equal((await waitFor(host, 'room:state', (state) => state.status === 'playing')).online.O, true);
  assert.match((await emit(guest, 'game:move', 0)).error, /turn/i);
  for (const [socket, index] of [[host, 0], [guest, 3], [host, 1], [guest, 4], [host, 2]]) {
    assert.equal((await emit(socket, 'game:move', index)).ok, true);
  }
  const won = await waitFor(guest, 'room:state', (state) => state.status === 'won');
  assert.equal(won.winner, 'X');
  assert.deepEqual(won.winningLine, [0, 1, 2]);
  assert.match((await emit(guest, 'game:move', 5)).error, /progress/i);
  const receivedMessage = waitFor(host, 'chat:message', (message) => message.body === 'Good game!');
  assert.equal((await emit(guest, 'chat:send', 'Good game!')).ok, true);
  assert.equal((await receivedMessage).sender, 'Sam');
  guest.disconnect();
  assert.equal((await waitFor(host, 'room:state', (state) => !state.online.O)).online.O, false);
  const reconnectedGuest = await connect();
  const rejoin = await emit(reconnectedGuest, 'room:join', { code, name: 'Sam', token: guestToken });
  assert.equal(rejoin.symbol, 'O');
  assert.equal(rejoin.messages.at(-1).body, 'Good game!');
  assert.equal((await emit(host, 'game:restart', null)).ok, true);
  const restarted = await waitFor(reconnectedGuest, 'room:state', (state) => state.status === 'playing' && state.board.every((square) => square === null));
  assert.equal(restarted.turn, 'X');
  console.log(`Smoke test passed: room ${code}, turns, win, chat, disconnect, reconnect, restart`);
} finally {
  sockets.forEach((socket) => socket.disconnect());
}
