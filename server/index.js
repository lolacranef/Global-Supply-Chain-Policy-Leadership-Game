// HTTP static server + WebSocket game server.
//   npm start            -> http://localhost:3000
//   PORT=8080 npm start  -> custom port

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room, GameError, makeRoomCode } from './game.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_DIRS = { '/shared/': path.join(ROOT, 'shared'), '/': path.join(ROOT, 'public') };
const PORT = Number(process.env.PORT) || 3000;
const ROOM_IDLE_MS = 2 * 60 * 60 * 1000; // drop rooms idle for 2 hours

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// ---------- static files ----------

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end(`ok ${rooms.size} rooms`);
  }
  const prefix = url.pathname.startsWith('/shared/') ? '/shared/' : '/';
  const base = STATIC_DIRS[prefix];
  let rel = decodeURIComponent(url.pathname.slice(prefix.length));
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(base, rel);
  if (!file.startsWith(base + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
}

const server = http.createServer((req, res) => {
  serveStatic(req, res).catch(() => {
    res.writeHead(500);
    res.end('Server error');
  });
});

// ---------- rooms ----------

/** @type {Map<string, Room>} */
const rooms = new Map();
/** @type {Map<string, Set<import('ws').WebSocket>>} room code -> sockets */
const sockets = new Map();

function broadcast(room) {
  for (const ws of sockets.get(room.code) ?? []) {
    if (ws.readyState === ws.OPEN && ws.playerId) {
      ws.send(JSON.stringify({ type: 'state', state: room.snapshotFor(ws.playerId) }));
    }
  }
}

function createRoom() {
  const code = makeRoomCode(new Set(rooms.keys()));
  const room = new Room(code, { onChange: () => broadcast(room) });
  rooms.set(code, room);
  sockets.set(code, new Set());
  return room;
}

function attach(ws, room, player) {
  ws.roomCode = room.code;
  ws.playerId = player.id;
  sockets.get(room.code).add(ws);
  ws.send(JSON.stringify({ type: 'joined', code: room.code, playerId: player.id, token: player.token }));
}

function detach(ws) {
  const room = rooms.get(ws.roomCode);
  if (!room) return;
  sockets.get(room.code)?.delete(ws);
  // Only mark offline if this player has no other live socket (e.g. a second tab).
  const stillHere = [...(sockets.get(room.code) ?? [])].some((s) => s.playerId === ws.playerId);
  if (!stillHere) room.disconnect(ws.playerId);
  broadcast(room);
}

const handlers = {
  create(ws, msg) {
    const room = createRoom();
    const player = room.addPlayer(msg.name);
    attach(ws, room, player);
    return room;
  },
  join(ws, msg) {
    const room = rooms.get(String(msg.code || '').toUpperCase().trim());
    if (!room) throw new GameError('No room with that code.');
    const player = room.addPlayer(msg.name);
    attach(ws, room, player);
    return room;
  },
  resume(ws, msg) {
    const room = rooms.get(String(msg.code || '').toUpperCase());
    const player = room?.resume(String(msg.token || ''));
    if (!player) {
      ws.send(JSON.stringify({ type: 'resume-failed' }));
      return null;
    }
    attach(ws, room, player);
    return room;
  },
  settings: (ws, msg, room) => room.updateSettings(ws.playerId, msg.patch),
  start: (ws, msg, room) => room.start(ws.playerId),
  submit: (ws, msg, room) => room.submit(ws.playerId, msg.choice, msg.confidence),
  unsubmit: (ws, msg, room) => room.unsubmit(ws.playerId),
  reveal: (ws, msg, room) => room.forceReveal(ws.playerId),
  next: (ws, msg, room) => room.next(ws.playerId),
  lobby: (ws, msg, room) => room.backToLobby(ws.playerId),
  leave(ws, msg, room) {
    room.leave(ws.playerId);
    sockets.get(room.code)?.delete(ws);
    ws.roomCode = ws.playerId = undefined;
    ws.send(JSON.stringify({ type: 'left' }));
    return room;
  },
};

const ENTRY = new Set(['create', 'join', 'resume']);

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4 * 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    const handler = handlers[msg?.type];
    if (!handler) return;
    try {
      let room;
      if (ENTRY.has(msg.type)) {
        if (ws.roomCode) detach(ws);
        room = handler(ws, msg);
      } else {
        room = rooms.get(ws.roomCode);
        if (!room || !ws.playerId) throw new GameError('Join a room first.');
        handler(ws, msg, room);
      }
      if (room) broadcast(room);
    } catch (err) {
      const message = err instanceof GameError ? err.message : 'Something went wrong.';
      if (!(err instanceof GameError)) console.error(err);
      ws.send(JSON.stringify({ type: 'error', message }));
    }
  });

  ws.on('close', () => detach(ws));
});

// Heartbeat to drop dead connections, and sweep idle rooms.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.connectedCount() === 0 && now - room.lastActivity > ROOM_IDLE_MS) {
      clearTimeout(room.timer);
      rooms.delete(code);
      sockets.delete(code);
    }
  }
}, 30_000).unref();

server.listen(PORT, () => {
  console.log(`Leadership Forecast Desk running at http://localhost:${PORT}`);
});
