// Computer-run countries: "virtual leaders" that deliberate by Monte Carlo simulation.
//
// 1. If the leader's profile is ready AND has a response map below, its move on a
//    linked event is drawn from the profile's own odds (shared/engine.js), with the
//    profile's world-state meters derived from the live simulation.
// 2. Remaining slots are planned by simulation. The leader shortlists candidate
//    plans, plays each one forward through several simulated futures (other
//    countries' moves sampled from their likely options, enforcement quality varied,
//    two rounds ahead so slow policies like new plants count; rivals it hits in round
//    one answer tit-for-tat in round two, more likely the less they trust it: the
//    repeated-game logic that makes escalation costly), scores every future
//    with its persona's utility, and picks a plan with softmax odds.
//    Personas: a ready profile supplies `persona` below; shells use the generic
//    national-interest persona (equal weights plus light AI_BIAS tendencies).

import { adjustedOdds, drawOutcome, isPlayable } from '../engine.js';
import { getLeader } from '../leaders/index.js';
import { AI_BIAS, CHAIN_IDS, COUNTRY_IDS, getCountry, NODES } from './data.js';
import { ACTIONS_PER_ROUND, normalizeAction, describeAction } from './actions.js';
import { METRICS } from './sim.js';
import { strongestLever } from './strategy.js';

const clamp = (v) => Math.max(0, Math.min(100, v));

/**
 * Profile response maps: scenario id -> one list of policies per option (A–D).
 * Targets are country ids; 'LOW' means the partner this country trusts least.
 */
export const PROFILE_RESPONSES = {
  trump: {
    meters(w) {
      const m = w.allMetrics();
      const avgSec = COUNTRY_IDS.reduce((s, c) => s + m[c].security, 0) / COUNTRY_IDS.length;
      const allies = ['EU', 'CA', 'MX', 'JP', 'IN'];
      return {
        market: clamp(100 - avgSec),
        inflation: clamp(45 + 80 * w.importTariff('US') + 0.4 * (100 - m.US.security)),
        capital: clamp(m.US.prosperity * 0.62),
        truce: w.s.trust.US.CN,
        ally: clamp(100 - allies.reduce((s, c) => s + w.s.trust.US[c], 0) / allies.length),
      };
    },
    scenarios: {
      'forced-labor-tariffs': [
        [{ type: 'tariff', target: 'CN' }, { type: 'tariff', target: 'EU' }],
        [{ type: 'tariff', target: 'CN' }],
        [],
        [{ type: 'liftTariffs', target: 'EU' }, { type: 'diplomacy', target: 'CA' }],
      ],
      'bond-market-revolt': [
        [{ type: 'liftTariffs', target: 'CN' }],
        [{ type: 'tariff', target: 'CN' }, { type: 'exportControl', chain: 'chip', target: 'CN' }],
        [],
        [{ type: 'liftTariffs', target: 'MX' }],
      ],
      'blackwell-for-beijing': [
        [{ type: 'liftControls' }],
        [{ type: 'diplomacy', target: 'CN' }],
        [{ type: 'exportControl', chain: 'chip', target: 'CN' }],
        [],
      ],
      'hot-cpi': [
        [],
        [{ type: 'liftTariffs', target: 'MX' }, { type: 'liftTariffs', target: 'CA' }],
        [{ type: 'stockpile', chain: 'battery' }],
        [],
      ],
      'rare-earths-cut-off': [
        [{ type: 'tariff', target: 'CN' }, { type: 'exportControl', chain: 'chip', target: 'CN' }],
        [{ type: 'invest', chain: 'magnet', stage: 1 }, { type: 'invest', chain: 'magnet', stage: 2 }],
        [{ type: 'diplomacy', target: 'CN' }],
        [{ type: 'joinClub' }, { type: 'invest', chain: 'magnet', stage: 0 }],
      ],
      'strategic-company': [
        [{ type: 'invest', chain: 'magnet', stage: 2 }],
        [{ type: 'diplomacy', target: 'JP' }],
        [{ type: 'invest', chain: 'magnet', stage: 2 }],
        [],
      ],
      'brussels-fine': [
        [{ type: 'tariff', target: 'EU' }],
        [{ type: 'tariff', target: 'EU' }],
        [],
        [],
      ],
      'oil-120': [
        [{ type: 'diplomacy', target: 'IN' }],
        [{ type: 'stockpile', chain: 'battery' }],
        [],
        [],
      ],
    },
  },
};

/** Behavior mix used for U.S.-style generic moves when no scenario is linked. */
const PATTERN_BIAS = { trump: { tariff: 1.2, invest: 0.6, diplomacy: -0.3 } };

/**
 * Persona utilities. `weights` value each score's change; `affinity` adds points
 * (in score units) for policies the persona favors or resists; `temperature` sets
 * how decisively it picks the best-simulated plan (lower = more decisive).
 */
PROFILE_RESPONSES.trump.persona = {
  label: 'Donald J. Trump profile',
  // Scoreboard and market-brake patterns: prices, output and supply come first.
  weights: { prosperity: 1.6, security: 1.4, transparency: 0.4, ethics: 0.3 },
  // Leverage-first (26.7% of profile decisions), shareholder state (10.3%),
  // transactional and rapport deals; disclosure mandates sit outside his patterns.
  affinity: { tariff: 1.4, exportControl: 0.8, invest: 1.0, diplomacy: 0.3, forcedLaborBan: 0.3, dueDiligence: -1.2, liftTariffs: -0.6, joinClub: -0.3 },
  temperature: 1.1,
  // Bond yields are the most reliable brake: under market stress, escalation loses appeal.
  adjust(meters, affinity) {
    if (meters.market <= 60) return affinity;
    return { ...affinity, tariff: affinity.tariff - 1.6, exportControl: affinity.exportControl - 1, liftTariffs: 0.8 };
  },
};

/** Shell leaders: equal weights, plus the country's light tendencies from AI_BIAS. */
function genericPersona(c) {
  const affinity = {};
  for (const [k, v] of Object.entries(AI_BIAS[c] ?? {})) {
    if (k === 'club') affinity.joinClub = v;
    else if (k === 'retaliate') affinity.tariff = (affinity.tariff ?? 0) + v / 2;
    else affinity[k] = (affinity[k] ?? 0) + v;
  }
  return {
    label: 'Generic national-interest strategy (leader profile pending)',
    weights: { prosperity: 1, security: 1, transparency: 1, ethics: 1 },
    affinity,
    temperature: 1.3,
  };
}

/** Simulated futures per candidate plan. Tests lower it to stay fast. */
export const AI_CONFIG = { sims: 6 };
const PLANS = 6;

/**
 * Choose policies for a computer-run country.
 * @returns {{ actions: object[], profileMove: object|null }}
 */
export function chooseAI(w, c, event, rng = Math.random, opts = {}) {
  const leader = getLeader(getCountry(c).leaderId);
  const actions = [];
  let profileMove = null;

  const resp = leader && isPlayable(leader) ? PROFILE_RESPONSES[leader.id] : null;
  // An event links to a leader's scenario through a field named after the leader id
  // (e.g. `trump: 'rare-earths-cut-off'`).
  const linked = resp && event ? event[leader.id] : null;
  if (linked) {
    const scenario = leader.scenarios.find((s) => s.id === linked);
    const map = resp.scenarios[linked];
    if (scenario && map) {
      const meters = resp.meters(w);
      const odds = adjustedOdds(scenario, meters);
      const pick = drawOutcome(odds, rng);
      const opt = scenario.options[pick];
      profileMove = {
        country: c, leader: leader.name, scenario: scenario.title, choice: pick, text: opt.text,
        pattern: opt.pattern, odds, options: scenario.options.map((o) => ({ text: o.text, pattern: o.pattern })),
      };
      for (const raw of map[pick]) {
        if (actions.length >= ACTIONS_PER_ROUND) break;
        try {
          const a = normalizeAction(c, raw);
          if (!actions.some((x) => JSON.stringify(x) === JSON.stringify(a))) actions.push(a);
        } catch {
          /* skip invalid */
        }
      }
    }
  }

  const bias = biasFor(c, leader);
  const cands = genericCandidates(w, c, event, bias);
  const sims = opts.sims ?? AI_CONFIG.sims;
  let deliberation = null;
  if (actions.length < ACTIONS_PER_ROUND && sims > 0) {
    const persona = (resp?.persona) ?? genericPersona(c);
    const meters = resp?.meters ? resp.meters(w) : null;
    deliberation = deliberate(w, c, event, rng, { persona, meters, fixed: actions, cands, sims, pool: opts.pool });
    deliberation.leader = leader?.name ?? getCountry(c).name;
    deliberation.persona = resp?.persona ? 'profile' : 'generic';
    actions.splice(0, actions.length, ...deliberation.plan);
    delete deliberation.plan;
  }
  while (actions.length < ACTIONS_PER_ROUND && cands.length) {
    const pick = weightedPick(cands, rng);
    const [cand] = cands.splice(pick, 1);
    if (clash(actions, cand.action)) continue;
    actions.push(cand.action);
  }
  return { actions, profileMove, deliberation };
}

function biasFor(c, leader) {
  return { ...(AI_BIAS[c] || {}), ...(leader && PATTERN_BIAS[leader.id] && isPlayable(leader) ? PATTERN_BIAS[leader.id] : {}) };
}

const key = (a) => JSON.stringify(a);
const clash = (list, a) => list.some((x) => key(x) === key(a) || (x.type === a.type && x.type !== 'invest'));

/** How likely country d is to hit back at c next round (tit-for-tat, softened by trust). */
export function retaliationOdds(w, d, c) {
  const lean = (AI_BIAS[d]?.retaliate ?? 0) / 4;
  return Math.max(0.1, Math.min(0.95, 0.35 + (60 - w.s.trust[d][c]) / 80 + lean));
}

/** Likely options for every country, computed once per round and reused by every rollout. */
export function candidatePool(w, event) {
  return Object.fromEntries(COUNTRY_IDS.map((c) => [c, genericCandidates(w, c, event, biasFor(c, getLeader(getCountry(c).leaderId)))]));
}

function samplePlan(cands, rng) {
  const pool = [...cands];
  const out = [];
  while (out.length < ACTIONS_PER_ROUND && pool.length) {
    const [cand] = pool.splice(weightedPick(pool, rng), 1);
    if (!clash(out, cand.action)) out.push(cand.action);
  }
  return out;
}

/** Monte Carlo deliberation for one computer-run leader. */
function deliberate(w, c, event, rng, { persona, meters, fixed, cands, sims, pool }) {
  pool ??= candidatePool(w, event);
  const affinity = persona.adjust && meters ? persona.adjust(meters, persona.affinity) : persona.affinity;
  const singles = [];
  const appeal = (x) => x.w + (affinity[x.action.type] ?? 0);
  for (const cand of [...cands].sort((a, b) => appeal(b) - appeal(a))) {
    if (singles.length >= 5) break;
    if (!clash([...fixed, ...singles.map((x) => x.action)], cand.action)) singles.push(cand);
  }
  let plans = [];
  if (fixed.length) plans = singles.map((x) => ({ actions: [...fixed, x.action], w: x.w }));
  else {
    for (let i = 0; i < singles.length; i++) {
      for (let j = i + 1; j < singles.length; j++) {
        if (!clash([singles[i].action], singles[j].action)) plans.push({ actions: [singles[i].action, singles[j].action], w: singles[i].w + singles[j].w });
      }
    }
  }
  plans = plans.sort((a, b) => b.w - a.w).slice(0, PLANS);
  if (!plans.length) return { plan: fixed, options: [], choice: -1, sims: 0 };

  const wsum = METRICS.reduce((a, m) => a + persona.weights[m], 0);
  // Common random numbers: every plan, and a "hold course" baseline, faces the same
  // sampled futures, so differences come from the plan rather than from luck.
  const futures = Array.from({ length: sims }, () => {
    const acts = {};
    for (const other of COUNTRY_IDS) if (other !== c) acts[other] = samplePlan(pool[other] ?? [], rng);
    const ret = Object.fromEntries(COUNTRY_IDS.map((d) => [d, rng()]));
    return { acts, ret, op: Math.max(0, Math.min(1, 0.65 + (rng() - 0.5) * 0.5)) };
  });
  const playOut = (own, f) => {
    const sim = w.clone();
    sim.resolveRound({ ...f.acts, [c]: own.map((a) => ({ ...a, op: f.op })) }, event);
    sim.startRound(null);
    const answer = {};
    for (const d of COUNTRY_IDS) {
      if (d === c || !sim.s.hitBy[d].includes(c)) continue;
      if (f.ret[d] < retaliationOdds(sim, d, c)) answer[d] = [strongestLever(sim, d, c).action];
    }
    sim.resolveRound(answer, null);
    return sim.metrics(c);
  };
  const holds = futures.map((f) => playOut([], f));
  const options = plans.map((plan) => {
    const d = Object.fromEntries(METRICS.map((m) => [m, 0]));
    let total = 0;
    futures.forEach((f, k) => {
      const m = playOut(plan.actions, f);
      let u = 0;
      for (const k2 of METRICS) {
        const diff = m[k2] - holds[k][k2];
        d[k2] += diff / sims;
        u += (persona.weights[k2] * diff) / wsum;
      }
      total += u;
    });
    const lean = plan.actions.reduce((a, x) => a + (affinity[x.type] ?? 0), 0);
    return { actions: plan.actions, text: plan.actions.map(describeAction), eu: total / sims + lean, d };
  });
  const tau = persona.temperature;
  const top = Math.max(...options.map((o) => o.eu));
  const ex = options.map((o) => Math.exp((o.eu - top) / tau));
  const z = ex.reduce((a, b) => a + b, 0);
  let r = rng() * z;
  let choice = options.length - 1;
  for (let i = 0; i < ex.length; i++) {
    r -= ex[i];
    if (r <= 0) {
      choice = i;
      break;
    }
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    plan: options[choice].actions,
    choice,
    sims: (options.length + 1) * sims,
    personaLabel: persona.label,
    options: options.map((o, i) => ({ text: o.text, eu: r1(o.eu), p: Math.round((ex[i] / z) * 1000) / 1000, d: Object.fromEntries(METRICS.map((m) => [m, r1(o.d[m])])) })),
  };
}

function weightedPick(cands, rng) {
  const ws = cands.map((x) => Math.max(0.05, x.w) ** 2);
  let r = rng() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ws.length; i++) {
    r -= ws[i];
    if (r <= 0) return i;
  }
  return ws.length - 1;
}

function genericCandidates(w, c, event, bias) {
  const m = w.metrics(c);
  const s = w.s;
  const out = [];
  const trustOf = (d) => s.trust[c][d];
  const others = COUNTRY_IDS.filter((d) => d !== c);
  const lowest = [...others].sort((a, b) => trustOf(a) - trustOf(b))[0];
  const add = (action, weight, biasKey = action.type) => {
    let wgt = weight + (bias[biasKey] ?? 0);
    const h = event?.hints?.[action.type];
    if (typeof h === 'number') wgt += h;
    else if (h && (!h.onlyCN || c === 'CN')) wgt += h[action.chain] ?? 0;
    out.push({ action, w: wgt });
  };

  const pics = Object.fromEntries(CHAIN_IDS.map((k) => [k, w.chainPicture(c, k)]));
  const byRisk = [...CHAIN_IDS].sort((a, b) => avgRisk(pics[b]) - avgRisk(pics[a]));
  const bySec = [...CHAIN_IDS].sort((a, b) => pics[a].security - pics[b].security);
  const byOpacity = [...CHAIN_IDS].sort((a, b) => avgT(pics[a]) - avgT(pics[b]));

  // Ethics
  for (const k of byRisk.slice(0, 2)) {
    if (!s.bans[c].includes(k) && !s.bans[c].includes('all')) add({ type: 'forcedLaborBan', chain: k }, 0.6 + (62 - m.ethics) / 10);
  }
  // Transparency
  if (!s.laws[c]) add({ type: 'dueDiligence' }, 0.6 + (55 - m.transparency) / 10);
  const opaque = byOpacity.find((k) => w.depthFor(c, k) < 2);
  if (opaque) add({ type: 'audit', chain: opaque }, 0.4 + (55 - m.transparency) / 12);
  // Security
  for (const k of bySec.slice(0, 2)) {
    const sec = pics[k].security;
    const weakStage = pics[k].stages.reduce((best, x, i, arr) => (x.concentration > arr[best].concentration ? i : best), 0);
    add({ type: 'invest', chain: k, stage: weakStage }, 0.2 + (0.7 - sec) * 4);
    if (!s.stockpile[c][k]) add({ type: 'stockpile', chain: k }, (0.6 - sec) * 4);
  }
  // Retaliation
  for (const d of new Set(s.hitBy[c])) add({ type: 'tariff', target: d }, 1.2 + (50 - trustOf(d)) / 20, 'retaliate');
  // Leverage through export controls where this country dominates a stage
  for (const k of CHAIN_IDS) {
    const dominant = [0, 1, 2].some((st) => NODES.filter((n) => n.chain === k && n.stage === st && n.owner === c).reduce((a, n) => a + n.share, 0) >= 0.5);
    if (dominant && trustOf(lowest) < 45 && !s.controls[c].some((x) => x.chain === k)) {
      add({ type: 'exportControl', chain: k, target: lowest }, 0.2 + (s.hitBy[c].includes(lowest) ? 1 : 0));
    }
  }
  // Alliances
  if (!s.club.includes(c)) add({ type: 'joinClub' }, 0.5 + s.club.length * 0.3, 'club');
  if (trustOf(lowest) < 50) add({ type: 'diplomacy', target: lowest }, 0.5);
  // Undo costly trade barriers when the economy hurts
  const tariffed = Object.entries(s.tariffs[c]).sort((a, b) => b[1] - a[1])[0];
  if (tariffed && m.prosperity < 60) add({ type: 'liftTariffs', target: tariffed[0] }, 0.6 + (60 - m.prosperity) / 6);
  if (s.controls[c].length && m.prosperity < 55) add({ type: 'liftControls' }, 0.5);
  // Plain tariff pressure on the least-trusted partner
  if (trustOf(lowest) < 45 && (s.tariffs[c][lowest] ?? 0) < 50) add({ type: 'tariff', target: lowest }, 0.3);

  return out;
}

const avgRisk = (pic) => pic.stages.reduce((a, x) => a + x.risk, 0) / 3;
const avgT = (pic) => pic.stages.reduce((a, x) => a + x.transparency, 0) / 3;
