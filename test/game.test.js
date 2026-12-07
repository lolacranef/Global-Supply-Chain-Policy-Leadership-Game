import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room, GameError } from '../server/game.js';
import { mulberry32 } from '../shared/engine.js';

const newRoom = () => new Room('TEST', { rng: mulberry32(1) });

test('first player is host; others are not', () => {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  const b = room.addPlayer('Ben');
  assert.equal(room.hostId, a.id);
  assert.equal(room.snapshotFor(b.id).you.isHost, false);
});

test('duplicate names get a suffix and empty names are rejected', () => {
  const room = newRoom();
  room.addPlayer('Ana');
  assert.equal(room.addPlayer('ana').name, 'ana 2');
  assert.throws(() => room.addPlayer('   '), GameError);
});

test('only the host can start; shells cannot be selected', () => {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  const b = room.addPlayer('Ben');
  assert.throws(() => room.start(b.id), /host/);
  assert.throws(() => room.updateSettings(a.id, { leaderId: 'xi' }), /shell/);
  room.updateSettings(a.id, { timerSec: 0, rounds: 3 });
  room.start(a.id);
  assert.equal(room.phase, 'forecast');
  assert.equal(room.order.length, 3);
});

test('round resolves when every connected player submits, and scores add up', () => {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  const b = room.addPlayer('Ben');
  room.updateSettings(a.id, { timerSec: 0, rounds: 2 });
  room.start(a.id);

  // Other players' picks stay hidden during the forecast phase.
  room.submit(a.id, 0, 85);
  const snapB = room.snapshotFor(b.id);
  assert.equal(snapB.yourSubmission, null);
  assert.equal(snapB.players.find((p) => p.id === a.id).submitted, true);
  assert.equal(JSON.stringify(snapB).includes('"choice":0'), false);
  assert.equal(snapB.scenario.rationale, undefined);
  assert.equal(snapB.odds, undefined);

  room.submit(b.id, 1, 40);
  assert.equal(room.phase, 'reveal');
  const rev = room.snapshotFor(a.id).reveal;
  assert.equal(rev.results.length, 2);
  const total = rev.results.reduce((s, r) => s + r.points, 0);
  assert.ok(Math.abs(total - (room.players.get(a.id).score + room.players.get(b.id).score)) < 1e-9);
  assert.ok(rev.crowd && Math.abs(rev.crowd.reduce((x, y) => x + y, 0) - 1) < 1e-9);

  room.next(a.id);
  assert.equal(room.phase, 'forecast');
  room.forceReveal(a.id); // nobody submitted -> zero points
  room.next(a.id);
  assert.equal(room.phase, 'final');
  const fin = room.snapshotFor(a.id).final;
  assert.equal(fin.path.length, 2);
  assert.equal(fin.standings.length, 2);
});

test('disconnected players do not block the round and the host passes on', () => {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  const b = room.addPlayer('Ben');
  room.updateSettings(a.id, { timerSec: 0 });
  room.start(a.id);
  room.submit(b.id, 2, 55);
  room.disconnect(a.id);
  assert.equal(room.hostId, b.id);
  assert.equal(room.phase, 'reveal');
  // Reconnecting with the token restores the same player.
  const back = room.resume(a.token);
  assert.equal(back.id, a.id);
  assert.equal(back.connected, true);
});

test('invalid submissions are rejected', () => {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  room.updateSettings(a.id, { timerSec: 0 });
  room.start(a.id);
  assert.throws(() => room.submit(a.id, 4, 55), GameError);
  assert.throws(() => room.submit(a.id, 0, 50), GameError);
});

test('meters carry forward between rounds', () => {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  room.updateSettings(a.id, { timerSec: 0, rounds: 2 });
  room.start(a.id);
  room.submit(a.id, 0, 40);
  const after = room.snapshotFor(a.id).reveal.metersAfter;
  room.next(a.id);
  assert.deepEqual(room.current.metersBefore, after);
});
