// World data for the policy game. All shares and risk levels are illustrative,
// rounded from widely reported patterns. Facilities are regions, not named companies.

/** Playable countries / blocs. Colors follow a fixed categorical order (validated palette). */
export const COUNTRIES = [
  { id: 'US', name: 'United States', short: 'U.S.', leaderId: 'trump', color: '#257de0', loc: [-98, 39], iso: ['840'] },
  { id: 'CN', name: 'China', short: 'China', leaderId: 'xi', color: '#f47230', loc: [104, 35], iso: ['156'] },
  { id: 'EU', name: 'European Union', short: 'EU', leaderId: 'von-der-leyen', color: '#00b894', loc: [10, 50],
    iso: ['040', '056', '100', '191', '196', '203', '208', '233', '246', '250', '276', '300', '348', '372', '380', '428', '440', '442', '470', '528', '616', '620', '642', '703', '705', '724', '752'] },
  { id: 'CA', name: 'Canada', short: 'Canada', leaderId: 'carney', color: '#f2a600', loc: [-106, 57], iso: ['124'] },
  { id: 'MX', name: 'Mexico', short: 'Mexico', leaderId: 'sheinbaum', color: '#ee7fac', loc: [-102, 23.5], iso: ['484'] },
  { id: 'IN', name: 'India', short: 'India', leaderId: 'modi', color: '#008a17', loc: [79, 22], iso: ['356'] },
  { id: 'JP', name: 'Japan', short: 'Japan', leaderId: 'takaichi', color: '#6a4ce2', loc: [138, 36.5], iso: ['392'] },
];

/** Supplier economies that aren't played; they host facilities. */
export const REGIONS = [
  { id: 'DRC', name: 'DR Congo', iso: ['180'] },
  { id: 'AUS', name: 'Australia', iso: ['036'] },
  { id: 'CHL', name: 'Chile', iso: ['152'] },
  { id: 'IDN', name: 'Indonesia', iso: ['360'] },
  { id: 'KOR', name: 'South Korea', iso: ['410'] },
  { id: 'TWN', name: 'Taiwan', iso: ['158'] },
  { id: 'MMR', name: 'Myanmar', iso: ['104'] },
  { id: 'MYS', name: 'Malaysia', iso: ['458'] },
  { id: 'VNM', name: 'Vietnam', iso: ['704'] },
];

export const COUNTRY_IDS = COUNTRIES.map((c) => c.id);
export const getCountry = (id) => COUNTRIES.find((c) => c.id === id);
export const ownerName = (id) => getCountry(id)?.name ?? REGIONS.find((r) => r.id === id)?.name ?? id;

export const CHAINS = [
  { id: 'battery', name: 'EV batteries', stages: ['Battery minerals', 'Refining', 'Battery cells'], icon: '🔋' },
  { id: 'magnet', name: 'Rare-earth magnets', stages: ['Rare-earth mining', 'Separation', 'Magnets'], icon: '🧲' },
  { id: 'chip', name: 'Semiconductors', stages: ['Gallium & quartz', 'Wafer fabs', 'Packaging & test'], icon: '💾' },
  { id: 'solar', name: 'Solar panels', stages: ['Polysilicon', 'Wafers & cells', 'Modules'], icon: '☀️' },
];
export const CHAIN_IDS = CHAINS.map((c) => c.id);
export const getChain = (id) => CHAINS.find((c) => c.id === id);

/** Tier names from the importer's point of view: stage 2 is tier 1 (direct supplier). */
export const TIER_LABEL = ['Tier 3 · raw materials', 'Tier 2 · processing', 'Tier 1 · components'];

// risk: illustrative probability that the node's output involves forced or child labor
// or severe abuses (0–1). Nodes at risk ≥ RISK_HIGH are "high-risk" for import bans.
export const RISK_HIGH = 0.6;

const n = (id, chain, stage, owner, label, loc, share, risk, note = '') => ({ id, chain, stage, owner, label, loc, share, risk, note });

export const NODES = [
  // EV batteries
  n('b0-drc', 'battery', 0, 'DRC', 'Cobalt mines, Katanga', [26.5, -10.7], 0.28, 0.85, 'Artisanal mining with documented child-labor risk'),
  n('b0-aus', 'battery', 0, 'AUS', 'Lithium mines, Western Australia', [119.5, -27], 0.24, 0.08),
  n('b0-chl', 'battery', 0, 'CHL', 'Lithium brine, Atacama', [-68.2, -23.5], 0.14, 0.3, 'Water use disputes with Indigenous communities'),
  n('b0-cn', 'battery', 0, 'CN', 'Graphite mines, Heilongjiang', [129, 46.5], 0.2, 0.4),
  n('b0-idn', 'battery', 0, 'IDN', 'Nickel mines, Sulawesi', [121.5, -2.5], 0.08, 0.5, 'Deforestation and tailings concerns'),
  n('b0-ca', 'battery', 0, 'CA', 'Nickel & lithium, Ontario/Québec', [-79, 49.5], 0.06, 0.08),
  n('b1-cn', 'battery', 1, 'CN', 'Battery-material refineries, Hunan/Jiangxi', [114, 27.5], 0.7, 0.45, 'Opaque sourcing; mixes inputs from many mines'),
  n('b1-idn', 'battery', 1, 'IDN', 'Nickel smelters, Morowali', [122, -2], 0.1, 0.5),
  n('b1-jp', 'battery', 1, 'JP', 'Cathode refiners, Kansai', [135.3, 34.6], 0.08, 0.05),
  n('b1-kor', 'battery', 1, 'KOR', 'Cathode plants, Pohang', [129.3, 36], 0.07, 0.05),
  n('b1-us', 'battery', 1, 'US', 'Lithium refinery, Nevada', [-117.5, 39.5], 0.03, 0.05),
  n('b1-eu', 'battery', 1, 'EU', 'Lithium refinery, Finland', [24.5, 63], 0.02, 0.05),
  n('b2-cn', 'battery', 2, 'CN', 'Cell gigafactories, Fujian', [119.3, 26.1], 0.75, 0.2),
  n('b2-kor', 'battery', 2, 'KOR', 'Cell plants, Ochang', [127.5, 36.7], 0.12, 0.05),
  n('b2-jp', 'battery', 2, 'JP', 'Cell plants, Osaka', [135.5, 34.7], 0.06, 0.05),
  n('b2-eu', 'battery', 2, 'EU', 'Gigafactories, Poland/Hungary', [19, 50], 0.04, 0.05),
  n('b2-us', 'battery', 2, 'US', 'Gigafactories, Nevada/Georgia', [-84.4, 33.2], 0.03, 0.05),

  // Rare-earth magnets
  n('m0-cn', 'magnet', 0, 'CN', 'Rare-earth mines, Bayan Obo', [110, 41.8], 0.6, 0.45, 'Radioactive tailings and pollution'),
  n('m0-mmr', 'magnet', 0, 'MMR', 'Heavy rare-earth mines, Kachin', [97.5, 25.6], 0.12, 0.9, 'Conflict zone; unregulated leaching mines'),
  n('m0-us', 'magnet', 0, 'US', 'Rare-earth mine, Mountain Pass', [-115.5, 35.5], 0.12, 0.08),
  n('m0-aus', 'magnet', 0, 'AUS', 'Rare-earth mine, Mount Weld', [122.5, -28.8], 0.1, 0.08),
  n('m0-in', 'magnet', 0, 'IN', 'Monazite sands, Kerala', [76.3, 9.5], 0.06, 0.2),
  n('m1-cn', 'magnet', 1, 'CN', 'Separation plants, Baotou/Ganzhou', [114.9, 25.8], 0.88, 0.4),
  n('m1-mys', 'magnet', 1, 'MYS', 'Separation plant, Kuantan', [103.3, 3.8], 0.06, 0.2),
  n('m1-us', 'magnet', 1, 'US', 'Separation plant, Texas', [-97.4, 27.8], 0.02, 0.05),
  n('m1-eu', 'magnet', 1, 'EU', 'Separation plant, Estonia', [27.5, 59.4], 0.02, 0.05),
  n('m1-in', 'magnet', 1, 'IN', 'Separation plant, Odisha', [85, 19.5], 0.02, 0.15),
  n('m2-cn', 'magnet', 2, 'CN', 'Magnet factories, Ningbo', [121.5, 29.9], 0.9, 0.2),
  n('m2-jp', 'magnet', 2, 'JP', 'Magnet plants, Nagoya', [136.9, 35.2], 0.06, 0.05),
  n('m2-eu', 'magnet', 2, 'EU', 'Magnet plant, Bavaria', [11.5, 48.8], 0.02, 0.05),
  n('m2-us', 'magnet', 2, 'US', 'Magnet plant, Texas', [-97.1, 32.8], 0.02, 0.05),

  // Semiconductors
  n('c0-cn', 'chip', 0, 'CN', 'Gallium & germanium refining, Shanxi', [112.5, 37.8], 0.8, 0.35),
  n('c0-us', 'chip', 0, 'US', 'High-purity quartz, Spruce Pine', [-82, 35.9], 0.1, 0.05),
  n('c0-jp', 'chip', 0, 'JP', 'Specialty materials, Shikoku', [133.5, 33.8], 0.05, 0.05),
  n('c0-eu', 'chip', 0, 'EU', 'Specialty gases, Rhineland', [7, 50.7], 0.05, 0.05),
  n('c1-twn', 'chip', 1, 'TWN', 'Leading-edge fabs, Hsinchu', [121, 24.8], 0.6, 0.05),
  n('c1-kor', 'chip', 1, 'KOR', 'Memory fabs, Gyeonggi', [127.1, 37.2], 0.15, 0.05),
  n('c1-cn', 'chip', 1, 'CN', 'Mature-node fabs, Shanghai', [121.5, 31.2], 0.1, 0.2),
  n('c1-us', 'chip', 1, 'US', 'Fabs, Arizona', [-112, 33.4], 0.08, 0.05),
  n('c1-jp', 'chip', 1, 'JP', 'Fab, Kumamoto', [130.7, 32.8], 0.04, 0.05),
  n('c1-eu', 'chip', 1, 'EU', 'Fabs, Dresden', [13.7, 51], 0.03, 0.05),
  n('c2-cn', 'chip', 2, 'CN', 'Assembly & test, Suzhou', [120.6, 31.3], 0.35, 0.3),
  n('c2-mys', 'chip', 2, 'MYS', 'Assembly & test, Penang', [100.3, 5.4], 0.25, 0.65, 'Migrant workers facing recruitment-debt bondage'),
  n('c2-twn', 'chip', 2, 'TWN', 'Advanced packaging, Taichung', [120.7, 24.1], 0.15, 0.05),
  n('c2-vnm', 'chip', 2, 'VNM', 'Assembly & test, Hanoi', [105.8, 21], 0.1, 0.3),
  n('c2-in', 'chip', 2, 'IN', 'Assembly & test, Gujarat', [72.6, 23], 0.05, 0.15),
  n('c2-mx', 'chip', 2, 'MX', 'Assembly & test, Jalisco', [-103.3, 20.7], 0.05, 0.15),
  n('c2-us', 'chip', 2, 'US', 'Packaging, Arizona', [-111.9, 33.5], 0.05, 0.05),

  // Solar
  n('s0-xj', 'solar', 0, 'CN', 'Polysilicon plants, Xinjiang', [87.6, 43.8], 0.45, 0.92, 'State labor-transfer programs; presumed forced labor under U.S. law'),
  n('s0-cn', 'solar', 0, 'CN', 'Polysilicon plants, Inner Mongolia/Sichuan', [103.5, 30.6], 0.35, 0.3),
  n('s0-eu', 'solar', 0, 'EU', 'Polysilicon plant, Bavaria', [12.8, 48.2], 0.08, 0.05),
  n('s0-us', 'solar', 0, 'US', 'Polysilicon plant, Michigan', [-84, 43.5], 0.07, 0.05),
  n('s0-mys', 'solar', 0, 'MYS', 'Polysilicon plant, Sarawak', [113, 3], 0.05, 0.2),
  n('s1-cn', 'solar', 1, 'CN', 'Wafer & cell plants, Jiangsu', [118.8, 32], 0.8, 0.35),
  n('s1-vnm', 'solar', 1, 'VNM', 'Cell plants, Bac Giang', [106.2, 21.3], 0.06, 0.35, 'Often relies on Chinese polysilicon'),
  n('s1-mys', 'solar', 1, 'MYS', 'Cell plants, Kedah', [100.5, 6.1], 0.05, 0.3),
  n('s1-in', 'solar', 1, 'IN', 'Cell plants, Gujarat', [72.8, 21.2], 0.05, 0.15),
  n('s1-us', 'solar', 1, 'US', 'Cell plant, Georgia', [-84.9, 34.5], 0.04, 0.05),
  n('s2-cn', 'solar', 2, 'CN', 'Module factories, Wuxi', [120.3, 31.5], 0.7, 0.25),
  n('s2-vnm', 'solar', 2, 'VNM', 'Module factories, Bac Ninh', [106.1, 21.2], 0.08, 0.3),
  n('s2-in', 'solar', 2, 'IN', 'Module factories, Maharashtra', [73.8, 19], 0.08, 0.15),
  n('s2-us', 'solar', 2, 'US', 'Module plants, Ohio/Texas', [-83.6, 41.6], 0.06, 0.05),
  n('s2-mys', 'solar', 2, 'MYS', 'Module plants, Penang', [100.4, 5.3], 0.04, 0.3),
  n('s2-eu', 'solar', 2, 'EU', 'Module plant, Saxony', [12.9, 50.8], 0.02, 0.05),
  n('s2-mx', 'solar', 2, 'MX', 'Module plant, Querétaro', [-100.4, 20.6], 0.02, 0.1),
];

/** Starting trust between countries (0–100), symmetric. */
const TRUST_PAIRS = {
  'US-CN': 35, 'US-EU': 62, 'US-CA': 60, 'US-MX': 60, 'US-IN': 60, 'US-JP': 75,
  'CN-EU': 50, 'CN-CA': 40, 'CN-MX': 50, 'CN-IN': 35, 'CN-JP': 40,
  'EU-CA': 78, 'EU-MX': 60, 'EU-IN': 60, 'EU-JP': 72,
  'CA-MX': 65, 'CA-IN': 45, 'CA-JP': 68,
  'MX-IN': 52, 'MX-JP': 58, 'IN-JP': 72,
};
export function initialTrust() {
  const t = {};
  for (const a of COUNTRY_IDS) {
    t[a] = {};
    for (const b of COUNTRY_IDS) if (a !== b) t[a][b] = TRUST_PAIRS[`${a}-${b}`] ?? TRUST_PAIRS[`${b}-${a}`] ?? 50;
  }
  return t;
}

/** Light per-country tendencies used by the computer when no leader profile drives it. */
export const AI_BIAS = {
  US: { tariff: 1, invest: 0.5 },
  CN: { exportControl: 1.5, retaliate: 1, invest: 0.5, forcedLaborBan: -2, dueDiligence: -1.5 },
  EU: { dueDiligence: 2, forcedLaborBan: 1.5, audit: 0.5, tariff: -0.5 },
  CA: { club: 1, diplomacy: 0.5, forcedLaborBan: 0.5 },
  MX: { diplomacy: 1, invest: 0.5, tariff: -1 },
  IN: { invest: 1.5, tariff: 0.5, dueDiligence: -0.5 },
  JP: { club: 1.5, stockpile: 1, audit: 0.5 },
};
