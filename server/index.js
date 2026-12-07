// HTTP static server + WebSocket game server (server mode).
//   npm start            -> http://localhost:3000
//   PORT=8080 npm start  -> custom port
// The same client also runs on static hosting (GitHub Pages) in peer-to-peer
// mode, where the host's browser runs the Hub instead of this server.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Hub } from '../shared/hub.js';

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
  '.map': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const hub = new Hub();

// ---------- static files ----------

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end(`ok ${hub.rooms.size} rooms`);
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

// ---------- WebSocket ----------

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4 * 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  const conn = {
    send: (obj) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(obj)),
  };
  const link = hub.connect(conn);
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    link.message(msg);
  });
  ws.on('close', () => link.close());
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
  hub.sweep(ROOM_IDLE_MS);
}, 30_000).unref();

server.listen(PORT, () => {
  console.log(`Leadership Forecast Desk running at http://localhost:${PORT}`);
});
