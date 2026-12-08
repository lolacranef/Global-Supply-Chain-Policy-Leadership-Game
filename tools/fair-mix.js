// Calibrates FAIR_MIX in shared/world/ai.js: how often each virtual leader plays in character,
// reads the cards plainly, or plays an unpredictable card, so every seat has the same expected
// judgment per round (and so the same chance to win).
//
//   node tools/fair-mix.js [--games 120]
//
// Random cards average exactly 0 points a round in every seat (ranks are symmetric), so the mix
// can always pull a strong persona down; a weak one is lifted with plain reads.

import { World } from '../shared/world/sim.js';
import { EVENTS } from '../shared/world/events.js';
import { COUNTRY_IDS } from '../shared/world/data.js';
import { chooseAI, candidatePool } from '../shared/world/ai.js';
import { judgeRound } from '../shared/world/judge.js';
import { opKind, AI_OP } from '../shared/world/ops.js';
import { mulberry32 } from '../shared/engine.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const GAMES = arg('games', 120);

function measure(mode, seed) {
  const rng = mulberry32(seed);
  const sum = Object.fromEntries(COUNTRY_IDS.map((c) => [c, 0]));
  let rounds = 0;
  for (let g = 0; g < GAMES; g++) {
    const w = new World();
    w.s.fit = true; // as in the real game (shared/game.js)
    for (const [i, event] of EVENTS.slice(0, 8).entries()) {
      w.s.roundsLeft = 7 - i;
      w.startRound(event);
      const pool = candidatePool(w, event);
      const actions = {};
      for (const c of COUNTRY_IDS) {
        actions[c] = chooseAI(w, c, event, rng, { pool, mode: mode(c) }).actions.map((a) => (opKind(a.type) ? { ...a, op: AI_OP } : a));
      }
      judgeRound(w, actions, event);
      const j = w.s.history.at(-1).judgment;
      for (const c of COUNTRY_IDS) sum[c] += j[c] ?? 0;
      rounds++;
    }
  }
  return Object.fromEntries(COUNTRY_IDS.map((c) => [c, sum[c] / rounds]));
}

const P = process.env.ONLY_N ? {} : measure(() => 'persona', 1);
const N = process.env.ONLY_P ? P : measure(() => 'neutral', 2);
if (process.env.ONLY_N) { console.log(N); process.exit(0); }
const r2 = (x) => Math.round(x * 100) / 100;
console.log('seat  persona  neutral');
for (const c of COUNTRY_IDS) console.log(c.padEnd(5), r2(P[c]).toFixed(2).padStart(7), r2(N[c]).toFixed(2).padStart(8));

// The mix for a target T (expected points a round, the same for every seat): in character as often
// as possible, topped up with plain reads (if the persona trails T) or random cards (if it beats T).
function mixFor(c, T) {
  const [p, n] = [P[c], N[c]];
  if (p >= T) {
    const q = p > 0 ? T / p : 1;
    return { persona: q, neutral: 0, random: 1 - q };
  }
  if (n <= T) return null; // can't reach T
  const q = (n - T) / (n - p);
  return { persona: q, neutral: 1 - q, random: 0 };
}
// Pick the target that gives the least in-character leader the most persona turns.
let best = null;
for (let T = 0; T <= 1.5; T += 0.01) {
  const mixes = COUNTRY_IDS.map((c) => mixFor(c, T));
  if (mixes.some((m) => !m)) continue;
  const worst = Math.min(...mixes.map((m) => m.persona));
  if (!best || worst > best.worst) best = { T, worst, mix: Object.fromEntries(COUNTRY_IDS.map((c, i) => [c, mixes[i]])) };
}
console.log(`target ${r2(best.T)} points a round; every leader in character at least ${Math.round(best.worst * 100)}% of rounds\n`);
const mix = Object.fromEntries(Object.entries(best.mix).map(([c, m]) => [c, { persona: r2(m.persona), neutral: r2(m.neutral), random: r2(m.random) }]));
console.log('export const FAIR_MIX = {');
for (const c of COUNTRY_IDS) console.log(`  ${c}: { persona: ${mix[c].persona}, neutral: ${mix[c].neutral}, random: ${mix[c].random} },`);
console.log('};');
