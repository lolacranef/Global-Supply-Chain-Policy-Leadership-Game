#!/usr/bin/env node
// All-computer games: a balance check for the policy model.
//   npm run sim:world                       # 2,000 games, 8 rounds
//   npm run sim:world -- --games 500 --rounds 10 --seed 7

import { World, METRICS } from '../shared/world/sim.js';
import { EVENTS } from '../shared/world/events.js';
import { chooseAI } from '../shared/world/ai.js';
import { COUNTRY_IDS } from '../shared/world/data.js';
import { mulberry32 } from '../shared/engine.js';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const GAMES = Number(args.games) || 2000;
const ROUNDS = Math.min(EVENTS.length, Number(args.rounds) || 8);
const rng = args.seed ? mulberry32(Number(args.seed)) : Math.random;

const sum = Object.fromEntries(COUNTRY_IDS.map((c) => [c, { start: 0, end: 0, ...Object.fromEntries(METRICS.map((m) => [m, 0])) }]));
const actionCount = {};
const usMoves = {};
const wins = Object.fromEntries(COUNTRY_IDS.map((c) => [c, 0]));

for (let g = 0; g < GAMES; g++) {
  const w = new World();
  const start = w.allMetrics();
  for (let r = 0; r < ROUNDS; r++) {
    const event = EVENTS[r];
    w.startRound(event);
    const actions = {};
    for (const c of COUNTRY_IDS) {
      const { actions: list, profileMove } = chooseAI(w, c, event, rng);
      actions[c] = list;
      for (const a of list) actionCount[a.type] = (actionCount[a.type] || 0) + 1;
      if (profileMove) usMoves[`${profileMove.scenario}: ${profileMove.pattern}`] = (usMoves[`${profileMove.scenario}: ${profileMove.pattern}`] || 0) + 1;
    }
    w.resolveRound(actions, event);
  }
  const end = w.allMetrics();
  let best = null;
  for (const c of COUNTRY_IDS) {
    sum[c].start += start[c].score;
    sum[c].end += end[c].score;
    for (const m of METRICS) sum[c][m] += end[c][m];
    const gain = end[c].score - start[c].score;
    if (!best || gain > best.gain) best = { c, gain };
  }
  wins[best.c]++;
}

const f = (x) => (x / GAMES).toFixed(1);
console.log(`# ${GAMES} all-computer games, ${ROUNDS} rounds\n`);
console.log('| Country | Start score | End score | Change | Prosperity | Security | Transparency | Ethics | Most improved |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const c of COUNTRY_IDS) {
  const s = sum[c];
  console.log(`| ${c} | ${f(s.start)} | ${f(s.end)} | ${((s.end - s.start) / GAMES).toFixed(1)} | ${f(s.prosperity)} | ${f(s.security)} | ${f(s.transparency)} | ${f(s.ethics)} | ${((wins[c] / GAMES) * 100).toFixed(0)}% |`);
}
const total = Object.values(actionCount).reduce((a, b) => a + b, 0);
console.log('\n## Policy mix\n');
for (const [k, v] of Object.entries(actionCount).sort((a, b) => b[1] - a[1])) console.log(`- ${k}: ${((v / total) * 100).toFixed(1)}%`);
console.log('\n## U.S. profile-driven moves\n');
for (const [k, v] of Object.entries(usMoves).sort()) console.log(`- ${k}: ${((v / GAMES) * 100).toFixed(0)}% of games`);
