// Charts: KPI stat tiles with sparklines, and a multi-series line chart with a
// crosshair tooltip. Lines are 2px, grid is recessive, a legend is always present
// for multiple series, and color follows the country (never its rank).

import { h, s, withTip, showTip, hideTip, countUp } from '../dom.js';
import { icon } from './icons.js';

const INK2 = '#93a4b8';
const GRID = '#1f2c3b';
const AXIS = '#3a4c61';
const GOOD = '#0aac23';
const CRIT = '#eb6263';
const SURFACE = '#111a24';

// Metric identity colors (validated as a categorical set on the cream paper surface;
// every use is also labeled, so color never carries identity alone).
export const METRIC_COLORS = { prosperity: '#c98f2a', security: '#3f8ff0', transparency: '#22a98c', ethics: '#a873e8' };
export const METRIC_ICONS = { prosperity: 'chart', security: 'intel', transparency: 'audit', ethics: 'person' };

/** 0-100 ring gauge that sweeps in from `from`. */
function ring(value, from, color) {
  const R = 15.9155; // circumference 100
  const arc = s('circle', { cx: 18, cy: 18, r: R, fill: 'none', stroke: color, 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-dasharray': `${from ?? 0} 100`, transform: 'rotate(-90 18 18)', class: 'ring-arc' });
  requestAnimationFrame(() => requestAnimationFrame(() => arc.setAttribute('stroke-dasharray', `${Math.max(0, Math.min(100, value))} 100`)));
  return s('svg', { viewBox: '0 0 36 36', class: 'kpi-ring', 'aria-hidden': 'true' },
    s('circle', { cx: 18, cy: 18, r: R, fill: 'none', class: 'ring-track', 'stroke-width': 3.2 }),
    arc);
}

/** One stat tile: icon + label, ring gauge, big number (counts up from `prev`), delta chip, sparkline. */
export function statTile({ label, value, prev, series, color = '#338ced', hint, metric }) {
  const mc = METRIC_COLORS[metric] ?? color;
  const num = h('div', { class: 'kpi-value' }, value.toFixed(1));
  queueMicrotask(() => countUp(num, prev, value));
  const d = prev == null ? null : Math.round((value - prev) * 10) / 10;
  const delta = d == null || d === 0
    ? h('div', { class: 'kpi-delta flat' }, d === 0 ? '— no change' : 'baseline')
    : h('div', { class: `kpi-delta ${d > 0 ? 'up' : 'down'}` }, h('span', { 'aria-hidden': 'true' }, d > 0 ? '▲ ' : '▼ '), `${d > 0 ? '+' : ''}${d.toFixed(1)} ${d > 0 ? 'better' : 'worse'}`);
  const tile = h('div', { class: `kpi${d > 0 ? ' gain' : d < 0 ? ' loss' : ''}`, style: `--mc:${mc}` },
    h('div', { class: 'kpi-label' }, metric ? icon(METRIC_ICONS[metric], 14) : null, label),
    h('div', { class: 'kpi-main' }, h('div', {}, num, delta), ring(value, prev, mc)),
    series && series.length > 1 ? sparkline(series, mc, label) : h('div', { class: 'spark-empty' }),
  );
  if (hint) withTip(tile.firstChild, () => hint);
  return tile;
}

export function sparkline(values, color, label) {
  const W = 160;
  const H = 36;
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 100);
  const x = (i) => 4 + (i * (W - 8)) / Math.max(1, values.length - 1);
  const y = (v) => H - 4 - ((v - min) / (max - min || 1)) * (H - 8);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'spark', preserveAspectRatio: 'none', role: 'img', 'aria-label': `${label} by round` },
    s('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }),
    s('circle', { cx: x(values.length - 1), cy: y(values[values.length - 1]), r: 3, fill: color, stroke: SURFACE, 'stroke-width': 2 }));
  // Hover: nearest round
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (values.length - 1));
    const k = Math.max(0, Math.min(values.length - 1, i));
    showTip([h('strong', {}, label), h('div', {}, `${k === 0 ? 'Start' : `After round ${k}`}: ${values[k].toFixed(1)}`)], e.clientX, e.clientY);
  });
  svg.addEventListener('pointerleave', hideTip);
  return svg;
}

/**
 * Line chart, one series per country.
 * @param {{ series: {id,name,color,values:number[],emphasis?:boolean}[], xLabels: string[], yLabel: string, zeroLine?: boolean }} o
 */
export function lineChart(o) {
  const W = 760;
  const H = 300;
  const M = { l: 44, r: 16, t: 14, b: 30 };
  const all = o.series.flatMap((x) => x.values);
  let min = Math.min(...all);
  let max = Math.max(...all);
  const pad = (max - min) * 0.1 || 5;
  min = Math.floor((min - pad) / 5) * 5;
  max = Math.ceil((max + pad) / 5) * 5;
  const n = o.xLabels.length;
  const x = (i) => M.l + (i * (W - M.l - M.r)) / Math.max(1, n - 1);
  const y = (v) => M.t + (1 - (v - min) / (max - min)) * (H - M.t - M.b);

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'linechart', role: 'img', 'aria-label': o.yLabel });
  const ticks = 5;
  for (let t = 0; t <= ticks; t++) {
    const v = min + ((max - min) * t) / ticks;
    svg.append(s('line', { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), stroke: GRID, 'stroke-width': 1 }));
    svg.append(s('text', { x: M.l - 8, y: y(v) + 4, class: 'axis-tick', 'text-anchor': 'end' }, Math.round(v)));
  }
  if (o.zeroLine && min < 0 && max > 0) svg.append(s('line', { x1: M.l, x2: W - M.r, y1: y(0), y2: y(0), stroke: AXIS, 'stroke-width': 1 }));
  o.xLabels.forEach((lab, i) => svg.append(s('text', { x: x(i), y: H - 8, class: 'axis-tick', 'text-anchor': 'middle' }, lab)));

  for (const ser of o.series) {
    const d = ser.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    svg.append(s('path', { d, fill: 'none', stroke: ser.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: ser.emphasis === false ? 0.45 : 1, class: 'line-draw' }));
    const last = ser.values.length - 1;
    svg.append(s('circle', { cx: x(last), cy: y(ser.values[last]), r: 4, fill: ser.color, stroke: SURFACE, 'stroke-width': 2 }));
  }

  const cross = s('line', { y1: M.t, y2: H - M.b, stroke: AXIS, 'stroke-width': 1, visibility: 'hidden' });
  svg.append(cross);
  const hit = s('rect', { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: 'transparent' });
  hit.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - M.l) / (W - M.l - M.r)) * (n - 1))));
    cross.setAttribute('x1', x(i));
    cross.setAttribute('x2', x(i));
    cross.setAttribute('visibility', 'visible');
    const rows = [...o.series].sort((a, b) => b.values[i] - a.values[i]).map((ser) =>
      h('div', { class: 'tip-row' }, h('i', { style: `background:${ser.color}` }), h('span', {}, ser.name), h('b', {}, ser.values[i].toFixed(1))));
    showTip([h('strong', {}, o.xLabels[i]), ...rows], e.clientX, e.clientY);
  });
  hit.addEventListener('pointerleave', () => {
    cross.setAttribute('visibility', 'hidden');
    hideTip();
  });
  svg.append(hit);

  const legend = h('div', { class: 'legend-row' },
    o.series.map((ser) => h('span', { class: 'legend-item' }, h('i', { style: `background:${ser.color}` }), ser.name)));
  return h('figure', { class: 'chart' }, h('figcaption', { class: 'chart-title' }, o.yLabel), legend, svg);
}

/** Small horizontal bars for a profile's odds (A–D). */
export function oddsBars(odds, choice) {
  return h('div', { class: 'odds-bars' },
    odds.map((p, i) => h('div', { class: `ob${i === choice ? ' chosen' : ''}` },
      h('span', { class: 'ob-l' }, 'ABCD'[i]),
      h('span', { class: 'ob-track' }, h('span', { class: 'ob-fill', style: `width:${(p * 100).toFixed(1)}%` })),
      h('span', { class: 'ob-v' }, `${Math.round(p * 100)}%`))));
}

export { GOOD, CRIT, INK2 };
