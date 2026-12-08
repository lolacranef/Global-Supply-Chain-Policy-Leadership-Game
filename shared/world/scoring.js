// Leadership rating: how well each leader chose. Nothing else scores.
//
//   Each round every seat's move is replayed against the other moves in its hand (the three
//   response cards, plus the territory move if it made one), given what everyone else actually did
//   (shared/world/judge.js), and ranked: the best move in the hand earns +3, the worst -3, the
//   rest evenly between. Only the rank counts, never the size of the swing, so every seat plays
//   for the same points: a crisis in your region, a weak starting hand or a volatile economy can't
//   cost (or win) you the game. Real-world events decide which card is best; they never score.
//   Seats level on points share the place (best calls only order the list), so no tie-break
//   favours one seat.

import { COUNTRY_IDS } from './data.js';


/**
 * Judgment points for one round: the move's rank in the hand (all options scored against what
 * everyone else actually did). Best +3, worst -3, evenly spaced between; tied options share points.
 */
export function judgmentPoints(actual, optionScores) {
  const n = optionScores.length;
  if (n < 2) return 0;
  const better = optionScores.filter((x) => x > actual + 0.05).length;
  const worse = optionScores.filter((x) => x < actual - 0.05).length;
  // A home-made plan isn't one of the options, so it can beat (or trail) all of them: cap at ±3.
  return Math.round(Math.max(-3, Math.min(3, (3 * (worse - better)) / (n - 1))) * 10) / 10;
}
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
    // The rating: judgment only. Every point comes from a choice the leader made.
    const judgment = rounds.reduce((a, x) => a + (x.judgment?.[c] ?? 0), 0);
    const bestCalls = rounds.filter((x) => x.best?.[c]).length;
    // Country outcomes, shown for context only: they depend on events and starting positions
    // a leader can't control, so they never decide the winner.
    const s0 = start[c];
    const e = end[c];
    const short = rounds.length
      ? rounds.reduce((a, x) => a + ((x.metrics[c].prosperity - s0.prosperity) + (x.metrics[c].security - s0.security)) / 2, 0) / rounds.length
      : 0;
    const gain = e.score - s0.score;
    return { country: c, judgment: r1(judgment), bestCalls, rounds: rounds.length, total: r1(judgment), short: r1(short), gain: r1(gain), spent: s.spent?.[c] ?? 0, agendaMet: Boolean(agendaMet[c]) };
  })
    .sort((a, b) => b.total - a.total || b.bestCalls - a.bestCalls)
    .map((x, i, all) => ({ ...x, place: 1 + all.findIndex((y) => y.total === x.total) }));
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
