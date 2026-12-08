// Territories: maritime chokepoints and mineral-rich regions a country can take control of,
// by deal (port concessions, mining rights) or by force. Only one country holds each.
//
// Holding one pays a steady bonus every round (shown on the card). But every territory
// carries real-world risks (weather and geopolitics) that can strike each round, and taking
// one may go against a real-world ally's interests: that ally objects every round you hold
// it, which can cost more than the territory earns. The card warns about the ally; it does
// not say how much the objection costs.
//
// Shares, odds and values are illustrative judgments drawn from public reporting.

import { COUNTRY_IDS, getCountry } from './data.js';

/** Real-world alliances and close partnerships among the playable countries. */
export const ALLIES = {
  US: ['CA', 'MX', 'EU', 'JP'], // NATO, USMCA, the U.S.–Japan treaty
  CA: ['US', 'EU', 'MX'],
  MX: ['US', 'CA'],
  EU: ['US', 'CA', 'JP'],
  JP: ['US', 'EU', 'IN'],
  IN: ['JP', 'US'],
  CN: [],
};

/** Overall size of territory effects, tuned with tools/balance-cards.js against the response cards. */
export const TERRITORY_SCALE = { value: 3 };
const scaled = (d) => Object.fromEntries(Object.entries(d).map(([m, v]) => [m, Math.round(v * TERRITORY_SCALE.value * 10) / 10]));

// Level bonus while held, by kind and mode (metric points; scaled by each territory's value).
const GAIN = {
  chokepoint: { deal: { prosperity: 3, security: 2 }, seize: { prosperity: 5, security: 4 } },
  mineral: { deal: { prosperity: 2, security: 3 }, seize: { prosperity: 3, security: 6 } },
};
// One-off cost of taking it.
const TAKE = { deal: { prosperity: -4 }, seize: { prosperity: -5, ethics: -4 } };
// Level penalty while held, per objecting ally (hidden from the card).
const OBJECTION = { deal: { prosperity: -3, security: -1 }, seize: { prosperity: -5, security: -4 } };
// How hard a risk hits when it strikes, relative to the territory scale.
const RISK_SIZE = 0.5;
// Political risks bite harder on a territory held by force.
const SEIZE_RISK = 1.5;

const R = (name, kind, p, hit, lose = 0) => ({ name, kind, p, hit, lose });

export const TERRITORIES = [
  {
    id: 'congo-belt', name: 'Copper-cobalt belt', place: 'Katanga, DR Congo', kind: 'mineral', chain: 'battery', loc: [26.5, -10.7], value: 1.1,
    pitch: 'Most of the world’s cobalt and a large share of its copper.',
    stakeholders: ['CN'], // Chinese firms own most of the belt's mines
    risks: [
      R('Armed-group violence and unrest in the Congo', 'geopolitical', 0.25, { security: -5 }, 0.25),
      R('Government cobalt export suspension (as in 2025)', 'geopolitical', 0.2, { prosperity: -4 }),
      R('Rainy-season road washouts on the export corridor', 'weather', 0.2, { security: -3 }),
    ],
  },
  {
    id: 'greenland', name: 'Greenland rare earths', place: 'Southern Greenland', kind: 'mineral', chain: 'magnet', loc: [-45.5, 61], value: 0.8,
    pitch: 'Large untapped rare-earth deposits, and a strategic Arctic position.',
    stakeholders: ['EU'], // Greenland is part of the Kingdom of Denmark
    risks: [
      R('Arctic storms and a short shipping season', 'weather', 0.3, { security: -3 }),
      R('Greenland’s self-government blocks mining (as with its 2021 uranium ban)', 'geopolitical', 0.2, { prosperity: -3 }, 0.3),
    ],
  },
  {
    id: 'red-sea', name: 'Bab-el-Mandeb strait', place: 'Red Sea, off Yemen', kind: 'chokepoint', chain: 'battery', loc: [43.4, 12.6], value: 1.0,
    pitch: 'The gateway between Asia and Europe through the Suez Canal.',
    stakeholders: ['EU'], // Europe's Asia trade runs through Suez
    risks: [
      R('Houthi missile and drone attacks on shipping (as in 2023–24)', 'geopolitical', 0.35, { security: -5, prosperity: -2 }, 0.15),
      R('Piracy off Somalia', 'geopolitical', 0.15, { prosperity: -2 }),
    ],
  },
  {
    id: 'malacca', name: 'Strait of Malacca', place: 'Between Malaysia and Sumatra', kind: 'chokepoint', chain: 'chip', loc: [100.5, 3.2], value: 1.2,
    pitch: 'About a quarter of world trade passes through it, including East Asia’s energy.',
    stakeholders: ['CN', 'JP'], // their energy and trade lifeline
    risks: [
      R('Armed robbery against ships in the Singapore Strait', 'geopolitical', 0.2, { prosperity: -2 }),
      R('Monsoon storms and wildfire haze close the lanes', 'weather', 0.2, { security: -3 }),
      R('Coastal states resist foreign control', 'geopolitical', 0.15, { prosperity: -3 }, 0.25),
    ],
  },
  {
    id: 'taiwan-strait', name: 'Taiwan Strait', place: 'Between Taiwan and mainland China', kind: 'chokepoint', chain: 'chip', loc: [119.8, 24.3], value: 1.3,
    pitch: 'The route for the world’s most advanced chips.',
    stakeholders: ['CN', 'JP'], // Beijing's claim; Japan's sea lanes
    risks: [
      R('Live-fire military drills and blockade rehearsals', 'geopolitical', 0.35, { security: -6 }, 0.2),
      R('Typhoons', 'weather', 0.25, { security: -3 }),
      R('Earthquake damage to ports and fabs', 'weather', 0.1, { prosperity: -3 }),
    ],
  },
  {
    id: 'kachin', name: 'Kachin rare-earth belt', place: 'Kachin State, Myanmar', kind: 'mineral', chain: 'magnet', loc: [97.5, 25.6], value: 1.0,
    pitch: 'A major source of the heavy rare earths that magnets need.',
    stakeholders: ['CN', 'IN'], // the border neighbours
    labor: true,
    risks: [
      R('Civil war: armed groups seize the mines (as in 2024)', 'geopolitical', 0.4, { security: -5 }, 0.35),
      R('Border closures with China', 'geopolitical', 0.2, { prosperity: -3 }),
      R('Monsoon landslides at leaching sites', 'weather', 0.2, { security: -2, ethics: -2 }),
    ],
  },
  {
    id: 'lithium-triangle', name: 'Lithium Triangle', place: 'Chile, Argentina and Bolivia', kind: 'mineral', chain: 'battery', loc: [-67.5, -22.5], value: 1.1,
    pitch: 'More than half of the world’s known lithium resources.',
    stakeholders: ['US', 'CN'], // U.S. trade partners; China's lithium investments
    risks: [
      R('Resource nationalism: state control of lithium (as in Chile’s 2023 strategy)', 'geopolitical', 0.25, { prosperity: -3 }, 0.3),
      R('Indigenous water-rights injunctions', 'geopolitical', 0.2, { security: -3 }),
      R('Drought cuts brine output', 'weather', 0.15, { security: -2 }),
    ],
  },
  {
    id: 'sulawesi', name: 'Sulawesi nickel', place: 'Morowali, Indonesia', kind: 'mineral', chain: 'battery', loc: [121.9, -2.2], value: 1.0,
    pitch: 'Indonesia holds the world’s largest nickel reserves.',
    stakeholders: ['CN'], // Chinese-built smelters
    risks: [
      R('Ore export bans to force local processing (as in 2020)', 'geopolitical', 0.25, { prosperity: -3 }, 0.2),
      R('Smelter explosions (as at Morowali in 2023)', 'geopolitical', 0.15, { ethics: -3, security: -2 }),
      R('Monsoon floods and landslides', 'weather', 0.2, { security: -2 }),
    ],
  },
  {
    id: 'panama', name: 'Panama Canal', place: 'Panama', kind: 'chokepoint', chain: 'solar', loc: [-79.7, 9.1], value: 0.9,
    pitch: 'The shortcut between the Atlantic and the Pacific.',
    stakeholders: ['US', 'MX'], // the canal's biggest user; Latin American sovereignty
    risks: [
      R('Drought lowers the lakes and cuts transits (as in 2023–24)', 'weather', 0.3, { prosperity: -3 }),
      R('Sovereignty backlash across Latin America', 'geopolitical', 0.2, { prosperity: -2 }, 0.3),
    ],
  },
  {
    id: 'hormuz', name: 'Strait of Hormuz', place: 'Between Iran and Oman', kind: 'chokepoint', chain: 'solar', loc: [56.4, 26.6], value: 1.3,
    pitch: 'About a fifth of the world’s oil passes through it.',
    stakeholders: ['IN', 'JP'], // most dependent on Gulf oil
    risks: [
      R('Tanker seizures and attacks', 'geopolitical', 0.3, { prosperity: -3, security: -3 }, 0.2),
      R('Regional war closes the strait', 'geopolitical', 0.1, { prosperity: -6 }, 0.4),
    ],
  },
];

export const getTerritory = (id) => TERRITORIES.find((t) => t.id === id);
const r1 = (v) => Math.round(v * 10) / 10;

/** The bonus shown on the card: what holding it adds each round. */
export function gainOf(t, mode) {
  return Object.fromEntries(Object.entries(scaled(GAIN[t.kind][mode])).map(([m, v]) => [m, r1(v * t.value)]));
}

/** Allies of c whose interests the territory goes against. */
export const objectors = (c, t) => t.stakeholders.filter((d) => d !== c && ALLIES[c]?.includes(d));

/** Risk odds this holder faces each round. */
export const riskOdds = (risk, mode) => Math.min(0.9, risk.kind === 'geopolitical' && mode === 'seize' ? risk.p * SEIZE_RISK : risk.p);
export const riskLevel = (p) => (p >= 0.3 ? 'high' : p >= 0.18 ? 'medium' : 'low');

/** Card data a player (or virtual leader) sees for territory t, from country c's seat. */
export function territoryCard(t, c, holdings) {
  const held = holdings[t.id];
  return {
    id: t.id, name: t.name, place: t.place, kind: t.kind, chain: t.chain, loc: t.loc, pitch: t.pitch, labor: Boolean(t.labor),
    holder: held?.holder ?? null, holderMode: held?.mode ?? null,
    modes: ['deal', 'seize'].map((mode) => ({
      mode,
      open: mode === 'seize' ? held?.holder !== c : !held,
      gain: gainOf(t, mode),
      take: scaled(TAKE[mode]),
    })),
    objectors: objectors(c, t),
    risks: t.risks.map((x) => ({ name: x.name, kind: x.kind, level: { deal: riskLevel(riskOdds(x, 'deal')), seize: riskLevel(riskOdds(x, 'seize')) }, canLose: x.lose > 0 })),
  };
}

/** Deterministic dice so a replayed round (the reveal's what-ifs) rolls the same way. */
function roll(seed, round, ...keys) {
  let h = 2166136261 ^ (seed >>> 0);
  for (const ch of `${round}|${keys.join('|')}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return ((h >>> 0) % 100000) / 100000;
}

const strength = (w, c) => {
  const m = w.metrics(c);
  return m.prosperity + m.security;
};

/**
 * Settle this round's territory moves, then run every holding's upkeep, risks and objections.
 * Returns per-country explanations: { [c]: [{ why, good }] }.
 * @param {import('./sim.js').World} w
 */
export function settleTerritories(w, actions, trust, hitBy, headlines) {
  const s = w.s;
  s.territories ??= {};
  const notes = {};
  const note = (c, why, good) => (notes[c] ??= []).push({ why, good });
  const short = (c) => getCountry(c)?.short ?? c;

  // 1. Claims. Only one country can hold a territory: force beats a deal; ties go to the stronger.
  const claims = {};
  for (const c of COUNTRY_IDS) {
    for (const a of actions[c] ?? []) {
      if (a.type !== 'territory') continue;
      const t = getTerritory(a.territory);
      const held = s.territories[t.id];
      if (held?.holder === c) continue;
      if (held && a.mode === 'deal') {
        note(c, `${t.name} is already held by ${short(held.holder)}: only force could take it.`, false);
        continue;
      }
      (claims[t.id] ??= []).push({ c, mode: a.mode });
    }
  }
  for (const [id, list] of Object.entries(claims)) {
    const t = getTerritory(id);
    list.sort((a, b) => (a.mode === b.mode ? strength(w, b.c) - strength(w, a.c) : a.mode === 'seize' ? -1 : 1));
    const [win, ...lost] = list;
    for (const x of list) {
      for (const [m, v] of Object.entries(scaled(TAKE[x.mode]))) w.adjust(x.c, m, v, `${x.mode === 'seize' ? 'Seizing' : 'Buying into'} ${t.name}`);
    }
    for (const x of lost) {
      note(x.c, `${short(win.c)} beat you to ${t.name}${win.mode === 'seize' && x.mode === 'deal' ? ' by force' : ''}. You paid the costs for nothing.`, false);
      headlines.push({ country: x.c, kind: 'territory', type: 'territory', text: `${x.mode === 'seize' ? 'Tried to seize' : 'Bid for a deal on'} ${t.name}`, note: `lost to ${short(win.c)}` });
    }
    const prev = s.territories[id]?.holder;
    s.territories[id] = { holder: win.c, mode: win.mode, since: s.round };
    for (const d of t.stakeholders) {
      if (d === win.c) continue;
      trust(win.c, d, win.mode === 'seize' ? -12 : -4);
      if (win.mode === 'seize') hitBy[d].push(win.c);
    }
    if (prev && prev !== win.c) {
      trust(win.c, prev, -20);
      hitBy[prev].push(win.c);
      note(prev, `${short(win.c)} took ${t.name} from you by force.`, false);
    }
    const objs = objectors(win.c, t);
    note(win.c, `You took ${t.name} ${win.mode === 'seize' ? 'by force' : 'through a deal'}${prev ? ` from ${short(prev)}` : ''}.`, true);
    if (objs.length) note(win.c, `${objs.map(short).join(' and ')} — your ${objs.length > 1 ? 'allies' : 'ally'} — object${objs.length > 1 ? '' : 's'}: this goes against their interests.`, false);
    headlines.push({ country: win.c, kind: 'territory', type: 'territory', text: `${win.mode === 'seize' ? 'Seizes' : 'Secures a deal for'} ${t.name}`, note: prev ? `taken from ${short(prev)}` : '' });
  }

  // 2. Upkeep: steady gains, allies' objections, and the region's real risks.
  const level = Object.fromEntries(COUNTRY_IDS.map((c) => [c, { prosperity: 0, security: 0 }]));
  for (const [id, h] of Object.entries(s.territories)) {
    const t = getTerritory(id);
    const c = h.holder;
    const g = gainOf(t, h.mode);
    for (const [m, v] of Object.entries(g)) level[c][m] += v;
    note(c, `Holding ${t.name}: ${Object.entries(g).map(([m, v]) => `+${v} ${m === 'prosperity' ? 'Prosperity' : 'Security'}`).join(', ')} this round.`, true);
    const objs = objectors(c, t);
    if (objs.length) {
      for (const d of objs) {
        for (const [m, v] of Object.entries(scaled(OBJECTION[h.mode]))) level[c][m] += v;
        trust(c, d, h.mode === 'seize' ? -4 : -2);
      }
      const cost = Object.entries(scaled(OBJECTION[h.mode])).map(([m, v]) => `${v * objs.length} ${m === 'prosperity' ? 'Prosperity' : 'Security'}`).join(', ');
      note(c, `${objs.map(short).join(' and ')} pushed back over ${t.name} (cooperation and trade with you cut): ${cost}.`, false);
    }
    if (t.labor && h.mode === 'seize') w.adjust(c, 'ethics', -TERRITORY_SCALE.value, `Labor abuses in ${t.name}`);
    let lost = false;
    t.risks.forEach((x, i) => {
      if (lost || roll(s.seed ?? 0, s.round, id, i) >= riskOdds(x, h.mode)) return;
      // A risk that strikes hurts this round (ethics damage lingers, like any reputational hit).
      for (const [m, v] of Object.entries(x.hit).map(([m, v]) => [m, Math.round(v * TERRITORY_SCALE.value * RISK_SIZE * 10) / 10])) {
        if (m === 'ethics') w.adjust(c, m, v, `${t.name}: ${x.name}`);
        else level[c][m] += v;
      }
      note(c, `${t.name}: ${x.name}.`, false);
      headlines.push({ country: c, kind: 'risk', type: 'territory', text: `${t.name}: ${x.name}`, note: '' });
      if (x.lose && roll(s.seed ?? 0, s.round, id, i, 'lose') < x.lose * (h.mode === 'seize' ? SEIZE_RISK : 1)) {
        lost = true;
        delete s.territories[id];
        note(c, `You lost control of ${t.name}.`, false);
        headlines.push({ country: c, kind: 'risk', type: 'territory', text: `Loses control of ${t.name}`, note: x.name });
      }
    });
  }
  s.terrAdj = level;
  return notes;
}

/** The territory each crisis puts in play (a region the crisis is about). */
export const EVENT_TERRITORY = {
  'cobalt-expose': 'congo-belt',
  'rare-earth-licensing': 'greenland',
  'shipping-chokepoints': 'red-sea',
  'xinjiang-solar': 'malacca',
  'taiwan-quake': 'taiwan-strait',
  'penang-debt-bondage': 'malacca',
  'gallium-controls': 'greenland',
  'kachin-conflict': 'kachin',
  'typhoon': 'malacca',
  'atacama-water': 'lithium-triangle',
  'disclosure-push': 'sulawesi',
  'magnet-maker-trouble': 'kachin',
  'ai-chip-race': 'taiwan-strait',
  'tariffs-struck-down': 'panama',
  'inflation-spike': 'hormuz',
};
