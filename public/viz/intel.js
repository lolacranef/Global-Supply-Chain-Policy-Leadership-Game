// Intelligence-briefing map: the world map zoomed onto a crisis location, with a
// coordinate grid, a pulsing target and a slow scan line. Purely presentational.

import { s } from '../dom.js';
import { COUNTRY_PATHS, MAP } from './map-data.js';
import { project } from './project.js';

const fmt = ([lon, lat]) => `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;

/**
 * @param {[number, number]} focus  [lon, lat]
 * @param {{ zoom?: number, highlightIso?: string[], label?: string }} o
 */
export function intelMap(focus, o = {}) {
  const zoom = o.zoom ?? 3.2;
  const W = MAP.width / zoom;
  const H = W / 2.6;
  const [cx, cy] = project(focus ?? [0, 20]);
  const x0 = Math.max(0, Math.min(MAP.width - W, cx - W / 2));
  const y0 = Math.max(0, Math.min(MAP.height - H, cy - H / 2));
  const hi = new Set(o.highlightIso ?? []);
  const svg = s('svg', { viewBox: `${x0} ${y0} ${W} ${H}`, class: 'intel-map', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' });
  svg.append(s('rect', { x: x0, y: y0, width: W, height: H, class: 'intel-sea' }));
  // Grid
  const grid = s('g', { class: 'intel-grid' });
  const step = W / 12;
  for (let gx = Math.floor(x0 / step) * step; gx < x0 + W; gx += step) grid.append(s('line', { x1: gx, x2: gx, y1: y0, y2: y0 + H }));
  for (let gy = Math.floor(y0 / step) * step; gy < y0 + H; gy += step) grid.append(s('line', { x1: x0, x2: x0 + W, y1: gy, y2: gy }));
  svg.append(grid);
  const land = s('g', { class: 'intel-land' });
  for (const c of COUNTRY_PATHS) land.append(s('path', { d: c.d, class: hi.has(c.id) ? 'hi' : '' }));
  svg.append(land);
  // Target
  const r = W / 60;
  svg.append(s('g', { class: 'intel-target' },
    s('circle', { cx, cy, r: r * 3.2, class: 'it-ring' }),
    s('circle', { cx, cy, r: r * 3.2, class: 'it-pulse' }),
    s('circle', { cx, cy, r: r * 0.7, class: 'it-dot' }),
    s('path', { d: `M${cx - r * 6},${cy} h${r * 2.2} M${cx + r * 3.8},${cy} h${r * 2.2} M${cx},${cy - r * 6} v${r * 2.2} M${cx},${cy + r * 3.8} v${r * 2.2}`, class: 'it-cross' })));
  svg.append(s('rect', { x: x0, y: y0, width: W, height: H / 30, class: 'intel-scan' },
    s('animate', { attributeName: 'y', from: y0 - H / 30, to: y0 + H, dur: '5s', repeatCount: 'indefinite' })));
  svg.append(s('text', { x: x0 + W * 0.02, y: y0 + H * 0.94, class: 'intel-coord', 'font-size': W / 42 }, fmt(focus ?? [0, 0])));
  return svg;
}
