// Operation: customs document check (enforces a forced-labor import ban).
// Three shipments. Each shows the verified record (port call log, AIS track, mill
// certificate) beside what the importer declared (bill of lading, certificate of
// origin). The player flags every declared field that doesn't match. Missed fraud
// lets banned goods leak through; false flags cost points.
// All companies and vessels are fictional.

import { fill, h } from '../dom.js';
import { icon } from '../viz/icons.js';

const TIME = 50;

const GOODS = {
  battery: {
    goods: ['Cobalt hydroxide, 30% Co', 'Cobalt sulphate heptahydrate', 'Crude cobalt concentrate'],
    hs: ['2822.00', '2833.29', '2605.00'],
    wrongHs: ['8507.60', '2836.99', '8105.20'],
    origin: 'DR Congo',
    launder: ['Zambia', 'Tanzania', 'Namibia'],
    producers: ['Lualaba Mineral Traders SARL', 'Kasai Basin Concentrates', 'Copperbelt Ore Holdings'],
    clean: ['Certified Responsible Cobalt Ltd', 'Audited Mine Partners SA'],
    ports: ['Dar es Salaam', 'Durban', 'Lobito'],
    via: ['Port Klang', 'Jebel Ali', 'Colombo'],
  },
  solar: {
    goods: ['Polysilicon, solar grade', 'Monocrystalline silicon wafers', 'Crystalline silicon PV cells'],
    hs: ['2804.61', '3818.00', '8541.42'],
    wrongHs: ['2804.69', '7019.90', '8541.10'],
    origin: 'China (Xinjiang)',
    launder: ['Malaysia', 'Vietnam', 'Thailand'],
    producers: ['Northwest Crystal Silicon Co.', 'Western Region Poly Materials', 'Desert Silicon Industrial'],
    clean: ['Penang Clean Wafer Sdn Bhd', 'Mekong Solar Materials JSC'],
    ports: ['Tianjin', 'Lianyungang', 'Qingdao'],
    via: ['Port Klang', 'Hai Phong', 'Laem Chabang'],
  },
  magnet: {
    goods: ['Sintered NdFeB permanent magnets', 'Rare-earth oxide mix (Nd/Pr)', 'Dysprosium-doped magnet blocks'],
    hs: ['8505.11', '2846.90', '8505.19'],
    wrongHs: ['7326.90', '2846.10', '8504.40'],
    origin: 'Myanmar (Kachin)',
    launder: ['Laos', 'Thailand', 'China'],
    producers: ['Northern Hills Mineral Trading', 'Upland Ore Brokers', 'Border Valley Separation Co.'],
    clean: ['Lynx Point Rare Earths Pty', 'Nordic Magnet Works AB'],
    ports: ['Kyaukphyu', 'Yangon', 'Mandalay inland depot'],
    via: ['Laem Chabang', 'Singapore', 'Hai Phong'],
  },
  chip: {
    goods: ['Packaged integrated circuits', 'Gallium metal, 6N purity', 'Semiconductor test substrates'],
    hs: ['8542.31', '8112.92', '8542.39'],
    wrongHs: ['8471.50', '7601.20', '8534.00'],
    origin: 'Malaysia',
    launder: ['Singapore', 'Philippines', 'Taiwan'],
    producers: ['Batu Packaging Subcontract Sdn Bhd', 'Straits Assembly Services', 'Kulim Test & Pack'],
    clean: ['Audited Assembly Partners Sdn Bhd', 'Lakeside Test Services Ltd'],
    ports: ['Penang', 'Port Klang', 'Kuching'],
    via: ['Singapore', 'Kaohsiung', 'Manila'],
  },
};

const VESSELS = ['MV Coral Meridian', 'MV Northern Lark', 'MV Ardent Bay', 'MV Silver Kestrel', 'MV Hollow Point', 'MV Mira Coast', 'MV Grey Petrel', 'MV Steady Tide', 'MV Jade Horizon', 'MV Cape Ardent', 'MV Bright Fortune', 'MV Ocean Laurel', 'MV Pale Heron', 'MV Iron Duchess'];
const FLAGS = ['Liberia', 'Panama', 'Marshall Islands', 'Malta', 'Singapore', 'Bahamas'];
const CONSIGNEES = ['Atlas Components Import LLC', 'Harbor Gate Trading GmbH', 'Pacific Rim Sourcing Inc.', 'Meridian Industrial Supply', 'Northgate Materials BV', 'Lakeshore Energy Storage Inc.', 'Keystone Solar Distribution', 'Rhine Valley Magnetics GmbH'];
const SHELL_CONSIGNEES = ['Quick Clear Logistics Ltd (incorporated 3 weeks ago)', 'Global Trade Solutions FZE (no website, no staff)', 'Sunrise General Trading (registered at a mailbox)'];
const VAGUE = ['Chemical products, n.e.s.', 'Industrial raw materials', 'Mixed metal goods', 'Spare parts and samples'];
const PREFIX = ['MSKU', 'CMAU', 'OOLU', 'HLXU', 'TGHU', 'SEGU'];
const container = () => `${pick(PREFIX)} ${String(100000 + Math.floor(Math.random() * 899999))}-${Math.floor(Math.random() * 10)}`;

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
const fmtDate = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** One shipment: the verified record, the declaration, and which fields were falsified. */
function makeDoc(g, clean = false) {
  const vessel = pick(VESSELS);
  const imo = `IMO ${9000000 + Math.floor(Math.random() * 900000)}`;
  const k = Math.floor(Math.random() * g.goods.length);
  const loaded = new Date(2026, Math.floor(Math.random() * 10), 1 + Math.floor(Math.random() * 27));
  const weight = 1000 + Math.floor(Math.random() * 8000);
  const unit = 4000 + Math.floor(Math.random() * 30) * 500;
  const truth = {
    vessel, imo, flag: pick(FLAGS),
    port: pick(g.ports), date: fmtDate(loaded), via: pick(g.via),
    goods: g.goods[k], hs: g.hs[k], weight: `${weight.toLocaleString('en-US')} t`,
    value: `US$ ${unit.toLocaleString('en-US')} / t`, container: container(),
    origin: g.origin, producer: pick(g.producers), consignee: pick(CONSIGNEES),
  };
  const declared = { ...truth };
  const FRAUD = {
    origin: () => [pick(g.launder), 'Origin laundering: the certificate names a third country, but the mill certificate traces the material to the original producer region.'],
    producer: () => [pick(g.clean), 'Producer swap: the shipment is attributed to an audited supplier it never came from.'],
    port: () => [truth.via, `Transshipment: the declaration names ${truth.via}, but the port log shows loading at ${truth.port}; ${truth.via} was only a stopover.`],
    hs: () => [g.wrongHs[k], 'Misclassification: the HS code belongs to a different product, which takes the goods outside the ban’s scope.'],
    weight: () => [`${(weight - 180 - Math.floor(Math.random() * 700)).toLocaleString('en-US')} t`, 'Weight discrepancy: the declared weight is lower than the weighed cargo, which can hide an undeclared second lot.'],
    date: () => [fmtDate(new Date(loaded.getTime() - 12 * 864e5)), 'Date mismatch: the declared loading date predates the ban’s entry into force; AIS shows the vessel loading later.'],
    imo: () => [`IMO ${9000000 + Math.floor(Math.random() * 900000)}`, 'Identity mismatch: the IMO number belongs to another vessel, a sign of AIS spoofing or a ship-to-ship transfer.'],
    vessel: () => [pick(VESSELS.filter((v) => v !== vessel)), 'Renamed ship: the IMO number is the same but the name differs, a common way to shed a ship’s record.'],
    flag: () => [pick(FLAGS.filter((f) => f !== truth.flag)), 'Flag hopping: the vessel re-flagged mid-voyage, which often follows a sanctions or labor inspection.'],
    value: () => [`US$ ${Math.round(unit * 0.35).toLocaleString('en-US')} / t`, 'Undervaluation: the declared price is about a third of the invoice price, cutting duties and hiding a related-party sale.'],
    container: () => [container(), 'Container swap: the container number on the bill of lading isn’t the one scanned at loading.'],
    consignee: () => [pick(SHELL_CONSIGNEES), 'Shell consignee: the goods are addressed to a newly formed front with no operations, not the real buyer.'],
    goods: () => [pick(VAGUE), 'Vague description: generic wording that hides what the cargo is, so it dodges the ban’s product list.'],
  };
  // Most shipments carry two to four falsified fields; now and then one is genuinely clean.
  const n = clean ? 0 : 2 + Math.floor(Math.random() * 3);
  const bad = {};
  for (const f of shuffle(Object.keys(FRAUD)).slice(0, n)) {
    const [v, why] = FRAUD[f]();
    if (v === truth[f]) continue;
    declared[f] = v;
    bad[f] = why;
  }
  return { truth, declared, bad };
}

const FIELDS = [
  ['vessel', 'Vessel'], ['imo', 'IMO number'], ['flag', 'Flag'], ['port', 'Port of loading'], ['date', 'Date loaded'],
  ['goods', 'Description of goods'], ['hs', 'HS code'], ['weight', 'Net weight'], ['value', 'Declared value'], ['container', 'Container'],
  ['origin', 'Country of origin'], ['producer', 'Producer'], ['consignee', 'Consignee'],
];

/**
 * @param {{ chain: string, chainName: string, onDone: (score: number) => void }} o
 * @returns {HTMLElement} overlay
 */
export function customsOp({ chain, chainName, onDone }) {
  const g = GOODS[chain] ?? GOODS.battery;
  // Two to four shipments, and sometimes one of them is clean: flag nothing on it.
  const count = 2 + Math.floor(Math.random() * 3);
  const cleanAt = Math.random() < 0.4 ? Math.floor(Math.random() * count) : -1;
  const docs = Array.from({ length: count }, (_, i) => makeDoc(g, i === cleanAt));
  const flags = docs.map(() => new Set());
  let idx = 0;
  let left = TIME;
  let finished = false;
  const totalBad = docs.reduce((a, d) => a + Object.keys(d.bad).length, 0);

  const timerFill = h('span', { class: 'op-timer-fill' });
  const timerText = h('span', { class: 'op-timer-text mono' });
  const body = h('div', { class: 'op-body' });
  const overlay = h('div', { class: 'op-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Customs document check' },
    h('div', { class: 'op-panel' },
      h('div', { class: 'op-head' },
        h('div', {}, h('div', { class: 'eyebrow' }, icon('doc', 14), ` Operation · Customs document check · ${chainName}`),
          h('h2', {}, 'Enforce the import ban at the border')),
        h('div', { class: 'op-timer' }, h('span', { class: 'op-timer-track' }, timerFill), timerText)),
      body));

  const tick = setInterval(() => {
    if (finished) return;
    left -= 0.25;
    if (left <= 0) finish();
    paintTimer();
  }, 250);
  const paintTimer = () => {
    timerFill.style.width = `${Math.max(0, (left / TIME) * 100)}%`;
    timerFill.classList.toggle('low', left <= 10);
    timerText.textContent = `${Math.max(0, Math.ceil(left))}s`;
  };

  function drawDoc() {
    const d = docs[idx];
    const row = (key, label, side) => {
      const v = side === 'truth' ? d.truth[key] : d.declared[key];
      if (side === 'truth') return h('div', { class: 'doc-field' }, h('span', { class: 'df-label' }, label), h('span', { class: 'df-value' }, v));
      const on = flags[idx].has(key);
      return h('button', {
        class: `doc-field flaggable${on ? ' flagged' : ''}`, 'aria-pressed': String(on),
        onclick: () => {
          if (on) flags[idx].delete(key);
          else flags[idx].add(key);
          drawDoc();
        },
      }, h('span', { class: 'df-label' }, label), h('span', { class: 'df-value' }, v), on ? h('span', { class: 'df-flag' }, icon('warn', 14), ' Flagged') : null);
    };
    fill(body,      h('p', { class: 'op-brief' }, `Shipment ${idx + 1} of ${docs.length}. Compare the declaration with the verified record and flag every declared field that doesn’t match. Some shipments are clean. Wrong flags count against you.`),
      h('div', { class: 'doc-grid' },
        h('div', { class: 'doc-col' }, h('div', { class: 'doc-col-head' }, h('b', {}, 'Verified record'), h('span', {}, 'Port log · AIS · mill certificate')),
          FIELDS.map(([k, l]) => row(k, l, 'truth'))),
        h('div', { class: 'doc-col declared' }, h('div', { class: 'doc-col-head' }, h('b', {}, 'Importer’s declaration'), h('span', {}, 'Bill of lading · certificate of origin')),
          FIELDS.map(([k, l]) => row(k, l, 'declared')))),
      h('div', { class: 'op-actions' },
        h('span', { class: 'muted small' }, `${flags[idx].size} flagged on this document`),
        h('button', { class: 'primary', onclick: () => (idx < docs.length - 1 ? (idx++, drawDoc()) : finish()) }, idx < docs.length - 1 ? 'Next shipment' : 'File the report')));
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearInterval(tick);
    let hits = 0;
    let falses = 0;
    docs.forEach((d, i) => {
      for (const f of flags[i]) (d.bad[f] ? hits++ : falses++);
    });
    const score = Math.max(0, Math.min(1, (hits - 0.5 * falses) / Math.max(1, totalBad)));
    const leak = Math.round(50 * (1 - score));
    fill(body,      h('div', { class: 'op-result' },
        h('div', { class: 'op-score' }, h('span', { class: 'mono' }, `${Math.round(score * 100)}%`), h('span', {}, 'enforcement quality')),
        h('p', {}, `You caught ${hits} of ${totalBad} falsified fields${falses ? ` and raised ${falses} false flag${falses > 1 ? 's' : ''}` : ''}. `,
          leak ? `About ${leak}% of banned goods will still slip through.` : 'The ban will be airtight.')),
      h('div', { class: 'debrief' }, docs.map((d, i) => h('div', { class: 'debrief-doc' },
        h('b', {}, `Shipment ${i + 1} · ${d.truth.vessel}`),
        Object.keys(d.bad).length ? null : h('div', { class: 'small muted' }, 'A clean shipment: every field was genuine.'),
        h('ul', {}, Object.entries(d.bad).map(([f, why]) => h('li', { class: flags[i].has(f) ? 'caught' : 'missed' },
          h('span', { class: 'db-mark' }, flags[i].has(f) ? icon('check', 14) : icon('warn', 14)),
          h('span', {}, h('b', {}, `${FIELDS.find((x) => x[0] === f)[1]}: `), why))),
          [...flags[i]].filter((f) => !d.bad[f]).map((f) => h('li', { class: 'false' }, h('span', { class: 'db-mark' }, '×'), h('span', {}, h('b', {}, `${FIELDS.find((x) => x[0] === f)[1]}: `), 'false flag, this field was genuine.'))))))),
      h('div', { class: 'op-actions' }, h('span', {}),
        h('button', { class: 'primary', onclick: () => { overlay.remove(); onDone(score); } }, 'Submit to the cabinet')));
  }

  paintTimer();
  drawDoc();
  return overlay;
}
