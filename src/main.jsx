import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import './styles.css';

const TOKEN_KEY = 'crossbo-player-token';
const NAME_KEY = 'crossbo-player-name';
const getToken = () => {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token) { token = crypto.randomUUID(); localStorage.setItem(TOKEN_KEY, token); }
  return token;
};
const initialCode = () => window.location.pathname.match(/^\/room\/([0-9a-f]{6})$/i)?.[1]?.toUpperCase() || '';

function Mark() {
  return <span className="brand-mark" aria-hidden="true"><span>×</span><span>○</span><span>○</span><span>×</span></span>;
}

function Icon({ name, size = 18 }) {
  const paths = {
    arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    chat: <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5 8 8 0 0 1-3.2-.7L4 20l1.7-5.3a8 8 0 0 1-.7-3.2A7.5 7.5 0 0 1 12.5 4 7.5 7.5 0 0 1 20 11.5Z"/>,
    refresh: <><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.5-2L20 12M4 12l2.9 5A7 7 0 0 0 18.4 15"/></>,
    send: <><path d="m21 3-9 9"/><path d="m21 3-6 18-3-9-9-3 18-6Z"/></>,
    users: <><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 20v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
    link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function App() {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(localStorage.getItem(NAME_KEY) || '');
  const [activeName, setActiveName] = useState(localStorage.getItem(NAME_KEY) || '');
  const [joinCode, setJoinCode] = useState('');
  const [room, setRoom] = useState(null);
  const [symbol, setSymbol] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const socketRef = useRef(null);
  const chatEndRef = useRef(null);

  useEffect(() => {
    const onPopState = () => { setCode(initialCode()); setRoom(null); setSymbol(null); setError(''); };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!code || !activeName.trim()) return;
    const socket = io({ autoConnect: false, reconnection: true });
    socketRef.current = socket;
    const join = () => {
      setConnected(true);
      socket.emit('room:join', { code, name: activeName.trim(), token: getToken() }, (response) => {
        if (response.error) { setError(response.error); setRoom(null); setSymbol(null); return; }
        setError(''); setSymbol(response.symbol); setMessages(response.messages);
      });
    };
    socket.on('connect', join);
    socket.on('disconnect', () => setConnected(false));
    socket.on('room:state', setRoom);
    socket.on('chat:message', (message) => setMessages((current) => [...current, message]));
    socket.connect();
    return () => { socket.removeAllListeners(); socket.disconnect(); if (socketRef.current === socket) socketRef.current = null; };
  }, [code, activeName]);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages]);

  const navigate = (nextCode) => {
    const normalized = nextCode.toUpperCase();
    window.history.pushState({}, '', normalized ? `/room/${normalized}` : '/');
    setCode(normalized); setRoom(null); setSymbol(null); setMessages([]); setError('');
  };

  const createRoom = async (event) => {
    event.preventDefault();
    const playerName = name.trim();
    if (!playerName) return setError('Enter your name to continue.');
    localStorage.setItem(NAME_KEY, playerName);
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: playerName, token: getToken() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not create a room.');
      setActiveName(playerName);
      navigate(data.code);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  const enterRoom = (event) => {
    event.preventDefault();
    const playerName = name.trim();
    const nextCode = joinCode.trim().toUpperCase();
    if (!playerName) return setError('Enter your name to continue.');
    if (!/^[0-9A-F]{6}$/.test(nextCode)) return setError('Enter a valid 6-character room code.');
    localStorage.setItem(NAME_KEY, playerName);
    setActiveName(playerName);
    navigate(nextCode);
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setError('Could not copy the link.'); }
  };

  const move = (index) => {
    if (!room || !symbol || !connected || room.status !== 'playing' || room.turn !== symbol || room.board[index]) return;
    socketRef.current?.emit('game:move', index, (response) => { if (response.error) setError(response.error); });
  };
  const restart = () => socketRef.current?.emit('game:restart', null, (response) => { if (response.error) setError(response.error); });
  const sendMessage = (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !connected) return;
    socketRef.current?.emit('chat:send', body, (response) => { if (response.error) setError(response.error); else setDraft(''); });
  };

  const myTurn = room?.status === 'playing' && room.turn === symbol;
  const statusText = !connected ? 'Reconnecting to the room…' : room?.status === 'waiting' ? 'Waiting for an opponent' : room?.status === 'won' ? (room.winner === symbol ? 'You won the round!' : `${room.players[room.winner]} won the round`) : room?.status === 'draw' ? 'It’s a draw!' : myTurn ? 'Your turn to play' : `${room?.players[room?.turn] || 'Opponent'}’s turn`;

  return <div className="app-shell">
    <header className="site-header"><div className="header-inner"><button className="brand" onClick={() => navigate('')} aria-label="CrossBo home"><Mark/><span>crossbo<span className="brand-dot">.</span></span></button><span className="header-right"><span className="header-ping"/> REAL-TIME TIC TAC TOE</span></div></header>
    {!code ? <main className="landing">
      <div className="eyebrow"><span className="eyebrow-line"/> THE CLASSIC, REIMAGINED</div>
      <h1>Good games are<br/><span>better together<span className="title-period">.</span></span></h1>
      <p className="hero-copy">A little friendly competition goes a long way. Start a private game, invite a friend, and see who takes the win.</p>
      <div className="lobby-grid">
        <section className="lobby-card create-card"><div className="card-top"><span className="card-icon purple"><Icon name="users" size={22}/></span><span className="card-number">01 / CREATE</span></div><h2>Start a game</h2><p>Make a room and send your friend the link.</p><form onSubmit={createRoom}><label htmlFor="create-name">YOUR NAME</label><input id="create-name" maxLength="24" value={name} onChange={(event) => setName(event.target.value)} placeholder="What should we call you?" autoComplete="nickname"/><button className="primary-button" disabled={busy}>Create a room <Icon name="arrow"/></button></form></section>
        <section className="lobby-card join-card"><div className="card-top"><span className="card-icon peach"><Icon name="link" size={22}/></span><span className="card-number">02 / JOIN</span></div><h2>Join a friend</h2><p>Got a room code? Jump right in.</p><form onSubmit={enterRoom}><label htmlFor="join-name">YOUR NAME</label><input id="join-name" maxLength="24" value={name} onChange={(event) => setName(event.target.value)} placeholder="What should we call you?" autoComplete="nickname"/><label htmlFor="join-code">ROOM CODE</label><input id="join-code" className="code-input" maxLength="6" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="E.G. A3F9B2"/><button className="secondary-button">Join room <Icon name="arrow"/></button></form></section>
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="landing-footer"><span><span className="footer-spark">✦</span> PRIVATE ROOMS</span><span>✦ &nbsp; LIVE CHAT</span><span>✦ &nbsp; INSTANT MOVES</span></div>
    </main> : <main className="game-page">
      <div className="game-intro"><div><div className="eyebrow"><span className="eyebrow-line"/> THE GAME ROOM</div><h1>Let’s play<span className="title-period">.</span></h1><p>A little strategy. A little luck. A lot of fun.</p></div><button className="back-button" onClick={() => navigate('')}>← &nbsp; Back to home</button></div>
      {(!activeName.trim() || (!room && error)) ? <section className="room-entry"><span className="card-icon purple"><Icon name="users" size={22}/></span><h2>{error || 'Join this room'}</h2><p>Enter your name to take your place in room <strong>{code}</strong>.</p><form onSubmit={(event) => { event.preventDefault(); if (!name.trim()) return setError('Enter your name to continue.'); const playerName = name.trim(); localStorage.setItem(NAME_KEY, playerName); setError(''); if (activeName !== playerName) setActiveName(playerName); else if (socketRef.current?.connected) socketRef.current.emit('room:join', { code, name: playerName, token: getToken() }, (response) => { if (response.error) setError(response.error); else { setSymbol(response.symbol); setMessages(response.messages); setError(''); } }); }}><label htmlFor="room-name">YOUR NAME</label><input id="room-name" maxLength="24" value={name} onChange={(event) => setName(event.target.value)} placeholder="What should we call you?"/><button className="primary-button">Join room <Icon name="arrow"/></button></form></section> : <div className="game-layout">
        <section className="play-panel">
          <div className="panel-header"><div><span className="small-label">PRIVATE ROOM</span><div className="room-code">{code}</div></div><button className="copy-button" onClick={copyInvite}><Icon name={copied ? 'check' : 'copy'} size={16}/>{copied ? 'Copied!' : 'Copy invite link'}</button></div>
          <div className="players"><div className={`player ${symbol === 'X' ? 'me' : ''}`}><span className="player-symbol x">×</span><span className="player-info"><strong>{room?.players.X || 'Player X'}</strong><small>{symbol === 'X' ? 'YOU · ' : ''}{room?.online.X ? 'ONLINE' : 'OFFLINE'}</small></span><span className={`online-dot ${room?.online.X ? 'active' : ''}`}/></div><span className="versus">VS</span><div className={`player ${symbol === 'O' ? 'me' : ''}`}><span className="player-symbol o">○</span><span className="player-info"><strong>{room?.players.O || 'Waiting...'}</strong><small>{room?.players.O ? `${symbol === 'O' ? 'YOU · ' : ''}${room?.online.O ? 'ONLINE' : 'OFFLINE'}` : 'INVITE A FRIEND'}</small></span><span className={`online-dot ${room?.online.O ? 'active' : ''}`}/></div></div>
          <div className="status-row"><span className={`status-indicator ${myTurn ? 'your-turn' : ''}`}/><strong>{room ? statusText : 'Connecting to room…'}</strong><span className="round-label">ROUND 01</span></div>
          <div className="board" role="grid" aria-label="Tic Tac Toe board">{Array.from({ length: 9 }, (_, index) => <button key={index} className={`square ${room?.board[index] === 'X' ? 'square-x' : room?.board[index] === 'O' ? 'square-o' : ''} ${room?.winningLine?.includes(index) ? 'winning' : ''}`} role="gridcell" aria-label={`Square ${index + 1}${room?.board[index] ? `, ${room.board[index]}` : ', empty'}`} disabled={!myTurn || Boolean(room?.board[index]) || !connected} onClick={() => move(index)}>{room?.board[index] === 'X' ? '×' : room?.board[index] === 'O' ? '○' : ''}</button>)}</div>
          <div className="board-footer"><span>{room?.status === 'waiting' ? 'Share the link to start playing.' : 'First to get three in a row wins.'}</span><button className="restart-button" disabled={!room || room.status === 'waiting' || !connected} onClick={restart}><Icon name="refresh" size={16}/> New round</button></div>
        </section>
        <aside className="chat-panel"><div className="chat-header"><span className="chat-title"><span className="card-icon peach"><Icon name="chat" size={19}/></span><span><strong>Game chat</strong><small>Just between players</small></span></span><span className="live-badge"><span/> LIVE</span></div><div className="chat-messages">{messages.length === 0 ? <div className="empty-chat"><span className="empty-chat-icon"><Icon name="chat" size={25}/></span><strong>Say hello 👋</strong><p>Your conversation starts here.</p></div> : messages.map((message) => <div className={`message ${message.sender === room?.players[symbol] ? 'own-message' : ''}`} key={message.id}><div className="message-meta"><strong>{message.sender === room?.players[symbol] ? 'You' : message.sender}</strong><time>{new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div><p>{message.body}</p></div>)}<div ref={chatEndRef}/></div><form className="chat-form" onSubmit={sendMessage}><input aria-label="Chat message" placeholder="Write a message..." maxLength="500" value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!connected || !symbol}/><button aria-label="Send message" disabled={!draft.trim() || !connected}><Icon name="send" size={19}/></button></form></aside>
      </div>}
      {error && room && <p className="error-message" role="alert">{error}</p>}
    </main>}
    <footer className="site-footer"><span>© {new Date().getFullYear()} CROSSBO</span><span>MADE FOR GOOD GAME NIGHTS <span className="footer-heart">♥</span></span></footer>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
