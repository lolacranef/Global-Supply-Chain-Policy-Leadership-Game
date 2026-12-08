// Operation: beneficial-ownership trace (powers supplier audits and disclosure laws).
// Starting from a supplier, follow control up through holding companies to the real
// owner. At each layer, pick who actually controls the entity:
//   - the holder of most votes, not necessarily most shares (dual-class structures);
//   - nominees and trustees hold shares for someone else: follow them to their principal.
// A clean trace maps the chain to the mine. All entities are fictional.

import { fill, h } from '../dom.js';
import { icon } from '../viz/icons.js';

const TIME = 55;
const LAYERS = 4;

const NAMES = ['Silverline', 'Harbor Crest', 'Orient Bridge', 'Blue Mesa', 'Golden Delta', 'Northstar', 'Crescent Rock', 'Jade Gate', 'Westbrook', 'Summit Ridge', 'Pearl Strait', 'Iron Lantern', 'Cedar Point', 'Red Lotus', 'Grand Meridian', 'Falcon Reach'];
const SUFFIX = ['Holdings Ltd', 'Capital Ltd', 'Investments Inc.', 'Ventures Ltd', 'Resources Group', 'Industrial Ltd', 'International Ltd'];
const JURIS = ['Hong Kong', 'British Virgin Islands', 'Cayman Islands', 'Singapore', 'Delaware, U.S.', 'Luxembourg', 'Dubai (DIFC)', 'Cyprus', 'Netherlands', 'Mauritius'];
const SUPPLIERS = {
  battery: 'Lualaba Cobalt Refining SARL · DR Congo',
  solar: 'Northwest Crystal Silicon Co. · China',
  magnet: 'Border Valley Separation Co. · Myanmar',
  chip: 'Straits Assembly Services Sdn Bhd · Malaysia',
};
const UBOS = [
  { name: 'Private individual (name withheld) · Hong Kong resident', kind: 'person' },
  { name: 'Provincial state-owned assets commission', kind: 'state' },
  { name: 'Private individual (name withheld) · Dubai resident', kind: 'person' },
  { name: 'Military-affiliated industrial conglomerate', kind: 'state' },
  { name: 'Family office of a mining magnate (name withheld)', kind: 'person' },
];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);

function entity(used) {
  let name;
  do name = `${pick(NAMES)} ${pick(SUFFIX)}`; while (used.has(name));
  used.add(name);
  return { name, juris: pick(JURIS) };
}

/** Build one layer: the true controller plus decoys, with clues. */
function makeLayer(kind, used, final) {
  const correct = final ? { ...pick(UBOS), juris: '' } : entity(used);
  const opts = [];
  if (kind === 'nominee') {
    const nom = final ? { name: 'Professional nominee director service', juris: pick(JURIS) } : entity(used);
    opts.push({ ...nom, shares: 62, votes: 62, note: `Registered agent address shared with 2,000+ companies. Filing shows it holds its stake on trust for ${correct.name}.`, right: false });
    opts.push({ ...correct, shares: 0, votes: 0, note: 'No shares in its own name. Named as principal behind a nominee arrangement in a disclosure filing.', right: true });
    const minor = final ? { name: pick(UBOS.filter((u) => u.name !== correct.name)).name, juris: '' } : entity(used);
    opts.push({ ...minor, shares: 25, votes: 25, note: 'Direct shareholder.', right: false });
  } else if (kind === 'dualclass') {
    const passive = final ? { name: 'Global index fund (passive holder)', juris: '' } : entity(used);
    opts.push({ ...passive, shares: 58, votes: 12, note: 'Holds Class B shares: one-tenth vote each.', right: false });
    opts.push({ ...correct, shares: 30, votes: 74, note: 'Holds Class A shares: ten votes each.', right: true });
    const other = final ? { name: pick(UBOS.filter((u) => u.name !== correct.name)).name, juris: '' } : entity(used);
    opts.push({ ...other, shares: 12, votes: 14, note: 'Direct shareholder.', right: false });
  } else {
    const a = 51 + Math.floor(Math.random() * 20);
    opts.push({ ...correct, shares: a, votes: a, note: 'Direct shareholder.', right: true });
    const b = Math.floor((100 - a) * 0.6);
    const d1 = final ? { name: pick(UBOS.filter((u) => u.name !== correct.name)).name, juris: '' } : entity(used);
    const d2 = final ? { name: 'Employee share scheme', juris: '' } : entity(used);
    opts.push({ ...d1, shares: b, votes: b, note: 'Direct shareholder. Same registered address as the company’s auditor.', right: false });
    opts.push({ ...d2, shares: 100 - a - b, votes: 100 - a - b, note: 'Direct shareholder.', right: false });
  }
  return { options: shuffle(opts), correct };
}

/**
 * @param {{ chain: string, chainName: string, onDone: (score: number) => void }} o
 */
export function ownershipOp({ chain, chainName, onDone }) {
  const used = new Set();
  const kinds = shuffle(['nominee', 'dualclass', 'simple', pick(['nominee', 'dualclass'])]);
  const layers = kinds.map((k, i) => makeLayer(k, used, i === LAYERS - 1));
  const trail = [{ name: SUPPLIERS[chain] ?? SUPPLIERS.battery, juris: '' }];
  const results = [];
  let layer = 0;
  let misses = 0;
  let left = TIME;
  let finished = false;

  const timerFill = h('span', { class: 'op-timer-fill' });
  const timerText = h('span', { class: 'op-timer-text mono' });
  const body = h('div', { class: 'op-body' });
  const overlay = h('div', { class: 'op-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Beneficial-ownership trace' },
    h('div', { class: 'op-panel' },
      h('div', { class: 'op-head' },
        h('div', {}, h('div', { class: 'eyebrow' }, icon('network', 14), ` Operation · Beneficial-ownership trace · ${chainName}`),
          h('h2', {}, 'Who really controls this supplier?')),
        h('div', { class: 'op-timer' }, h('span', { class: 'op-timer-track' }, timerFill), timerText)),
      body));

  const tick = setInterval(() => {
    if (finished) return;
    left -= 0.25;
    if (left <= 0) finish();
    timerFill.style.width = `${Math.max(0, (left / TIME) * 100)}%`;
    timerFill.classList.toggle('low', left <= 10);
    timerText.textContent = `${Math.max(0, Math.ceil(left))}s`;
  }, 250);

  const trailEl = () => h('ol', { class: 'own-trail' }, trail.map((t, i) => h('li', { class: i === 0 ? 'start' : '' },
    h('span', { class: 'ot-n' }, i === 0 ? 'Supplier' : `Layer ${i}`), h('b', {}, t.name), t.juris ? h('span', { class: 'muted small' }, t.juris) : null)));

  function draw(flash) {
    const L = layers[layer];
    const subject = trail[trail.length - 1].name;
    fill(body,      h('p', { class: 'op-brief' }, 'Follow ', h('b', {}, 'control'), ', not just shares: pick the holder with most votes. Nominees and trustees hold shares for someone else; follow them to their principal.'),
      h('div', { class: 'own-grid' },
        h('div', {}, h('div', { class: 'doc-col-head' }, h('b', {}, 'Ownership trail')), trailEl()),
        h('div', {},
          h('div', { class: 'doc-col-head' }, h('b', {}, layer === LAYERS - 1 ? `Final layer: who is the ultimate beneficial owner of ${subject}?` : `Shareholders of ${subject}`), h('span', {}, `Layer ${layer + 1} of ${LAYERS}`)),
          h('div', { class: `own-options${flash ? ' shake' : ''}` }, L.options.map((o) => h('button', {
            class: `own-card${o.tried ? ' tried' : ''}`, disabled: Boolean(o.tried),
            onclick: () => choose(o),
          },
          h('div', { class: 'oc-name' }, o.name),
          o.juris ? h('div', { class: 'muted small' }, o.juris) : null,
          h('div', { class: 'oc-stakes' },
            h('span', {}, h('i', {}, 'Shares'), h('b', { class: 'mono' }, `${o.shares}%`)),
            h('span', {}, h('i', {}, 'Votes'), h('b', { class: 'mono' }, `${o.votes}%`))),
          h('div', { class: 'oc-note' }, o.note)))))));
  }

  function choose(o) {
    if (finished) return;
    if (o.right) {
      results.push(misses === 0 ? 1 : 0.5);
      trail.push({ name: o.name, juris: o.juris });
      misses = 0;
      layer++;
      if (layer >= LAYERS) return finish();
      return draw(false);
    }
    o.tried = true;
    misses++;
    left = Math.max(0, left - 5);
    if (misses >= 2) {
      results.push(0);
      const c = layers[layer].options.find((x) => x.right);
      trail.push({ name: c.name, juris: c.juris });
      misses = 0;
      layer++;
      if (layer >= LAYERS) return finish();
    }
    draw(true);
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearInterval(tick);
    while (results.length < LAYERS) results.push(0);
    const score = results.reduce((a, b) => a + b, 0) / LAYERS;
    for (let i = trail.length; i <= LAYERS; i++) trail.push({ name: layers[i - 1].correct.name, juris: layers[i - 1].correct.juris });
    fill(body,      h('div', { class: 'op-result' },
        h('div', { class: 'op-score' }, h('span', { class: 'mono' }, `${Math.round(score * 100)}%`), h('span', {}, 'trace quality')),
        h('p', {}, score >= 0.6
          ? 'Ownership established. Auditors can follow the chain all the way to the mine.'
          : 'The trail went cold partway. Only the nearest tier will be mapped this round.')),
      h('div', { class: 'doc-col-head' }, h('b', {}, 'Full ownership chain')),
      h('ol', { class: 'own-trail final' }, trail.map((t, i) => h('li', { class: i === 0 ? 'start' : results[i - 1] === 1 ? 'caught' : results[i - 1] ? 'half' : 'missed' },
        h('span', { class: 'ot-n' }, i === 0 ? 'Supplier' : i === LAYERS ? 'Ultimate owner' : `Layer ${i}`), h('b', {}, t.name), t.juris ? h('span', { class: 'muted small' }, t.juris) : null))),
      h('div', { class: 'op-actions' }, h('span', {}),
        h('button', { class: 'primary', onclick: () => { overlay.remove(); onDone(score); } }, 'Submit to the cabinet')));
  }

  draw(false);
  return overlay;
}
