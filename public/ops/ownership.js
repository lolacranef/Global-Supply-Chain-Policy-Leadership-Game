// Operation: beneficial-ownership trace (powers supplier audits and disclosure laws).
// Starting from a supplier, follow control up through holding companies to the real
// owner. At each layer, pick who actually controls the entity:
//   - the holder of most votes, not necessarily most shares (dual-class structures);
//   - nominees and trustees hold shares for someone else: follow them to their principal.
// A clean trace maps the chain to the mine. All entities are fictional.

import { fill, h } from '../dom.js';
import { pick, shuffle, int } from './common.js';
import { icon } from '../viz/icons.js';

const TIME = 60;

const NAMES = ['Silverline', 'Harbor Crest', 'Orient Bridge', 'Blue Mesa', 'Golden Delta', 'Northstar', 'Crescent Rock', 'Jade Gate', 'Westbrook', 'Summit Ridge', 'Pearl Strait', 'Iron Lantern', 'Cedar Point', 'Red Lotus', 'Grand Meridian', 'Falcon Reach', 'Amber Coast', 'Kestrel Bay', 'Twin Peaks', 'Lotus Harbour', 'Saffron Hill', 'Obsidian', 'Verdant Isle', 'Eastgate', 'Morning Tide', 'Copper Kite', 'Highfield', 'Bright Anchor', 'Quiet Water', 'Stonebridge'];
const SUFFIX = ['Holdings Ltd', 'Capital Ltd', 'Investments Inc.', 'Ventures Ltd', 'Resources Group', 'Industrial Ltd', 'International Ltd', 'Trading FZE', 'Partners LP', 'Enterprises Pte Ltd', 'Asset Management Ltd', 'Commodities SA'];
const JURIS = ['Hong Kong', 'British Virgin Islands', 'Cayman Islands', 'Singapore', 'Delaware, U.S.', 'Luxembourg', 'Dubai (DIFC)', 'Cyprus', 'Netherlands', 'Mauritius', 'Seychelles', 'Labuan, Malaysia', 'Panama', 'Marshall Islands', 'Jersey', 'Liechtenstein'];
const SUPPLIERS = {
  battery: ['Lualaba Cobalt Refining SARL · DR Congo', 'Kolwezi Hydroxide Works SARL · DR Congo', 'Katanga Basin Metals SA · DR Congo'],
  solar: ['Northwest Crystal Silicon Co. · China', 'Western Region Poly Materials · China', 'Tarim Silicon Industrial Co. · China'],
  magnet: ['Border Valley Separation Co. · Myanmar', 'Upland Rare Earth Processing · Laos', 'Northern Hills Oxide Co. · Myanmar'],
  chip: ['Straits Assembly Services Sdn Bhd · Malaysia', 'Kulim Test & Pack Sdn Bhd · Malaysia', 'Batu Packaging Subcontract · Malaysia'],
};
const UBOS = [
  { name: 'Private individual (name withheld) · Hong Kong resident' },
  { name: 'Provincial state-owned assets commission' },
  { name: 'Private individual (name withheld) · Dubai resident' },
  { name: 'Military-affiliated industrial conglomerate' },
  { name: 'Family office of a mining magnate (name withheld)' },
  { name: 'Politically exposed person: a deputy minister’s spouse' },
  { name: 'Sanctioned oligarch (name withheld)' },
  { name: 'Regional governor’s business partner (name withheld)' },
];
const PASSIVE = ['Global index fund (passive holder)', 'Sovereign pension fund (passive)', 'Employee share scheme', 'Public free float', 'University endowment (passive)'];

function entity(used) {
  let name;
  do name = `${pick(NAMES)} ${pick(SUFFIX)}`; while (used.has(name));
  used.add(name);
  return { name, juris: pick(JURIS) };
}
const ubo = (not = []) => ({ name: pick(UBOS.filter((u) => !not.includes(u.name))).name, juris: '' });
const passive = () => ({ name: pick(PASSIVE), juris: '' });

/**
 * One layer of the trace: who really controls the entity above it. Each kind is a real
 * concealment technique, so the same rule never repeats layer after layer.
 */
const KINDS = {
  // Most votes wins, plainly.
  simple(used, final) {
    const correct = final ? ubo() : entity(used);
    const a = int(51, 70);
    const b = Math.floor((100 - a) * 0.6);
    return { correct, opts: [
      { ...correct, shares: a, votes: a, note: pick(['Direct shareholder.', 'Direct shareholder since incorporation.', 'Registered shareholder.']), right: true },
      { ...(final ? ubo([correct.name]) : entity(used)), shares: b, votes: b, note: pick(['Direct shareholder. Same registered address as the company’s auditor.', 'Direct shareholder. Its director also sits on the supplier’s board.', 'Direct shareholder. Recently bought in.']), right: false },
      { ...passive(), shares: 100 - a - b, votes: 100 - a - b, note: 'Direct shareholder.', right: false },
    ] };
  },
  // Nominee holds the shares for a hidden principal.
  nominee(used, final) {
    const correct = final ? ubo() : entity(used);
    const nom = final ? { name: 'Professional nominee director service', juris: pick(JURIS) } : entity(used);
    const s1 = int(55, 70);
    return { correct, opts: [
      { ...nom, shares: s1, votes: s1, note: pick([`Registered agent address shared with 2,000+ companies. Filing shows it holds its stake on trust for ${correct.name}.`, `Declares itself a bare nominee. A side letter names ${correct.name} as beneficiary.`]), right: false },
      { ...correct, shares: 0, votes: 0, note: pick(['No shares in its own name. Named as principal behind a nominee arrangement in a disclosure filing.', 'Holds nothing directly. A leaked side letter makes it the nominee’s beneficiary.']), right: true },
      { ...(final ? ubo([correct.name]) : entity(used)), shares: 100 - s1, votes: 100 - s1, note: 'Direct shareholder.', right: false },
    ] };
  },
  // Dual-class shares: few shares, most votes.
  dualclass(used, final) {
    const correct = final ? ubo() : entity(used);
    const sh = int(18, 32);
    return { correct, opts: [
      { ...passive(), shares: 100 - sh - 10, votes: int(10, 18), note: 'Holds Class B shares: one-tenth vote each.', right: false },
      { ...correct, shares: sh, votes: int(70, 82), note: 'Holds Class A shares: ten votes each.', right: true },
      { ...(final ? ubo([correct.name]) : entity(used)), shares: 10, votes: int(5, 9), note: 'Direct shareholder.', right: false },
    ] };
  },
  // A golden share: a tiny stake with the right to appoint the board.
  golden(used, final) {
    const correct = final ? ubo() : entity(used);
    const big = int(60, 75);
    return { correct, opts: [
      { ...(final ? passive() : entity(used)), shares: big, votes: big, note: 'Ordinary shares. The articles strip them of any say over board appointments.', right: false },
      { ...correct, shares: 1, votes: 1, note: 'Holds the single “golden share”: the right to appoint and remove every director and veto any sale.', right: true },
      { ...(final ? ubo([correct.name]) : entity(used)), shares: 99 - big, votes: 99 - big, note: 'Direct shareholder.', right: false },
    ] };
  },
  // Contractual control (a variable-interest structure): zero shares, total control.
  contract(used, final) {
    const correct = final ? ubo() : entity(used);
    const holder = final ? { name: 'Local citizen holding shares on paper (name withheld)', juris: '' } : entity(used);
    return { correct, opts: [
      { ...holder, shares: 100, votes: 100, note: 'Owns every share, but has pledged them and signed over all voting rights under an exclusive services agreement.', right: false },
      { ...correct, shares: 0, votes: 0, note: 'Owns no shares. Holds the exclusive services, equity-pledge and proxy-voting agreements, and books all the profits.', right: true },
      { ...(final ? ubo([correct.name]) : entity(used)), shares: 0, votes: 0, note: 'Lender to the company. No voting rights.', right: false },
    ] };
  },
  // Family members each under the 25% disclosure line, acting in concert.
  family(used, final) {
    const surname = pick(['Tan', 'Okafor', 'Haddad', 'Varga', 'Lim', 'Mendes', 'Petrov', 'Nair']);
    const correct = { name: `The ${surname} family (acting in concert)`, juris: '' };
    const a = int(19, 24), b = int(15, 22), c = int(12, 18);
    const rest = 100 - a - b - c;
    return { correct, opts: [
      { ...correct, shares: a + b + c, votes: a + b + c, note: `Three relatives hold ${a}%, ${b}% and ${c}%, each under the 25% disclosure line, and vote together under a family agreement.`, right: true },
      { ...(final ? passive() : entity(used)), shares: rest, votes: rest, note: 'Largest single registered holder.', right: false },
      { ...(final ? ubo() : entity(used)), shares: 0, votes: 0, note: 'Named as “chairman” in a trade brochure. No shares or votes on file.', right: false },
    ] };
  },
  // Two small holders that are both owned by the same parent.
  split(used, final) {
    const correct = final ? ubo() : entity(used);
    const a = entity(used), b = entity(used);
    const sa = int(26, 32), sb = int(22, 28);
    const big = 100 - sa - sb;
    return { correct, opts: [
      { ...(final ? passive() : entity(used)), shares: big, votes: big, note: 'Largest single registered holder.', right: false },
      { ...correct, shares: 0, votes: sa + sb, note: `Owns 100% of both ${a.name} (${sa}%) and ${b.name} (${sb}%): together, a majority.`, right: true },
      { ...a, shares: sa, votes: sa, note: 'Direct shareholder. Wholly owned subsidiary.', right: false },
    ] };
  },
  // A trust: the trustee holds; the protector, who can fire the trustee, controls.
  trust(used, final) {
    const correct = final ? ubo() : entity(used);
    const trustee = { name: `${pick(['Meridian', 'Harbor', 'Alpine', 'Coral'])} Trustees Ltd`, juris: pick(['Jersey', 'Liechtenstein', 'Cayman Islands']) };
    const s1 = int(60, 80);
    return { correct, opts: [
      { ...trustee, shares: s1, votes: s1, note: 'Licensed trustee of a discretionary trust. Acts on the protector’s instructions.', right: false },
      { ...correct, shares: 0, votes: 0, note: 'Protector of the trust: can replace the trustee at will and must approve every vote.', right: true },
      { ...passive(), shares: 100 - s1, votes: 100 - s1, note: 'Direct shareholder.', right: false },
    ] };
  },
};

/** Build one layer: the true controller plus decoys, with clues. */
function makeLayer(kind, used, final) {
  const { correct, opts } = KINDS[kind](used, final);
  return { options: shuffle(opts), correct, kind };
}

/**
 * @param {{ chain: string, chainName: string, onDone: (score: number) => void }} o
 */
export function ownershipOp({ chain, chainName, onDone }) {
  const used = new Set();
  // 3 to 5 layers, each a different concealment technique, never the same mix twice running.
  const LAYERS = int(3, 5);
  const kinds = shuffle(Object.keys(KINDS)).slice(0, LAYERS);
  // A family bloc is a set of people, so it can only be the last link.
  const fam = kinds.indexOf('family');
  if (fam >= 0 && fam !== LAYERS - 1) [kinds[fam], kinds[LAYERS - 1]] = [kinds[LAYERS - 1], kinds[fam]];
  const layers = kinds.map((k, i) => makeLayer(k, used, i === LAYERS - 1));
  const trail = [{ name: pick(SUPPLIERS[chain] ?? SUPPLIERS.battery), juris: '' }];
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
    fill(body,      h('p', { class: 'op-brief' }, 'Follow ', h('b', {}, 'control'), ', not just shares. Read the notes: nominees and trustees act for someone else, golden shares and contracts can beat a majority, and related holders add up.'),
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
