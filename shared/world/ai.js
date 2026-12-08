// Computer-run countries: "virtual leaders" that play by the same rules as people.
//
// 1. If the leader's profile is ready AND has a response map below, its move on a
//    linked event is drawn from the profile's own odds (shared/engine.js), with the
//    profile's world-state meters derived from the live simulation.
// 2. Otherwise it picks one of the crisis's three response cards, the same ones a player
//    sees. It reads the same visible clues (shared/world/fit.js: disruptions, stockpiles,
//    trust, the club, the treasury, the rounds left), weighs them by its persona, and
//    misjudges a little, like a person. It cannot run the simulation, see the cards'
//    hidden weights, or know what anyone else will play.
//    Personas: a ready profile supplies `persona` below; shells use the generic
//    national-interest persona (equal weights plus light AI_BIAS tendencies).
// 3. Its operations (customs checks, ownership traces) score unevenly, averaging about
//    what a person manages (aiOpScore).

import { adjustedOdds, drawOutcome, isPlayable } from '../engine.js';
import { getLeader } from '../leaders/index.js';
import { AI_BIAS, CHAIN_IDS, COUNTRY_IDS, getCountry, NODES } from './data.js';
import { ACTIONS_PER_ROUND, normalizeAction, describeAction } from './actions.js';
import { METRICS } from './sim.js';
import { mainRival } from './strategy.js';
import { policyFit, situation } from './fit.js';
import { getTerritory, territoryCard, TERRITORY_SCALE } from './territory.js';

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
  affinity: { tariff: 1.4, exportControl: 0.8, invest: 1.0, diplomacy: 0.3, forcedLaborBan: 0.3, dueDiligence: -1.2, liftTariffs: -0.6, joinClub: -0.3, territory: 0.6 },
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

/** Kept for compatibility with older callers; leaders no longer simulate the hidden world. */
export const AI_CONFIG = { sims: 0 };

/**
 * How sharply a virtual leader reads the situation. `noise` is the spread of its misjudgment
 * of each option (in score points), set so computer-run leaders read the clues about as well as
 * an attentive human player: better than chance, far from perfect.
 */
export const JUDGMENT = {
  noise: 0.9, temperature: 0.8,
  // What a response card is typically worth per round over the rest of the game (measured by
  // tools/balance-cards.js), so cards and territories are weighed on the same scale.
  cardBase: 2.8,
  // The same for a territory read: an experienced player's sense of what territories are usually
  // worth, not knowledge of this particular situation. Set so virtual leaders take territories
  // about as often as doing so is actually the best move (~12–18% of turns).
  territoryBase: 3.2,
  // The card hides what an ally's objection costs; leaders guess (per ally, per round, before scaling).
  objectionGuess: { prosperity: 4, security: 2 },
};

const LEVEL_P = { low: 0.12, medium: 0.22, high: 0.35 };

/**
 * A leader's read of a territory card: its average worth per round over the rest of the game,
 * in score points, from what the card shows (bonus, cost of taking it, risk levels, the ally
 * warning). The ally objection's real cost is hidden, so it is a guess.
 */
function readTerritory(card, mode, sit, weights, wsum) {
  const m = card.modes.find((x) => x.mode === mode);
  const k = TERRITORY_SCALE.value;
  const per = { prosperity: 0, security: 0, ethics: 0, transparency: 0 };
  for (const [key, v] of Object.entries(m.gain)) per[key] += v;
  per.prosperity -= JUDGMENT.objectionGuess.prosperity * k * card.objectors.length;
  per.security -= JUDGMENT.objectionGuess.security * k * card.objectors.length;
  let survive = 1;
  for (const r of card.risks) {
    const p = LEVEL_P[r.level[mode]];
    per.security -= p * 4 * k * 0.5;
    if (r.canLose) survive *= 1 - p * 0.3;
  }
  const n = sit.roundsLeft + 1;
  let held = 0;
  for (let i = 0; i < n; i++) held += survive ** i;
  const weigh = (d) => METRICS.reduce((a, key) => a + (weights[key] * (d[key] ?? 0)) / wsum, 0);
  // Score is the mean of four metrics; weights already average them, so weigh() is in score points.
  return { value: (weigh(per) * held) / n + (weigh(m.take) * 2.5) / n, d: per };
}

/**
 * Choose policies for a computer-run country.
 * Fair play: a virtual leader sees what a human sees (the crisis card, its own weak spots,
 * stockpiles, trust, the club, the rounds left) and picks one of the same response cards.
 * It does not run the simulation, does not know the cards' hidden weights, and does not
 * know what anyone else will play.
 * @returns {{ actions: object[], profileMove: object|null, deliberation: object|null }}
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

  let deliberation = null;
  if (actions.length < ACTIONS_PER_ROUND && event?.dilemma) {
    const persona = resp?.persona ?? genericPersona(c);
    const meters = resp?.meters ? resp.meters(w) : null;
    deliberation = judge(w, c, event, rng, { persona, meters, fixed: actions });
    if (deliberation) {
      deliberation.leader = leader?.name ?? getCountry(c).name;
      deliberation.persona = resp?.persona ? 'profile' : 'generic';
      actions.splice(0, actions.length, ...deliberation.plan);
      delete deliberation.plan;
    }
  }
  // A territory move is the whole turn; otherwise top up to a full plan.
  if (actions.length < ACTIONS_PER_ROUND && !actions.some((a) => a.type === 'territory')) {
    const cands = opts.pool?.[c] ? [...opts.pool[c]] : genericCandidates(w, c, event, biasFor(c, leader));
    while (actions.length < ACTIONS_PER_ROUND && cands.length) {
      const pick = weightedPick(cands, rng);
      const [cand] = cands.splice(pick, 1);
      if (clash(actions, cand.action)) continue;
      actions.push(cand.action);
    }
  }
  return { actions, profileMove, deliberation };
}

const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/** Read the visible clues, weigh each response card, and pick one (softmax over a noisy read). */
function judge(w, c, event, rng, { persona, meters, fixed }) {
  const sit = situation(w, c, event);
  const rival = mainRival(w, c);
  const affinity = persona.adjust && meters ? persona.adjust(meters, persona.affinity) : persona.affinity;
  const wsum = METRICS.reduce((a, m) => a + persona.weights[m], 0);
  const options = [];
  for (const o of event.dilemma.options) {
    const plan = [...fixed];
    for (const raw of o.actions) {
      if (plan.length >= ACTIONS_PER_ROUND) break;
      try {
        const a = normalizeAction(c, raw.target === '$rival' ? { ...raw, target: rival } : raw);
        if (!plan.some((x) => key(x) === key(a))) plan.push(a); // a card may hold two of a kind (e.g. two stockpiles)
      } catch {
        /* this response isn't open to this country */
      }
    }
    if (plan.length === fixed.length) continue;
    // The leader expects a competent operation and doesn't know what rivals will play.
    const fits = policyFit(sit, c, plan.map((a) => ({ ...a, op: 0.65 })), {});
    const d = Object.fromEntries(METRICS.map((m) => [m, 0]));
    for (const f of fits) for (const [m, v] of Object.entries(f.d)) d[m] += v;
    const read = METRICS.reduce((a, m) => a + (persona.weights[m] * d[m]) / wsum, 0);
    const lean = plan.reduce((a, x) => a + (affinity[x.type] ?? 0), 0) / 2;
    options.push({ label: o.label, actions: plan, text: plan.map(describeAction), eu: JUDGMENT.cardBase + read + lean + gauss(rng) * JUDGMENT.noise, d });
  }
  // The territory card in play this round, if any.
  const t = event.territory && getTerritory(event.territory);
  if (t && !fixed.length) {
    const card = territoryCard(t, c, w.s.territories ?? {});
    for (const m of card.modes) {
      if (!m.open) continue;
      const { value, d } = readTerritory(card, m.mode, sit, persona.weights, wsum);
      const lean = (affinity.territory ?? 0) + (m.mode === 'seize' ? (affinity.tariff ?? 0) / 2 - 0.5 : 0);
      options.push({ label: `${m.mode === 'seize' ? 'Seize' : 'Deal for'} ${t.name}`, actions: [{ type: 'territory', territory: t.id, mode: m.mode }], text: [describeAction({ type: 'territory', territory: t.id, mode: m.mode })], eu: JUDGMENT.territoryBase + value + lean + gauss(rng) * JUDGMENT.noise, d });
    }
  }
  if (!options.length) return null;
  const top = Math.max(...options.map((o) => o.eu));
  const ex = options.map((o) => Math.exp((o.eu - top) / JUDGMENT.temperature));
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
    sims: 0,
    personaLabel: persona.label,
    options: options.map((o, i) => ({ label: o.label, text: o.text, eu: r1(o.eu), p: Math.round((ex[i] / z) * 1000) / 1000, d: Object.fromEntries(METRICS.map((m) => [m, r1(o.d[m])])) })),
  };
}

/** Operation quality for a computer-run country: varies like a human's, averaging about the same. */
export const aiOpScore = (rng = Math.random) => Math.round((0.35 + 0.55 * rng()) * 100) / 100;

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
