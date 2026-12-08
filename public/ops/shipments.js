// Operation: mass-balance trace (powers supplier audits and disclosure laws).
// Follow one lot of material upstream through the plants that made it, using trade records the
// way supply-chain investigators do: the delivery that fed a lot must be the right material,
// must have arrived before the lot was made, and must be big enough to yield it (a plant only
// gets so much output from each tonne in). Each tier you match maps one more tier of the chain.

import { fill, h } from '../dom.js';
import { icon } from '../viz/icons.js';
import { opShell, resultView, pick, shuffle, int, kitFor } from './common.js';

const TIME = 60;
const SUPPLIERS = ['Kasai Basin Concentrates', 'Western Region Poly Materials', 'Upland Ore Brokers', 'Straits Materials Trading', 'Eastgate Refining Co.', 'Highfield Metals', 'Copper Kite Trading', 'Morning Tide Resources', 'Stonebridge Minerals', 'Saffron Hill Industrial', 'Amber Coast Commodities', 'Quiet Water Processing'];
const DAY = 864e5;
const fmt = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/**
 * @param {{ chain: string, chainName: string, onDone: (score: number) => void }} o
 */
export function shipmentsOp({ chain, chainName, onDone }) {
  const kit = kitFor(chain);
  const tiers = kit.tiers;
  let lot = { item: `Finished ${chainName.toLowerCase()} goods`, qty: int(300, 900), date: Date.UTC(2026, int(6, 10), int(1, 27)), site: 'Your importer' };
  const steps = [];
  for (const t of tiers) {
    const r = t.ratio[0] + Math.random() * (t.ratio[1] - t.ratio[0]);
    const need = lot.qty / r;
    const arrive = lot.date - int(8, 30) * DAY;
    const right = { supplier: pick(SUPPLIERS), item: t.item, qty: Math.round(need * (1 + Math.random() * 0.08)), date: arrive, right: true, why: 'Right material, arrived in time, and big enough to yield the lot.' };
    const late = { supplier: pick(SUPPLIERS), item: t.item, qty: Math.round(need * (1.05 + Math.random() * 0.2)), date: lot.date + int(3, 20) * DAY, why: 'Arrived after the lot had already shipped: it can’t be in it.' };
    const smallQty = Math.round(need * (0.4 + Math.random() * 0.2));
    const small = { supplier: pick(SUPPLIERS), item: t.item, qty: smallQty, date: lot.date - int(10, 40) * DAY, why: `Too small: even at the best yield it makes at most ${Math.round(smallQty * t.ratio[1])} t, short of the ${lot.qty} t lot.` };
    const wrong = { supplier: pick(SUPPLIERS), item: pick(kit.decoyItems), qty: Math.round(need * (1 + Math.random() * 0.2)), date: lot.date - int(5, 30) * DAY, why: 'Wrong material: this plant uses it, but not to make this product.' };
    const options = shuffle([right, ...shuffle([late, small, wrong]).slice(0, int(2, 3))]);
    steps.push({ site: t.site, lot, ratio: t.ratio, options, tries: 0 });
    lot = { item: t.item, qty: right.qty, date: right.date, site: right.supplier };
  }
  const source = Math.random() < 0.7 ? kit.flagged : pick(['an audited mine', 'a certified recycler']);
  const results = [];
  let i = 0;
  let done = false;
  const shell = opShell({
    label: 'Mass-balance trace', iconName: 'ship', eyebrow: `Operation · Mass-balance trace · ${chainName}`,
    title: 'Follow the material upstream', time: TIME, onTimeout: () => finish(),
  });
  const { overlay, body } = shell;

  function draw(flash) {
    const st = steps[i];
    const pct = (x) => `${Math.round(x * 100)}%`;
    fill(body,
      h('p', { class: 'op-brief' }, 'Which delivery fed this lot? It must be the ', h('b', {}, 'right material'), ', arrive ', h('b', {}, 'before'), ' the lot shipped, and be ', h('b', {}, 'big enough'), ` at the plant’s yield. Tier ${i + 1} of ${steps.length}.`),
      h('div', { class: 'own-grid' },
        h('div', {},
          h('div', { class: 'doc-col-head' }, h('b', {}, 'The lot you’re tracing')),
          h('div', { class: 'own-card' },
            h('div', { class: 'oc-name' }, `${st.lot.qty.toLocaleString('en-US')} t · ${st.lot.item}`),
            h('div', { class: 'small' }, `Shipped ${fmt(st.lot.date)} by ${st.site} (${st.lot.site === 'Your importer' ? 'your supplier' : st.lot.site})`),
            h('div', { class: 'small muted' }, `Yield at a ${st.site.toLowerCase()}: ${pct(st.ratio[0])}–${pct(st.ratio[1])} of input weight comes out as product.`))),
        h('div', {},
          h('div', { class: 'doc-col-head' }, h('b', {}, `Deliveries into the ${st.site.toLowerCase()}`), h('span', {}, `${st.options.length} on record`)),
          h('div', { class: `own-options${flash ? ' shake' : ''}` }, st.options.map((o) => h('button', {
            class: `own-card${o.tried ? ' tried' : ''}`, disabled: Boolean(o.tried), onclick: () => choose(o),
          },
          h('div', { class: 'oc-name' }, o.supplier),
          h('div', { class: 'oc-stakes' },
            h('span', {}, h('i', {}, 'Material'), h('b', {}, o.item)),
            h('span', {}, h('i', {}, 'Tonnes'), h('b', { class: 'mono' }, o.qty.toLocaleString('en-US'))),
            h('span', {}, h('i', {}, 'Arrived'), h('b', { class: 'mono' }, fmt(o.date))))))))));
  }

  function choose(o) {
    if (done) return;
    const st = steps[i];
    if (o.right) {
      results.push(st.tries === 0 ? 1 : 0.5);
      return advance();
    }
    o.tried = true;
    st.tries++;
    shell.penalty(5);
    if (st.tries >= 2) {
      results.push(0);
      return advance();
    }
    draw(true);
  }
  function advance() {
    i++;
    if (i >= steps.length) return finish();
    draw(false);
  }

  function finish() {
    if (done) return;
    done = true;
    shell.stop();
    while (results.length < steps.length) results.push(0);
    const score = results.reduce((a, b) => a + b, 0) / steps.length;
    fill(body, ...resultView({
      score, unit: 'trace quality', overlay, onDone,
      text: score >= 0.6
        ? `Mass balance holds all the way up. The material traces back to ${source}.`
        : 'The paper trail broke partway. Only the nearest tier will be mapped this round.',
      details: h('div', { class: 'debrief' }, steps.map((st, k) => h('div', { class: 'debrief-doc' },
        h('b', {}, `Tier ${k + 1} · ${st.site}`),
        h('ul', {}, st.options.map((o) => h('li', { class: o.right ? (results[k] ? 'caught' : 'missed') : 'false' },
          h('span', { class: 'db-mark' }, o.right ? icon('check', 14) : '×'),
          h('span', {}, h('b', {}, `${o.supplier}: `), o.why))))))),
    }));
  }

  draw(false);
  return overlay;
}
