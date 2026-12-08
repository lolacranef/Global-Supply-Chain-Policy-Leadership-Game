// World events: one per round. `start` runs when the round opens (players react to it);
// `resolve` runs after everyone's policies take effect. `trump` links a scenario in the
// Trump profile, which drives the U.S. when no player controls it. `hints` nudge computer
// players toward relevant policies.

import { NODES } from './data.js';
import { EVENT_TERRITORY, getTerritory } from './territory.js';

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
      for (const node of w.nodesWhere((n) => n.chain === 'magnet' && n.owner === 'CN')) w.disrupt(node.id, 0.8, 1, true); // exports only: licensing doesn't starve China's own plants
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

// ---------------------------------------------------------------------------------
// Dilemmas: each crisis framed as one hard call with three responses. Each response is
// two real policies (so it plugs straight into the policy desk). `$rival` resolves on the
// client to the player's main rival from the payoff matrix.
const D = (label, tag, text, actions) => ({ label, tag, text, actions });
export const DILEMMAS = {
  'cobalt-expose': { q: 'Children are digging the cobalt in your batteries. What do you do?', options: [
    D('Cut it off', 'Ethics first', 'Ban the flagged cobalt and fund audits so the ban actually bites. Batteries get dearer.', [{ type: 'forcedLaborBan', chain: 'battery' }, { type: 'audit', chain: 'battery' }]),
    D('Clean it up', 'Transparency', 'Make companies trace and disclose their suppliers. Slower, but supply keeps flowing while mines are fixed.', [{ type: 'audit', chain: 'battery' }, { type: 'dueDiligence' }]),
    D('Secure supply', 'Resilience', 'Stockpile batteries and build your own mines. Cheap on principle; the backlash may land anyway.', [{ type: 'stockpile', chain: 'battery' }, { type: 'invest', chain: 'battery', stage: 0 }]),
  ] },
  'rare-earth-licensing': { q: 'Beijing is squeezing magnet exports. Who blinks first?', options: [
    D('Hit back', 'Escalate', 'Tariffs and chip export controls on your rival. Leverage now, retaliation risk later.', [{ type: 'tariff', target: '$rival' }, { type: 'exportControl', chain: 'chip', target: '$rival' }]),
    D('Band together', 'Alliance', 'Join the minerals club and stockpile magnets. Members shield each other from controls.', [{ type: 'joinClub' }, { type: 'stockpile', chain: 'magnet' }]),
    D('Build at home', 'Resilience', 'Fund rare-earth separation at home and stockpile meanwhile. Expensive, slow, durable.', [{ type: 'invest', chain: 'magnet', stage: 1 }, { type: 'stockpile', chain: 'magnet' }]),
  ] },
  'shipping-chokepoints': { q: 'Ships are detouring around Africa. How do you keep goods moving?', options: [
    D('Buffer', 'Stockpile', 'Stockpile batteries and chips to ride out the delays.', [{ type: 'stockpile', chain: 'battery' }, { type: 'stockpile', chain: 'chip' }]),
    D('Reshore', 'Resilience', 'Build battery-cell and chip-packaging plants closer to home.', [{ type: 'invest', chain: 'battery', stage: 2 }, { type: 'invest', chain: 'chip', stage: 2 }]),
    D('De-escalate', 'Diplomacy', 'Lower trade tensions with your rival so whatever capacity is left flows to you.', [{ type: 'diplomacy', target: '$rival' }, { type: 'liftTariffs', target: '$rival' }]),
  ] },
  'xinjiang-solar': { q: 'Your solar panels may be made with forced labor.', options: [
    D('Ban and enforce', 'Ethics first', 'Ban the flagged polysilicon and trace the supply chain to stop relabelled imports.', [{ type: 'forcedLaborBan', chain: 'solar' }, { type: 'audit', chain: 'solar' }]),
    D('Disclose everything', 'Transparency', 'Force disclosure and audit solar. Shines a light without cutting supply overnight.', [{ type: 'dueDiligence' }, { type: 'audit', chain: 'solar' }]),
    D('Build clean', 'Resilience', 'Ban it and fund clean polysilicon at home. Costly, but it ends the dependence.', [{ type: 'forcedLaborBan', chain: 'solar' }, { type: 'invest', chain: 'solar', stage: 0 }]),
  ] },
  'taiwan-quake': { q: 'Taiwan’s fabs are down and chips are being rationed.', options: [
    D('Stockpile', 'Buffer', 'Draw down reserves and join the club to share whatever supply exists.', [{ type: 'stockpile', chain: 'chip' }, { type: 'joinClub' }]),
    D('Build fabs', 'Resilience', 'Subsidize wafer fabs at home and stockpile until they come online.', [{ type: 'invest', chain: 'chip', stage: 1 }, { type: 'stockpile', chain: 'chip' }]),
    D('Hoard', 'Escalate', 'Keep your chips at home with export controls. Allies will remember.', [{ type: 'exportControl', chain: 'chip', target: 'ALL' }, { type: 'stockpile', chain: 'chip' }]),
  ] },
  'penang-debt-bondage': { q: 'Migrant workers testing your chips are trapped in debt bondage.', options: [
    D('Ban', 'Ethics first', 'Ban imports from the flagged plants and audit the chip chain.', [{ type: 'forcedLaborBan', chain: 'chip' }, { type: 'audit', chain: 'chip' }]),
    D('Remediate', 'Transparency', 'Make buyers repay recruitment fees through due-diligence rules and audits.', [{ type: 'audit', chain: 'chip' }, { type: 'dueDiligence' }]),
    D('Bring it home', 'Resilience', 'Build packaging and test capacity at home; audit the rest.', [{ type: 'invest', chain: 'chip', stage: 2 }, { type: 'audit', chain: 'chip' }]),
  ] },
  'gallium-controls': { q: 'China is rationing the metals chipmaking depends on.', options: [
    D('Retaliate', 'Escalate', 'Tariffs and chip export controls on your rival. Tit for tat.', [{ type: 'exportControl', chain: 'chip', target: '$rival' }, { type: 'tariff', target: '$rival' }]),
    D('Ally up', 'Alliance', 'Join the minerals club and stockpile chips while partners share supply.', [{ type: 'joinClub' }, { type: 'stockpile', chain: 'chip' }]),
    D('Refine at home', 'Resilience', 'Fund gallium and germanium refining at home, stockpile meanwhile.', [{ type: 'invest', chain: 'chip', stage: 0 }, { type: 'stockpile', chain: 'chip' }]),
  ] },
  'kachin-conflict': { q: 'Rare earths from a war zone are inside your magnets.', options: [
    D('Ban conflict minerals', 'Ethics first', 'Ban the flagged mines and trace the magnet chain.', [{ type: 'forcedLaborBan', chain: 'magnet' }, { type: 'audit', chain: 'magnet' }]),
    D('Trace them', 'Transparency', 'Map every tier and make companies disclose. Knowledge before bans.', [{ type: 'audit', chain: 'magnet' }, { type: 'dueDiligence' }]),
    D('Find new mines', 'Resilience', 'Fund clean rare-earth mining and join the club for partners’ supply.', [{ type: 'invest', chain: 'magnet', stage: 0 }, { type: 'joinClub' }]),
  ] },
  'typhoon': { q: 'A typhoon has flooded the factories that test chips and make solar cells.', options: [
    D('Buffer', 'Stockpile', 'Stockpile chips and solar to bridge the outage.', [{ type: 'stockpile', chain: 'chip' }, { type: 'stockpile', chain: 'solar' }]),
    D('Diversify', 'Resilience', 'Build chip packaging and solar modules elsewhere.', [{ type: 'invest', chain: 'chip', stage: 2 }, { type: 'invest', chain: 'solar', stage: 2 }]),
    D('Cooperate', 'Alliance', 'Share supply through the club and reach out to your rival.', [{ type: 'joinClub' }, { type: 'diplomacy', target: '$rival' }]),
  ] },
  'atacama-water': { q: 'Lithium is stalled by a fight over Indigenous water rights.', options: [
    D('Bridge it', 'Stockpile', 'Stockpile batteries and build refining capacity.', [{ type: 'stockpile', chain: 'battery' }, { type: 'invest', chain: 'battery', stage: 1 }]),
    D('Source responsibly', 'Transparency', 'Require disclosure and audits so the next dispute isn’t a surprise.', [{ type: 'dueDiligence' }, { type: 'audit', chain: 'battery' }]),
    D('Diversify', 'Resilience', 'Open new lithium sources and lean on club partners.', [{ type: 'invest', chain: 'battery', stage: 0 }, { type: 'joinClub' }]),
  ] },
  'disclosure-push': { q: 'Investors want to see your whole supply chain. Do you show them?', options: [
    D('Pass the law', 'Transparency', 'A due-diligence law plus battery audits: map one tier every round.', [{ type: 'dueDiligence' }, { type: 'audit', chain: 'battery' }]),
    D('Audit the worst', 'Targeted', 'Skip the law; audit the two riskiest chains to the mine.', [{ type: 'audit', chain: 'solar' }, { type: 'audit', chain: 'magnet' }]),
    D('Stay lean', 'Growth', 'Ignore the pressure and invest in output instead.', [{ type: 'invest', chain: 'chip', stage: 2 }, { type: 'stockpile', chain: 'battery' }]),
  ] },
  'magnet-maker-trouble': { q: 'Your last magnet makers are about to go bankrupt.', options: [
    D('Bail them out', 'Resilience', 'Subsidize magnet plants and stockpile while they recover.', [{ type: 'invest', chain: 'magnet', stage: 2 }, { type: 'stockpile', chain: 'magnet' }]),
    D('Ally', 'Alliance', 'Join the club and co-fund separation with partners.', [{ type: 'joinClub' }, { type: 'invest', chain: 'magnet', stage: 1 }]),
    D('Buy cheap', 'De-escalate', 'Make peace with your rival and buy their magnets.', [{ type: 'liftTariffs', target: '$rival' }, { type: 'diplomacy', target: '$rival' }]),
  ] },
  'ai-chip-race': { q: 'The AI chip race is on. Lead, block or share?', options: [
    D('Choke rivals', 'Escalate', 'Export controls on your rival and new fabs at home.', [{ type: 'exportControl', chain: 'chip', target: '$rival' }, { type: 'invest', chain: 'chip', stage: 1 }]),
    D('Build', 'Resilience', 'Fabs and packaging at home. Expensive and slow, but yours.', [{ type: 'invest', chain: 'chip', stage: 1 }, { type: 'invest', chain: 'chip', stage: 2 }]),
    D('Share', 'Alliance', 'Join the club and talk to your rival. Cheaper chips, less leverage.', [{ type: 'joinClub' }, { type: 'diplomacy', target: '$rival' }]),
  ] },
  'tariffs-struck-down': { q: 'The court just wiped the tariff slate clean.', options: [
    D('Rebuild tariffs', 'Escalate', 'Re-impose tariffs on your rival and stockpile against retaliation.', [{ type: 'tariff', target: '$rival' }, { type: 'stockpile', chain: 'battery' }]),
    D('Seize the reset', 'De-escalate', 'Use the reset to rebuild trust with your rival.', [{ type: 'liftTariffs', target: '$rival' }, { type: 'diplomacy', target: '$rival' }]),
    D('Invest instead', 'Resilience', 'Skip the trade war; build battery and solar capacity.', [{ type: 'invest', chain: 'battery', stage: 2 }, { type: 'invest', chain: 'solar', stage: 2 }]),
  ] },
  'inflation-spike': { q: 'Prices are spiking. Voters want relief.', options: [
    D('Cut costs', 'De-escalate', 'Drop tariffs on your rival and reopen talks: cheaper imports now.', [{ type: 'liftTariffs', target: '$rival' }, { type: 'diplomacy', target: '$rival' }]),
    D('Protect jobs', 'Escalate', 'Tariffs on your rival and subsidies for battery plants.', [{ type: 'tariff', target: '$rival' }, { type: 'invest', chain: 'battery', stage: 2 }]),
    D('Ride it out', 'Buffer', 'Stockpile chips and lean on club partners.', [{ type: 'stockpile', chain: 'chip' }, { type: 'joinClub' }]),
  ] },
};
// Each leader's profile scenarios, linked to the crises they fit (the field is the leader id).
const PROFILE_LINKS = {
  xi: { 'rare-earth-licensing': 'licence-squeeze', 'gallium-controls': 'gallium-ban', 'ai-chip-race': 'chip-blockade', 'xinjiang-solar': 'xinjiang-allegations', 'taiwan-quake': 'quake-opening', 'inflation-spike': 'price-shock' },
  'von-der-leyen': { 'disclosure-push': 'omnibus', 'xinjiang-solar': 'forced-labour-regulation', 'rare-earth-licensing': 'rare-earth-squeeze', 'magnet-maker-trouble': 'magnet-rescue', 'tariffs-struck-down': 'us-tariff-reset', 'ai-chip-race': 'chips-act-two' },
  carney: { 'tariffs-struck-down': 'ottawa-reset', 'rare-earth-licensing': 'minerals-superpower', 'cobalt-expose': 'cobalt-sourcing', 'inflation-spike': 'affordability', 'ai-chip-race': 'sovereign-compute', 'atacama-water': 'lithium-crunch' },
  sheinbaum: { 'tariffs-struck-down': 'usmca-window', 'inflation-spike': 'canasta-basica', 'shipping-chokepoints': 'nearshoring-moment', 'atacama-water': 'litio-para-mexico', 'ai-chip-race': 'chip-corridor', 'xinjiang-solar': 'solar-imports' },
  modi: { 'ai-chip-race': 'semicon-mission', 'rare-earth-licensing': 'magnet-scheme', 'gallium-controls': 'gallium-gap', 'shipping-chokepoints': 'red-sea-navy', 'inflation-spike': 'oil-and-prices', 'xinjiang-solar': 'solar-almm' },
  takaichi: { 'rare-earth-licensing': 'never-again-2010', 'taiwan-quake': 'chip-lifeline', 'gallium-controls': 'gallium-response', 'ai-chip-race': 'semiconductor-revival', 'tariffs-struck-down': 'us-deal-test', 'shipping-chokepoints': 'sea-lanes' },
};
for (const [leader, map] of Object.entries(PROFILE_LINKS)) {
  for (const [ev, scenario] of Object.entries(map)) {
    const e = EVENTS.find((x) => x.id === ev);
    if (!e) throw new Error(`events: profile link to unknown event ${ev}`);
    e[leader] = scenario;
  }
}

for (const e of EVENTS) {
  e.dilemma = DILEMMAS[e.id];
  if (!e.dilemma) throw new Error(`events: missing dilemma for ${e.id}`);
  e.territory = EVENT_TERRITORY[e.id];
  if (!getTerritory(e.territory)) throw new Error(`events: missing territory for ${e.id}`);
}

export const getEvent = (id) => EVENTS.find((e) => e.id === id);

// Sanity: every node id referenced above exists.
for (const id of ['b0-drc', 's0-xj', 'c1-twn', 'c2-twn', 'c2-mys', 'c0-cn', 'm0-mmr', 'b0-chl']) if (!NODES.some((n) => n.id === id)) throw new Error(`events: missing node ${id}`);
