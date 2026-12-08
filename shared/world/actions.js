// Policy actions. Each country enacts ACTIONS_PER_ROUND of these per round.
// Params: target (country id or 'ALL'), chain (chain id or 'all'), stage (0–2).

import { CHAIN_IDS, COUNTRY_IDS, getChain, getCountry } from './data.js';
import { getTerritory } from './territory.js';

export const ACTIONS_PER_ROUND = 2;

export const ACTIONS = [
  {
    id: 'tariff', group: 'Trade', icon: '🧱', label: 'Raise tariffs',
    blurb: 'Add a 25-point tariff on imports from one country. Raises revenue and leverage, but also your import costs, and the target may retaliate.',
    params: ['target'], cost: 0,
  },
  {
    id: 'liftTariffs', group: 'Trade', icon: '🤝', label: 'Lift tariffs',
    blurb: 'Remove your tariffs on one country. Lowers prices and rebuilds trust.',
    params: ['target'], cost: 0,
  },
  {
    id: 'exportControl', group: 'Trade', icon: '⛔', label: 'Export controls',
    blurb: 'Stop your facilities in a chain from supplying a country (or everyone outside your minerals club). Powerful leverage if you dominate a stage; costs you export revenue and trust.',
    params: ['chain', 'targetOrAll'], cost: 0,
  },
  {
    id: 'liftControls', group: 'Trade', icon: '🔓', label: 'Lift export controls',
    blurb: 'Remove all of your export controls.',
    params: [], cost: 0,
  },
  {
    id: 'forcedLaborBan', group: 'Ethics', icon: '🚫', label: 'Forced-labor import ban',
    blurb: 'Block imports from high-risk suppliers in a chain. Only stops suppliers you can see: hidden tiers slip through, so pair it with transparency.',
    params: ['chainOrAll'], cost: 1,
  },
  {
    id: 'dueDiligence', group: 'Transparency', icon: '📜', label: 'Due-diligence & disclosure law',
    blurb: 'Require companies to map and disclose their suppliers. Each round, maps one more tier of your least-mapped chain. Ongoing compliance cost.',
    params: [], cost: 2,
  },
  {
    id: 'audit', group: 'Transparency', icon: '🔎', label: 'Fund supplier audits & traceability',
    blurb: 'Map one chain down to the mine right now, with audits and product passports.',
    params: ['chain'], cost: 3,
  },
  {
    id: 'invest', group: 'Resilience', icon: '🏗️', label: 'Build domestic capacity',
    blurb: 'Subsidize a new plant at one stage of a chain. Comes online next round and grows after that. Expensive, but clean and secure.',
    params: ['chain', 'stage'], cost: 4,
  },
  {
    id: 'stockpile', group: 'Resilience', icon: '📦', label: 'Strategic stockpile',
    blurb: 'Buffer one chain against shortages for three rounds.',
    params: ['chain'], cost: 3,
  },
  {
    id: 'joinClub', group: 'Alliances', icon: '🌐', label: 'Join the critical-minerals club',
    blurb: 'Members share supplier maps and exempt each other from export controls. The club only helps once others join too.',
    params: [], cost: 0,
  },
  {
    id: 'leaveClub', group: 'Alliances', icon: '🚪', label: 'Leave the minerals club',
    blurb: 'Leave the club and its commitments.',
    params: [], cost: 0,
  },
  {
    id: 'diplomacy', group: 'Alliances', icon: '🕊️', label: 'Diplomatic outreach',
    blurb: 'Talks with one country. Raises trust; a computer-run partner may drop its tariffs and controls on you.',
    params: ['target'], cost: 0,
  },
  {
    id: 'liftBan', group: 'Ethics', icon: '↩️', label: 'Repeal import bans',
    blurb: 'Repeal all of your forced-labor import bans.',
    params: [], cost: 0,
  },
  {
    id: 'territory', group: 'Territory', icon: '🚩', label: 'Take control of a territory',
    blurb: 'Take a chokepoint or mineral region by deal or by force. Pays every round you hold it, but carries real-world risks, and may anger your allies. Counts as your whole turn.',
    params: ['territory', 'mode'], cost: 0,
  },
  {
    id: 'repealLaw', group: 'Transparency', icon: '↩️', label: 'Repeal due-diligence law',
    blurb: 'Drop the disclosure law and its compliance cost. Supplier maps you have already built stay.',
    params: [], cost: 0,
  },
];

export const getAction = (id) => ACTIONS.find((a) => a.id === id);

/** Validate and normalise one action for country `c`. Throws Error with a player-facing message. */
export function normalizeAction(c, raw) {
  const def = getAction(raw?.type);
  if (!def) throw new Error('Unknown policy.');
  const out = { type: def.id };
  for (const p of def.params) {
    const v = raw[p] ?? raw[p.replace(/OrAll$/, '')];
    if (p === 'target') {
      if (!COUNTRY_IDS.includes(v) || v === c) throw new Error(`${def.label}: choose another country.`);
      out.target = v;
    } else if (p === 'targetOrAll') {
      if (v !== 'ALL' && (!COUNTRY_IDS.includes(v) || v === c)) throw new Error(`${def.label}: choose a target.`);
      out.target = v;
    } else if (p === 'chain') {
      if (!CHAIN_IDS.includes(v)) throw new Error(`${def.label}: choose a supply chain.`);
      out.chain = v;
    } else if (p === 'chainOrAll') {
      if (v !== 'all' && !CHAIN_IDS.includes(v)) throw new Error(`${def.label}: choose a supply chain.`);
      out.chain = v;
    } else if (p === 'territory') {
      if (!getTerritory(v)) throw new Error(`${def.label}: choose a territory.`);
      out.territory = v;
    } else if (p === 'mode') {
      if (v !== 'deal' && v !== 'seize') throw new Error(`${def.label}: choose a deal or force.`);
      out.mode = v;
    } else if (p === 'stage') {
      const s = Number(v);
      if (![0, 1, 2].includes(s)) throw new Error(`${def.label}: choose a stage.`);
      out.stage = s;
    }
  }
  return out;
}

export function normalizeActions(c, list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > ACTIONS_PER_ROUND) {
    throw new Error(`Choose ${ACTIONS_PER_ROUND} policies.`);
  }
  const actions = list.map((a) => normalizeAction(c, a));
  if (actions.some((a) => a.type === 'territory') && actions.length > 1) throw new Error('Taking a territory is your whole turn.');
  const keys = actions.map((a) => JSON.stringify(a));
  if (new Set(keys).size !== keys.length) throw new Error('Pick two different policies.');
  return actions;
}

/** Short human description, e.g. "Raise tariffs on China". */
export function describeAction(a) {
  const def = getAction(a.type);
  const who = a.target === 'ALL' ? 'everyone outside the club' : getCountry(a.target)?.short;
  const chain = a.chain === 'all' ? 'all chains' : getChain(a.chain)?.name;
  switch (a.type) {
    case 'tariff': return `Raise tariffs on ${who}`;
    case 'liftTariffs': return `Lift tariffs on ${who}`;
    case 'exportControl': return `Export controls on ${chain} to ${who}`;
    case 'forcedLaborBan': return `Forced-labor import ban: ${chain}`;
    case 'audit': return `Audit the ${chain} supply chain`;
    case 'invest': return `Build ${getChain(a.chain).stages[a.stage].toLowerCase()} capacity`;
    case 'stockpile': return `Stockpile ${chain}`;
    case 'diplomacy': return `Diplomatic outreach to ${who}`;
    case 'territory': return `${a.mode === 'seize' ? 'Seize' : 'Deal for'} ${getTerritory(a.territory)?.name}`;
    default: return def.label;
  }
}
