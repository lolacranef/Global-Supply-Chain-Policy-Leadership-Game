// Animated supply-chain map: one chain at a time, seen from one country.
// Facilities are shaped by stage (▲ raw, ■ processing, ● components) and colored by
// the country that owns them (supplier economies in neutral slate). Flows animate
// toward the viewing country; blocked flows turn red and stop; disrupted ones go amber.
// Suppliers the viewer can't see appear only as "unknown" fog on the left.

import { s, h, withTip } from '../dom.js';
import { COUNTRY_PATHS, MAP } from './map-data.js';
import { project } from './project.js';

const NEUTRAL_NODE = '#7d8fa5';
const STATUS = { critical: '#dc3c3d', warning: '#fbb315' };
const STATUS_TEXT = {
  own: 'Your own facility', ok: 'Supplying you', tariffed: 'Supplying you (tariffed)', disrupted: 'Disrupted: reduced output',
  controlled: 'Blocked: export controls', banned: 'Blocked: your import ban', leaking: 'Banned, but leaking through weak enforcement', building: 'Under construction',
};

const pct = (x) => `${Math.round(x * 100)}%`;

function curve(a, b, bend = 0.18) {
  const [x1, y1] = a;
  const [x2, y2] = b;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  return `M${x1.toFixed(1)},${y1.toFixed(1)} Q${(mx - dy * bend).toFixed(1)},${(my + dx * bend).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

function shape(stage, [x, y], r, attrs) {
  if (stage === 0) {
    const k = r * 1.25;
    return s('path', { d: `M${x},${y - k} L${x + k * 0.95},${y + k * 0.7} L${x - k * 0.95},${y + k * 0.7} Z`, ...attrs });
  }
  if (stage === 1) return s('rect', { x: x - r * 0.9, y: y - r * 0.9, width: r * 1.8, height: r * 1.8, rx: 2, ...attrs });
  return s('circle', { cx: x, cy: y, r, ...attrs });
}

/**
 * @param {object} o
 * @param {object} o.view        world view for the viewing country (from the server)
 * @param {string} o.chain       chain id
 * @param {object[]} o.countries country metadata (id, short, color, loc, iso)
 * @param {object[]} o.regions   supplier economies (iso)
 * @param {object} o.chainMeta   { stages: [...] }
 * @param {number} o.riskHigh
 * @param {object} [o.statusBefore]  nodeId -> status, to pulse what changed
 * @param {boolean} [o.compact]
 */
export function renderMap(o) {
  const { view, chain, countries, regions, chainMeta, riskHigh } = o;
  const viewer = countries.find((c) => c.id === view.country);
  const colorOf = Object.fromEntries(countries.map((c) => [c.id, c.color]));
  const isoToCountry = {};
  for (const c of countries) for (const iso of c.iso) isoToCountry[iso] = c.id;
  const regionIso = new Set(regions.flatMap((r) => r.iso));

  const svg = s('svg', { viewBox: `0 0 ${MAP.width} ${MAP.height}`, class: `map${o.compact ? ' compact' : ''}`, role: 'img', 'aria-label': `${chainMeta.name} supply map for ${viewer?.name ?? 'the world'}` });
  const uid = Math.random().toString(36).slice(2, 7);
  svg.append(s('defs', {},
    s('radialGradient', { id: `sea-${uid}`, cx: '50%', cy: '42%', r: '75%' },
      s('stop', { offset: '0%', 'stop-color': '#12263a' }), s('stop', { offset: '100%', 'stop-color': '#081019' })),
    s('linearGradient', { id: `trail-${uid}`, x1: 0, y1: 0, x2: 1, y2: 0 },
      s('stop', { offset: '0%', 'stop-color': '#dfe9f3', 'stop-opacity': 0 }), s('stop', { offset: '100%', 'stop-color': '#dfe9f3', 'stop-opacity': 0.9 })),
    s('filter', { id: `glow-${uid}`, x: '-50%', y: '-50%', width: '200%', height: '200%' },
      s('feGaussianBlur', { stdDeviation: 2.2, result: 'b' }),
      s('feMerge', {}, s('feMergeNode', { in: 'b' }), s('feMergeNode', { in: 'SourceGraphic' })))));
  svg.append(s('rect', { x: 0, y: 0, width: MAP.width, height: MAP.height, class: 'ocean', rx: 10, fill: `url(#sea-${uid})` }));
  // Graticule: every 30° of longitude, 20° of latitude.
  const grat = s('g', { class: 'graticule' });
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${project(p).map((v) => v.toFixed(1)).join(',')}`).join('');
  for (let lon = -180; lon <= 180; lon += 30) grat.append(s('path', { d: line(Array.from({ length: 19 }, (_, i) => [lon, -85 + i * 9.44])) }));
  for (let lat = -60; lat <= 80; lat += 20) grat.append(s('path', { d: line(Array.from({ length: 37 }, (_, i) => [-180 + i * 10, lat])), class: lat === 0 ? 'equator' : '' }));
  svg.append(grat);

  // Countries
  const land = s('g', { class: 'land' });
  for (const c of COUNTRY_PATHS) {
    const pc = isoToCountry[c.id];
    const attrs = { d: c.d, class: 'country' };
    if (pc) {
      attrs.fill = colorOf[pc];
      attrs['fill-opacity'] = pc === view.country ? 0.42 : 0.2;
      if (pc === view.country) attrs.class = 'country you';
    } else if (regionIso.has(c.id)) attrs.class = 'country supplier';
    land.append(s('path', attrs));
  }
  svg.append(land);

  const nodes = view.nodes.filter((n) => n.chain === chain);
  const byStage = [0, 1, 2].map((st) => nodes.filter((n) => n.stage === st));
  const pos = new Map(nodes.map((n) => [n.id, project(n.loc)]));
  const dest = viewer ? project(viewer.loc) : null;
  const hidden = view.hidden.filter((x) => x.chain === chain && x.share > 0);
  const fogPos = (stage) => [70, 150 + stage * 95];

  // Flows
  const flows = s('g', { class: 'flows' });
  const cargo = s('g', { class: 'cargo' });
  let shipments = 0;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const addFlow = (from, to, weight, status, delay) => {
    if (weight < 0.012) return;
    const cls = status === 'blocked' ? 'flow blocked' : status === 'disrupted' ? 'flow disrupted' : status === 'unknown' ? 'flow unknown' : 'flow';
    const d = curve(from, to);
    flows.append(s('path', { d, class: cls, 'stroke-width': (0.8 + 7 * weight).toFixed(2), style: `animation-delay:${delay}s` }));
    // Moving cargo on open routes: bigger flows carry more, faster shipments.
    if (reduce || status === 'blocked' || weight < 0.04 || shipments > 40) return;
    const n = weight > 0.25 ? 2 : 1;
    const dur = status === 'disrupted' ? 9 : 5.5;
    for (let k = 0; k < n; k++) {
      shipments++;
      // A shipment: a bright head with a fading wake, oriented along the route.
      const big = status !== 'unknown';
      cargo.append(s('g', { class: `ship ${status}` },
        big ? s('rect', { x: -12, y: -0.9, width: 12, height: 1.8, rx: 0.9, fill: `url(#trail-${uid})`, class: 'wake' }) : null,
        s('circle', { r: big ? 2.3 : 1.6, class: 'ship-head' }),
        s('animateMotion', { path: d, dur: `${dur}s`, rotate: 'auto', begin: `${(delay + (k * dur) / n + Math.random() * 1.5).toFixed(2)}s`, repeatCount: 'indefinite' })));
    }
  };
  for (let st = 0; st < 2; st++) {
    for (const a of byStage[st]) {
      for (const b of byStage[st + 1]) {
        const blocked = a.a === 0 || b.a === 0;
        const w = a.share * b.share * (blocked ? 1 : Math.min(a.a, b.a));
        addFlow(pos.get(a.id), pos.get(b.id), w, blocked ? 'blocked' : a.status === 'disrupted' ? 'disrupted' : 'ok', st * 0.4);
      }
    }
    const fog = hidden.find((x) => x.stage === st);
    if (fog) for (const b of byStage[st + 1]) addFlow(fogPos(st), pos.get(b.id), fog.flowing * b.share, 'unknown', st * 0.4);
  }
  if (dest) {
    for (const n of byStage[2]) {
      if (n.owner === view.country && n.status === 'own') continue;
      const blocked = n.a === 0;
      addFlow(pos.get(n.id), dest, n.share * (blocked ? 1 : n.a), blocked ? 'blocked' : n.status === 'disrupted' ? 'disrupted' : 'ok', 0.8);
    }
  }
  flows.setAttribute('filter', `url(#glow-${uid})`);
  cargo.setAttribute('filter', `url(#glow-${uid})`);
  svg.append(flows);
  svg.append(cargo);

  // Unknown-supplier fog
  for (const f of hidden) {
    const [x, y] = fogPos(f.stage);
    const g = s('g', { class: 'fog', tabindex: 0 },
      s('rect', { x: x - 58, y: y - 26, width: 116, height: 52, rx: 26 }),
      s('text', { x, y: y - 4, class: 'fog-q' }, '?'),
      s('text', { x, y: y + 16, class: 'fog-label' }, `${pct(f.share)} unknown`));
    withTip(g, () => [
      h('strong', {}, `Unknown ${chainMeta.stages[f.stage].toLowerCase()} suppliers`),
      h('div', {}, `${pct(f.share)} of this stage comes from suppliers you haven't mapped (${f.count} facilities).`),
      h('div', { class: 'tip-muted' }, 'Import bans can’t stop what you can’t see. Audits, disclosure laws or the minerals club reveal them.'),
    ]);
    svg.append(g);
  }

  // Facilities
  const nodeLayer = s('g', { class: 'nodes' });
  for (const n of nodes) {
    const p = pos.get(n.id);
    const r = 3.5 + 9 * Math.sqrt(Math.max(n.share, 0.02));
    const fill = colorOf[n.owner] ?? NEUTRAL_NODE;
    const changed = o.statusBefore && o.statusBefore[n.id] && o.statusBefore[n.id] !== n.status;
    const g = s('g', { class: `node st-${n.status}${changed ? ' changed' : ''}`, tabindex: 0, style: `animation-delay:${n.stage * 0.15}s` });
    if (changed) g.append(s('circle', { cx: p[0], cy: p[1], r: r + 9, class: 'pulse' }));
    // Soft halo sized by global share; the biggest hubs breathe.
    g.append(s('circle', { cx: p[0], cy: p[1], r: r * 2.1, fill, class: `halo${n.share > 0.2 && n.a !== 0 ? ' breathe' : ''}` }));
    g.append(shape(n.stage, p, r, { fill, class: 'node-shape' }));
    if (n.status === 'banned' || n.status === 'controlled') {
      const k = r * 0.7;
      g.append(s('path', { d: `M${p[0] - k},${p[1] - k} L${p[0] + k},${p[1] + k} M${p[0] + k},${p[1] - k} L${p[0] - k},${p[1] + k}`, class: 'node-x' }));
    }
    if (n.risk >= riskHigh) {
      g.append(s('g', { class: `risk-badge${n.flagged ? ' flagged' : ''}` },
        s('path', { d: `M${p[0] + r},${p[1] - r - 9} l6,10 h-12 z` }),
        s('text', { x: p[0] + r, y: p[1] - r - 1.2 }, '!')));
    }
    withTip(g, () => [
      h('strong', {}, n.label),
      h('div', {}, `${n.ownerName} · ${chainMeta.stages[n.stage]}`),
      h('div', {}, `Global share: ${pct(n.share)}`),
      h('div', {}, `Status: ${STATUS_TEXT[n.status] ?? n.status}${n.disrupted ? ` (${pct(n.disrupted)} output)` : ''}${n.status === 'banned' && n.leak ? `. About ${pct(n.leak)} still slips through.` : ''}`),
      h('div', {}, n.risk >= riskHigh ? `⚠ High labor/human-rights risk (${pct(n.risk)})` : `Labor-rights risk: ${pct(n.risk)}`),
      n.note ? h('div', { class: 'tip-muted' }, n.note) : null,
    ]);
    nodeLayer.append(g);
  }
  svg.append(nodeLayer);

  // Country labels (direct labels: color never carries identity alone)
  const labels = s('g', { class: 'labels' });
  for (const c of countries) {
    const [x, y] = project(c.loc);
    labels.append(s('text', { x, y: y + 4, class: c.id === view.country ? 'clabel you' : 'clabel' }, c.short));
  }
  svg.append(labels);

  if (dest) {
    svg.append(s('g', { class: 'dest' },
      s('circle', { cx: dest[0], cy: dest[1], r: 13, class: 'dest-ring' }),
      s('circle', { cx: dest[0], cy: dest[1], r: 5, class: 'dest-dot', fill: viewer.color })));
  }
  return svg;
}

export function mapLegend() {
  const sw = (cls, label, shapeEl) => h('span', { class: `lg ${cls}` }, s('svg', { viewBox: '0 0 20 20', width: 18, height: 18 }, shapeEl), label);
  return h('div', { class: 'map-legend' },
    sw('', 'Raw materials', shape(0, [10, 11], 6, { fill: NEUTRAL_NODE })),
    sw('', 'Processing', shape(1, [10, 10], 6, { fill: NEUTRAL_NODE })),
    sw('', 'Components', shape(2, [10, 10], 6, { fill: NEUTRAL_NODE })),
    h('span', { class: 'lg' }, h('i', { class: 'lg-line' }), 'Supply flow'),
    h('span', { class: 'lg' }, h('i', { class: 'lg-line disrupted' }), 'Disrupted'),
    h('span', { class: 'lg' }, h('i', { class: 'lg-line blocked' }), 'Blocked'),
    h('span', { class: 'lg' }, h('b', { class: 'lg-risk' }, '!'), 'High labor-rights risk'),
    h('span', { class: 'lg' }, h('b', { class: 'lg-fog' }, '?'), 'Suppliers you can’t see'),
  );
}

export { STATUS_TEXT, STATUS };
