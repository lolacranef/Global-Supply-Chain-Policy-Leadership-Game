// Operation: container risk targeting (enforces a forced-labor import ban).
// Customs can't open every box. Eight containers arrive; the inspection budget covers only a few.
// Pick which to open from the risk indicators real targeting units use: transshipment through a
// known laundering hub, a price far below market, a first-time shipper, a vague description, a
// consignee that just changed. Banned cargo usually shows several flags at once; one flag alone
// is often innocent.

import { fill, h } from '../dom.js';
import { icon } from '../viz/icons.js';
import { opShell, resultView, pick, shuffle, int, kitFor } from './common.js';

const TIME = 50;
const SHIPPERS = ['Evergreen Pacific Export', 'Silk Road Industrial Trading', 'Coastline Minerals Co.', 'Harmony Materials Ltd', 'Bluewater Commodities', 'Sunrise Metals Trading', 'Prime Source Export', 'Meridian Raw Materials', 'Golden Gate Industrial', 'Lotus Bay Supply', 'Northwind Export Co.', 'Delta Crest Trading'];
const CLEAN_ORIGINS = ['Australia', 'Canada', 'Chile', 'Norway', 'Japan', 'Germany', 'South Korea', 'Brazil'];

const FLAGS = {
  route: (k) => ({ label: `Routed via ${pick(k.launder)}`, why: 'Transshipment through a known laundering hub for this material.' }),
  price: () => ({ label: `Priced ${int(35, 55)}% below market`, why: 'A price far below market suggests coerced labor or a related-party sale.' }),
  newShipper: () => ({ label: 'First-ever shipment', why: 'A brand-new shipper with no history: a common front.' }),
  vague: () => ({ label: 'Vague goods description', why: 'Generic wording that keeps the cargo off the ban’s product list.' }),
  consignee: () => ({ label: 'Consignee changed after loading', why: 'Switching the buyer mid-voyage hides who really ordered the goods.' }),
};

/**
 * @param {{ chain: string, chainName: string, onDone: (score: number) => void }} o
 */
export function containersOp({ chain, chainName, onDone }) {
  const kit = kitFor(chain);
  const banned = int(2, 3);
  const budget = banned + 1;
  const keys = Object.keys(FLAGS);
  const boxes = shuffle(Array.from({ length: 8 }, (_, i) => {
    const bad = i < banned;
    // Banned cargo always shows a strong signal (a laundering route or a below-market price) plus
    // one to three others. Innocent cargo shows up to two weak or single signals, never both strong.
    let picked;
    if (bad) picked = [pick(['route', 'price']), ...shuffle(keys).slice(0, int(1, 3))];
    else {
      picked = shuffle(keys).slice(0, Math.random() < 0.35 ? 2 : Math.random() < 0.6 ? 1 : 0);
      if (picked.includes('route') && picked.includes('price')) picked.pop();
    }
    const flags = [...new Set(picked)].map((k) => FLAGS[k](kit));
    return {
      id: `${pick(['MSKU', 'CMAU', 'OOLU', 'TGHU'])} ${int(100000, 999999)}`,
      shipper: pick(SHIPPERS),
      from: pick([...kit.launder, ...CLEAN_ORIGINS]),
      flags, bad,
    };
  }));
  const chosen = new Set();
  let done = false;
  const shell = opShell({
    label: 'Container risk targeting', iconName: 'doc', eyebrow: `Operation · Container risk targeting · ${chainName}`,
    title: 'Which containers do you open?', time: TIME, onTimeout: () => finish(),
  });
  const { overlay, body } = shell;

  function draw() {
    fill(body,
      h('p', { class: 'op-brief' }, `Eight ${chainName} containers are at the port and you can open only `, h('b', {}, String(budget)), `. Some carry goods made with forced labor. Banned cargo usually shows several flags, and almost always a laundering route or a below-market price. Innocent cargo can show a flag or two.`),
      h('div', { class: 'ct-grid' }, boxes.map((b, i) => {
        const on = chosen.has(i);
        return h('button', {
          class: `own-card ct-box${on ? ' picked' : ''}`, 'aria-pressed': String(on),
          onclick: () => {
            if (on) chosen.delete(i);
            else if (chosen.size < budget) chosen.add(i);
            draw();
          },
        },
        h('div', { class: 'oc-name mono' }, icon('doc', 13), ` ${b.id}`),
        h('div', { class: 'small' }, b.shipper, h('span', { class: 'muted' }, ` · declared origin ${b.from}`)),
        b.flags.length
          ? h('ul', { class: 'ct-flags' }, b.flags.map((f) => h('li', {}, icon('warn', 12), ` ${f.label}`)))
          : h('div', { class: 'small muted' }, 'No risk indicators.'),
        on ? h('span', { class: 'chip' }, 'Inspect') : null);
      })),
      h('div', { class: 'op-actions' },
        h('span', { class: 'muted small' }, `${chosen.size} of ${budget} inspections assigned`),
        h('button', { class: 'primary', disabled: chosen.size === 0, onclick: () => finish() }, 'Open the containers')));
  }

  function finish() {
    if (done) return;
    done = true;
    shell.stop();
    const caught = [...chosen].filter((i) => boxes[i].bad).length;
    const score = caught / banned;
    fill(body, ...resultView({
      score, unit: 'banned cargo caught', overlay, onDone,
      text: `You opened ${chosen.size} containers and seized ${caught} of ${banned} banned shipments. ${score < 1 ? `About ${Math.round(50 * (1 - score))}% of banned goods will still slip through.` : 'The ban will be airtight.'}`,
      details: h('div', { class: 'debrief' }, boxes.map((b, i) => h('div', { class: 'debrief-doc' },
        h('b', {}, `${b.id} · ${b.bad ? 'banned cargo' : 'clean'}`),
        h('ul', {},
          h('li', { class: b.bad ? (chosen.has(i) ? 'caught' : 'missed') : chosen.has(i) ? 'false' : 'caught' },
            h('span', { class: 'db-mark' }, b.bad === chosen.has(i) ? icon('check', 14) : icon('warn', 14)),
            h('span', {}, b.bad ? (chosen.has(i) ? 'Opened and seized.' : 'Not opened: it got through.') : chosen.has(i) ? 'Opened: nothing found, an inspection wasted.' : 'Left alone, rightly.')),
          ...b.flags.map((f) => h('li', {}, h('span', { class: 'db-mark' }, '·'), h('span', {}, h('b', {}, `${f.label}: `), f.why))))))),
    }));
  }

  draw();
  return overlay;
}
