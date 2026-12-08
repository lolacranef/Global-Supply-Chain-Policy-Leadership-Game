// The live narrator: one big line of text with a graphic, typed in as it happens.
// A narrator plays a short sequence of beats (auto-advancing, clickable dots),
// and say() lets the screen react live, e.g. when you hover a choice.

import { h, fill } from './dom.js';
import { icon } from './viz/icons.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Glowing orb with an icon. tone: info | good | bad | warn */
export const orb = (name, tone = 'info') => h('span', { class: `n-orb ${tone}` }, h('i', { class: 'n-orb-ring' }), icon(name, 44));

/** A huge number with an optional arrow. */
export function bigNum(text, tone = 'info', arrow = null) {
  return h('span', { class: `n-num ${tone}` }, arrow ? h('span', { class: 'n-arrow' }, arrow === 'up' ? '▲' : '▼') : null, h('b', {}, text));
}

/** Four mini bars, one per metric: the effect of a choice at a glance. */
export function effectBars(deltas, colors, labels) {
  const max = Math.max(4, ...Object.keys(colors).map((k) => Math.abs(deltas[k] ?? 0)));
  return h('span', { class: 'n-bars' }, Object.keys(colors).map((k) => {
    const v = deltas[k] ?? 0;
    const hgt = Math.max(4, (Math.abs(v) / max) * 100);
    return h('span', { class: `n-bar ${v >= 0 ? 'up' : 'down'}`, style: `--bc:${colors[k]}` },
      h('span', { class: 'n-bar-track' }, h('i', { style: `height:${hgt / 2}%` })),
      h('small', {}, labels[k]), h('b', { class: 'mono' }, `${v > 0 ? '+' : ''}${v.toFixed(1)}`));
  }));
}

/**
 * @param {Array<{ big: string, small?: string, graphic?: Node, tone?: string }>} beats
 * @param {{ hold?: number, key?: string }} o  key: remember which beat was reached across re-renders
 */
const reached = new Map();
const typed = new Set();
export function narrator(beats, { hold = 4200, key = null } = {}) {
  let i = key && reached.has(key) ? Math.min(reached.get(key), beats.length - 1) : 0;
  let timer = null;
  let typing = null;
  let live = false;
  const gfx = h('div', { class: 'n-gfx' });
  const big = h('div', { class: 'n-big', 'aria-live': 'polite' });
  const small = h('div', { class: 'n-small' });
  const dots = h('div', { class: 'n-dots' });
  const el = h('section', { class: 'narr' }, h('span', { class: 'n-live' }, h('i', { class: 'live-dot' }), 'Live'), gfx, h('div', { class: 'n-text' }, big, small), dots);

  const type = (text) => {
    clearInterval(typing);
    const tk = `${key}|${text}`;
    const again = key && typed.has(tk);
    typed.add(tk);
    if (reduce() || !el.isConnected || again) {
      big.textContent = text;
      return;
    }
    let k = 0;
    big.textContent = '';
    big.classList.add('typing');
    typing = setInterval(() => {
      k += Math.max(1, Math.round(text.length / 40));
      big.textContent = text.slice(0, k);
      if (k >= text.length) {
        clearInterval(typing);
        big.classList.remove('typing');
      }
    }, 18);
  };
  const show = (b) => {
    el.className = `narr ${b.tone ?? 'info'}${live ? ' hover' : ''}`;
    fill(gfx, b.graphic ?? orb('intel', b.tone));
    gfx.classList.remove('pop');
    void gfx.offsetWidth;
    gfx.classList.add('pop');
    type(b.big);
    small.textContent = b.small ?? '';
  };
  const go = (k) => {
    i = k;
    if (key) reached.set(key, Math.max(reached.get(key) ?? 0, i));
    fill(dots, beats.length > 1 ? beats.map((_, j) => h('button', { class: `n-dot${j === i ? ' on' : ''}`, 'aria-label': `Point ${j + 1}`, onclick: () => { clearTimeout(timer); go(j); } })) : null);
    show(beats[i]);
    clearTimeout(timer);
    if (i < beats.length - 1) timer = setTimeout(() => el.isConnected && go(i + 1), hold);
  };
  /** React live (e.g. on hover). Pass null to return to the sequence. */
  el.say = (b) => {
    clearTimeout(timer);
    live = !!b;
    if (b) show(b);
    else go(i);
  };
  requestAnimationFrame(() => go(i));
  return el;
}
