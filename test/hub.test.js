import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hub } from '../shared/hub.js';
import { Room } from '../shared/game.js';

function conn(extra = {}) {
  const c = { inbox: [], send: (m) => c.inbox.push(m), ...extra };
  c.last = (type) => [...c.inbox].reverse().find((m) => m.type === type);
  return c;
}

test('hub routes create, join and play between connections', () => {
  const hub = new Hub();
  const a = conn();
  const b = conn();
  const la = hub.connect(a);
  const lb = hub.connect(b);
  la.message({ type: 'create', name: 'Ana' });
  const code = a.last('joined').code;
  lb.message({ type: 'join', name: 'Ben', code });
  assert.equal(a.last('state').state.players.length, 2);

  la.message({ type: 'settings', patch: { timerSec: 0, rounds: 1 } });
  la.message({ type: 'start' });
  la.message({ type: 'submit', choice: 0, confidence: 40 });
  lb.message({ type: 'submit', choice: 1, confidence: 40 });
  assert.equal(b.last('state').state.phase, 'reveal');

  lb.message({ type: 'next' });
  assert.equal(b.last('error').message, 'Only the host can do that.');
});

test('P2P-style hub: one room, guests cannot create rooms', () => {
  const hub = new Hub({ maxRooms: 1, makeCode: () => 'WXYZ' });
  const host = conn({ canCreate: true });
  const guest = conn({ canCreate: false });
  hub.connect(host).message({ type: 'create', name: 'Host' });
  assert.equal(host.last('joined').code, 'WXYZ');
  const lg = hub.connect(guest);
  lg.message({ type: 'create', name: 'Sneaky' });
  assert.match(guest.last('error').message, /host/);
  lg.message({ type: 'join', name: 'Guest', code: 'wxyz' });
  assert.equal(guest.last('joined').code, 'WXYZ');
});

test('closing a connection marks the player offline; resume restores them', () => {
  const hub = new Hub();
  const a = conn();
  const b = conn();
  const la = hub.connect(a);
  const lb = hub.connect(b);
  la.message({ type: 'create', name: 'Ana' });
  const { code } = a.last('joined');
  lb.message({ type: 'join', name: 'Ben', code });
  const { token } = b.last('joined');
  lb.close();
  assert.equal(a.last('state').state.players.find((p) => p.name === 'Ben').connected, false);
  const b2 = conn();
  hub.connect(b2).message({ type: 'resume', code, token });
  assert.equal(b2.last('state').state.you.name, 'Ben');
  assert.equal(a.last('state').state.players.find((p) => p.name === 'Ben').connected, true);
});

test('a room survives a save/restore round trip mid-round', () => {
  const room = new Room('SAVE');
  const a = room.addPlayer('Ana');
  const b = room.addPlayer('Ben');
  room.updateSettings(a.id, { timerSec: 0, rounds: 3 });
  room.start(a.id);
  room.submit(a.id, 2, 70);
  room.submit(b.id, 0, 40);
  room.next(a.id);
  room.submit(b.id, 1, 55);

  const restored = Room.fromJSON(JSON.parse(JSON.stringify(room.toJSON())));
  assert.equal(restored.phase, 'forecast');
  assert.equal(restored.roundIndex, 1);
  assert.deepEqual(restored.meters, room.meters);
  assert.equal(restored.players.get(b.id).score, room.players.get(b.id).score);
  assert.deepEqual(restored.current.submissions.get(b.id).choice, 1);
  // Everyone starts offline after a restore; the host resumes first and keeps the host role.
  assert.equal(restored.connectedCount(), 0);
  restored.resume(a.token);
  assert.equal(restored.hostId, a.id);
  restored.resume(b.token);
  restored.submit(a.id, 0, 40);
  assert.equal(restored.phase, 'reveal');
});

test('a restored room re-arms the round timer', async () => {
  let now = 1_000_000;
  const room = new Room('TIME', { now: () => now });
  const a = room.addPlayer('Ana');
  room.addPlayer('Ben');
  room.updateSettings(a.id, { timerSec: 45 });
  room.start(a.id);
  clearTimeout(room.timer);
  now += 44_990; // 10 ms left
  const restored = Room.fromJSON(room.toJSON(), { now: () => now });
  restored.resume(a.token);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(restored.phase, 'reveal');
});
