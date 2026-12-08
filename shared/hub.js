// Hub: routes protocol messages between connections and rooms.
// Used by the Node server (one hub, many rooms, WebSocket connections) and by
// a peer-to-peer host's browser (one room, WebRTC data channels).
//
// A connection is any object with send(obj). The hub returns
// { message(obj), close() } for the transport to call.

import { Room, GameError, makeRoomCode } from './game.js';

export class Hub {
  /**
   * @param {object} opts
   * @param {(taken: Set<string>) => string} [opts.makeCode]  room-code generator
   * @param {number} [opts.maxRooms]
   * @param {(room: Room) => void} [opts.onRoomChange]  called after every change (e.g. to persist)
   */
  constructor(opts = {}) {
    this.makeCode = opts.makeCode ?? makeRoomCode;
    this.maxRooms = opts.maxRooms ?? Infinity;
    this.onRoomChange = opts.onRoomChange ?? (() => {});
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
    /** @type {Map<string, Set<object>>} room code -> connections */
    this.conns = new Map();
  }

  addRoom(room) {
    room.onChange = () => this.broadcast(room);
    this.rooms.set(room.code, room);
    this.conns.set(room.code, new Set());
    return room;
  }

  createRoom() {
    if (this.rooms.size >= this.maxRooms) throw new GameError('This host is already running a room.');
    return this.addRoom(new Room(this.makeCode(new Set(this.rooms.keys()))));
  }

  removeRoom(code) {
    clearTimeout(this.rooms.get(code)?.timer);
    this.rooms.delete(code);
    this.conns.delete(code);
  }

  broadcast(room) {
    for (const conn of this.conns.get(room.code) ?? []) {
      if (conn.playerId) conn.send({ type: 'state', state: room.snapshotFor(conn.playerId) });
    }
    this.onRoomChange(room);
  }

  attach(conn, room, player) {
    conn.roomCode = room.code;
    conn.playerId = player.id;
    this.conns.get(room.code).add(conn);
    conn.send({ type: 'joined', code: room.code, playerId: player.id, token: player.token });
  }

  detach(conn) {
    const room = this.rooms.get(conn.roomCode);
    if (!room) return;
    this.conns.get(room.code)?.delete(conn);
    // Only mark offline if this player has no other live connection (e.g. a second tab).
    const stillHere = [...(this.conns.get(room.code) ?? [])].some((c) => c.playerId === conn.playerId);
    if (!stillHere) room.disconnect(conn.playerId);
    this.broadcast(room);
  }

  /**
   * @param {{ send(obj): void, canCreate?: boolean }} conn
   */
  connect(conn) {
    return {
      message: (msg) => this.handle(conn, msg),
      close: () => this.detach(conn),
    };
  }

  handle(conn, msg) {
    const handler = HANDLERS[msg?.type];
    if (!handler) return;
    try {
      let room;
      if (ENTRY.has(msg.type)) {
        if (conn.roomCode) this.detach(conn);
        room = handler(this, conn, msg);
      } else {
        room = this.rooms.get(conn.roomCode);
        if (!room || !conn.playerId) throw new GameError('Join a room first.');
        // A handler returning QUIET answered only the sender: nothing changed for the room.
        if (handler(this, conn, msg, room) === QUIET) return;
      }
      if (room) this.broadcast(room);
    } catch (err) {
      const message = err instanceof GameError ? err.message : 'Something went wrong.';
      if (!(err instanceof GameError)) console.error(err);
      conn.send({ type: 'error', message });
    }
  }

  /** Remove rooms nobody is connected to after idleMs. */
  sweep(idleMs, now = Date.now()) {
    for (const [code, room] of this.rooms) {
      if (room.connectedCount() === 0 && now - room.lastActivity > idleMs) this.removeRoom(code);
    }
  }
}

const ENTRY = new Set(['create', 'join', 'resume']);
const QUIET = Symbol('quiet');

const HANDLERS = {
  create(hub, conn, msg) {
    if (conn.canCreate === false) throw new GameError('Rooms can only be created by the host.');
    const room = hub.createRoom();
    hub.attach(conn, room, room.addPlayer(msg.name));
    return room;
  },
  join(hub, conn, msg) {
    const room = hub.rooms.get(String(msg.code || '').toUpperCase().trim());
    if (!room) throw new GameError('No room with that code.');
    hub.attach(conn, room, room.addPlayer(msg.name));
    return room;
  },
  resume(hub, conn, msg) {
    const room = hub.rooms.get(String(msg.code || '').toUpperCase());
    const player = room?.resume(String(msg.token || ''));
    if (!player) {
      conn.send({ type: 'resume-failed' });
      return null;
    }
    hub.attach(conn, room, player);
    return room;
  },
  settings: (hub, conn, msg, room) => room.updateSettings(conn.playerId, msg.patch),
  start: (hub, conn, msg, room) => room.start(conn.playerId),
  claim: (hub, conn, msg, room) => room.claim(conn.playerId, msg.country ?? null),
  submit: (hub, conn, msg, room) => room.submit(conn.playerId, msg.actions),
  unsubmit: (hub, conn, msg, room) => room.unsubmit(conn.playerId),
  op: (hub, conn, msg, room) => room.reportOp(conn.playerId, msg.index, msg.score),
  preview(hub, conn, msg, room) {
    conn.send({ type: 'preview', key: String(msg.key ?? '').slice(0, 200), ...room.preview(conn.playerId, msg.actions) });
    return QUIET;
  },
  resolve: (hub, conn, msg, room) => room.forceResolve(conn.playerId),
  next: (hub, conn, msg, room) => room.next(conn.playerId),
  lobby: (hub, conn, msg, room) => room.backToLobby(conn.playerId),
  leave(hub, conn, msg, room) {
    room.leave(conn.playerId);
    hub.conns.get(room.code)?.delete(conn);
    conn.roomCode = conn.playerId = undefined;
    conn.send({ type: 'left' });
  },
};
