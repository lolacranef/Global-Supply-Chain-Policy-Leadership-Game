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

/** What each move in c's hand would have scored this round, against everyone else's real moves. */
export function handScores(world, actions, event, c) {
  const t = getTerritory(event.territory);
  const played = actions[c] ?? [];
  const rival = mainRival(world, c);
  const opFor = (type) => played.find((a) => a.type === type)?.op ?? DEFAULT_OP;
  const base = world.metrics(c).score;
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
    const sim = world.clone();
    const r = sim.resolveRound({ ...actions, [c]: own }, event);
    const reasons = (r.fit?.[c] ?? []).filter((f) => f.type !== 'card').map((f) => ({ why: f.why, good: f.good }));
    // Territory cards explain the grab and its first round; other cards skip upkeep that happens either way.
    if (o.territory) reasons.push(...(r.territory?.[c] ?? []).filter((x) => x.why.includes(t.name)));
    if (!reasons.length) reasons.push({ why: 'Nothing about the situation helped or hurt this response.', good: true });
    return { label: o.label, tag: o.tag, territory: Boolean(o.territory), score: r1(r.after[c].score - base), reasons, actions: own };
  });
  const ti = played[0]?.type === 'territory' ? options.findIndex((o) => o.territory && o.raw[0].mode === played[0].mode && played[0].territory === t?.id) : -1;
  return { played: ti >= 0 ? ti : cardIndex(event, played), cards };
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
    x.actual = r1(report.after[c].score - report.before[c].score);
    const scores = x.cards.map((k) => k.score);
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

/**
 * How sharply a virtual leader favours better-ranked moves: one skill level for every seat, about
 * an attentive human's (it lands the best move in a four-card hand roughly 37% of the time and the
 * worst 15%). Because each seat's pick depends only on the ranks in its own hand, no seat is
 * structurally stronger than another, whoever its leader is and whatever happens in its region.
 */
export const BOT_SKILL = 0.15;

/**
 * Final picks for the computer-run seats. Each bot's provisional move (its leader's style) stands in
 * for what the others expect; each bot then ranks its own hand against the others' moves and draws
 * from the same skill curve. The draw is repeated with the same random number per seat until the
 * picks settle, so every bot is judged against the moves it actually reacted to.
 * @returns {Record<string, {choice: number, label: string, actions: object[]}>}
 */
export function fairBotPicks(world, actions, event, bots, rng = Math.random) {
  const picks = {};
  if (!event?.dilemma) return picks;
  const u = Object.fromEntries(bots.map((c) => [c, rng()]));
  const current = { ...actions };
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const c of bots) {
      const { cards } = handScores(world, current, event, c);
      const scores = cards.map((k) => k.score);
      const w = scores.map((x) => Math.exp(BOT_SKILL * judgmentPoints(x, scores)));
      let r = u[c] * w.reduce((a, b) => a + b, 0);
      let i = 0;
      while (i < w.length - 1 && (r -= w[i]) > 0) i++;
      if (picks[c]?.choice !== i) changed = true;
      picks[c] = { choice: i, label: cards[i].label, actions: cards[i].actions };
      current[c] = cards[i].actions;
    }
    if (!changed) break;
  }
  return picks;
}
