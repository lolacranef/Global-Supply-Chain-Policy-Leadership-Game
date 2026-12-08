// Leader-focused pieces: your doctrine (a leadership identity built from your own moves),
// its radar, holographic leader portraits, the face-off, the round table, the podium,
// the executive-order signing moment and a confetti burst.
// Doctrines are computed only for human players' cabinets, from what they chose in this game.

import { h, s } from './dom.js';
import { icon } from './viz/icons.js';
import { initials } from './dossier.js';

export const AXES = ['Trade', 'Ethics', 'Transparency', 'Resilience', 'Alliances'];
const AXIS_LABEL = { Trade: 'Hawk', Ethics: 'Conscience', Transparency: 'Sunlight', Resilience: 'Fortress', Alliances: 'Bloc' };
const AXIS_COLOR = { Trade: '#3f8ff0', Ethics: '#eb6263', Transparency: '#22a98c', Resilience: '#c98f2a', Alliances: '#a873e8' };

/** Which doctrine axis a move pushes, and by how much. Lifting or repealing pulls the other way. */
function axisOf(type, groupOf) {
  if (type === 'liftTariffs' || type === 'liftControls') return ['Alliances', 0.6];
  if (type === 'leaveClub') return ['Trade', 0.6];
  if (type === 'liftBan') return ['Ethics', -1];
  if (type === 'repealLaw') return ['Transparency', -1];
  return [groupOf[type] ?? 'Trade', 1];
}

const SINGLE = {
  Trade: ['The Iron Negotiator', 'Leverage first. Tariffs and controls are your opening bid.'],
  Ethics: ['The Clean-Hands Reformer', 'You cut off tainted supply, even when it costs you.'],
  Transparency: ['The Glass-House Leader', 'You make the whole chain visible, tier by tier.'],
  Resilience: ['The Fortress Builder', 'Stockpiles and home factories: nobody holds you hostage.'],
  Alliances: ['The Coalition Architect', 'You win by bringing partners to the table.'],
};
const PAIR = {
  'Trade+Resilience': ['The Fortress Hawk', 'Wall off the rival, build at home.'],
  'Ethics+Transparency': ['The Supply-Chain Crusader', 'Map it, expose it, ban what fails the test.'],
  'Alliances+Trade': ['The Bloc Strategist', 'Friends get access. Rivals get tariffs.'],
  'Alliances+Ethics': ['The Moral Coalition', 'Shared standards, enforced together.'],
  'Resilience+Transparency': ['The Systems Mapper', 'Know every tier, then back it up at home.'],
  'Ethics+Resilience': ['The Clean Industrialist', 'Rebuild supply you can stand behind.'],
  'Alliances+Transparency': ['The Open Alliance', 'Shared supplier maps, no secrets between partners.'],
  'Alliances+Resilience': ['The Shield Pact', 'Pool stockpiles, share the shocks.'],
  'Ethics+Trade': ['The Hard-Line Moralist', 'Sanction the abusers, squeeze the rival.'],
  'Trade+Transparency': ['The Auditor-General', 'Trace everything, tax what you can’t trust.'],
};

/**
 * @param {Array<{type:string}>} moves  every policy this cabinet enacted
 * @param {Array<{id:string, group:string}>} actionDefs
 */
export function doctrine(moves, actionDefs) {
  const groupOf = Object.fromEntries(actionDefs.map((a) => [a.id, a.group]));
  const raw = Object.fromEntries(AXES.map((a) => [a, 0]));
  for (const m of moves) {
    const [ax, w] = axisOf(m.type, groupOf);
    raw[ax] = Math.max(0, raw[ax] + w);
  }
  const total = AXES.reduce((a, k) => a + raw[k], 0);
  const max = Math.max(1, ...AXES.map((k) => raw[k]));
  const axes = Object.fromEntries(AXES.map((k) => [k, raw[k] / max]));
  if (!total) return { axes, raw, title: 'Untested', text: 'Your first call will define you.', top: null };
  const sorted = [...AXES].sort((a, b) => raw[b] - raw[a]);
  const [a, b] = sorted;
  let title;
  let text;
  if (raw[b] >= raw[a] * 0.75 && raw[b] > 0) [title, text] = PAIR[[a, b].sort().join('+')] ?? SINGLE[a];
  else [title, text] = SINGLE[a];
  if (AXES.every((k) => raw[k] > 0) && raw[a] - raw[sorted[4]] <= 1) [title, text] = ['The Pragmatist', 'A little of everything. Hard to read, hard to beat.'];
  return { axes, raw, title, text, top: a };
}

/** The axis each policy type would push (for "doctrine shift" chips). */
export function shiftOf(actions, actionDefs) {
  const groupOf = Object.fromEntries(actionDefs.map((a) => [a.id, a.group]));
  const out = {};
  for (const a of actions) {
    const [ax, w] = axisOf(a.type, groupOf);
    out[ax] = (out[ax] ?? 0) + w;
  }
  return Object.entries(out).filter(([, v]) => v).map(([k, v]) => h('span', { class: `shift ${v > 0 ? 'up' : 'down'}`, style: `--ax:${AXIS_COLOR[k]}` }, v > 0 ? '▲ ' : '▼ ', AXIS_LABEL[k]));
}

/** Pentagon radar of a doctrine; `ghost` draws the previous shape underneath. */
export function radar(axes, { size = 180, color = '#6fd6ff', ghost = null, labels = true } = {}) {
  const c = size / 2;
  const R = size / 2 - (labels ? 40 : 6);
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v];
  };
  const poly = (vals) => AXES.map((k, i) => pt(i, 0.08 + 0.92 * (vals[k] ?? 0)).join(',')).join(' ');
  return s('svg', { class: 'radar', viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: 'img', 'aria-label': `Doctrine: ${AXES.map((k) => `${AXIS_LABEL[k]} ${Math.round((axes[k] ?? 0) * 100)}%`).join(', ')}` },
    [1, 0.66, 0.33].map((r) => s('polygon', { class: 'radar-ring', points: AXES.map((k, i) => pt(i, r).join(',')).join(' ') })),
    AXES.map((k, i) => s('line', { class: 'radar-spoke', x1: c, y1: c, x2: pt(i, 1)[0], y2: pt(i, 1)[1] })),
    ghost ? s('polygon', { class: 'radar-ghost', points: poly(ghost) }) : null,
    s('polygon', { class: 'radar-shape', points: poly(axes), style: `--rc:${color}` }),
    AXES.map((k, i) => s('circle', { class: 'radar-dot', cx: pt(i, 0.08 + 0.92 * (axes[k] ?? 0))[0], cy: pt(i, 0.08 + 0.92 * (axes[k] ?? 0))[1], r: 3, fill: AXIS_COLOR[k] })),
    labels ? AXES.map((k, i) => {
      const [x, y] = pt(i, 1.28);
      return s('text', { class: 'radar-label', x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: AXIS_COLOR[k] }, AXIS_LABEL[k]);
    }) : null);
}

/** Holographic leader portrait: monogram in a hex frame with a spinning ring in the country color. */
export function holo(country, leaderName, size = 'md', { you = false } = {}) {
  return h('span', { class: `holo ${size}${you ? ' you' : ''}`, style: `--cc:${country.color}`, 'aria-hidden': 'true' },
    h('i', { class: 'holo-ring' }), h('i', { class: 'holo-scan' }),
    h('span', { class: 'holo-face' }, initials(leaderName || country.name)));
}

/** Fighting-game style face-off between you and your rival. */
export function faceOff(me, myName, rival, sub = {}) {
  return h('section', { class: 'faceoff', style: `--a:${me.color};--b:${rival.color}` },
    h('div', { class: 'fo-side fo-a' }, holo(me, me.leader?.name, 'xl', { you: true }),
      h('div', { class: 'fo-text' }, h('span', { class: 'fo-tag' }, 'You'), h('b', {}, myName), h('span', {}, `${me.name} cabinet`), sub.a ? h('span', { class: 'fo-sub' }, sub.a) : null)),
    h('div', { class: 'fo-vs' }, h('span', {}, 'VS')),
    h('div', { class: 'fo-side fo-b' },
      h('div', { class: 'fo-text' }, h('span', { class: 'fo-tag' }, 'Rival'), h('b', {}, rival.leader?.name ?? rival.name), h('span', {}, rival.name), sub.b ? h('span', { class: 'fo-sub' }, sub.b) : null),
      holo(rival, rival.leader?.name, 'xl')));
}

/**
 * The round table: every leader in a seat around a glowing table, their moves flipping in.
 * seats: [{ country, name, mine, delta, moves: [{ type, text }], note }]
 */
export function roundTable(seats, { onPick } = {}) {
  const n = seats.length;
  const table = h('div', { class: 'rt-wrap' },
    h('div', { class: 'rt-table' }, h('div', { class: 'rt-core' }, h('span', {}, 'Cabinet'), h('b', {}, 'Moves revealed'))));
  seats.forEach((st, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const x = 50 + Math.cos(a) * 41;
    const y = 50 + Math.sin(a) * 39;
    table.append(h('button', {
      class: `rt-seat${st.mine ? ' mine' : ''}`, 'data-cid': st.country.id, style: `left:${x}%;top:${y}%;--cc:${st.country.color};--d:${0.25 + i * 0.22}s`,
      onclick: () => onPick?.(st),
    },
    holo(st.country, st.country.leader?.name, 'sm', { you: st.mine }),
    h('span', { class: 'rt-name' }, st.country.short, st.mine ? h('i', { class: 'you-tag' }, 'You') : null),
    h('span', { class: `rt-delta mono ${st.delta >= 0 ? 'pos' : 'neg'}` }, `${st.delta >= 0 ? '+' : ''}${st.delta.toFixed(1)}`),
    h('span', { class: 'rt-cards' }, st.moves.length
      ? st.moves.map((m, k) => h('span', { class: 'rt-card', style: `--k:${k}`, title: m.text }, h('span', { class: 'rt-back' }), h('span', { class: 'rt-front' }, icon(m.type, 15))))
      : h('span', { class: 'rt-none' }, 'held')),
    ));
  });
  return table;
}

/** Top three on a podium. rows: [{ country, total, mine, place }] already sorted; tied seats share a step. */
export function podium(rows) {
  const order = [1, 0, 2].filter((k) => rows[k]);
  return h('div', { class: 'podium' }, order.map((k) => {
    const r = rows[k];
    const place = r.place ?? k + 1;
    return h('div', { class: `pd pd-${Math.min(3, place)}${r.mine ? ' mine' : ''}`, style: `--cc:${r.country.color}` },
      holo(r.country, r.country.leader?.name, place === 1 ? 'lg' : 'md', { you: r.mine }),
      h('b', {}, r.country.short, r.mine ? h('i', { class: 'you-tag' }, 'You') : null),
      h('span', { class: 'mono' }, `${r.total >= 0 ? '+' : ''}${r.total.toFixed(1)}`),
      h('div', { class: 'pd-block' }, h('span', {}, place)));
  }));
}

/** The moment you lock in: an executive order gets signed and stamped. */
export function signOrder({ country, name, round, lines, doctrineTitle }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('.order')?.remove();
  const el = h('div', { class: 'order', role: 'status', onclick: () => el.remove() },
    h('div', { class: 'order-doc', style: `--cc:${country.color}` },
      h('div', { class: 'order-head' }, h('span', {}, `Executive order № ${country.id}-${String(round + 1).padStart(2, '0')}`), h('span', {}, country.name)),
      h('ol', {}, lines.map((l) => h('li', {}, l))),
      doctrineTitle ? h('div', { class: 'order-doctrine' }, 'Doctrine: ', h('b', {}, doctrineTitle)) : null,
      h('div', { class: 'order-sign' }, h('span', { class: 'order-sig' }, name), h('small', {}, `for the ${country.name} cabinet`)),
      h('div', { class: 'order-stamp' }, 'Enacted')));
  document.body.append(el);
  setTimeout(() => el.classList.add('out'), 1900);
  setTimeout(() => el.remove(), 2300);
}

/** A short confetti burst (canvas, cleans itself up). */
export function confetti(colors = ['#3fe6cf', '#6fd6ff', '#8b5cff', '#ff3d8b', '#ffb547']) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
  document.body.append(cv);
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const parts = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 14 - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
    w: 5 + Math.random() * 6, hgt: 8 + Math.random() * 8, c: colors[(Math.random() * colors.length) | 0],
  }));
  const t0 = performance.now();
  const step = (t) => {
    const dt = t - t0;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.35;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.globalAlpha = Math.max(0, 1 - dt / 2600);
      g.fillStyle = p.c;
      g.fillRect(-p.w / 2, -p.hgt / 2, p.w, p.hgt * Math.abs(Math.cos(p.r * 2)));
      g.restore();
    }
    if (dt < 2600) requestAnimationFrame(step);
    else cv.remove();
  };
  requestAnimationFrame(step);
}
