#!/usr/bin/env node
// All-computer games: a balance check for the policy model, the Monte Carlo leaders,
// the Leadership rating, secret agendas and world outcomes.
//   npm run sim:world                                  # 60 games, 8 rounds, full deliberation
//   npm run sim:world -- --games 400 --sims 0          # fast heuristic leaders
//   npm run sim:world -- --games 100 --rounds 10 --seed 7

import { judgeRound } from '../shared/world/judge.js';
import { normalizeAction } from '../shared/world/actions.js';
import { mainRival } from '../shared/world/strategy.js';
import { World, METRICS } from '../shared/world/sim.js';
import { EVENTS } from '../shared/world/events.js';
import { chooseAI, candidatePool, AI_CONFIG } from '../shared/world/ai.js';
import { COUNTRY_IDS } from '../shared/world/data.js';
import { opKind, AI_OP } from '../shared/world/ops.js';
import { drawAgendas, evaluateAgendas } from '../shared/world/agendas.js';
import { leadershipRatings, worldOutcome } from '../shared/world/scoring.js';
import { mulberry32 } from '../shared/engine.js';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const GAMES = Number(args.games) || 60;
// --players even: every seat plays the same way (a random card from its hand), standing in for
// evenly matched human players. Win rates should come out equal: the scoring favours no country.
const EVEN = args.players === 'even';
const ROUNDS = Math.min(EVENTS.length, Number(args.rounds) || 8);
if (args.sims != null) AI_CONFIG.sims = Number(args.sims);
const rng = args.seed ? mulberry32(Number(args.seed)) : Math.random;

const zero = () => ({ start: 0, end: 0, short: 0, best: 0, total: 0, agenda: 0, wins: 0, ...Object.fromEntries(METRICS.map((m) => [m, 0])) });
const sum = Object.fromEntries(COUNTRY_IDS.map((c) => [c, zero()]));
const actionCount = {};
const usMoves = {};
const outcomes = {};
const agendaRate = {};
const t0 = Date.now();

function evenPick(w, c, event) {
  const opt = event.dilemma.options[Math.floor(rng() * event.dilemma.options.length)];
  const out = [];
  for (const raw of opt.actions) {
    try {
      out.push(normalizeAction(c, raw.target === '$rival' ? { ...raw, target: mainRival(w, c) } : raw));
    } catch {
      /* not open to this country */
    }
  }
  return out;
}

for (let g = 0; g < GAMES; g++) {
  const w = new World();
  w.s.fit = true; // as in the real game (shared/game.js)
  const agendas = drawAgendas(rng);
  const start = w.allMetrics();
  for (let r = 0; r < ROUNDS; r++) {
    const event = EVENTS[r];
    w.s.roundsLeft = ROUNDS - r - 1;
    w.startRound(event);
    const pool = candidatePool(w, event);
    const actions = {};
    for (const c of COUNTRY_IDS) {
      const { actions: list, profileMove } = EVEN ? { actions: evenPick(w, c, event), profileMove: null } : chooseAI(w, c, event, rng, { pool });
      actions[c] = list.map((a) => (opKind(a.type) ? { ...a, op: AI_OP } : a));
      for (const a of list) actionCount[a.type] = (actionCount[a.type] || 0) + 1;
      if (profileMove) usMoves[`${profileMove.scenario}: ${profileMove.pattern}`] = (usMoves[`${profileMove.scenario}: ${profileMove.pattern}`] || 0) + 1;
    }
    judgeRound(w, actions, event);
  }
  const end = w.allMetrics();
  const ag = evaluateAgendas(w, agendas);
  for (const [c, a] of Object.entries(ag)) {
    agendaRate[`${c} ${a.id}`] ??= [0, 0];
    agendaRate[`${c} ${a.id}`][0] += a.met ? 1 : 0;
    agendaRate[`${c} ${a.id}`][1] += 1;
  }
  const ratings = leadershipRatings(w.s, Object.fromEntries(Object.entries(ag).map(([c, a]) => [c, a.met])));
  const top = ratings.filter((x) => x.place === 1);
  for (const x of top) sum[x.country].wins += 1 / top.length;
  for (const rt of ratings) {
    const s = sum[rt.country];
    s.start += start[rt.country].score;
    s.end += end[rt.country].score;
    for (const m of METRICS) s[m] += end[rt.country][m];
    s.short += rt.short;
    s.best += rt.bestCalls;
    s.total += rt.total;
    s.agenda += rt.agendaMet ? 1 : 0;
  }
  const o = worldOutcome(w.s);
  outcomes[o.title] = (outcomes[o.title] || 0) + 1;
}

const f = (x) => (x / GAMES).toFixed(1);
console.log(`# ${GAMES} ${EVEN ? 'evenly matched (every seat plays the same way)' : 'all-computer'} games, ${ROUNDS} rounds, ${AI_CONFIG.sims} simulated futures per plan (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
console.log('| Country | Score change (not scored) | Best calls | Agenda met | Judgment rating | Wins |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: |');
for (const c of COUNTRY_IDS) {
  const s = sum[c];
  console.log(`| ${c} | ${((s.end - s.start) / GAMES).toFixed(1)} | ${f(s.best)} of ${ROUNDS} | ${((s.agenda / GAMES) * 100).toFixed(0)}% | ${f(s.total)} | ${((s.wins / GAMES) * 100).toFixed(0)}% |`);
}
console.log('\n## End state\n');
console.log('| Country | Prosperity | Security | Transparency | Ethics |');
console.log('| --- | ---: | ---: | ---: | ---: |');
for (const c of COUNTRY_IDS) console.log(`| ${c} | ${f(sum[c].prosperity)} | ${f(sum[c].security)} | ${f(sum[c].transparency)} | ${f(sum[c].ethics)} |`);
console.log('\n## World outcomes\n');
for (const [k, v] of Object.entries(outcomes).sort((a, b) => b[1] - a[1])) console.log(`- ${k}: ${((v / GAMES) * 100).toFixed(0)}%`);
console.log('\n## Secret agendas (met / drawn)\n');
for (const [k, [m, n]] of Object.entries(agendaRate).sort()) console.log(`- ${k}: ${((m / n) * 100).toFixed(0)}% (${n})`);
const total = Object.values(actionCount).reduce((a, b) => a + b, 0);
console.log('\n## Policy mix\n');
for (const [k, v] of Object.entries(actionCount).sort((a, b) => b[1] - a[1])) console.log(`- ${k}: ${((v / total) * 100).toFixed(1)}%`);
console.log('\n## U.S. profile-driven moves\n');
for (const [k, v] of Object.entries(usMoves).sort()) console.log(`- ${k}: ${((v / GAMES) * 100).toFixed(0)}% of games`);
