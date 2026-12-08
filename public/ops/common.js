// Shared pieces for the enforcement operations: a timed overlay shell and small random helpers.
// All companies, people and vessels in the operations are fictional.

import { h } from '../dom.js';
import { icon } from '../viz/icons.js';

export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
export const int = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
export const sample = (a, n) => shuffle(a).slice(0, n);

/**
 * The timed overlay every operation uses.
 * @returns {{ overlay: HTMLElement, body: HTMLElement, penalty: (s: number) => void, stop: () => void }}
 */
export function opShell({ label, iconName, eyebrow, title, time, onTimeout }) {
  let left = time;
  let stopped = false;
  const timerFill = h('span', { class: 'op-timer-fill' });
  const timerText = h('span', { class: 'op-timer-text mono' });
  const body = h('div', { class: 'op-body' });
  const overlay = h('div', { class: 'op-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
    h('div', { class: 'op-panel' },
      h('div', { class: 'op-head' },
        h('div', {}, h('div', { class: 'eyebrow' }, icon(iconName, 14), ` ${eyebrow}`), h('h2', {}, title)),
        h('div', { class: 'op-timer' }, h('span', { class: 'op-timer-track' }, timerFill), timerText)),
      body));
  const paint = () => {
    timerFill.style.width = `${Math.max(0, (left / time) * 100)}%`;
    timerFill.classList.toggle('low', left <= 10);
    timerText.textContent = `${Math.max(0, Math.ceil(left))}s`;
  };
  const tick = setInterval(() => {
    if (stopped) return;
    left -= 0.25;
    paint();
    if (left <= 0) {
      stop();
      onTimeout();
    }
  }, 250);
  function stop() {
    stopped = true;
    clearInterval(tick);
  }
  paint();
  return { overlay, body, penalty: (s) => { left = Math.max(0, left - s); paint(); }, stop };
}

/** The closing screen: a score, a verdict, details and the submit button. */
export function resultView({ score, unit, text, details, overlay, onDone }) {
  return [
    h('div', { class: 'op-result' },
      h('div', { class: 'op-score' }, h('span', { class: 'mono' }, `${Math.round(score * 100)}%`), h('span', {}, unit)),
      h('p', {}, text)),
    details,
    h('div', { class: 'op-actions' }, h('span', {}),
      h('button', { class: 'primary', onclick: () => { overlay.remove(); onDone(score); } }, 'Submit to the cabinet')),
  ];
}

/** Per-chain material for the operations. */
export const CHAIN_KIT = {
  battery: {
    flagged: 'DR Congo (artisanal cobalt)', origin: 'DR Congo', launder: ['Zambia', 'Tanzania', 'Namibia'],
    tiers: [
      { site: 'Battery cathode plant', item: 'NMC cathode powder', ratio: [0.9, 0.95] },
      { site: 'Cobalt refinery', item: 'Cobalt sulphate', ratio: [0.55, 0.62] },
      { site: 'Ore trader', item: 'Cobalt hydroxide', ratio: [0.3, 0.36] },
    ],
    decoyItems: ['Nickel matte', 'Copper cathode', 'Manganese ore'],
  },
  solar: {
    flagged: 'Xinjiang, China', origin: 'China (Xinjiang)', launder: ['Malaysia', 'Vietnam', 'Thailand'],
    tiers: [
      { site: 'Module assembler', item: 'PV cells', ratio: [0.93, 0.97] },
      { site: 'Wafer slicer', item: 'Mono silicon ingots', ratio: [0.62, 0.7] },
      { site: 'Polysilicon plant', item: 'Metallurgical-grade silicon', ratio: [0.8, 0.86] },
    ],
    decoyItems: ['Quartz sand', 'Silver paste', 'Solar glass'],
  },
  magnet: {
    flagged: 'Kachin, Myanmar', origin: 'Myanmar (Kachin)', launder: ['Laos', 'Thailand', 'China'],
    tiers: [
      { site: 'Magnet works', item: 'NdPr metal', ratio: [0.95, 0.98] },
      { site: 'Separation plant', item: 'Mixed rare-earth carbonate', ratio: [0.4, 0.48] },
      { site: 'Mineral trader', item: 'Ionic clay concentrate', ratio: [0.12, 0.18] },
    ],
    decoyItems: ['Iron oxide', 'Boron', 'Cerium oxide'],
  },
  chip: {
    flagged: 'Penang test plants (debt bondage)', origin: 'Malaysia', launder: ['Singapore', 'Philippines', 'Taiwan'],
    tiers: [
      { site: 'Board assembler', item: 'Packaged chips', ratio: [0.96, 0.99] },
      { site: 'Assembly & test plant', item: 'Probed wafers', ratio: [0.85, 0.92] },
      { site: 'Gallium refiner', item: 'Crude gallium', ratio: [0.7, 0.8] },
    ],
    decoyItems: ['Copper lead frames', 'Epoxy mould compound', 'Gold wire'],
  },
};
export const kitFor = (chain) => CHAIN_KIT[chain] ?? CHAIN_KIT.battery;
