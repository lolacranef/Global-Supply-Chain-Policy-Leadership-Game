import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustedOdds, applyEffects, initialMeters, scoreForecast, grade, isPlayable, drawOutcome, mulberry32,
} from '../shared/engine.js';
import { LEADERS, getLeader } from '../shared/leaders/index.js';

const trump = getLeader('trump');
const base = initialMeters(trump);

// "Odds at baseline" column from docs/Leadership_Forecast_Desk_Simulation.md
const DOC_BASELINE_ODDS = [
  [57, 28, 6, 9], [24, 34, 21, 21], [40, 29, 22, 10], [37, 28, 23, 12], [44, 28, 18, 10],
  [33, 30, 22, 15], [64, 17, 14, 5], [52, 21, 18, 9], [55, 22, 14, 8], [32, 31, 23, 14],
];

test('baseline odds match the design document', () => {
  trump.scenarios.forEach((sc, i) => {
    const odds = adjustedOdds(sc, base).map((p) => Math.round(p * 100));
    assert.deepEqual(odds, DOC_BASELINE_ODDS[i], `scenario ${i + 1}: ${sc.title}`);
  });
});

test('odds always sum to 1 and respect the weight floor', () => {
  const extremes = [0, 100];
  for (const sc of trump.scenarios) {
    for (const v of extremes) {
      const meters = Object.fromEntries(Object.keys(base).map((k) => [k, v]));
      const odds = adjustedOdds(sc, meters);
      assert.ok(Math.abs(odds.reduce((a, b) => a + b, 0) - 1) < 1e-9);
      assert.ok(odds.every((p) => p > 0));
    }
  }
});

test('meters clamp to 0..100', () => {
  assert.equal(applyEffects({ a: 95 }, { a: 20 }).a, 100);
  assert.equal(applyEffects({ a: 5 }, { a: -20 }).a, 0);
  assert.deepEqual(applyEffects({ a: 50 }, { missing: 10 }), { a: 50 });
});

test('scoring matches the documented strategy table', () => {
  // Correct and wrong scores per confidence; the doc's 40% strategy averages 64.9 at a 44.6% hit rate.
  assert.equal(scoreForecast(0, 85, 0).toFixed(1), '98.5');
  assert.equal(scoreForecast(0, 85, 1).toFixed(1), '18.5');
  assert.equal(scoreForecast(0, 40, 0).toFixed(1), '76.0');
  assert.equal(scoreForecast(0, 40, 1).toFixed(1), '56.0');
  const hit = 0.446;
  assert.equal((hit * scoreForecast(0, 40, 0) + (1 - hit) * scoreForecast(0, 40, 1)).toFixed(1), '64.9');
  assert.equal((hit * scoreForecast(0, 85, 0) + (1 - hit) * scoreForecast(0, 85, 1)).toFixed(1), '54.2');
  assert.equal(scoreForecast(null, null, 0), 0);
});

test('grades scale with game length', () => {
  assert.equal(grade(720, 10), 'Senior analyst');
  assert.equal(grade(719, 10), 'Analyst');
  assert.equal(grade(600, 10), 'Analyst');
  assert.equal(grade(599, 10), 'Trainee');
  assert.equal(grade(360, 5), 'Senior analyst');
});

test('drawOutcome follows the odds', () => {
  const rng = mulberry32(7);
  const counts = [0, 0, 0, 0];
  const odds = [0.5, 0.3, 0.15, 0.05];
  for (let i = 0; i < 40000; i++) counts[drawOutcome(odds, rng)]++;
  counts.forEach((c, i) => assert.ok(Math.abs(c / 40000 - odds[i]) < 0.01));
});

test('every leader has a valid shape; ready leaders are fully specified', () => {
  const ids = new Set();
  for (const l of LEADERS) {
    assert.ok(l.id && !ids.has(l.id), `unique id: ${l.id}`);
    ids.add(l.id);
    assert.ok(l.name && l.role && l.country, `${l.id} has name, role, country`);
    assert.ok(['ready', 'shell'].includes(l.status), `${l.id} status`);
    assert.ok(Array.isArray(l.meters) && Array.isArray(l.scenarios));
    if (l.status !== 'ready') {
      assert.equal(isPlayable(l), false);
      continue;
    }
    assert.ok(isPlayable(l), `${l.id} is playable`);
    const meterIds = new Set(l.meters.map((m) => m.id));
    for (const m of l.meters) assert.ok(m.start >= 0 && m.start <= 100, `${l.id}.${m.id} start`);
    for (const sc of l.scenarios) {
      assert.equal(sc.options.length, 4, `${l.id}/${sc.id} has four options`);
      assert.ok(sc.title && sc.setup && sc.rationale && sc.category);
      for (const o of sc.options) {
        assert.ok(o.text && o.pattern && o.weight > 0, `${l.id}/${sc.id} option fields`);
        for (const k of [...Object.keys(o.mods || {}), ...Object.keys(o.effects || {})]) {
          assert.ok(meterIds.has(k), `${l.id}/${sc.id} references unknown meter "${k}"`);
        }
      }
    }
  }
});
