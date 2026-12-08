// Judging a round: the only thing that scores. For every seat, each move in its hand (the response
// cards and the open territory moves) is replayed against what everyone else actually did, and the
// move it really made is placed between the worst and best of them. Real-world events, starting
// positions and regional shocks shape which card is best, but they never score on their own.

import { getTerritory, territoryCard } from './territory.js';
import { normalizeAction } from './actions.js';
import { COUNTRY_IDS } from './data.js';
import { opKind, DEFAULT_OP } from './ops.js';
import { cardIndex } from './fit.js';
import { mainRival } from './strategy.js';
import { judgmentPoints } from './scoring.js';

const r1 = (v) => Math.round(v * 10) / 10;

/**
 * How many rounds a move is judged over: this one plus up to three quiet rounds after it (fewer
 * near the end of the game). Without that, anything that pays later (new plants, alliances that
 * mature) would always rank last, and leaders who favour long-term moves would be marked down.
 */
export const HORIZON = 3;

/**
 * A move's value: the average change in c's overall score over this round and the quiet rounds
 * after it, with everyone else's real moves this round and no further moves from anyone.
 */
function moveValue(world, actions, event, c, own, horizon) {
  const sim = world.clone();
  const base = world.metrics(c).score;
  const r = sim.resolveRound({ ...actions, [c]: own }, event);
  let total = r.after[c].score - base;
  for (let k = 0; k < horizon; k++) {
    sim.startRound(null);
    const q = sim.resolveRound({}, null);
    total += q.after[c].score - base;
  }
  return { r, value: total / (horizon + 1) };
}

/** What each move in c's hand would have been worth, against everyone else's real moves. */
export function handScores(world, actions, event, c) {
  const t = getTerritory(event.territory);
  const played = actions[c] ?? [];
  const rival = mainRival(world, c);
  const opFor = (type) => played.find((a) => a.type === type)?.op ?? DEFAULT_OP;
  const horizon = Math.max(0, Math.min(HORIZON, world.s.roundsLeft ?? HORIZON));
  const options = event.dilemma.options.map((o) => ({ label: o.label, tag: o.tag, raw: o.actions }));
  const card = t ? territoryCard(t, c, world.s.territories) : null;
  for (const m of card?.modes ?? []) {
    if (m.open) options.push({ label: `${m.mode === 'seize' ? 'Seize' : 'Deal for'} ${t.name}`, tag: 'Territory', raw: [{ type: 'territory', territory: t.id, mode: m.mode }], territory: true });
  }
  const cards = options.map((o) => {
    const own = [];
    for (const raw of o.raw) {
      try {
        const a = normalizeAction(c, raw.target === '$rival' ? { ...raw, target: rival } : raw);
        own.push(opKind(a.type) ? { ...a, op: opFor(a.type) } : a);
      } catch {
        /* not open to this country */
      }
    }
    const { r, value } = moveValue(world, actions, event, c, own, horizon);
    const reasons = (r.fit?.[c] ?? []).filter((f) => f.type !== 'card').map((f) => ({ why: f.why, good: f.good }));
    // Territory cards explain the grab and its first round; other cards skip upkeep that happens either way.
    if (o.territory) reasons.push(...(r.territory?.[c] ?? []).filter((x) => x.why.includes(t.name)));
    if (!reasons.length) reasons.push({ why: 'Nothing about the situation helped or hurt this response.', good: true });
    return { label: o.label, tag: o.tag, territory: Boolean(o.territory), score: r1(value), reasons };
  });
  const ti = played[0]?.type === 'territory' ? options.findIndex((o) => o.territory && o.raw[0].mode === played[0].mode && played[0].territory === t?.id) : -1;
  const k = ti >= 0 ? ti : cardIndex(event, played);
  // A home-made plan isn't a card in the hand: value it the same way.
  const mine = k >= 0 ? cards[k].score : r1(moveValue(world, actions, event, c, played, horizon).value);
  return { played: k, cards, horizon, mineValue: mine };
}

/**
 * Resolve a round and judge every seat. Records each seat's judgment points (and whether it made
 * the best call in its hand) on the round's history entry.
 * @returns {{ why: Record<string, object>, report: object }}
 */
export function judgeRound(world, actions, event, seats = COUNTRY_IDS) {
  const why = {};
  if (event?.dilemma) for (const c of seats) why[c] = handScores(world, actions, event, c);
  const report = world.resolveRound(actions, event);
  const judgment = {};
  const best = {};
  for (const [c, x] of Object.entries(why)) {
    x.mine = [...(report.fit?.[c] ?? []).filter((f) => f.type !== 'card').map((f) => ({ why: f.why, good: f.good })), ...(report.territory?.[c] ?? [])];
    x.actual = x.mineValue;
    // Your move is ranked against the response cards (plus the territory move, if you made one).
    // Territory moves you didn't make aren't in the ranking: how good a grab is varies a lot from
    // country to country, and counting untaken grabs would hand some seats free points.
    x.cards.forEach((k, i) => { k.ranked = !k.territory || i === x.played; });
    const scores = x.cards.filter((k) => k.ranked).map((k) => k.score);
    x.judgment = judgmentPoints(x.actual, scores);
    x.best = x.actual >= Math.max(...scores) - 0.05;
    judgment[c] = x.judgment;
    best[c] = x.best;
  }
  const h = world.s.history[world.s.history.length - 1];
  h.judgment = judgment;
  h.best = best;
  return { why, report };
}

