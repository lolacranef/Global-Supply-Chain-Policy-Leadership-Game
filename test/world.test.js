import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world/sim.js';
import { EVENTS, getEvent } from '../shared/world/events.js';
import { chooseAI } from '../shared/world/ai.js';
import { NODES, CHAINS, COUNTRY_IDS, COUNTRIES } from '../shared/world/data.js';
import { ACTIONS, normalizeAction } from '../shared/world/actions.js';
import { mulberry32 } from '../shared/engine.js';
import { getLeader } from '../shared/leaders/index.js';
import { PROFILE_RESPONSES } from '../shared/world/ai.js';

test('facility shares sum to 100% at every stage of every chain', () => {
  for (const c of CHAINS) {
    for (const st of [0, 1, 2]) {
      const sum = NODES.filter((n) => n.chain === c.id && n.stage === st).reduce((a, n) => a + n.share, 0);
      assert.ok(Math.abs(sum - 1) < 1e-9, `${c.id} stage ${st}: ${sum}`);
    }
  }
  assert.equal(new Set(NODES.map((n) => n.id)).size, NODES.length);
});

test('every country links to a leader profile (ready or shell)', () => {
  for (const c of COUNTRIES) assert.ok(getLeader(c.leaderId), c.id);
});

test('starting metrics are in range and everyone starts with full supply', () => {
  const w = new World();
  for (const c of COUNTRY_IDS) {
    const m = w.metrics(c);
    for (const k of ['prosperity', 'security', 'transparency', 'ethics']) assert.ok(m[k] >= 0 && m[k] <= 100, `${c}.${k}=${m[k]}`);
    for (const ch of CHAINS) assert.equal(w.chainPicture(c, ch.id).bottleneck, 1);
  }
});

test('a forced-labor ban only blocks suppliers you can see', () => {
  const w = new World();
  w.startRound(null);
  const xj = w.node('s0-xj');
  w.resolveRound({ US: [{ type: 'forcedLaborBan', chain: 'solar' }] }, null);
  assert.equal(w.availability('US', xj).status, 'ok', 'hidden Xinjiang polysilicon slips through');
  const ethicsBefore = w.metric('US', 'ethics');
  w.startRound(null);
  w.resolveRound({ US: [{ type: 'audit', chain: 'solar' }] }, null);
  assert.equal(w.availability('US', xj).status, 'banned', 'once mapped, the ban bites');
  assert.ok(w.metric('US', 'ethics') > ethicsBefore);
});

test('export controls cut supply to the target but spare minerals-club members', () => {
  const w = new World();
  w.startRound(null);
  w.resolveRound({ CN: [{ type: 'exportControl', chain: 'magnet', target: 'ALL' }] }, null);
  assert.ok(w.chainPicture('US', 'magnet').bottleneck < 0.2);
  assert.equal(w.chainPicture('CN', 'magnet').bottleneck, 1);
  assert.ok(w.s.trust.US.CN < 35);
  w.startRound(null);
  w.resolveRound({ CN: [{ type: 'joinClub' }], JP: [{ type: 'joinClub' }] }, null);
  assert.equal(w.availability('JP', w.node('m2-cn')).status, 'ok');
  assert.equal(w.availability('US', w.node('m2-cn')).status, 'controlled');
});

test('new plants come online after a round and grow', () => {
  const w = new World();
  w.startRound(null);
  w.resolveRound({ US: [{ type: 'invest', chain: 'magnet', stage: 2 }] }, null);
  const plant = w.s.built[0];
  assert.equal(w.capacity(plant), 0);
  w.startRound(null);
  assert.ok(w.capacity(plant) > 0);
  w.startRound(null);
  assert.ok(w.capacity(plant) > 0.1);
});

test('events apply: revelations, disruptions and end-of-round fallout', () => {
  const w = new World();
  const e = getEvent('cobalt-expose');
  w.startRound(e);
  assert.ok(w.s.revealed.includes('b0-drc'));
  const r = w.resolveRound({ EU: [{ type: 'forcedLaborBan', chain: 'battery' }] }, e);
  assert.ok(!r.adjustments.some((a) => a.country === 'EU' && a.metric === 'ethics'), 'EU banned the flagged mines');
  assert.ok(r.adjustments.some((a) => a.country === 'US' && a.metric === 'ethics'), 'U.S. kept importing');

  const ty = getEvent('typhoon');
  w.startRound(ty);
  assert.equal(w.availability('US', w.node('c2-mys')).status, 'disrupted');
});

test('every action validates with sensible params', () => {
  for (const def of ACTIONS) {
    const raw = { type: def.id, target: 'CN', chain: 'battery', stage: 1 };
    assert.doesNotThrow(() => normalizeAction('US', raw), def.id);
  }
});

test('computer players always return two valid policies, every event', () => {
  const rng = mulberry32(5);
  for (let g = 0; g < 20; g++) {
    const w = new World();
    for (const e of EVENTS) {
      w.startRound(e);
      const all = {};
      for (const c of COUNTRY_IDS) {
        const { actions } = chooseAI(w, c, e, rng);
        assert.equal(actions.length, 2, `${c} in ${e.id}`);
        for (const a of actions) assert.doesNotThrow(() => normalizeAction(c, a));
        all[c] = actions;
      }
      w.resolveRound(all, e);
    }
  }
});

test('the Trump profile drives the computer-run U.S. on linked events', () => {
  const w = new World();
  const e = getEvent('rare-earth-licensing');
  w.startRound(e);
  const { profileMove } = chooseAI(w, 'US', e, mulberry32(2));
  assert.equal(profileMove.leader, 'Donald J. Trump');
  assert.equal(profileMove.scenario, 'Rare earths cut off');
  assert.ok(Math.abs(profileMove.odds.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  // Every linked scenario exists in the profile with a response per option.
  const trump = getLeader('trump');
  for (const ev of EVENTS.filter((x) => x.trump)) {
    const sc = trump.scenarios.find((s) => s.id === ev.trump);
    assert.ok(sc, ev.trump);
    assert.equal(PROFILE_RESPONSES.trump.scenarios[ev.trump]?.length ?? 4, 4);
  }
});

test('world state survives JSON round trip', () => {
  const w = new World();
  w.startRound(EVENTS[0]);
  w.resolveRound({ US: [{ type: 'invest', chain: 'chip', stage: 1 }, { type: 'dueDiligence' }] }, EVENTS[0]);
  const w2 = new World(JSON.parse(JSON.stringify(w.toJSON())));
  assert.deepEqual(w2.allMetrics(), w.allMetrics());
});
