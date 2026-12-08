// World events: one per round. `start` runs when the round opens (players react to it);
// `resolve` runs after everyone's policies take effect. `trump` links a scenario in the
// Trump profile, which drives the U.S. when no player controls it. `hints` nudge computer
// players toward relevant policies.

import { NODES } from './data.js';

const ASIA_LON = 60;

export const EVENTS = [
  {
    id: 'cobalt-expose',
    title: 'Child labor found in cobalt mines',
    category: 'Ethics',
    icon: '⛏️',
    art: 'mine',
    focus: [26.5, -10.7], // map focus [lon, lat] for the intelligence briefing
    place: 'Katanga, DR Congo',
    text: 'An investigation documents children digging cobalt in artisanal mines in Katanga, DR Congo. The cobalt feeds refiners that supply most of the world’s battery cells.',
    bullets: [
      'Katanga cobalt mines are now publicly flagged as high risk.',
      'At the end of the round, any country still importing that cobalt takes a consumer backlash (Ethics −5).',
    ],
    start(w) {
      w.reveal('b0-drc');
    },
    resolve(w) {
      for (const c of w.countries()) {
        if (w.availability(c, w.node('b0-drc')).a > 0) w.adjust(c, 'ethics', -5, 'Consumer backlash over cobalt sourcing');
      }
    },
    hints: { forcedLaborBan: { battery: 2.5 }, audit: { battery: 1.5 } },
  },
  {
    id: 'rare-earth-licensing',
    title: 'Beijing tightens rare-earth licensing',
    category: 'Disruption',
    icon: '🧲',
    art: 'magnet',
    focus: [116.4, 39.9], // map focus [lon, lat] for the intelligence briefing
    place: 'Beijing, China',
    text: 'China’s commerce ministry adds licensing requirements for heavy rare-earth exports, citing the West’s “excess capacity” tariffs. Magnet shipments to defense suppliers slow.',
    bullets: [
      'Chinese magnet-chain exports run at 80% this round while licences are processed.',
      'If China is computer-run, it decides whether to turn licensing into export controls.',
    ],
    start(w) {
      for (const node of w.nodesWhere((n) => n.chain === 'magnet' && n.owner === 'CN')) w.disrupt(node.id, 0.8, 1);
    },
    trump: 'rare-earths-cut-off',
    hints: { stockpile: { magnet: 2 }, invest: { magnet: 2 }, joinClub: 1.5, exportControl: { magnet: 3, onlyCN: true } },
  },
  {
    id: 'tariffs-struck-down',
    title: 'Court strikes down U.S. tariffs',
    category: 'Trade',
    icon: '⚖️',
    art: 'court',
    focus: [-77.0, 38.9], // map focus [lon, lat] for the intelligence briefing
    place: 'Washington, D.C.',
    text: 'A federal appeals panel rules the U.S. tariff program unlawful. Collection must stop. Washington has to decide whether to rebuild its tariffs under other statutes.',
    bullets: ['All U.S. tariffs are reset to zero at the start of this round.'],
    start(w) {
      w.clearTariffs('US');
    },
    trump: 'forced-labor-tariffs',
    hints: { tariff: 0.5 },
  },
  {
    id: 'shipping-chokepoints',
    title: 'Red Sea and Hormuz shipping disrupted',
    category: 'Logistics',
    icon: '🚢',
    art: 'ship',
    focus: [43.3, 12.6], // map focus [lon, lat] for the intelligence briefing
    place: 'Bab-el-Mandeb Strait',
    text: 'Attacks on tankers and container ships force carriers around the Cape of Good Hope. Freight rates triple and Asian shipments arrive weeks late.',
    bullets: ['Imports from Asian facilities arrive at 75% this round and next (your own facilities are unaffected).'],
    start(w) {
      for (const node of w.nodesWhere((n) => n.loc[0] > ASIA_LON)) w.disrupt(node.id, 0.75, 2, true);
    },
    trump: 'oil-120',
    hints: { stockpile: 2, invest: 1, diplomacy: 0.5 },
  },
  {
    id: 'xinjiang-solar',
    title: 'Solar polysilicon tied to forced labor',
    category: 'Ethics',
    icon: '☀️',
    art: 'solar',
    focus: [87.6, 43.8], // map focus [lon, lat] for the intelligence briefing
    place: 'Xinjiang, China',
    text: 'New research traces polysilicon from Xinjiang plants into modules sold worldwide, including panels assembled in Southeast Asia. Investors and customs agencies take notice.',
    bullets: [
      'The Xinjiang polysilicon plants are now publicly flagged.',
      'At the end of the round, countries still importing from them take reputational damage (Ethics −6).',
    ],
    start(w) {
      w.reveal('s0-xj');
    },
    resolve(w) {
      for (const c of w.countries()) {
        if (c !== 'CN' && w.availability(c, w.node('s0-xj')).a > 0) w.adjust(c, 'ethics', -6, 'Reputational damage over solar sourcing');
      }
    },
    hints: { forcedLaborBan: { solar: 3 }, audit: { solar: 1.5 } },
  },
  {
    id: 'ai-chip-race',
    title: 'The AI chip race heats up',
    category: 'Technology',
    icon: '💾',
    art: 'chip',
    focus: [121.0, 24.8], // map focus [lon, lat] for the intelligence briefing
    place: 'Hsinchu, Taiwan',
    text: 'Demand for AI accelerators explodes. Chipmakers lobby to sell to every market while security officials push for tighter controls.',
    bullets: ['At the end of the round, countries with chip-supply security below 60% lose Prosperity −3.'],
    resolve(w) {
      for (const c of w.countries()) {
        if (w.chainSecurity(c, 'chip') < 0.6) w.adjust(c, 'prosperity', -3, 'Missed the AI chip boom');
      }
    },
    trump: 'blackwell-for-beijing',
    hints: { invest: { chip: 2 }, joinClub: 1, exportControl: { chip: 1 } },
  },
  {
    id: 'inflation-spike',
    title: 'Inflation spikes worldwide',
    category: 'Economy',
    icon: '📈',
    art: 'chart',
    focus: [-0.1, 51.5], // map focus [lon, lat] for the intelligence briefing
    place: 'Global markets',
    text: 'Consumer prices jump as shipping, energy and component costs pass through. Voters blame trade barriers.',
    bullets: ['At the end of the round, each country loses Prosperity in proportion to the tariffs it charges on imports.'],
    resolve(w) {
      for (const c of w.countries()) {
        const hit = Math.round(w.importTariff(c) * 25);
        if (hit > 0) w.adjust(c, 'prosperity', -hit, 'Tariffs fed inflation');
      }
    },
    trump: 'hot-cpi',
    hints: { liftTariffs: 2, diplomacy: 1 },
  },
  {
    id: 'magnet-maker-trouble',
    title: 'Western magnet makers near collapse',
    category: 'Disruption',
    icon: '🏭',
    art: 'factory',
    focus: [11.6, 48.1], // map focus [lon, lat] for the intelligence briefing
    place: 'Western Europe',
    text: 'Unable to compete on price, magnet plants outside China warn they may shut. Foreign buyers circle.',
    bullets: [
      'Magnet plants outside China run at half capacity for two rounds.',
      'The disruption is cancelled for any country that builds magnet capacity this round.',
    ],
    start(w) {
      for (const node of w.nodesWhere((n) => n.chain === 'magnet' && n.stage === 2 && n.owner !== 'CN')) w.disrupt(node.id, 0.5, 2);
    },
    resolve(w, actions) {
      for (const [c, list] of Object.entries(actions)) {
        if (list.some((a) => a.type === 'invest' && a.chain === 'magnet')) {
          for (const node of w.nodesWhere((n) => n.chain === 'magnet' && n.owner === c)) w.undisrupt(node.id);
        }
      }
    },
    trump: 'strategic-company',
    hints: { invest: { magnet: 2.5 } },
  },
  {
    id: 'disclosure-push',
    title: 'Investors demand supply-chain disclosure',
    category: 'Transparency',
    icon: '📊',
    art: 'doc',
    focus: [4.35, 50.85], // map focus [lon, lat] for the intelligence briefing
    place: 'Brussels, Belgium',
    text: 'Brussels fines a large U.S. platform and finalizes its due-diligence rules. Global investors start pricing in opaque supply chains.',
    bullets: [
      'At the end of the round, countries with Transparency below 50 lose Prosperity −4.',
      'Countries at 65 or above gain Prosperity +2.',
    ],
    resolve(w) {
      for (const c of w.countries()) {
        const t = w.metric(c, 'transparency');
        if (t < 50) w.adjust(c, 'prosperity', -4, 'Higher capital costs for opaque supply chains');
        else if (t >= 65) w.adjust(c, 'prosperity', 2, 'Investors reward transparency');
      }
    },
    trump: 'brussels-fine',
    hints: { dueDiligence: 2.5, audit: 2 },
  },
  {
    id: 'typhoon',
    title: 'Typhoon hits Southeast Asian factories',
    category: 'Logistics',
    icon: '🌀',
    art: 'storm',
    focus: [103.5, 8.0], // map focus [lon, lat] for the intelligence briefing
    place: 'Malaysia and Vietnam',
    text: 'A super typhoon floods industrial parks in Malaysia and Vietnam, home to chip packaging and solar plants.',
    bullets: ['Malaysian and Vietnamese facilities run at 40% for two rounds.'],
    start(w) {
      for (const node of w.nodesWhere((n) => n.owner === 'MYS' || n.owner === 'VNM')) w.disrupt(node.id, 0.4, 2);
    },
    trump: 'bond-market-revolt',
    hints: { stockpile: { chip: 2, solar: 1 }, invest: { chip: 1.5, solar: 1 } },
  },
];

// Added disruption and ethical-sourcing crises.
const MORE_EVENTS = [
  {
    id: 'taiwan-quake',
    title: 'Earthquake halts Taiwan’s chip fabs',
    category: 'Disruption',
    icon: '⚠️',
    art: 'chip',
    focus: [121.0, 24.8],
    place: 'Hsinchu, Taiwan',
    text: 'A magnitude-7 earthquake off Taiwan’s east coast forces Hsinchu fabs to evacuate cleanrooms and scrap wafers in process. Most of the world’s leading-edge chips come from a few square kilometres.',
    bullets: [
      'Taiwanese fabs run at 50% and advanced-packaging plants at 60% this round.',
      'Recovery is quick, but anyone without stockpiles or other suppliers feels it now.',
    ],
    start(w) {
      w.disrupt('c1-twn', 0.5, 1);
      w.disrupt('c2-twn', 0.6, 1);
    },
    hints: { stockpile: { chip: 2.5 }, invest: { chip: 1.5 } },
  },
  {
    id: 'penang-debt-bondage',
    title: 'Debt bondage at chip test plants',
    category: 'Ethics',
    icon: '🧾',
    art: 'person',
    focus: [100.3, 5.4],
    place: 'Penang, Malaysia',
    text: 'Auditors find migrant workers at Penang assembly-and-test plants paying recruitment fees worth a year’s wages, with employers holding their passports. The plants test chips for brands worldwide.',
    bullets: [
      'Penang assembly-and-test plants are now publicly flagged.',
      'At the end of the round, countries still sourcing from them take a reputational hit (Ethics −4).',
    ],
    start(w) {
      w.reveal('c2-mys');
    },
    resolve(w) {
      for (const c of w.countries()) {
        if (w.availability(c, w.node('c2-mys')).a > 0) w.adjust(c, 'ethics', -4, 'Reputational damage over debt bondage in chip testing');
      }
    },
    hints: { forcedLaborBan: { chip: 2 }, audit: { chip: 2 }, dueDiligence: 1 },
  },
  {
    id: 'gallium-controls',
    title: 'China restricts gallium and germanium exports',
    category: 'Disruption',
    icon: '🔒',
    art: 'exportControl',
    focus: [112.5, 37.8],
    place: 'Shanxi, China',
    text: 'Beijing requires export licences for gallium and germanium, two chipmaking metals it refines almost all of. Chipmakers and defense suppliers scramble for inventory.',
    bullets: ['Chinese gallium and germanium exports run at 60% this round and next (China’s own fabs are unaffected).'],
    start(w) {
      w.disrupt('c0-cn', 0.6, 2, true);
    },
    hints: { stockpile: { chip: 2 }, invest: { chip: 1.5 }, joinClub: 1.5, diplomacy: 0.5 },
  },
  {
    id: 'kachin-conflict',
    title: 'Conflict rare earths from Myanmar',
    category: 'Ethics',
    icon: '⛏️',
    art: 'mine',
    focus: [97.5, 25.6],
    place: 'Kachin State, Myanmar',
    text: 'Fighting spreads across Kachin State, where militia-controlled mines leach heavy rare earths with acid that runs straight into rivers. Most of the ore crosses into China for separation.',
    bullets: [
      'The Kachin mines are publicly flagged and run at 50% for two rounds.',
      'At the end of the round, countries still importing their output take a reputational hit (Ethics −5).',
    ],
    start(w) {
      w.reveal('m0-mmr');
      w.disrupt('m0-mmr', 0.5, 2);
    },
    resolve(w) {
      for (const c of w.countries()) {
        if (w.availability(c, w.node('m0-mmr')).a > 0) w.adjust(c, 'ethics', -5, 'Reputational damage over conflict rare earths');
      }
    },
    hints: { forcedLaborBan: { magnet: 2.5 }, audit: { magnet: 2 } },
  },
  {
    id: 'atacama-water',
    title: 'Water dispute halts Atacama lithium',
    category: 'Disruption',
    icon: '💧',
    art: 'mine',
    focus: [-68.2, -23.5],
    place: 'Salar de Atacama, Chile',
    text: 'Indigenous communities win an injunction over brine pumping that is drying wetlands around the Salar de Atacama. Lithium output stalls while regulators review water permits.',
    bullets: [
      'Atacama lithium brine runs at 40% for two rounds.',
      'Suppliers that look low-risk on labor can still carry social and environmental risk.',
    ],
    start(w) {
      w.disrupt('b0-chl', 0.4, 2);
    },
    hints: { stockpile: { battery: 1.5 }, invest: { battery: 1 }, dueDiligence: 1 },
  },
];
EVENTS.push(...MORE_EVENTS);

// Default ("fixed") order: disruptions and sourcing scandals first; trade and macro shocks last.
const ORDER = [
  'cobalt-expose', 'rare-earth-licensing', 'shipping-chokepoints', 'xinjiang-solar', 'taiwan-quake', 'penang-debt-bondage',
  'gallium-controls', 'kachin-conflict', 'typhoon', 'atacama-water', 'disclosure-push', 'magnet-maker-trouble',
  'ai-chip-race', 'tariffs-struck-down', 'inflation-spike',
];
EVENTS.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
if (EVENTS.some((e) => !ORDER.includes(e.id))) throw new Error('events: every event needs a place in ORDER');

export const getEvent = (id) => EVENTS.find((e) => e.id === id);

// Sanity: every node id referenced above exists.
for (const id of ['b0-drc', 's0-xj', 'c1-twn', 'c2-twn', 'c2-mys', 'c0-cn', 'm0-mmr', 'b0-chl']) if (!NODES.some((n) => n.id === id)) throw new Error(`events: missing node ${id}`);
