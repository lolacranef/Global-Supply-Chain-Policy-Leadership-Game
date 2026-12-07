#!/usr/bin/env node
// Monte Carlo study of a leader profile.
//   npm run sim                               # trump, 50,000 runs
//   npm run sim -- --leader trump --runs 100000 --seed 42
//   npm run sim -- --json > results.json

import {
  LETTERS, CONFIDENCES, adjustedOdds, applyEffects, drawOutcome, initialMeters,
  scoreForecast, mulberry32, isPlayable,
} from '../shared/engine.js';
import { getLeader, LEADERS } from '../shared/leaders/index.js';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
    return acc;
  }, []),
);

const leader = getLeader(args.leader || 'trump');
if (!leader) {
  console.error(`Unknown leader. Options: ${LEADERS.map((l) => l.id).join(', ')}`);
  process.exit(1);
}
if (!isPlayable(leader)) {
  console.error(`${leader.name} is still a shell. Fill in shared/leaders/${leader.id}.js first (see TEMPLATE.md).`);
  process.exit(1);
}

const RUNS = Number(args.runs) || 50_000;
const rng = args.seed ? mulberry32(Number(args.seed)) : Math.random;
const scenarios = leader.scenarios;
const n = scenarios.length;
const start = initialMeters(leader);
const meterIds = leader.meters.map((m) => m.id);

const outcomeCounts = scenarios.map(() => [0, 0, 0, 0]);
const staticOdds = scenarios.map((s) => adjustedOdds(s, start));
const patternCounts = {};
const pathCounts = new Map();
const endValues = Object.fromEntries(meterIds.map((id) => [id, []]));
const riskHits = (leader.riskEvents || []).map(() => 0);
let modalHits = 0;
const strategyPoints = Object.fromEntries(CONFIDENCES.map((c) => [c, 0]));

for (let run = 0; run < RUNS; run++) {
  let meters = { ...start };
  let path = '';
  const anyFlags = (leader.riskEvents || []).map(() => false);
  for (let i = 0; i < n; i++) {
    const sc = scenarios[i];
    const odds = adjustedOdds(sc, meters);
    const out = drawOutcome(odds, rng);
    const best = odds.indexOf(Math.max(...odds));
    if (out === best) modalHits++;
    for (const c of CONFIDENCES) strategyPoints[c] += scoreForecast(best, c, out);
    outcomeCounts[i][out]++;
    const pattern = sc.options[out].pattern;
    patternCounts[pattern] = (patternCounts[pattern] || 0) + 1;
    path += LETTERS[out];
    meters = applyEffects(meters, sc.options[out].effects);
    (leader.riskEvents || []).forEach((ev, k) => {
      const v = meters[ev.test.meter];
      if (ev.test.when === 'any' && ((ev.test.above != null && v > ev.test.above) || (ev.test.below != null && v < ev.test.below))) anyFlags[k] = true;
    });
  }
  for (const id of meterIds) endValues[id].push(meters[id]);
  (leader.riskEvents || []).forEach((ev, k) => {
    const v = meters[ev.test.meter];
    const endHit = ev.test.when === 'end' && ((ev.test.above != null && v > ev.test.above) || (ev.test.below != null && v < ev.test.below));
    if (endHit || anyFlags[k]) riskHits[k]++;
  });
  pathCounts.set(path, (pathCounts.get(path) || 0) + 1);
}

const quantile = (arr, q) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const fmtPct = (x) => `${(x * 100).toFixed(1)}%`;
const round0 = (x) => `${Math.round(x * 100)}%`;
const decisions = RUNS * n;

const results = {
  leader: leader.id,
  runs: RUNS,
  generated: new Date().toISOString().slice(0, 10),
  risk: (leader.riskEvents || []).map((ev, k) => ({ event: ev.label, probability: riskHits[k] / RUNS })),
  modalHitRate: modalHits / decisions,
  endingMeters: leader.meters.map((m) => ({
    meter: m.label, start: m.start,
    p10: quantile(endValues[m.id], 0.1), median: quantile(endValues[m.id], 0.5), p90: quantile(endValues[m.id], 0.9),
  })),
  outcomes: scenarios.map((s, i) => ({
    scenario: `${i + 1}. ${s.title}`,
    simulated: outcomeCounts[i].map((c) => c / RUNS),
    static: staticOdds[i],
  })),
  strategy: CONFIDENCES.map((c) => ({ confidence: c, perScenario: strategyPoints[c] / decisions, total: (strategyPoints[c] / decisions) * n })),
  behaviorMix: Object.entries(patternCounts).sort((a, b) => b[1] - a[1]).map(([pattern, c]) => ({ pattern, share: c / decisions })),
  topPaths: [...pathCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([path, runs]) => ({ path, runs, share: runs / RUNS })),
};

if (args.json) {
  console.log(JSON.stringify(results, null, 2));
  process.exit(0);
}

const table = (head, rows) => {
  const lines = [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`];
  for (const r of rows) lines.push(`| ${r.join(' | ')} |`);
  return lines.join('\n');
};

const bestConf = results.strategy.reduce((a, b) => (b.perScenario > a.perScenario ? b : a)).confidence;
console.log(`# Monte Carlo results: ${leader.name}

**${RUNS.toLocaleString()} runs** of the full ${n}-scenario sequence from the baseline. Generated ${results.generated}.

## Risk probabilities

${table(['Event', 'Probability'], [
  ...results.risk.map((r) => [r.event, fmtPct(r.probability)]),
  ['Leader makes the single most likely move (ceiling for any forecaster)', fmtPct(results.modalHitRate)],
])}

## Ending world state

${table(['Meter', 'Start', '10th pct', 'Median', '90th pct'], results.endingMeters.map((m) => [m.meter, m.start, m.p10, m.median, m.p90]))}

## Outcome frequency by scenario (simulated / static)

${table(['Scenario', ...LETTERS.map((l) => `${l} sim / static`)], results.outcomes.map((o) => [o.scenario, ...LETTERS.map((_, i) => `${round0(o.simulated[i])} / ${round0(o.static[i])}`)]))}

## Best forecasting strategy (always pick the most likely move)

${table(['Confidence', 'Avg points per scenario', `${n}-scenario total`], results.strategy.map((s) => [`${s.confidence}%${s.confidence === bestConf ? ' (best)' : ''}`, s.perScenario.toFixed(1), Math.round(s.total)]))}

## Behavior mix

${table(['Pattern', 'Share'], results.behaviorMix.map((b) => [b.pattern, fmtPct(b.share)]))}

## Most common full paths

${table(['Path', 'Runs', 'Share'], results.topPaths.map((p) => ['`' + p.path + '`', p.runs, fmtPct(p.share)]))}
`);
