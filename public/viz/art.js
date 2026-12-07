// Illustrated banners for event cards: a gradient scene per event type, built from
// simple SVG shapes with gentle motion (disabled under prefers-reduced-motion).

import { s, h } from '../dom.js';

const SCENES = {
  mine: ['#5c3d2e', '#b07d4f', (g) => [
    s('path', { d: 'M0,170 L120,70 L200,130 L300,40 L420,150 L520,80 L600,160 L600,200 L0,200 Z', fill: '#3b2a20', opacity: 0.8 }),
    s('path', { d: 'M260,200 L300,120 L340,200 Z', fill: '#1d140f' }),
    ...[0, 1, 2].map((i) => s('circle', { cx: 380 + i * 40, cy: 175, r: 8, fill: '#3d6fa8', class: 'bob', style: `animation-delay:${i * 0.3}s` })),
  ]],
  magnet: ['#2d1b4e', '#7b5cd6', () => [
    s('path', { d: 'M230,60 v70 a70,70 0 0 0 140,0 v-70 h-40 v70 a30,30 0 0 1 -60,0 v-70 z', fill: '#e24d4d' }),
    s('rect', { x: 230, y: 50, width: 40, height: 22, fill: '#e6e6e6' }), s('rect', { x: 330, y: 50, width: 40, height: 22, fill: '#e6e6e6' }),
    ...[0, 1, 2, 3].map((i) => s('path', { d: `M${160 - i * 30},${80 + i * 18} q-20,10 0,20`, stroke: '#cbb8ff', 'stroke-width': 3, fill: 'none', class: 'pulse-op', style: `animation-delay:${i * 0.25}s` })),
  ]],
  court: ['#1f2d3d', '#5b7186', () => [
    s('path', { d: 'M180,70 L300,25 L420,70 Z', fill: '#e8edf2' }),
    ...[0, 1, 2, 3, 4].map((i) => s('rect', { x: 195 + i * 45, y: 78, width: 22, height: 90, fill: '#e8edf2' })),
    s('rect', { x: 170, y: 168, width: 260, height: 14, fill: '#e8edf2' }),
  ]],
  ship: ['#0d3b66', '#3e8ed0', () => [
    s('g', { class: 'bob' }, s('path', { d: 'M180,130 L420,130 L395,165 L205,165 Z', fill: '#d9480f' }),
      ...[0, 1, 2, 3].map((i) => s('rect', { x: 220 + i * 42, y: 96, width: 36, height: 32, fill: ['#f2a600', '#00b894', '#257de0', '#ee7fac'][i] }))),
    s('path', { d: 'M0,175 q50,-14 100,0 t100,0 t100,0 t100,0 t100,0 t100,0 v30 h-600 z', fill: '#0a2c4d', class: 'wave' }),
  ]],
  solar: ['#ff9a3c', '#ffd56b', () => [
    s('circle', { cx: 480, cy: 55, r: 32, fill: '#fff3b0', class: 'pulse-op' }),
    ...[0, 1, 2].map((i) => s('g', { transform: `translate(${100 + i * 120},110) skewX(-20)` },
      s('rect', { width: 100, height: 60, fill: '#1d3557' }),
      s('path', { d: 'M0,20 h100 M0,40 h100 M33,0 v60 M66,0 v60', stroke: '#6c8ebf', 'stroke-width': 2 }))),
  ]],
  chip: ['#0b3d2e', '#18a06b', () => [
    s('rect', { x: 250, y: 50, width: 100, height: 100, rx: 8, fill: '#102a43' }),
    s('rect', { x: 275, y: 75, width: 50, height: 50, rx: 4, fill: '#2b4c6f' }),
    ...[0, 1, 2, 3, 4].flatMap((i) => [
      s('path', { d: `M250,${62 + i * 19} h-${80 + i * 20}`, stroke: '#7ee0b5', 'stroke-width': 2, class: 'trace', style: `animation-delay:${i * 0.2}s` }),
      s('path', { d: `M350,${62 + i * 19} h${80 + i * 20}`, stroke: '#7ee0b5', 'stroke-width': 2, class: 'trace', style: `animation-delay:${i * 0.2 + 0.1}s` }),
    ]),
  ]],
  chart: ['#5f0f40', '#c9184a', () => [
    s('path', { d: 'M60,170 L160,150 L240,155 L320,110 L400,95 L480,45 L540,30', stroke: '#ffd6e0', 'stroke-width': 6, fill: 'none', class: 'trace-long' }),
    s('path', { d: 'M520,22 l28,4 l-16,22 z', fill: '#ffd6e0' }),
  ]],
  factory: ['#334e68', '#829ab1', () => [
    s('path', { d: 'M120,175 v-60 l60,-30 v30 l60,-30 v30 l60,-30 v90 z', fill: '#d9e2ec' }),
    s('rect', { x: 320, y: 60, width: 26, height: 115, fill: '#bcccdc' }),
    ...[0, 1, 2].map((i) => s('circle', { cx: 333 + i * 14, cy: 48 - i * 14, r: 10 + i * 4, fill: '#f0f4f8', opacity: 0.6, class: 'drift', style: `animation-delay:${i * 0.4}s` })),
    s('path', { d: 'M380,175 v-80 h120 v80', fill: 'none', stroke: '#d9e2ec', 'stroke-width': 4, 'stroke-dasharray': '10 8' }),
  ]],
  doc: ['#123c69', '#4f86c6', () => [
    s('rect', { x: 230, y: 30, width: 140, height: 160, rx: 6, fill: '#ffffff' }),
    ...[0, 1, 2, 3, 4, 5].map((i) => s('rect', { x: 250, y: 55 + i * 20, width: i % 2 ? 80 : 100, height: 7, rx: 3, fill: '#bcccdc' })),
    s('circle', { cx: 400, cy: 150, r: 34, fill: 'none', stroke: '#f0b429', 'stroke-width': 8 }),
    s('path', { d: 'M424,174 l30,30', stroke: '#f0b429', 'stroke-width': 10, 'stroke-linecap': 'round' }),
  ]],
  storm: ['#14213d', '#4a5d8a', () => [
    s('g', { class: 'spin', style: 'transform-origin:300px 100px' },
      ...[0, 1, 2].map((i) => s('path', { d: `M300,100 m-${20 + i * 25},0 a${20 + i * 25},${20 + i * 25} 0 1 1 ${40 + i * 50},0`, stroke: '#a8dadc', 'stroke-width': 6, fill: 'none', opacity: 1 - i * 0.25 }))),
    ...[0, 1, 2, 3, 4, 5].map((i) => s('path', { d: `M${80 + i * 90},20 l-12,40`, stroke: '#a8dadc', 'stroke-width': 3, class: 'rain', style: `animation-delay:${i * 0.15}s` })),
  ]],
};

export function eventArt(art, icon) {
  const [c1, c2, draw] = SCENES[art] ?? SCENES.doc;
  const id = `g-${art}-${Math.random().toString(36).slice(2, 7)}`;
  const svg = s('svg', { viewBox: '0 0 600 200', class: 'event-art', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' },
    s('defs', {}, s('linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 1 }, s('stop', { offset: '0%', 'stop-color': c1 }), s('stop', { offset: '100%', 'stop-color': c2 }))),
    s('rect', { width: 600, height: 200, fill: `url(#${id})` }),
    ...draw());
  // The emoji sits in HTML over the scene so the slice crop can never cut it off.
  return h('div', { class: 'event-art-wrap' }, svg, h('span', { class: 'event-emoji', 'aria-hidden': 'true' }, icon));
}
