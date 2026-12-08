// Operation: front-company network (powers supplier audits and disclosure laws).
// A flagged producer keeps selling under new names. Compare the corporate registry entries of the
// suppliers on your list with the flagged firm's: a shared director, phone number or street address
// ties a company to it. A shared registered agent or incorporation city means little on its own:
// one agent can serve thousands of unrelated firms. Pick out the fronts.

import { fill, h } from '../dom.js';
import { icon } from '../viz/icons.js';
import { opShell, resultView, pick, shuffle, int, sample } from './common.js';

const TIME = 55;
const FIRMS = ['Lotus Bay Supply', 'Bright Anchor Trading', 'Verdant Isle Materials', 'Twin Peaks Industrial', 'Kestrel Bay Metals', 'Obsidian Resources', 'Eastgate Commodities', 'Highfield Export', 'Morning Tide Trading', 'Copper Kite Supply', 'Amber Coast Industrial', 'Saffron Hill Materials', 'Stonebridge Export', 'Quiet Water Trading'];
const PEOPLE = ['Chen Wei', 'Amara Okafor', 'Rustam Aliyev', 'Lina Haddad', 'Daniel Varga', 'Mei Lin Tan', 'Joseph Mbeki', 'Ivan Petrov', 'Sofia Mendes', 'Arjun Nair', 'Kofi Mensah', 'Hana Sato'];
const STREETS = ['14 Harbour Road', '88 Queensway', '3 Marina Boulevard', '27 Jalan Sultan', '61 Nathan Road', 'Unit 9, Free Zone Tower', '5 Rue du Rhône', '120 Ocean Drive'];
const AGENTS = ['Offshore Formations Ltd', 'Pacific Corporate Services', 'Global Registered Agents Inc.'];
const CITIES = ['Hong Kong', 'Dubai', 'Singapore', 'Labuan'];
const phone = () => `+${int(60, 99)} ${int(100, 999)} ${int(1000, 9999)}`;

/**
 * @param {{ chain: string, chainName: string, onDone: (score: number) => void }} o
 */
export function networkOp({ chainName, onDone }) {
  const names = shuffle(FIRMS);
  const target = {
    name: `${names.pop()} (flagged)`, director: pick(PEOPLE), phone: phone(), address: `${pick(STREETS)}, ${pick(CITIES)}`,
    agent: pick(AGENTS), city: pick(CITIES),
  };
  const fresh = () => ({ director: pick(PEOPLE.filter((p) => p !== target.director)), phone: phone(), address: `${pick(STREETS.filter((s) => !target.address.startsWith(s)))}, ${pick(CITIES)}` });
  const nFronts = int(2, 3);
  const firms = [];
  for (let i = 0; i < 7; i++) {
    const front = i < nFronts;
    const f = { name: names.pop(), ...fresh(), agent: pick(AGENTS), city: pick(CITIES), front, links: [] };
    if (front) {
      // A front shares one or two strong identifiers with the flagged firm.
      for (const k of sample(['director', 'phone', 'address'], int(1, 2))) {
        f[k] = target[k];
        f.links.push(k);
      }
    } else if (Math.random() < 0.7) {
      // Decoys share only weak identifiers: the same mass-market agent or city.
      f.agent = target.agent;
      f.city = target.city;
    }
    firms.push(f);
  }
  shuffle(firms);
  const chosen = new Set();
  let done = false;
  const shell = opShell({
    label: 'Front-company network', iconName: 'network', eyebrow: `Operation · Front-company network · ${chainName}`,
    title: 'Which suppliers are fronts?', time: TIME, onTimeout: () => finish(),
  });
  const { overlay, body } = shell;
  const LABEL = { director: 'Director', phone: 'Phone', address: 'Address', agent: 'Registered agent', city: 'Incorporated in' };
  const row = (k, v, same) => h('div', { class: `nw-row${same ? ' same' : ''}` }, h('i', {}, LABEL[k]), h('b', {}, v));

  function draw() {
    fill(body,
      h('p', { class: 'op-brief' }, 'Select every supplier tied to the flagged firm. A shared ', h('b', {}, 'director, phone or address'), ' links them; a shared registered agent or city alone does not. Wrong picks count against you.'),
      h('div', { class: 'own-grid' },
        h('div', {},
          h('div', { class: 'doc-col-head' }, h('b', {}, 'Flagged producer')),
          h('div', { class: 'own-card nw-target' }, h('div', { class: 'oc-name' }, icon('warn', 13), ` ${target.name}`),
            ['director', 'phone', 'address', 'agent', 'city'].map((k) => row(k, target[k], false)))),
        h('div', {},
          h('div', { class: 'doc-col-head' }, h('b', {}, 'Suppliers on your list'), h('span', {}, `${chosen.size} selected`)),
          h('div', { class: 'own-options' }, firms.map((f, i) => {
            const on = chosen.has(i);
            return h('button', {
              class: `own-card${on ? ' picked' : ''}`, 'aria-pressed': String(on),
              onclick: () => { if (on) chosen.delete(i); else chosen.add(i); draw(); },
            }, h('div', { class: 'oc-name' }, f.name),
            ['director', 'phone', 'address', 'agent', 'city'].map((k) => row(k, f[k], false)),
            on ? h('span', { class: 'chip' }, 'Front') : null);
          })))),
      h('div', { class: 'op-actions' }, h('span', {}),
        h('button', { class: 'primary', onclick: () => finish() }, 'File the network map')));
  }

  function finish() {
    if (done) return;
    done = true;
    shell.stop();
    const hits = [...chosen].filter((i) => firms[i].front).length;
    const falses = chosen.size - hits;
    const score = Math.max(0, Math.min(1, (hits - 0.5 * falses) / nFronts));
    fill(body, ...resultView({
      score, unit: 'network mapped', overlay, onDone,
      text: `You exposed ${hits} of ${nFronts} fronts${falses ? ` and wrongly accused ${falses} genuine supplier${falses > 1 ? 's' : ''}` : ''}. ${score >= 0.6 ? 'Auditors can follow the network down to the mine.' : 'Some fronts are still selling. Only the nearest tier will be mapped this round.'}`,
      details: h('div', { class: 'debrief' }, firms.map((f, i) => h('div', { class: 'debrief-doc' },
        h('b', {}, `${f.name} · ${f.front ? 'front' : 'genuine'}`),
        h('ul', {}, h('li', { class: f.front === chosen.has(i) ? 'caught' : f.front ? 'missed' : 'false' },
          h('span', { class: 'db-mark' }, f.front === chosen.has(i) ? icon('check', 14) : icon('warn', 14)),
          h('span', {}, f.front
            ? `Shares the flagged firm’s ${f.links.map((k) => LABEL[k].toLowerCase()).join(' and ')}.`
            : f.agent === target.agent ? 'Only the same registered agent and city: thousands of firms share those.' : 'No link to the flagged firm.')))))),
    }));
  }

  draw();
  return overlay;
}
