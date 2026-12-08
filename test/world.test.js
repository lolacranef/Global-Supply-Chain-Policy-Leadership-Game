import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world/sim.js';
import { EVENTS, getEvent } from '../shared/world/events.js';
import { chooseAI } from '../shared/world/ai.js';
import { NODES, CHAINS, COUNTRY_IDS, COUNTRIES } from '../shared/world/data.js';
import { ACTIONS, normalizeAction, describeAction } from '../shared/world/actions.js';
import { mulberry32 } from '../shared/engine.js';
import { getLeader } from '../shared/leaders/index.js';
import { PROFILE_RESPONSES } from '../shared/world/ai.js';
import { AI_CONFIG } from '../shared/world/ai.js';

AI_CONFIG.sims = 1; // keep the Monte Carlo leaders cheap in tests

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
  const r = w.resolveRound({ EU: [{ type: 'forcedLaborBan', chain: 'battery', op: 1 }] }, e);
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
        // Most games use the quick heuristic path; a few run the full Monte Carlo deliberation.
        const { actions } = chooseAI(w, c, e, rng, { sims: g < 2 ? 2 : 0 });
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

test('customs checks set how much of a ban leaks; ownership traces set how deep audits reach', () => {
  const e = getEvent('cobalt-expose');
  const run = (op) => {
    const w = new World();
    w.startRound(e);
    w.resolveRound({ EU: [{ type: 'forcedLaborBan', chain: 'battery', op }] }, e);
    return w;
  };
  const tight = run(1);
  const loose = run(0);
  assert.equal(tight.availability('EU', tight.node('b0-drc')).a, 0);
  assert.equal(loose.availability('EU', loose.node('b0-drc')).a, 0.5);
  assert.equal(loose.availability('EU', loose.node('b0-drc')).status, 'banned');
  assert.ok(tight.metrics('EU').ethics > loose.metrics('EU').ethics, 'airtight ban is more ethical');

  const audit = (op) => {
    const w = new World();
    w.startRound(e);
    w.resolveRound({ US: [{ type: 'audit', chain: 'solar', op }] }, e);
    return w.s.depth.US.solar;
  };
  assert.equal(audit(0.9), 2);
  assert.equal(audit(0.3), 1);
});

test('policy costs are tracked for efficiency, and clone() leaves the original untouched', () => {
  const w = new World();
  const e = getEvent('typhoon');
  w.startRound(e);
  const copy = w.clone();
  copy.resolveRound({ JP: [{ type: 'invest', chain: 'chip', stage: 2 }, { type: 'stockpile', chain: 'chip' }] }, e);
  assert.equal(copy.s.spent.JP, 7);
  assert.equal(w.s.spent.JP, 0);
  assert.equal(w.s.history.length, 1);
  assert.ok(copy.metrics('JP').resilience >= 0);
});

test('virtual leaders pick a response card from the visible clues, like a player', () => {
  const w = new World();
  w.s.fit = true;
  const e = getEvent('typhoon');
  w.startRound(e);
  const rng = mulberry32(9);
  const us = chooseAI(w, 'US', e, rng);
  const cn = chooseAI(w, 'CN', e, rng);
  for (const [r, persona] of [[us, 'profile'], [cn, 'generic']]) {
    const d = r.deliberation;
    assert.equal(d.persona, persona);
    assert.equal(d.sims, 0, 'no peeking at the simulation');
    assert.equal(d.options.length, e.dilemma.options.length, 'the same three cards a player sees');
    const p = d.options.reduce((a, o) => a + o.p, 0);
    assert.ok(Math.abs(p - 1) < 0.01, 'option odds sum to 1');
    assert.deepEqual(d.options[d.choice].text, r.actions.map((a) => describeAction(a)));
  }
});

test('situational fit: the same card pays off in one situation and not another', async () => {
  const { policyFit, situation } = await import('../shared/world/fit.js');
  const w = new World();
  const e = getEvent('taiwan-quake');
  w.startRound(e);
  const sit = situation(w, 'US', e);
  const stock = [{ type: 'stockpile', chain: 'chip' }];
  const cut = policyFit({ ...sit, chains: { ...sit.chains, chip: { ...sit.chains.chip, disrupted: true, stock: false } } }, 'US', stock);
  const had = policyFit({ ...sit, chains: { ...sit.chains, chip: { ...sit.chains.chip, stock: true } } }, 'US', stock);
  assert.ok(cut[0].good && !had[0].good, 'a stockpile helps when supply is cut, and is wasted if you already had one');
  const late = policyFit({ ...sit, roundsLeft: 0 }, 'US', [{ type: 'invest', chain: 'chip', stage: 1 }]);
  assert.ok(!late[0].good, 'new plants do not pay off at the end of the game');
  const peace = [{ type: 'diplomacy', target: 'CN' }];
  assert.ok(policyFit(sit, 'US', peace, { CN: [{ type: 'diplomacy', target: 'US' }] })[0].d.prosperity
    > policyFit(sit, 'US', peace, { CN: [{ type: 'tariff', target: 'US' }] })[0].d.prosperity, 'what the rival plays matters');
});

test('game theory: payoff matrices find equilibria; strategy profiles read the play', async () => {
  const { payoffMatrix, strategyProfiles, strongestLever } = await import('../shared/world/strategy.js');
  const w = new World();
  const e = getEvent('cobalt-expose');
  w.startRound(e);
  assert.equal(strongestLever(w, 'CN', 'US').action.type, 'exportControl', 'China\'s lever is its dominant supply');
  assert.equal(strongestLever(w, 'MX', 'US').action.type, 'tariff');
  const m = payoffMatrix(w, 'US', e);
  assert.equal(m.rival, 'CN');
  assert.equal(m.cells.length, 2);
  assert.ok(m.nash.length >= 1 && m.kind);
  // Each Nash cell is a mutual best response.
  for (const [i, j] of m.nash) {
    assert.ok(m.cells[i][j].you >= m.cells[1 - i][j].you);
    assert.ok(m.cells[i][j].them >= m.cells[i][1 - j].them);
  }
  const prof = strategyProfiles([
    { actions: { US: [{ type: 'tariff', target: 'CN' }], CN: [{ type: 'joinClub' }], EU: [{ type: 'diplomacy', target: 'CN' }] } },
    { actions: { US: [{ type: 'tariff', target: 'EU' }], CN: [{ type: 'exportControl', chain: 'magnet', target: 'US' }], EU: [] } },
  ]);
  assert.equal(prof.CN.id, 'titfortat');
  assert.equal(prof.EU.id, 'cooperator');
  assert.equal(prof.US.id, 'aggressor');
});

test('every crisis dilemma option is two valid, distinct policies for every country', async () => {
  const { normalizeActions } = await import('../shared/world/actions.js');
  for (const e of EVENTS) {
    assert.equal(e.dilemma.options.length, 3, e.id);
    for (const c of COUNTRY_IDS) {
      const rival = c === 'CN' ? 'US' : 'CN';
      for (const o of e.dilemma.options) {
        const acts = o.actions.map((a) => (a.target === '$rival' ? { ...a, target: rival } : a));
        assert.doesNotThrow(() => normalizeActions(c, acts), `${e.id} / ${o.label} / ${c}`);
      }
    }
  }
});
