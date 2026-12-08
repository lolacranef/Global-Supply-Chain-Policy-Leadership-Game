// Classic board-game pieces: a square score track with a map in the middle, pawns that hop
// square by square, a crisis card drawn from a deck, and a turn bar.

import { h } from './dom.js';
import { icon } from './viz/icons.js';
import { initials } from './dossier.js';

export const SQUARES = 32; // 9 x 9 grid perimeter
const SIDE_COLOR = ['#c98f2a', '#3f8ff0', '#22a98c', '#a873e8']; // prosperity, security, transparency, ethics
const CORNERS = { 0: ['Start', 'chart'], 8: ['Chokepoint', 'ship'], 16: ['Audit', 'audit'], 24: ['Summit', 'joinClub'], 31: ['Finish', 'trophy'] };

/** Victory points on the track: steady progress each round plus your Leadership rating. */
export const vpOf = (rating, roundsPlayed) => Math.max(0, Math.min(SQUARES - 1, Math.round(roundsPlayed * 2 + rating * 2)));

/** Grid cell (col, row) of square i, starting top-left and running clockwise (early game stays in view). */
function cell(i) {
  const side = Math.floor(i / 8);
  const k = i % 8;
  if (side === 0) return [k, 0];
  if (side === 1) return [8, k];
  if (side === 2) return [8 - k, 8];
  return [0, 8 - k];
}
const SLOT = [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, -1]];

/**
 * @param {{ pawns: Array<{ country, pos:number, from?:number, mine?:boolean, vp?:number }>, center?: Node, caption?: string }} o
 */
export function gameBoard({ pawns, center = null, caption = '' }) {
  const squares = Array.from({ length: SQUARES }, (_, i) => {
    const [cx, cy] = cell(i);
    const corner = CORNERS[i];
    return h('div', {
      class: `sq side-${Math.floor(i / 8)}${corner ? ' corner' : ''}`,
      style: `grid-column:${cx + 1};grid-row:${cy + 1};--band:${SIDE_COLOR[Math.floor(i / 8) % 4]}`,
    }, corner ? [icon(corner[1], 16), h('small', {}, corner[0])] : h('span', { class: 'sq-n' }, i));
  });
  const tokens = pawns.map((p, k) => {
    const el = h('span', { class: `pawn${p.mine ? ' mine' : ''}`, style: `--cc:${p.country.color}`, title: `${p.country.name}: ${p.vp ?? p.pos} points` },
      h('span', { class: 'pawn-top' }, initials(p.country.leader?.name || p.country.name)));
    const place = (i) => {
      const [cx, cy] = cell(i);
      const [ox, oy] = SLOT[k % SLOT.length];
      el.style.left = `${((cx + 0.5) / 9) * 100 + ox * 2.6}%`;
      el.style.top = `${((cy + 0.5) / 9) * 100 + oy * 2.6}%`;
    };
    const start = p.from ?? p.pos;
    place(start);
    el.hop = (delay) => {
      if (start === p.pos) return;
      const dir = p.pos > start ? 1 : -1;
      let i = start;
      setTimeout(() => {
        const t = setInterval(() => {
          i += dir;
          place(i);
          el.classList.remove('jump');
          void el.offsetWidth;
          el.classList.add('jump');
          if (i === p.pos || !el.isConnected) clearInterval(t);
        }, 170);
      }, delay);
    };
    return el;
  });
  const board = h('div', { class: 'board' },
    ...squares,
    h('div', { class: 'board-center' }, center, caption ? h('div', { class: 'board-caption' }, caption) : null),
    h('div', { class: 'board-pawns' }, tokens));
  requestAnimationFrame(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return tokens.forEach((t, k) => pawns[k].from != null && t.hop(0));
    tokens.forEach((t, k) => t.hop(500 + k * 350));
  });
  return board;
}

/** The crisis card, drawn from the deck (flips over the first time it is shown). */
const flipped = new Set();
export function crisisCard(e, { key, round, total } = {}) {
  const first = key && !flipped.has(key);
  if (key) flipped.add(key);
  return h('div', { class: `deck${first ? ' draw' : ''}` },
    h('span', { class: 'deck-back b1' }), h('span', { class: 'deck-back b2' }),
    h('article', { class: 'ccard' },
      h('div', { class: 'cc-corner' }, h('b', {}, String(round).padStart(2, '0')), h('small', {}, `of ${total}`)),
      h('div', { class: 'cc-cat' }, e.category),
      h('div', { class: 'cc-art' }, icon(e.art ?? 'warn', 54)),
      h('h2', { class: 'cc-title' }, e.title),
      h('div', { class: 'cc-place' }, icon('globe', 13), ` ${e.place ?? ''}`),
      h('ul', { class: 'cc-fx' }, e.bullets.map((b) => h('li', {}, b)))));
}

/** Classic turn bar. phase: draw | play | reveal (pawns move on their own when the next crisis opens) */
export function turnBar(phase, label) {
  const phases = [['draw', 'Draw a crisis'], ['play', 'Play a card'], ['reveal', 'Reveal']];
  const at = phases.findIndex(([p]) => p === phase);
  return h('div', { class: 'turnbar' },
    h('span', { class: 'tb-turn' }, label),
    h('ol', {}, phases.map(([p, l], i) => h('li', { class: i < at ? 'done' : i === at ? 'now' : '' }, h('b', {}, i < at ? '✓' : i + 1), l))));
}
