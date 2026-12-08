// Supplier-tier diagram: Tier 3 (raw) → Tier 2 (processing) → Tier 1 (components) → you.
// Each block is a supplier sized by share; unmapped suppliers are one hatched "?" block.

import { s, h, withTip } from '../dom.js';
import { STATUS_TEXT } from './map.js';

/** Black or white text, whichever reads better on a fill. */
export function inkOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#0b0f14' : '#ffffff';
}

const W = 1000;
const H0 = 380;
const COL_X = [40, 300, 560];
const COL_W = 200;
const YOU_X = 840;
const TOP = 46;
const AVAIL_H = H0 - TOP - 14;
const pct = (x) => `${Math.round(x * 100)}%`;

export function renderTiers({ view, chain, countries, chainMeta, tierLabels, riskHigh }) {
  const colorOf = Object.fromEntries(countries.map((c) => [c.id, c.color]));
  const viewer = countries.find((c) => c.id === view.country);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H0}`, class: 'tiers', role: 'img', 'aria-label': `Supplier tiers for ${chainMeta.name}` });
  svg.append(s('defs', {},
    s('pattern', { id: 'hatch', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      s('rect', { width: 8, height: 8, fill: '#efe8da' }), s('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: '#d9cfba', 'stroke-width': 3 }))));

  const blocks = [[], [], []];
  for (let st = 0; st < 3; st++) {
    const items = view.nodes.filter((n) => n.chain === chain && n.stage === st && n.share > 0).sort((a, b) => b.share - a.share);
    const fog = view.hidden.find((x) => x.chain === chain && x.stage === st && x.share > 0);
    const total = items.reduce((a, n) => a + n.share, 0) + (fog?.share ?? 0);
    const gap = 4;
    const count = items.length + (fog ? 1 : 0);
    const usable = AVAIL_H - gap * (count - 1);
    let y = TOP;
    for (const n of items) {
      const bh = Math.max(18, (n.share / total) * usable);
      blocks[st].push({ n, y, h: bh });
      y += bh + gap;
    }
    if (fog) blocks[st].push({ fog, y, h: Math.max(30, (fog.share / total) * usable) });
    svg.append(s('text', { x: COL_X[st] + COL_W / 2, y: 24, class: 'tier-head' }, tierLabels[st]));
  }
  svg.append(s('text', { x: YOU_X + 60, y: 24, class: 'tier-head' }, viewer ? viewer.short : 'Buyer'));
  // Minimum block heights can push a crowded tier past the base height: grow to fit.
  const bottom = Math.max(...blocks.flat().map((b) => b.y + b.h), H0 - 14);
  const H = Math.ceil(bottom + 14);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

  // Links between tiers
  const links = s('g', { class: 'tier-links' });
  const link = (x1, y1, x2, y2, w, cls) => {
    const mx = (x1 + x2) / 2;
    links.append(s('path', { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, 'stroke-width': Math.max(1, w * 22).toFixed(1), class: cls }));
  };
  for (let st = 0; st < 2; st++) {
    for (const a of blocks[st]) {
      for (const b of blocks[st + 1]) {
        if (b.fog) continue;
        const aShare = a.fog ? a.fog.flowing : a.n.share * a.n.a;
        const blocked = a.n?.a === 0 || b.n.a === 0;
        const w = (a.fog ? a.fog.share : a.n.share) * b.n.share;
        if (w < 0.01) continue;
        link(COL_X[st] + COL_W, a.y + a.h / 2, COL_X[st + 1], b.y + b.h / 2, blocked ? w * 0.6 : Math.min(w, aShare * b.n.share),
          a.fog ? 'tl unknown' : blocked ? 'tl blocked' : 'tl');
      }
    }
  }
  const youY = TOP + (bottom - TOP) / 2;
  for (const b of blocks[2]) {
    if (b.fog) continue;
    link(COL_X[2] + COL_W, b.y + b.h / 2, YOU_X, youY, b.n.share * (b.n.a || 0.4), b.n.a === 0 ? 'tl blocked' : 'tl');
  }
  svg.append(links);

  // Blocks
  for (let st = 0; st < 3; st++) {
    for (const b of blocks[st]) {
      const x = COL_X[st];
      if (b.fog) {
        const g = s('g', { class: 'tier-fog', tabindex: 0 },
          s('rect', { x, y: b.y, width: COL_W, height: b.h, rx: 6, fill: 'url(#hatch)' }),
          s('text', { x: x + COL_W / 2, y: b.y + b.h / 2 + 5, class: 'tier-fog-label' }, `? Unknown suppliers · ${pct(b.fog.share)}`));
        withTip(g, () => [h('strong', {}, 'Unmapped suppliers'), h('div', {}, `${b.fog.count} facilities, ${pct(b.fog.share)} of this tier.`), h('div', { class: 'tip-muted' }, 'Their labor-rights risk still counts toward your Ethics score.')]);
        svg.append(g);
        continue;
      }
      const n = b.n;
      const color = colorOf[n.owner] ?? '#8d8674';
      const g = s('g', { class: `tier-block st-${n.status}`, tabindex: 0 },
        s('rect', { x, y: b.y, width: COL_W, height: b.h, rx: 6, class: 'tb-bg' }),
        s('rect', { x, y: b.y, width: 6, height: b.h, rx: 2, fill: color }),
        b.h >= 18 ? s('text', { x: x + 14, y: b.y + Math.min(b.h / 2 + 5, 17), class: 'tb-label' }, `${n.ownerName} · ${pct(n.share)}`) : null,
        b.h >= 36 ? s('text', { x: x + 14, y: b.y + 33, class: 'tb-sub' }, n.label.length > 30 ? `${n.label.slice(0, 29)}…` : n.label) : null,
        n.risk >= riskHigh ? s('g', { class: `risk-badge${n.flagged ? ' flagged' : ''}` },
          s('path', { d: `M${x + COL_W - 16},${b.y + 4} l7,12 h-14 z` }), s('text', { x: x + COL_W - 16, y: b.y + 14.5 }, '!')) : null,
        n.a === 0 ? s('text', { x: x + COL_W - 10, y: b.y + b.h - 6, class: 'tb-blocked' }, n.status === 'banned' ? 'BANNED' : n.status === 'building' ? 'BUILDING' : 'BLOCKED') : null,
      );
      withTip(g, () => [
        h('strong', {}, n.label),
        h('div', {}, `${n.ownerName} · ${pct(n.share)} of tier`),
        h('div', {}, STATUS_TEXT[n.status] ?? n.status),
        h('div', {}, n.risk >= riskHigh ? `⚠ High labor-rights risk (${pct(n.risk)})` : `Labor-rights risk: ${pct(n.risk)}`),
        n.note ? h('div', { class: 'tip-muted' }, n.note) : null,
      ]);
      svg.append(g);
    }
  }

  if (viewer) {
    const ink = inkOn(viewer.color); // label ink inside a categorical fill
    svg.append(s('g', { class: 'tier-you', fill: ink },
      s('rect', { x: YOU_X, y: youY - 40, width: 120, height: 80, rx: 10, fill: viewer.color }),
      s('text', { x: YOU_X + 60, y: youY - 4, class: 'ty-name' }, viewer.short),
      s('text', { x: YOU_X + 60, y: youY + 18, class: 'ty-sub' }, `security ${Math.round(view.chains[chain].security)}`)));
  }
  return svg;
}
