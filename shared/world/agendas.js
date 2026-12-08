// Secret national agendas. Each country draws one at the start of a game. Only that
// country's players see it; everyone sees all of them at the end. Meeting it adds a
// bonus to the leader's rating.

import { getChain } from './data.js';

const chainSec = (chain, x) => ({
  id: `sec-${chain}-${x}`,
  text: `End with ${getChain(chain).name} supply security at ${x} or higher.`,
  check: (w, c) => w.chainSecurity(c, chain) * 100 >= x,
});
const metricAt = (metric, label, x) => ({
  id: `${metric}-${x}`,
  text: `End with ${label} at ${x} or higher.`,
  check: (w, c) => w.metrics(c)[metric] >= x,
});
const prosperAt = (x) => metricAt('prosperity', 'Prosperity', x);
const OPEN_CLEAN = {
  id: 'open-clean',
  text: 'End with no tariffs or export controls of your own in force, and Ethics at 68 or higher.',
  check: (w, c) => !Object.keys(w.s.tariffs[c]).length && !w.s.controls[c].length && w.metrics(c).ethics >= 68,
};
const LEVER = {
  id: 'leverage',
  text: 'Keep at least one export control in force at the end, with Prosperity at 50 or higher.',
  check: (w, c) => w.s.controls[c].length > 0 && w.metrics(c).prosperity >= 50,
};
const top = (metric, label) => ({
  id: `top-${metric}`,
  text: `Finish with the highest ${label} of any country.`,
  check: (w, c) => {
    const m = w.allMetrics();
    return Object.keys(m).every((d) => m[c][metric] >= m[d][metric]);
  },
});
const partner = (d, name, x) => ({
  id: `trust-${d}`,
  text: `End with trust of ${x} or higher with ${name}.`,
  check: (w, c) => (w.s.trust[c][d] ?? 0) >= x,
});

// Thresholds sit near each country's typical result in all-computer games
// (npm run sim:world), so meeting an agenda takes deliberate play.
export const AGENDA_POOLS = {
  US: [chainSec('chip', 88), prosperAt(61), partner('MX', 'Mexico', 70)],
  CN: [LEVER, prosperAt(51), partner('EU', 'the EU', 60)],
  EU: [metricAt('ethics', 'Ethics', 68), prosperAt(56), top('ethics', 'Ethics')],
  CA: [top('ethics', 'Ethics'), partner('US', 'the U.S.', 70), prosperAt(57)],
  MX: [prosperAt(58), partner('US', 'the U.S.', 70), OPEN_CLEAN],
  IN: [prosperAt(59), top('prosperity', 'Prosperity'), chainSec('battery', 92.5)],
  JP: [prosperAt(57), chainSec('chip', 86), top('ethics', 'Ethics')],
};

export function drawAgendas(rng = Math.random) {
  return Object.fromEntries(Object.entries(AGENDA_POOLS).map(([c, pool]) => [c, pool[Math.floor(rng() * pool.length)].id]));
}

export function getAgenda(c, id) {
  return AGENDA_POOLS[c]?.find((a) => a.id === id) ?? null;
}

/** country -> { id, text, met } */
export function evaluateAgendas(w, agendas) {
  return Object.fromEntries(Object.entries(agendas ?? {}).map(([c, id]) => {
    const a = getAgenda(c, id);
    return [c, a ? { id, text: a.text, met: Boolean(a.check(w, c)) } : null];
  }));
}
