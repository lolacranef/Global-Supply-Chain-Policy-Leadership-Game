// Operation: lab origin test (enforces a forced-labor import ban).
// Paperwork can lie; the material itself can't. Customs labs compare a sample's isotope ratios
// and trace elements with reference samples from known origins (as U.S. customs does for cotton
// and minerals). Match each seized sample to the origin whose fingerprint it fits: if it fits the
// flagged region, the declaration was false and the shipment is stopped.

import { fill, h } from '../dom.js';
import { icon } from '../viz/icons.js';
import { opShell, resultView, pick, shuffle, int } from './common.js';

const TIME = 55;
const ORIGINS = {
  battery: ['DR Congo', 'Zambia', 'Australia', 'Indonesia'],
  solar: ['Xinjiang, China', 'Inner Mongolia, China', 'Norway', 'Malaysia'],
  magnet: ['Kachin, Myanmar', 'Jiangxi, China', 'Western Australia', 'California, U.S.'],
  chip: ['Penang, Malaysia', 'Hunan, China', 'Bavaria, Germany', 'Kyushu, Japan'],
};
const MARKERS = [
  { id: 'sr', label: '⁸⁷Sr/⁸⁶Sr', fmt: (v) => v.toFixed(4), lo: 0.7050, step: 0.0012, width: 0.0020 },
  { id: 'trace', label: 'Trace element (ppm)', fmt: (v) => v.toFixed(0), lo: 40, step: 26, width: 44 },
  { id: 'o', label: 'δ¹⁸O (‰)', fmt: (v) => v.toFixed(1), lo: -4, step: 1.5, width: 2.5 },
];

/**
 * @param {{ chain: string, chainName: string, onDone: (score: number) => void }} o
 */
export function labtestOp({ chain, chainName, onDone }) {
  const names = ORIGINS[chain] ?? ORIGINS.battery;
  // Each origin's reference range per marker: overlapping rungs of a ladder shuffled per marker, so
  // one marker rarely settles it; the combination does.
  const ref = Object.fromEntries(names.map((n) => [n, {}]));
  for (const m of MARKERS) {
    shuffle(names).forEach((n, k) => {
      const lo = m.lo + k * m.step;
      ref[n][m.id] = [lo, lo + m.width];
    });
  }
  const flagged = names[0];
  const n = int(3, 4);
  const samples = Array.from({ length: n }, (_, i) => {
    const truth = i === 0 ? flagged : pick(names);
    const declared = truth === flagged ? pick(names.slice(1)) : Math.random() < 0.7 ? truth : pick(names);
    const fits = (v, nm) => MARKERS.every((m) => v[m.id] >= ref[nm][m.id][0] && v[m.id] <= ref[nm][m.id][1]);
    let values;
    for (let t = 0; t < 80; t++) {
      values = Object.fromEntries(MARKERS.map((m) => {
        const [lo, hi] = ref[truth][m.id];
        return [m.id, lo + (0.05 + 0.9 * Math.random()) * (hi - lo)];
      }));
      // Keep only readings that fit the true origin and no other.
      if (names.filter((nm) => fits(values, nm)).length === 1) break;
    }
    return { id: `S-${int(1000, 9999)}`, truth, declared, values, answer: null };
  });
  shuffle(samples);
  let done = false;
  const shell = opShell({
    label: 'Lab origin test', iconName: 'intel', eyebrow: `Operation · Lab origin test · ${chainName}`,
    title: 'Where did this material really come from?', time: TIME, onTimeout: () => finish(),
  });
  const { overlay, body } = shell;

  function draw() {
    fill(body,
      h('p', { class: 'op-brief' }, 'Match each sample to the origin whose reference ranges it fits on ', h('b', {}, 'all three'), ` markers. ${flagged} is under the ban: a sample that fits it was mislabeled.`),
      h('table', { class: 'lab-ref' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Reference origin'), MARKERS.map((m) => h('th', { class: 'num' }, m.label)))),
        h('tbody', {}, names.map((nm) => h('tr', { class: nm === flagged ? 'flagged' : '' },
          h('td', {}, nm === flagged ? h('b', {}, `${nm} · banned`) : nm),
          MARKERS.map((m) => h('td', { class: 'num mono' }, `${m.fmt(ref[nm][m.id][0])} to ${m.fmt(ref[nm][m.id][1])}`)))))),
      h('div', { class: 'ct-grid' }, samples.map((s) => h('div', { class: 'own-card lab-sample' },
        h('div', { class: 'oc-name mono' }, icon('intel', 13), ` Sample ${s.id}`),
        h('div', { class: 'small muted' }, `Declared origin: ${s.declared}`),
        h('div', { class: 'oc-stakes' }, MARKERS.map((m) => h('span', {}, h('i', {}, m.label), h('b', { class: 'mono' }, m.fmt(s.values[m.id]))))),
        h('div', { class: 'lab-pick' }, names.map((nm) => h('button', {
          class: `chip${s.answer === nm ? ' on' : ''}`, 'aria-pressed': String(s.answer === nm),
          onclick: () => { s.answer = nm; draw(); },
        }, nm)))))),
      h('div', { class: 'op-actions' },
        h('span', { class: 'muted small' }, `${samples.filter((s) => s.answer).length} of ${samples.length} samples matched`),
        h('button', { class: 'primary', onclick: () => finish() }, 'Send the lab report')));
  }

  function finish() {
    if (done) return;
    done = true;
    shell.stop();
    const right = samples.filter((s) => s.answer === s.truth).length;
    const score = right / samples.length;
    const caught = samples.filter((s) => s.truth === flagged && s.answer === flagged).length;
    const total = samples.filter((s) => s.truth === flagged).length;
    fill(body, ...resultView({
      score, unit: 'samples matched', overlay, onDone,
      text: `You matched ${right} of ${samples.length} samples and exposed ${caught} of ${total} mislabeled shipments from ${flagged}. ${score < 1 ? `About ${Math.round(50 * (1 - score))}% of banned goods will still slip through.` : 'The ban will be airtight.'}`,
      details: h('div', { class: 'debrief' }, samples.map((s) => h('div', { class: 'debrief-doc' },
        h('b', {}, `Sample ${s.id}`),
        h('ul', {}, h('li', { class: s.answer === s.truth ? 'caught' : 'missed' },
          h('span', { class: 'db-mark' }, s.answer === s.truth ? icon('check', 14) : icon('warn', 14)),
          h('span', {}, `Really from ${s.truth}${s.declared !== s.truth ? ` (declared ${s.declared})` : ''}. ${s.answer ? `You said ${s.answer}.` : 'Not matched.'}`)))))),
    }));
  }

  draw();
  return overlay;
}
