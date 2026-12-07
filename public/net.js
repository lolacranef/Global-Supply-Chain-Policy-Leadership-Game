// Network transports. All three speak the same message protocol (see shared/hub.js).
//
//   ServerTransport  WebSocket to the Node server (npm start).
//   HostTransport    Peer-to-peer: this browser runs the Hub and the room; guests
//                    connect to it over WebRTC data channels via PeerJS.
//   GuestTransport   Peer-to-peer: connect to a host's browser by room code.
//
// Each takes { onMessage(msg), onStatus(connected, text) } and exposes send(msg) and close().

import { CONFIG } from './config.js';
import { Hub } from './shared/hub.js';
import { Room, makeRoomCode } from './shared/game.js';

const HOST_ROOM_KEY = 'lfd-hostroom';
const HOST_ROOM_TTL = 2 * 60 * 60 * 1000;
const peerId = (code) => `${CONFIG.peerIdPrefix}${code}`;

// PeerJS's JSON channel refuses messages over ~16 KB, and game snapshots are bigger,
// so large messages travel as numbered pieces and are put back together on arrival.
const CHUNK_CHARS = 3500; // ≤ 4 bytes per char stays under the 16,300-byte limit
let chunkSeq = 0;
export function sendFramed(dc, obj) {
  const str = JSON.stringify(obj);
  if (str.length <= CHUNK_CHARS) return dc.send(obj);
  const id = ++chunkSeq;
  const n = Math.ceil(str.length / CHUNK_CHARS);
  for (let i = 0; i < n; i++) dc.send({ type: '__chunk', id, i, n, d: str.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS) });
}
/** Returns a function that takes raw channel data and yields whole messages (or null). */
export function makeAssembler() {
  const parts = new Map();
  return (msg) => {
    if (!msg || typeof msg !== 'object') return null;
    if (msg.type !== '__chunk') return msg;
    const { id, i, n, d } = msg;
    if (!(n > 0 && n <= 2000 && i >= 0 && i < n) || typeof d !== 'string') return null;
    let p = parts.get(id);
    if (!p) {
      p = { n, got: 0, arr: new Array(n) };
      parts.set(id, p);
      if (parts.size > 8) parts.delete(parts.keys().next().value); // drop stale partials
    }
    if (p.arr[i] === undefined) { p.arr[i] = d; p.got++; }
    if (p.got < p.n) return null;
    parts.delete(id);
    try { return JSON.parse(p.arr.join('')); } catch { return null; }
  };
}

/** Picks server mode when the Node server answers /healthz, else peer-to-peer. */
export async function detectMode() {
  const forced = new URLSearchParams(location.search).get('mode');
  if (forced === 'p2p' || forced === 'server') return forced;
  try {
    const res = await fetch('healthz', { cache: 'no-store' });
    if (res.ok && (await res.text()).startsWith('ok')) return 'server';
  } catch {
    /* static hosting */
  }
  return 'p2p';
}

let peerjsLoading;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  peerjsLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/peerjs.min.js';
    s.onload = () => resolve(window.Peer);
    s.onerror = () => reject(new Error('Could not load PeerJS'));
    document.head.append(s);
  });
  return peerjsLoading;
}

// ---------------------------------------------------------------------------

export class ServerTransport {
  constructor({ onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.queue = [];
    this.retry = 0;
    this.onOpen = null;
    this.open();
  }

  open() {
    const url = new URL('ws', location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(url);
    this.ws.addEventListener('open', () => {
      this.retry = 0;
      this.onStatus(true);
      this.onOpen?.();
      for (const m of this.queue.splice(0)) this.send(m);
    });
    this.ws.addEventListener('message', (ev) => this.onMessage(JSON.parse(ev.data)));
    this.ws.addEventListener('close', () => {
      this.onStatus(false, 'Reconnecting to the game server…');
      setTimeout(() => this.open(), Math.min(8000, 500 * 2 ** this.retry++));
    });
  }

  send(msg) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else this.queue.push(msg);
  }

  close() {}
}

// ---------------------------------------------------------------------------

export class HostTransport {
  /**
   * Start hosting. Pass { name } for a new room, or { restore: true } to bring back
   * a room saved in this browser (after a refresh).
   */
  constructor({ onMessage, onStatus, onFatal }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.onFatal = onFatal;
    this.guests = new Set();
    this.closed = false;
    this.saveTimer = null;
    this.hub = new Hub({ maxRooms: 1, onRoomChange: (room) => this.scheduleSave(room) });
    this.local = { canCreate: true, send: (obj) => queueMicrotask(() => this.onMessage(obj)) };
    this.link = this.hub.connect(this.local);
  }

  static savedRoom() {
    try {
      const saved = JSON.parse(localStorage.getItem(HOST_ROOM_KEY) || 'null');
      if (saved && Date.now() - saved.savedAt < HOST_ROOM_TTL) return saved;
    } catch {
      /* ignore */
    }
    localStorage.removeItem(HOST_ROOM_KEY);
    return null;
  }

  async create(name) {
    let code = makeRoomCode();
    await this.listen(() => code, () => (code = makeRoomCode()));
    this.hub.makeCode = () => code;
    this.send({ type: 'create', name });
  }

  async restore(token) {
    const saved = HostTransport.savedRoom();
    if (!saved) throw new Error('No saved room');
    const room = Room.fromJSON(saved.room);
    this.hub.addRoom(room);
    // Resume locally first so this browser keeps the host role.
    this.send({ type: 'resume', code: room.code, token });
    await this.listen(() => room.code, null);
  }

  /** Register our room code with the PeerJS broker and accept guest connections. */
  async listen(getCode, onTaken) {
    const Peer = await loadPeerJS();
    let attempts = 0;
    for (;;) {
      try {
        this.peer = await new Promise((resolve, reject) => {
          const peer = new Peer(peerId(getCode()), { ...CONFIG.peer, debug: 0 });
          peer.on('open', () => resolve(peer));
          peer.on('error', (err) => {
            if (!peer.open) {
              peer.destroy();
              reject(err);
            } else this.onPeerError(err);
          });
        });
        break;
      } catch (err) {
        attempts++;
        if (err.type === 'unavailable-id' && onTaken) {
          onTaken(); // someone else has this code: pick another
        } else if (err.type === 'unavailable-id' && attempts < 30) {
          // Our own ID from before a refresh is still held by the broker: wait it out.
          this.onStatus(false, 'Re-opening your room…');
          await new Promise((r) => setTimeout(r, 2000));
        } else {
          this.onStatus(false, 'Could not reach the connection broker.');
          throw err;
        }
      }
    }
    this.onStatus(true);
    this.peer.on('connection', (dc) => this.accept(dc));
    this.peer.on('disconnected', () => {
      // Lost the broker (not the guests). Existing players stay connected;
      // reconnect so new players can still join.
      if (this.closed) return;
      this.onStatus(false, 'Reconnecting to the broker (players already in the room are unaffected)…');
      setTimeout(() => !this.closed && this.peer.reconnect(), 1500);
    });
    this.peer.on('open', () => this.onStatus(true));
  }

  onPeerError(err) {
    if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) return; // 'disconnected' handles it
    console.warn('PeerJS:', err.type, err.message);
  }

  accept(dc) {
    const conn = {
      canCreate: false,
      send: (obj) => {
        if (dc.open) sendFramed(dc, obj);
      },
    };
    const link = this.hub.connect(conn);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      this.guests.delete(dc);
      link.close();
    };
    this.guests.add(dc);
    const assemble = makeAssembler();
    dc.on('data', (raw) => {
      const msg = assemble(raw);
      if (msg && typeof msg === 'object' && typeof msg.type === 'string') link.message(msg);
    });
    dc.on('close', close);
    dc.on('error', close);
    // Data channels can die silently (sleeping laptop, lost Wi-Fi): watch the ICE state.
    dc.on('iceStateChanged', (s) => (s === 'disconnected' || s === 'failed' || s === 'closed') && close());
  }

  scheduleSave(room) {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      if (this.closed) return;
      localStorage.setItem(HOST_ROOM_KEY, JSON.stringify({ savedAt: Date.now(), room: room.toJSON() }));
    }, 150);
  }

  send(msg) {
    this.link.message(msg);
  }

  get inGame() {
    const room = [...this.hub.rooms.values()][0];
    return room && room.players.size > 1 && room.phase !== 'lobby' && room.phase !== 'final';
  }

  /** Close the room for everyone. */
  close() {
    this.closed = true;
    clearTimeout(this.saveTimer);
    localStorage.removeItem(HOST_ROOM_KEY);
    for (const dc of this.guests) {
      try {
        dc.send({ type: 'room-closed' });
      } catch {
        /* ignore */
      }
    }
    for (const room of this.hub.rooms.values()) clearTimeout(room.timer);
    setTimeout(() => this.peer?.destroy(), 300);
  }
}

// ---------------------------------------------------------------------------

export class GuestTransport {
  /**
   * @param {object} o
   * @param {string} o.code   room code
   * @param {object} o.hello  first message once connected: join or resume
   */
  constructor({ code, hello, onMessage, onStatus, onFatal }) {
    this.code = code;
    this.hello = hello;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.onFatal = onFatal;
    this.queue = [];
    this.everConnected = false;
    this.closed = false;
    this.giveUpAt = null;
    this.start();
  }

  async start() {
    const Peer = await loadPeerJS();
    this.peer = new Peer({ ...CONFIG.peer, debug: 0 });
    this.peer.on('open', () => this.dial());
    this.peer.on('disconnected', () => {
      if (!this.closed) setTimeout(() => !this.closed && this.peer.reconnect(), 1500);
    });
    this.peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        if (!this.everConnected) {
          this.closed = true;
          this.peer.destroy();
          this.onFatal(`No room ${this.code} is open. Check the code, and make sure the host's tab is still open.`);
        } else this.redial();
      } else if (!this.peer.open && !this.everConnected) {
        this.onStatus(false, 'Could not reach the connection broker. Retrying…');
      }
    });
  }

  dial() {
    if (this.closed) return;
    this.onStatus(false, this.everConnected ? 'Reconnecting to the host…' : 'Connecting to the host…');
    const dc = this.peer.connect(peerId(this.code), { serialization: 'json', reliable: true });
    this.dc = dc;
    let opened = false;
    const timeout = setTimeout(() => !opened && dc.close(), 15000);
    dc.on('open', () => {
      opened = true;
      clearTimeout(timeout);
      this.everConnected = true;
      this.giveUpAt = null;
      this.onStatus(true);
      sendFramed(dc, this.hello);
      for (const m of this.queue.splice(0)) sendFramed(dc, m);
    });
    const assemble = makeAssembler();
    dc.on('data', (raw) => {
      const msg = assemble(raw);
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'joined') {
        // Next time (reconnect) resume as the same player instead of joining again.
        this.hello = { type: 'resume', code: msg.code, token: msg.token };
      }
      if (msg.type === 'room-closed') {
        this.close();
        this.onFatal('The host closed the room.');
        return;
      }
      if (msg.type === 'resume-failed') this.close();
      this.onMessage(msg);
    });
    const lost = () => {
      clearTimeout(timeout);
      if (this.dc === dc) this.redial();
    };
    dc.on('close', lost);
    dc.on('error', lost);
    dc.on('iceStateChanged', (s) => (s === 'disconnected' || s === 'failed') && dc.close());
  }

  redial() {
    if (this.closed) return;
    this.dc = null;
    this.giveUpAt ??= Date.now() + 3 * 60 * 1000;
    if (Date.now() > this.giveUpAt) {
      this.close();
      this.onFatal('Lost the connection to the host. If they come back, rejoin with the room code.');
      return;
    }
    this.onStatus(false, 'Host unreachable. Retrying…');
    setTimeout(() => this.peer?.open && this.dial(), 2500);
  }

  send(msg) {
    if (this.dc?.open) sendFramed(this.dc, msg);
    else this.queue.push(msg);
  }

  close() {
    this.closed = true;
    try {
      this.dc?.close();
    } catch {
      /* ignore */
    }
    setTimeout(() => this.peer?.destroy(), 200);
  }
}
