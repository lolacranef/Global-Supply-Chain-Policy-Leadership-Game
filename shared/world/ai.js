// Computer-run countries.
//
// If the country's leader profile is ready AND has a response map below, its move
// for a linked event is drawn from the profile's own odds (shared/engine.js), with
// the profile's world-state meters derived from the live simulation. Remaining
// policy slots, and every country whose leader is still a shell, use a generic
// strategy: patch the weakest score, retaliate against whoever hit you, follow the
// event, with light national tendencies (AI_BIAS).

import { adjustedOdds, drawOutcome, isPlayable } from '../engine.js';
import { getLeader } from '../leaders/index.js';
import { AI_BIAS, CHAIN_IDS, COUNTRY_IDS, getCountry, NODES } from './data.js';
import { ACTIONS_PER_ROUND, normalizeAction } from './actions.js';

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
 * Choose policies for a computer-run country.
 * @returns {{ actions: object[], profileMove: object|null }}
 */
export function chooseAI(w, c, event, rng = Math.random) {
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

  const bias = { ...(AI_BIAS[c] || {}), ...(leader && PATTERN_BIAS[leader.id] && isPlayable(leader) ? PATTERN_BIAS[leader.id] : {}) };
  const cands = genericCandidates(w, c, event, bias);
  while (actions.length < ACTIONS_PER_ROUND && cands.length) {
    const pick = weightedPick(cands, rng);
    const [cand] = cands.splice(pick, 1);
    const key = JSON.stringify(cand.action);
    if (actions.some((x) => JSON.stringify(x) === key || (x.type === cand.action.type && x.type !== 'invest'))) continue;
    actions.push(cand.action);
  }
  return { actions, profileMove };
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
