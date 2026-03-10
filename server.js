// ═══════════════════════════════════════════════════════════════════
// UjjawalCraft Multiplayer Server v2.0
// Node.js + Express + Socket.io
// Features: player sync, block sync, chat, voice chat (WebRTC signaling)
// ═══════════════════════════════════════════════════════════════════
'use strict';

const express   = require('express');
const http      = require('http');
const { Server } = require('socket.io');
const path      = require('path');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: '*', methods: ['GET','POST'] },
  pingInterval: 10000,
  pingTimeout:  5000,
  maxHttpBufferSize: 1e6  // 1 MB max message
});

// ── Config ──
const PORT       = process.env.PORT || 3000;
const MAX_PLAYERS = 50;
const CHAT_RATE_LIMIT = 2000; // ms between chat messages per player
const POS_SYNC_RATE   = 50;   // ms — 20 Hz position broadcast

// ── World state ──
const players   = new Map();  // socketId → playerData
const blockChanges = [];      // persistent block changes for new joiners (max 10k)
const MAX_BLOCK_CHANGES = 10000;

// ── Rate limiting ──
const lastChatTime = new Map();

// ── Player colours (assigned round-robin) ──
const PLAYER_COLORS = [
  '#E53935','#8E24AA','#1E88E5','#00897B',
  '#43A047','#FB8C00','#F4511E','#6D4C41',
  '#3949AB','#00ACC1','#7CB342','#FFB300'
];
let colorIdx = 0;

// ── Serve the game client ──
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req,res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Health check endpoint ──
app.get('/health', (req,res) => {
  res.json({
    status: 'ok',
    players: players.size,
    uptime: Math.floor(process.uptime())
  });
});

// ═══════════════════════════════════════════════════════════════════
// SOCKET.IO EVENTS
// ═══════════════════════════════════════════════════════════════════
io.on('connection', (socket) => {

  // ── Reject if full ──
  if (players.size >= MAX_PLAYERS) {
    socket.emit('server_full', { max: MAX_PLAYERS });
    socket.disconnect(true);
    return;
  }

  console.log(`[+] Socket connected: ${socket.id}`);

  // ──────────────────────────────────────────────────────────────
  // PLAYER JOIN
  // ──────────────────────────────────────────────────────────────
  socket.on('player_join', (data) => {
    const name  = String(data.name || 'Player').slice(0, 20).replace(/[<>]/g,'');
    const color = PLAYER_COLORS[colorIdx % PLAYER_COLORS.length];
    colorIdx++;

    // Castle spawn: X=100 Z=100, find surface Y client-side (server gives approx)
    const player = {
      id:     socket.id,
      name,
      color,
      x: 100 + (Math.random()-0.5)*10,
      y: 80,
      z: 100 + (Math.random()-0.5)*10,
      yaw:   0,
      pitch: 0,
      action: 'idle',   // idle | walk | jump | attack
      slot:   0,
      health: 20,
      joinedAt: Date.now()
    };

    players.set(socket.id, player);

    // Send welcome packet to the new player
    socket.emit('welcome', {
      self:         player,
      players:      Array.from(players.values()).filter(p => p.id !== socket.id),
      blockChanges: blockChanges   // replay world edits
    });

    // Tell everyone else about the new player
    socket.broadcast.emit('player_joined', player);

    // Announce in chat
    io.emit('chat_message', {
      id:   'server',
      name: '🌍 Server',
      color:'#4caf50',
      text: `${name} joined the world!`,
      ts:   Date.now()
    });

    console.log(`[JOIN] ${name} (${socket.id}) | Total: ${players.size}`);
  });

  // ──────────────────────────────────────────────────────────────
  // POSITION SYNC  (20 Hz, delta compressed)
  // ──────────────────────────────────────────────────────────────
  socket.on('player_move', (data) => {
    const p = players.get(socket.id);
    if (!p) return;

    p.x      = Number(data.x)     || p.x;
    p.y      = Number(data.y)     || p.y;
    p.z      = Number(data.z)     || p.z;
    p.yaw    = Number(data.yaw)   || 0;
    p.pitch  = Number(data.pitch) || 0;
    p.action = String(data.action || 'idle').slice(0,10);
    p.slot   = Number(data.slot)  || 0;

    // Broadcast to others (not back to sender)
    socket.broadcast.emit('player_moved', {
      id: socket.id,
      x: p.x, y: p.y, z: p.z,
      yaw: p.yaw, pitch: p.pitch,
      action: p.action, slot: p.slot
    });
  });

  // ──────────────────────────────────────────────────────────────
  // BLOCK SYNC
  // ──────────────────────────────────────────────────────────────
  socket.on('block_set', (data) => {
    const p = players.get(socket.id);
    if (!p) return;

    const change = {
      x:  Math.round(Number(data.x)),
      y:  Math.round(Number(data.y)),
      z:  Math.round(Number(data.z)),
      id: Math.round(Number(data.id)) || 0,
      wl: Math.round(Number(data.wl)) || 0,  // water level
      by: socket.id
    };

    // Bounds check
    if (change.y < 0 || change.y > 300) return;

    // Store change (dedupe by position)
    const key = `${change.x},${change.y},${change.z}`;
    const existing = blockChanges.findIndex(c => `${c.x},${c.y},${c.z}` === key);
    if (existing >= 0) blockChanges.splice(existing, 1);
    blockChanges.push(change);

    // Prune old changes
    if (blockChanges.length > MAX_BLOCK_CHANGES) blockChanges.splice(0, 1000);

    // Broadcast to all other players
    socket.broadcast.emit('block_set', change);
  });

  // ──────────────────────────────────────────────────────────────
  // CHAT
  // ──────────────────────────────────────────────────────────────
  socket.on('chat_send', (data) => {
    const p = players.get(socket.id);
    if (!p) return;

    // Rate limit
    const now = Date.now();
    const last = lastChatTime.get(socket.id) || 0;
    if (now - last < CHAT_RATE_LIMIT) return;
    lastChatTime.set(socket.id, now);

    const text = String(data.text || '').slice(0, 200).trim();
    if (!text) return;

    io.emit('chat_message', {
      id:    socket.id,
      name:  p.name,
      color: p.color,
      text,
      ts:    now
    });
  });

  // ──────────────────────────────────────────────────────────────
  // VOICE CHAT — WebRTC Signaling
  // ──────────────────────────────────────────────────────────────
  socket.on('voice_offer', (data) => {
    // Forward WebRTC offer to target peer
    const target = io.sockets.sockets.get(data.to);
    if (target) target.emit('voice_offer', { from: socket.id, sdp: data.sdp });
  });

  socket.on('voice_answer', (data) => {
    const target = io.sockets.sockets.get(data.to);
    if (target) target.emit('voice_answer', { from: socket.id, sdp: data.sdp });
  });

  socket.on('voice_ice', (data) => {
    const target = io.sockets.sockets.get(data.to);
    if (target) target.emit('voice_ice', { from: socket.id, candidate: data.candidate });
  });

  socket.on('voice_mute', (data) => {
    socket.broadcast.emit('voice_mute', { id: socket.id, muted: !!data.muted });
  });

  // ──────────────────────────────────────────────────────────────
  // DISCONNECT
  // ──────────────────────────────────────────────────────────────
  socket.on('disconnect', (reason) => {
    const p = players.get(socket.id);
    if (p) {
      console.log(`[-] ${p.name} disconnected (${reason})`);
      players.delete(socket.id);
      lastChatTime.delete(socket.id);

      io.emit('player_left', { id: socket.id });
      io.emit('chat_message', {
        id:   'server',
        name: '🌍 Server',
        color:'#f44336',
        text: `${p.name} left the world.`,
        ts:   Date.now()
      });
    }
  });

  socket.on('error', (err) => {
    console.error(`Socket error (${socket.id}):`, err.message);
  });
});

// ═══════════════════════════════════════════════════════════════════
// START SERVER
// ═══════════════════════════════════════════════════════════════════
server.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════╗');
  console.log('║   UjjawalCraft Multiplayer Server v2.0       ║');
  console.log(`║   Running on http://localhost:${PORT}           ║`);
  console.log(`║   Share this link for LAN: http://<your-ip>:${PORT} ║`);
  console.log('╚══════════════════════════════════════════════╝');
  console.log('');
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down server...');
  io.emit('server_shutdown', { msg: 'Server is shutting down.' });
  server.close(() => process.exit(0));
});
