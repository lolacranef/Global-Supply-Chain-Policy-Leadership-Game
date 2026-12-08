// Leadership rating: how well each leader chose, plus how effectively they governed.
//
//   Judgment    (full)  Each round, the move you made against the other moves in your hand, given
//                       what everyone else actually did: best card about +5, worst about -5. It is
//                       the same yardstick for every seat, so a crisis that happens to hit your region
//                       or a weak starting position can't bury a leader who played well.
//   Outcomes    (60%)   The composite below, which measures what actually happened to the country:
//   Short term  (40%)  Crisis management: the average change in Prosperity and Supply
//                      security across every round, so early pain counts even if it heals.
//   Long term   (40%)  Strategic position at the end: progress in Transparency, Ethics,
//                      supply-chain Resilience (diversification) and Prosperity, each as the
//                      share of the room to improve that was achieved (or of the level lost).
//   Efficiency  (20%)  Overall improvement per unit of policy cost: results, not spending.
//   Agenda      (+6)   Bonus for meeting the country's secret national agenda.
//
// Countries start in different places, so every component is measured as change.

import { COUNTRY_IDS } from './data.js';

export const WEIGHTS = { short: 0.4, long: 0.4, efficiency: 0.2 };
/** Share of the outcomes composite in the rating; judgment counts in full. */
export const OUTCOME_SHARE = 0.6;

/**
 * Judgment points for one round: where the move landed between the worst and best options in the hand
 * (all scored against what everyone else actually did), centred on the middle option.
 */
export function judgmentPoints(actual, optionScores) {
  if (!optionScores.length) return 0;
  const lo = Math.min(...optionScores);
  const hi = Math.max(...optionScores);
  // Centred on the middle option, so an average pick scores about zero.
  const sorted = [...optionScores].sort((a, b) => a - b);
  const mid = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  return Math.round(Math.max(-6, Math.min(6, (10 * (actual - mid)) / Math.max(3, hi - lo))) * 10) / 10;
}
export const AGENDA_BONUS = 6;
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * @param {{ history: {metrics: object}[], spent: object }} s  world state
 * @param {Record<string, boolean>} agendaMet
 */
export function leadershipRatings(s, agendaMet = {}) {
  const hist = s.history;
  const start = hist[0].metrics;
  const end = hist[hist.length - 1].metrics;
  const rounds = hist.slice(1);
  return COUNTRY_IDS.map((c) => {
    const s0 = start[c];
    const short = rounds.length
      ? rounds.reduce((a, x) => a + ((x.metrics[c].prosperity - s0.prosperity) + (x.metrics[c].security - s0.security)) / 2, 0) / rounds.length
      : 0;
    const e = end[c];
    // Share of the available headroom gained (or of the existing level lost), so a
    // country that starts near the top isn't penalized for having less room to grow.
    const progress = (a, b) => (b >= a ? (b - a) / Math.max(10, 100 - a) : (b - a) / Math.max(10, a));
    const long = 50 * (progress(s0.transparency, e.transparency) + progress(s0.ethics, e.ethics)
      + progress(s0.resilience ?? 0, e.resilience ?? 0) + progress(s0.prosperity, e.prosperity)) / 4;
    const gain = e.score - s0.score;
    const spent = s.spent?.[c] ?? 0;
    const efficiency = gain / (1 + spent / 12);
    const agenda = agendaMet[c] ? AGENDA_BONUS : 0;
    const judgment = rounds.reduce((a, x) => a + (x.judgment?.[c] ?? 0), 0);
    const outcomes = WEIGHTS.short * short + WEIGHTS.long * long + WEIGHTS.efficiency * efficiency;
    const total = judgment + OUTCOME_SHARE * outcomes + agenda;
    return { country: c, judgment: r1(judgment), short: r1(short), long: r1(long), efficiency: r1(efficiency), outcomes: r1(outcomes), spent, agenda, total: r1(total), gain: r1(gain) };
  }).sort((a, b) => b.total - a.total);
}

/** The state of the world at the end of the game, as one of six outcomes. */
export function worldOutcome(s) {
  const end = s.history[s.history.length - 1].metrics;
  const avg = (k) => COUNTRY_IDS.reduce((a, c) => a + end[c][k], 0) / COUNTRY_IDS.length;
  const barriers = COUNTRY_IDS.reduce((a, c) => a + Object.keys(s.tariffs[c]).length + s.controls[c].length, 0);
  const T = avg('transparency');
  const E = avg('ethics');
  const S = avg('security');
  const P = avg('prosperity');
  const stats = { transparency: r1(T), ethics: r1(E), security: r1(S), prosperity: r1(P), barriers };
  const pick = (id, title, text) => ({ id, title, text, stats });
  if (E >= 68 && T >= 75 && barriers <= 4) {
    return pick('traceable', 'Traceable Trade', 'Supply chains are mapped from mine to market and goods still move freely. Forced labor has few places left to hide, and openness survived the crises.');
  }
  if (barriers >= 9) {
    return S >= 70
      ? pick('fortress', 'Fortress Blocs', 'Supply is secure, but behind walls. Tariffs and export controls split the world into rival blocs, and everyone pays more for the same goods.')
      : pick('spiral', 'Trade-War Spiral', 'Retaliation fed retaliation. Barriers multiplied faster than new supply came online, leaving countries both poorer and less secure.');
  }
  if (E >= 66 && P < 58) {
    return pick('costly', 'Clean but Costly', 'Ethical standards rose across the board, but the bill landed on prosperity. The next test is whether voters keep paying for it.');
  }
  if (T < 58 || E < 56) {
    return pick('opaque', 'Race to the Bottom', 'Opaque supply chains and weak enforcement let the cheapest supplier win, whatever the human cost. The risks are still there, only hidden.');
  }
  if (S < 58) {
    return pick('shortage', 'Shortage Decade', 'Concentrated supply chains kept breaking. Factories idled waiting for parts, and resilience became the political issue of the decade.');
  }
  return pick('managed', 'Managed Interdependence', 'No clean break and no collapse. Countries traded, hedged and mapped their suppliers, and the system bent without breaking.');
}
