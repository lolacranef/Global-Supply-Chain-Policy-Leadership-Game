import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room, GameError } from '../shared/game.js';
import { mulberry32 } from '../shared/engine.js';
import { AI_CONFIG } from '../shared/world/ai.js';

AI_CONFIG.sims = 1; // keep the Monte Carlo leaders cheap in tests

const newRoom = () => new Room('TEST', { rng: mulberry32(1) });
const TWO = [{ type: 'joinClub' }, { type: 'stockpile', chain: 'solar' }];

function setup() {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  const b = room.addPlayer('Ben');
  room.claim(a.id, 'EU');
  room.claim(b.id, 'US');
  room.updateSettings(a.id, { timerSec: 0, rounds: 3 });
  return { room, a, b };
}

test('first player is host; only the host can start; a country must be claimed', () => {
  const room = newRoom();
  const a = room.addPlayer('Ana');
  const b = room.addPlayer('Ben');
  assert.equal(room.hostId, a.id);
  assert.throws(() => room.start(b.id), /host/);
  assert.throws(() => room.start(a.id), /pick a country/);
  room.claim(b.id, 'JP');
  room.start(a.id);
  assert.equal(room.phase, 'decide');
  assert.equal(room.snapshotFor(a.id).event.id, 'cobalt-expose');
});

test('duplicate names get a suffix and empty names are rejected', () => {
  const room = newRoom();
  room.addPlayer('Ana');
  assert.equal(room.addPlayer('ana').name, 'ana 2');
  assert.throws(() => room.addPlayer('   '), GameError);
});

test('round resolves once every human country locks in; computer countries act', () => {
  const { room, a, b } = setup();
  room.start(a.id);
  room.submit(a.id, TWO);
  // Other countries' choices stay hidden; only the lock is visible.
  const snapB = room.snapshotFor(b.id);
  assert.equal(snapB.countries.find((c) => c.id === 'EU').locked, true);
  assert.equal(snapB.myDecision, null);
  assert.equal(JSON.stringify(snapB).includes('lockedBy'), false);
  assert.equal(room.phase, 'decide');
  room.submit(b.id, [{ type: 'tariff', target: 'CN' }, { type: 'invest', chain: 'magnet', stage: 2 }]);
  assert.equal(room.phase, 'resolve');
  const r = room.snapshotFor(a.id).report;
  assert.equal(r.control.EU, 'human');
  assert.equal(r.control.CN, 'ai');
  assert.ok(r.headlines.some((x) => x.country === 'CN'), 'computer-run China made policy');
  assert.equal(room.world.s.tariffs.US.CN, 25);
  assert.ok(room.world.s.club.includes('EU'));
});

test('invalid policies are rejected', () => {
  const { room, a } = setup();
  room.start(a.id);
  assert.throws(() => room.submit(a.id, [{ type: 'tariff', target: 'EU' }, { type: 'joinClub' }]), /another country/);
  assert.throws(() => room.submit(a.id, [{ type: 'joinClub' }, { type: 'joinClub' }]), /different/);
  assert.throws(() => room.submit(a.id, [{ type: 'nope' }, { type: 'joinClub' }]), GameError);
  assert.throws(() => room.submit(a.id, [{ type: 'joinClub' }, { type: 'joinClub' }, { type: 'liftBan' }]), GameError);
});

test('a spectator cannot make policy; teams share one decision', () => {
  const { room, a, b } = setup();
  const c = room.addPlayer('Cy');
  room.claim(c.id, 'EU');
  const d = room.addPlayer('Dee');
  room.start(a.id);
  assert.throws(() => room.submit(d.id, TWO), /Pick a country/);
  room.submit(c.id, TWO);
  assert.equal(room.snapshotFor(a.id).myDecision.lockedBy, 'Cy');
  room.submit(b.id, TWO);
  assert.equal(room.phase, 'resolve');
});

test('full game reaches final standings; teams that miss the deadline do nothing', () => {
  const { room, a, b } = setup();
  room.start(a.id);
  for (let i = 0; i < 3; i++) {
    room.submit(a.id, TWO);
    room.forceResolve(a.id); // US never decides
    assert.deepEqual(room.report.actions.US, []);
    room.next(a.id);
  }
  assert.equal(room.phase, 'final');
  const fin = room.snapshotFor(b.id).final;
  assert.equal(fin.standings.length, 7);
  assert.ok(fin.standings[0].change >= fin.standings[6].change);
});

test('players only see their own country’s supply chain; spectators see everything', () => {
  const { room, a } = setup();
  const spec = room.addPlayer('Spec');
  room.start(a.id);
  const eu = room.snapshotFor(a.id);
  assert.ok(eu.view.hidden.length > 0, 'EU has unmapped suppliers');
  assert.ok(!eu.view.nodes.some((n) => n.id === 's0-xj'), 'hidden tier-3 facility not sent');
  const sp = room.snapshotFor(spec.id);
  assert.equal(sp.view.hidden.length, 0);
  assert.ok(sp.spectatorViews.CN.nodes.length > 50);
});

test('disconnected teams do not block the round and the host passes on', () => {
  const { room, a, b } = setup();
  room.start(a.id);
  room.submit(b.id, TWO);
  room.disconnect(a.id);
  assert.equal(room.hostId, b.id);
  assert.equal(room.phase, 'resolve');
  assert.equal(room.resume(a.token).id, a.id);
});

test('a room survives a save/restore round trip mid-round', () => {
  const { room, a, b } = setup();
  room.start(a.id);
  room.submit(a.id, TWO);
  room.submit(b.id, [{ type: 'tariff', target: 'CN' }, { type: 'dueDiligence' }]);
  room.reportOp(b.id, 1, 0.7);
  room.next(a.id);
  room.submit(b.id, TWO);
  const restored = Room.fromJSON(JSON.parse(JSON.stringify(room.toJSON())));
  assert.equal(restored.phase, 'decide');
  assert.equal(restored.roundIndex, 1);
  assert.deepEqual(restored.world.allMetrics(), room.world.allMetrics());
  assert.equal(restored.world.s.tariffs.US.CN, 25);
  assert.ok(restored.decisions.US);
  restored.resume(a.token);
  assert.equal(restored.hostId, a.id);
  restored.resume(b.token);
  restored.submit(a.id, TWO);
  assert.equal(restored.phase, 'resolve');
});

test('a restored room re-arms the round timer', async () => {
  let now = 1_000_000;
  const room = new Room('TIME', { now: () => now });
  const a = room.addPlayer('Ana');
  room.claim(a.id, 'JP');
  room.updateSettings(a.id, { timerSec: 60 });
  room.start(a.id);
  clearTimeout(room.timer);
  now += 59_990;
  const restored = Room.fromJSON(room.toJSON(), { now: () => now });
  restored.resume(a.token);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(restored.phase, 'resolve');
});

test('enforcement policies wait for their operation; the result sets their strength', () => {
  const { room, a, b } = setup();
  room.start(a.id);
  room.submit(a.id, [{ type: 'forcedLaborBan', chain: 'battery' }, { type: 'joinClub' }]);
  room.submit(b.id, TWO);
  const snap = room.snapshotFor(a.id);
  assert.equal(room.phase, 'decide', 'EU still has a customs check to run');
  assert.equal(snap.countries.find((c) => c.id === 'EU').locked, false);
  assert.deepEqual(snap.myDecision.ops.map((x) => [x.i, x.kind, x.chain, x.score]), [[0, 'customs', 'battery', null]]);
  assert.throws(() => room.reportOp(a.id, 1, 1), /No operation/);
  room.reportOp(a.id, 0, 0.8);
  assert.equal(room.phase, 'resolve');
  assert.equal(room.world.s.leak.EU.battery, 0.1);
  assert.deepEqual(room.snapshotFor(a.id).report.opResults.EU, [{ kind: 'customs', chain: 'battery', score: 0.8, missed: false }]);
});

test('forecasts are hidden in play; the reveal explains what every card would have scored', () => {
  const { room, a } = setup();
  room.updateSettings(a.id, { timerSec: 0 });
  room.start(a.id);
  assert.throws(() => room.preview(a.id, [{ type: 'dueDiligence' }]), /hidden/);
  const snap = room.snapshotFor(a.id);
  assert.ok(snap.situation?.chains?.battery, 'players get the same clues the virtual leaders read');
  const opts = snap.event.dilemma.options;
  for (const p of room.players.values()) {
    const rival = room.snapshotFor(p.id).situation.rival;
    room.submit(p.id, opts[0].actions.map((x) => (x.target === '$rival' ? { ...x, target: rival } : x)));
    for (const x of room.decisions[p.country].ops) room.reportOp(p.id, x.i, 0.7);
  }
  assert.equal(room.phase, 'resolve');
  const why = room.snapshotFor(a.id).report.why;
  assert.equal(why.cards.length, opts.length + 2, 'three responses plus the territory by deal or by force');
  assert.equal(why.played, 0, 'the played card is recognised');
  assert.ok(why.cards.every((c) => Number.isFinite(c.score) && c.reasons.length >= 1), 'every card gets a score and a reason');
  assert.equal(why.cards[0].score, why.actual, 'the played card\'s what-if matches what really happened');
});

test('final results rank leaders on their moves alone; agendas and outcomes are context', () => {
  const { room, a, b } = setup();
  room.updateSettings(a.id, { rounds: 2, timerSec: 0 });
  room.start(a.id);
  assert.ok(room.snapshotFor(a.id).myAgenda.text.length > 10);
  for (let r = 0; r < 2; r++) {
    room.submit(a.id, TWO);
    room.submit(b.id, TWO);
    room.next(a.id);
  }
  const f = room.snapshotFor(b.id).final;
  assert.equal(f.ratings.length, 7);
  for (const r of f.ratings) {
    assert.equal(r.total, r.judgment, `${r.country}: only moves score`);
    assert.ok(r.total >= -6 && r.total <= 6, 'two rounds of at most ±3');
  }
  assert.equal(f.ratings[0].place, 1);
  for (let i = 1; i < 7; i++) {
    const [p, x] = [f.ratings[i - 1], f.ratings[i]];
    assert.equal(x.place === p.place, x.total === p.total && x.bestCalls === p.bestCalls, 'level seats share a place');
  }
  assert.ok(f.ratings[0].total >= f.ratings[6].total);
  assert.equal(Object.keys(f.agendas).length, 7);
  assert.ok(f.outcome.title && f.outcome.text);
  assert.ok(room.snapshotFor(a.id).pressures.US.length === 5, 'Trump profile gauges');
});

test('an audit plus a disclosure law share one ownership trace', () => {
  const { room, a, b } = setup();
  room.start(a.id);
  room.submit(a.id, [{ type: 'audit', chain: 'battery' }, { type: 'dueDiligence' }]);
  const d = room.decisions.EU;
  assert.equal(d.ops.length, 1, 'one operation, not two');
  assert.deepEqual(d.ops[0].also, [1]);
  room.reportOp(a.id, 0, 0.9);
  assert.ok(room.isReady('EU'), 'one trace finishes the turn');
  room.submit(b.id, TWO);
  assert.equal(room.phase, 'resolve');
});

test('judgment: the best card in your hand earns the most, whatever your region', async () => {
  const { judgmentPoints } = await import('../shared/world/scoring.js');
  const opts = [4, 1, -2];
  assert.ok(judgmentPoints(4, opts) > 0 && judgmentPoints(4, opts) > judgmentPoints(1, opts));
  assert.ok(judgmentPoints(-2, opts) < 0);
  // Every seat gets judged each round, bots included.
  const { room, a, b } = setup();
  room.start(a.id);
  room.submit(a.id, TWO);
  room.submit(b.id, TWO);
  const j = room.world.s.history.at(-1).judgment;
  assert.equal(Object.keys(j).length, 7);
  for (const v of Object.values(j)) assert.ok(v >= -6 && v <= 6);
});
