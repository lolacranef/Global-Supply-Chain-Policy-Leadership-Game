// Computer-run countries: "virtual leaders" that play by the same rules as people.
//
// 1. If the leader's profile is ready AND has a response map below, its move on a
//    linked event is drawn from the profile's own odds (shared/engine.js), with the
//    profile's world-state meters derived from the live simulation.
// 2. Otherwise it picks one of the crisis's three response cards, the same ones a player
//    sees. It reads the same visible clues (shared/world/fit.js: disruptions, stockpiles,
//    trust, the club, the treasury, the rounds left), weighs them by its persona, and
//    misjudges a little, like a person. It cannot run the simulation, see the cards'
//    hidden weights, or know what anyone else will play.
//    Personas: a ready profile supplies `persona` below; shells use the generic
//    national-interest persona (equal weights plus light AI_BIAS tendencies).
// 3. Its operations (customs checks, ownership traces) score unevenly, averaging about
//    what a person manages (aiOpScore).

import { adjustedOdds, drawOutcome, isPlayable } from '../engine.js';
import { getLeader } from '../leaders/index.js';
import { AI_BIAS, CHAIN_IDS, COUNTRY_IDS, getCountry, NODES } from './data.js';
import { ACTIONS_PER_ROUND, normalizeAction, describeAction } from './actions.js';
import { METRICS } from './sim.js';
import { mainRival } from './strategy.js';
import { policyFit, situation } from './fit.js';
import { getTerritory, territoryCard, TERRITORY_SCALE } from './territory.js';

const clamp = (v) => Math.max(0, Math.min(100, v));

/**
 * Profile response maps: scenario id -> one list of policies per option (A–D).
 * Targets are country ids; 'LOW' means the partner this country trusts least.
 */
export const PROFILE_RESPONSES = {
  trump: {
    meters(w) {
      const m = w.allMetrics();
      const avgSec = COUNTRY_IDS.reduce((s, c) => s + m[c].security, 0) / COUNTRY_IDS.length;
      const allies = ['EU', 'CA', 'MX', 'JP', 'IN'];
      return {
        market: clamp(100 - avgSec),
        inflation: clamp(45 + 80 * w.importTariff('US') + 0.4 * (100 - m.US.security)),
        capital: clamp(m.US.prosperity * 0.62),
        truce: w.s.trust.US.CN,
        ally: clamp(100 - allies.reduce((s, c) => s + w.s.trust.US[c], 0) / allies.length),
      };
    },
    scenarios: {
      'forced-labor-tariffs': [
        [{ type: 'tariff', target: 'CN' }, { type: 'tariff', target: 'EU' }],
        [{ type: 'tariff', target: 'CN' }],
        [],
        [{ type: 'liftTariffs', target: 'EU' }, { type: 'diplomacy', target: 'CA' }],
      ],
      'bond-market-revolt': [
        [{ type: 'liftTariffs', target: 'CN' }],
        [{ type: 'tariff', target: 'CN' }, { type: 'exportControl', chain: 'chip', target: 'CN' }],
        [],
        [{ type: 'liftTariffs', target: 'MX' }],
      ],
      'blackwell-for-beijing': [
        [{ type: 'liftControls' }],
        [{ type: 'diplomacy', target: 'CN' }],
        [{ type: 'exportControl', chain: 'chip', target: 'CN' }],
        [],
      ],
      'hot-cpi': [
        [],
        [{ type: 'liftTariffs', target: 'MX' }, { type: 'liftTariffs', target: 'CA' }],
        [{ type: 'stockpile', chain: 'battery' }],
        [],
      ],
      'rare-earths-cut-off': [
        [{ type: 'tariff', target: 'CN' }, { type: 'exportControl', chain: 'chip', target: 'CN' }],
        [{ type: 'invest', chain: 'magnet', stage: 1 }, { type: 'invest', chain: 'magnet', stage: 2 }],
        [{ type: 'diplomacy', target: 'CN' }],
        [{ type: 'joinClub' }, { type: 'invest', chain: 'magnet', stage: 0 }],
      ],
      'strategic-company': [
        [{ type: 'invest', chain: 'magnet', stage: 2 }],
        [{ type: 'diplomacy', target: 'JP' }],
        [{ type: 'invest', chain: 'magnet', stage: 2 }],
        [],
      ],
      'brussels-fine': [
        [{ type: 'tariff', target: 'EU' }],
        [{ type: 'tariff', target: 'EU' }],
        [],
        [],
      ],
      'oil-120': [
        [{ type: 'diplomacy', target: 'IN' }],
        [{ type: 'stockpile', chain: 'battery' }],
        [],
        [],
      ],
    },
  },
};

/** Behavior mix used for U.S.-style generic moves when no scenario is linked. */
const PATTERN_BIAS = { trump: { tariff: 1.2, invest: 0.6, diplomacy: -0.3 } };

/**
 * Persona utilities. `weights` value each score's change; `affinity` adds points
 * (in score units) for policies the persona favors or resists; `temperature` sets
 * how decisively it picks the best-simulated plan (lower = more decisive).
 */
PROFILE_RESPONSES.trump.persona = {
  label: 'Donald J. Trump profile',
  // Scoreboard and market-brake patterns: prices, output and supply come first.
  weights: { prosperity: 1.6, security: 1.4, transparency: 0.4, ethics: 0.3 },
  // Leverage-first (26.7% of profile decisions), shareholder state (10.3%),
  // transactional and rapport deals; disclosure mandates sit outside his patterns.
  affinity: { tariff: 1.4, exportControl: 0.8, invest: 1.0, diplomacy: 0.3, forcedLaborBan: 0.3, dueDiligence: -1.2, liftTariffs: -0.6, joinClub: -0.3, territory: 0.6 },
  temperature: 1.1,
  brake: 'When market stress runs above 60, escalation loses its appeal and de-escalation gains.',
  // Bond yields are the most reliable brake: under market stress, escalation loses appeal.
  adjust(meters, affinity) {
    if (meters.market <= 60) return affinity;
    return { ...affinity, tariff: affinity.tariff - 1.6, exportControl: affinity.exportControl - 1, liftTariffs: 0.8 };
  },
};

// ---------------------------------------------------------------------------------
// The other six leaders. Each profile's meters are read from the live world, each scenario
// option becomes real policies, and each persona weighs the response cards in that leader's style.
const T = (type, extra = {}) => ({ type, ...extra });
const avgTrust = (w, c, list) => list.reduce((a, d) => a + w.s.trust[c][d], 0) / list.length;
const strain = (w, c, base = 40) => clamp(base + (62 - w.metric(c, 'prosperity')) * 2.5);
const hitCount = (w, c) => (w.s.hitBy?.[c] ?? []).length;
const tariffOn = (w, by, on) => w.s.tariffs[by]?.[on] ?? 0;
const secGap = (w, c, chains) => clamp(100 * (1 - chains.reduce((a, k) => a + w.chainSecurity(c, k), 0) / chains.length));

PROFILE_RESPONSES.xi = {
  meters: (w) => ({
    pressure: clamp(100 - avgTrust(w, 'CN', ['US', 'EU', 'JP']) + 12 * hitCount(w, 'CN')),
    growth: strain(w, 'CN', 45),
    gap: secGap(w, 'CN', ['chip']),
    truce: w.s.trust.CN.US,
  }),
  scenarios: {
    'licence-squeeze': [[T('exportControl', { chain: 'magnet', target: 'US' })], [], [T('diplomacy', { target: 'US' })], [T('exportControl', { chain: 'magnet', target: 'ALL' })]],
    'gallium-ban': [[T('exportControl', { chain: 'chip', target: 'US' })], [], [T('invest', { chain: 'chip', stage: 1 })], [T('diplomacy', { target: 'US' })]],
    'chip-blockade': [[T('invest', { chain: 'chip', stage: 1 }), T('invest', { chain: 'chip', stage: 2 })], [T('exportControl', { chain: 'chip', target: 'US' })], [T('tariff', { target: 'US' })], [T('diplomacy', { target: 'US' })]],
    'xinjiang-allegations': [[T('tariff', { target: 'US' })], [T('invest', { chain: 'solar', stage: 2 })], [], [T('audit', { chain: 'solar' })]],
    'quake-opening': [[], [T('stockpile', { chain: 'chip' })], [T('invest', { chain: 'chip', stage: 1 })], []],
    'price-shock': [[T('liftTariffs', { target: 'EU' }), T('diplomacy', { target: 'EU' })], [T('invest', { chain: 'battery', stage: 2 })], [], [T('tariff', { target: 'US' })]],
  },
  persona: {
    label: 'Xi Jinping profile',
    weights: { prosperity: 1.3, security: 1.7, transparency: 0.3, ethics: 0.3 },
    affinity: { exportControl: 1.4, invest: 1.2, stockpile: 0.6, tariff: 0.5, diplomacy: 0.2, forcedLaborBan: -2, dueDiligence: -1.5, audit: -0.8, joinClub: -1, liftControls: -0.6, territory: 0.4 },
    temperature: 0.9,
    brake: 'When growth anxiety runs above 60, export controls lose appeal and truce-making gains.',
    adjust(m, a) {
      if (m.growth <= 60) return a;
      return { ...a, exportControl: a.exportControl - 1, diplomacy: a.diplomacy + 0.8, liftTariffs: 0.6 };
    },
  },
};

PROFILE_RESPONSES['von-der-leyen'] = {
  meters: (w) => ({
    competitiveness: strain(w, 'EU', 45),
    division: clamp(35 + (62 - w.s.trust.EU.US) * 0.8 + 10 * hitCount(w, 'EU')),
    dependency: secGap(w, 'EU', ['magnet', 'battery', 'solar']),
    atlantic: clamp(100 - w.s.trust.EU.US + tariffOn(w, 'US', 'EU') * 0.3),
  }),
  scenarios: {
    omnibus: [[T('dueDiligence'), T('audit', { chain: 'solar' })], [T('dueDiligence')], [], [T('audit', { chain: 'magnet' })]],
    'forced-labour-regulation': [[T('forcedLaborBan', { chain: 'solar' }), T('audit', { chain: 'solar' })], [T('audit', { chain: 'solar' })], [T('dueDiligence')], []],
    'rare-earth-squeeze': [[T('joinClub'), T('invest', { chain: 'magnet', stage: 1 })], [T('stockpile', { chain: 'magnet' })], [T('diplomacy', { target: 'CN' })], [T('tariff', { target: 'CN' })]],
    'magnet-rescue': [[T('invest', { chain: 'magnet', stage: 2 })], [T('joinClub'), T('invest', { chain: 'magnet', stage: 1 })], [T('tariff', { target: 'CN' })], []],
    'us-tariff-reset': [[T('liftTariffs', { target: 'US' }), T('diplomacy', { target: 'US' })], [], [T('diplomacy', { target: 'IN' })], [T('tariff', { target: 'US' })]],
    'chips-act-two': [[T('invest', { chain: 'chip', stage: 1 })], [T('exportControl', { chain: 'chip', target: 'CN' })], [T('joinClub'), T('diplomacy', { target: 'JP' })], [T('diplomacy', { target: 'US' })]],
  },
  persona: {
    label: 'Ursula von der Leyen profile',
    weights: { prosperity: 1.2, security: 1.0, transparency: 1.5, ethics: 1.4 },
    affinity: { dueDiligence: 1.6, forcedLaborBan: 1.3, audit: 0.8, joinClub: 0.8, invest: 0.6, diplomacy: 0.5, stockpile: 0.4, liftTariffs: 0.2, tariff: -0.4, exportControl: -0.8, territory: -1.2 },
    temperature: 1.0,
    brake: 'When the competitiveness alarm runs above 60, she delays her own disclosure rules and shifts to industrial investment.',
    adjust(m, a) {
      if (m.competitiveness <= 60) return a;
      return { ...a, dueDiligence: a.dueDiligence - 1.4, audit: a.audit - 0.3, invest: a.invest + 0.6 };
    },
  },
};

PROFILE_RESPONSES.carney = {
  meters: (w) => ({
    us: clamp(100 - w.s.trust.CA.US + tariffOn(w, 'US', 'CA') * 0.3 + ((w.s.hitBy?.CA ?? []).includes('US') ? 15 : 0)),
    recession: strain(w, 'CA', 40),
    diversify: clamp(40 + tariffOn(w, 'US', 'CA') * 0.6),
    minerals: secGap(w, 'CA', ['magnet', 'battery']),
  }),
  scenarios: {
    'ottawa-reset': [[T('liftTariffs', { target: 'US' }), T('diplomacy', { target: 'US' })], [], [T('diplomacy', { target: 'EU' }), T('diplomacy', { target: 'JP' })], [T('tariff', { target: 'US' })]],
    'minerals-superpower': [[T('joinClub'), T('invest', { chain: 'magnet', stage: 1 })], [T('invest', { chain: 'magnet', stage: 0 })], [T('stockpile', { chain: 'magnet' })], [T('tariff', { target: 'CN' })]],
    'cobalt-sourcing': [[T('joinClub'), T('audit', { chain: 'battery' })], [T('invest', { chain: 'battery', stage: 0 })], [T('forcedLaborBan', { chain: 'battery' })], []],
    affordability: [[T('liftTariffs', { target: 'US' })], [], [T('invest', { chain: 'battery', stage: 2 })], [T('diplomacy', { target: 'CN' })]],
    'sovereign-compute': [[T('invest', { chain: 'chip', stage: 2 })], [T('joinClub'), T('diplomacy', { target: 'US' })], [T('exportControl', { chain: 'chip', target: 'CN' })], []],
    'lithium-crunch': [[T('invest', { chain: 'battery', stage: 1 })], [T('joinClub'), T('stockpile', { chain: 'battery' })], [T('dueDiligence'), T('audit', { chain: 'battery' })], []],
  },
  persona: {
    label: 'Mark Carney profile',
    weights: { prosperity: 1.5, security: 1.2, transparency: 0.9, ethics: 0.8 },
    affinity: { joinClub: 1.4, invest: 1.1, diplomacy: 0.8, liftTariffs: 0.4, forcedLaborBan: 0.4, stockpile: 0.3, dueDiligence: 0.2, tariff: 0.1, exportControl: -0.6, territory: -0.5 },
    temperature: 1.0,
    brake: 'Under U.S. pressure above 60 he hits back with tariffs (“elbows up”); when recession risk tops 60 he drops them instead.',
    adjust(m, a) {
      let out = a;
      if (m.us > 60) out = { ...out, tariff: out.tariff + 0.6 };
      if (m.recession > 60) out = { ...out, tariff: out.tariff - 0.8, liftTariffs: out.liftTariffs + 0.8 };
      return out;
    },
  },
};

PROFILE_RESPONSES.sheinbaum = {
  meters: (w) => ({
    usmca: clamp(100 - w.s.trust.MX.US + tariffOn(w, 'US', 'MX') * 0.5),
    growth: strain(w, 'MX', 40),
    sovereignty: clamp(40 + 15 * hitCount(w, 'MX') + tariffOn(w, 'US', 'MX') * 0.3),
    chinaTies: w.s.trust.MX.CN,
  }),
  scenarios: {
    'usmca-window': [[T('diplomacy', { target: 'US' }), T('liftTariffs', { target: 'US' })], [T('tariff', { target: 'CN' })], [], [T('tariff', { target: 'US' })]],
    'canasta-basica': [[], [T('liftTariffs', { target: 'US' })], [T('invest', { chain: 'battery', stage: 2 })], [T('diplomacy', { target: 'US' })]],
    'nearshoring-moment': [[T('invest', { chain: 'chip', stage: 2 }), T('invest', { chain: 'battery', stage: 2 })], [T('diplomacy', { target: 'US' })], [T('stockpile', { chain: 'chip' })], []],
    'litio-para-mexico': [[T('invest', { chain: 'battery', stage: 0 })], [T('joinClub')], [T('dueDiligence')], []],
    'chip-corridor': [[T('invest', { chain: 'chip', stage: 2 })], [T('diplomacy', { target: 'US' })], [T('joinClub')], []],
    'solar-imports': [[T('tariff', { target: 'CN' })], [T('invest', { chain: 'solar', stage: 2 })], [T('forcedLaborBan', { chain: 'solar' })], []],
  },
  persona: {
    label: 'Claudia Sheinbaum profile',
    weights: { prosperity: 1.5, security: 1.1, transparency: 0.8, ethics: 1.0 },
    affinity: { diplomacy: 1.3, invest: 1.1, liftTariffs: 0.6, joinClub: 0.3, stockpile: 0.2, dueDiligence: 0.2, tariff: -0.3, exportControl: -1.2, territory: -1 },
    temperature: 1.0,
    brake: 'As USMCA review pressure tops 60 she leans harder into talks with Washington and tariffs on Asian imports.',
    adjust(m, a) {
      if (m.usmca <= 60) return a;
      return { ...a, diplomacy: a.diplomacy + 0.6, tariff: a.tariff + 0.6, liftTariffs: a.liftTariffs + 0.4 };
    },
  },
};

PROFILE_RESPONSES.modi = {
  meters: (w) => ({
    autonomy: clamp(30 + 15 * hitCount(w, 'IN') + tariffOn(w, 'US', 'IN') * 0.6),
    growth: strain(w, 'IN', 40),
    china: clamp(100 - w.s.trust.IN.CN),
    make: secGap(w, 'IN', ['chip', 'magnet']),
  }),
  scenarios: {
    'semicon-mission': [[T('invest', { chain: 'chip', stage: 1 }), T('invest', { chain: 'chip', stage: 2 })], [T('joinClub'), T('diplomacy', { target: 'US' })], [T('diplomacy', { target: 'US' }), T('diplomacy', { target: 'JP' })], []],
    'magnet-scheme': [[T('invest', { chain: 'magnet', stage: 2 }), T('invest', { chain: 'magnet', stage: 1 })], [T('joinClub')], [T('diplomacy', { target: 'CN' })], [T('stockpile', { chain: 'magnet' })]],
    'gallium-gap': [[T('invest', { chain: 'chip', stage: 0 })], [T('joinClub'), T('stockpile', { chain: 'chip' })], [T('diplomacy', { target: 'CN' })], [T('tariff', { target: 'CN' })]],
    'red-sea-navy': [[T('stockpile', { chain: 'battery' })], [T('invest', { chain: 'battery', stage: 2 })], [], [T('diplomacy', { target: 'US' })]],
    'oil-and-prices': [[], [T('liftTariffs', { target: 'US' }), T('diplomacy', { target: 'US' })], [T('tariff', { target: 'CN' })], [T('stockpile', { chain: 'battery' })]],
    'solar-almm': [[T('tariff', { target: 'CN' }), T('invest', { chain: 'solar', stage: 0 })], [T('invest', { chain: 'solar', stage: 1 })], [], [T('forcedLaborBan', { chain: 'solar' })]],
  },
  persona: {
    label: 'Narendra Modi profile',
    weights: { prosperity: 1.5, security: 1.4, transparency: 0.5, ethics: 0.6 },
    affinity: { invest: 1.6, diplomacy: 0.7, joinClub: 0.5, tariff: 0.3, stockpile: 0.3, exportControl: -0.2, audit: -0.3, liftTariffs: -0.4, forcedLaborBan: -0.6, dueDiligence: -0.9, territory: 0.2 },
    temperature: 1.0,
    brake: 'Under pressure on India’s autonomy (above 60) he talks more and builds more rather than retaliating; high China tension (above 70) makes duties on China more likely.',
    adjust(m, a) {
      let out = a;
      if (m.autonomy > 60) out = { ...out, diplomacy: out.diplomacy + 0.6, tariff: out.tariff - 0.5, invest: out.invest + 0.4 };
      if (m.china > 70) out = { ...out, tariff: out.tariff + 0.4 };
      return out;
    },
  },
};

PROFILE_RESPONSES.takaichi = {
  meters: (w) => ({
    china: clamp(100 - w.s.trust.JP.CN + ((w.s.hitBy?.JP ?? []).includes('CN') ? 12 : 0)),
    alliance: clamp(100 - w.s.trust.JP.US),
    fiscal: strain(w, 'JP', 40),
    gap: secGap(w, 'JP', ['magnet', 'chip']),
  }),
  scenarios: {
    'never-again-2010': [[T('stockpile', { chain: 'magnet' }), T('invest', { chain: 'magnet', stage: 1 })], [T('joinClub')], [T('invest', { chain: 'magnet', stage: 0 })], [T('diplomacy', { target: 'CN' })]],
    'chip-lifeline': [[T('invest', { chain: 'chip', stage: 1 })], [T('stockpile', { chain: 'chip' }), T('joinClub')], [T('exportControl', { chain: 'chip', target: 'CN' })], []],
    'gallium-response': [[T('stockpile', { chain: 'chip' })], [T('invest', { chain: 'chip', stage: 0 }), T('joinClub')], [], [T('exportControl', { chain: 'chip', target: 'CN' })]],
    'semiconductor-revival': [[T('invest', { chain: 'chip', stage: 1 }), T('invest', { chain: 'chip', stage: 2 })], [T('exportControl', { chain: 'chip', target: 'CN' }), T('diplomacy', { target: 'US' })], [T('joinClub')], []],
    'us-deal-test': [[T('diplomacy', { target: 'US' })], [], [T('diplomacy', { target: 'EU' })], [T('liftTariffs', { target: 'US' })]],
    'sea-lanes': [[T('stockpile', { chain: 'battery' }), T('stockpile', { chain: 'chip' })], [T('diplomacy', { target: 'IN' })], [T('invest', { chain: 'battery', stage: 2 })], []],
  },
  persona: {
    label: 'Sanae Takaichi profile',
    weights: { prosperity: 1.2, security: 1.8, transparency: 0.6, ethics: 0.6 },
    affinity: { invest: 1.4, stockpile: 1.3, joinClub: 1.3, exportControl: 0.6, audit: 0.4, diplomacy: 0.2, forcedLaborBan: 0.1, tariff: -0.2, liftTariffs: -0.2, dueDiligence: -0.2, territory: 0.3 },
    temperature: 0.95,
    brake: 'When yen and bond stress tops 60, big subsidies lose appeal and diplomacy gains; under heavy China pressure (above 70) she aligns controls with Washington.',
    adjust(m, a) {
      let out = a;
      if (m.fiscal > 60) out = { ...out, invest: out.invest - 0.8, stockpile: out.stockpile - 0.3, diplomacy: out.diplomacy + 0.5 };
      if (m.china > 70) out = { ...out, exportControl: out.exportControl + 0.5, diplomacy: out.diplomacy - 0.5 };
      return out;
    },
  },
};

/** Shell leaders: equal weights, plus the country's light tendencies from AI_BIAS. */
function genericPersona(c) {
  const affinity = {};
  for (const [k, v] of Object.entries(AI_BIAS[c] ?? {})) {
    if (k === 'club') affinity.joinClub = v;
    else if (k === 'retaliate') affinity.tariff = (affinity.tariff ?? 0) + v / 2;
    else affinity[k] = (affinity[k] ?? 0) + v;
  }
  return {
    label: 'Generic national-interest strategy (leader profile pending)',
    weights: { prosperity: 1, security: 1, transparency: 1, ethics: 1 },
    affinity,
    temperature: 1.3,
  };
}

/** Kept for compatibility with older callers; leaders no longer simulate the hidden world. */
export const AI_CONFIG = { sims: 0 };

/**
 * How sharply a virtual leader reads the situation. `noise` is the spread of its misjudgment
 * of each option (in score points), set so computer-run leaders read the clues about as well as
 * an attentive human player: better than chance, far from perfect.
 */
export const JUDGMENT = {
  noise: 0.9, temperature: 0.8,
  // How strongly a persona's leanings toward kinds of move tilt its pick (1 = full strength).
  lean: 1,
  // What a response card is typically worth per round over the rest of the game (measured by
  // tools/balance-cards.js), so cards and territories are weighed on the same scale.
  cardBase: 2.8,
  // The same for a territory read: an experienced player's sense of what territories are usually
  // worth, not knowledge of this particular situation. Set so virtual leaders take territories
  // about as often as doing so is actually the best move (~12–18% of turns).
  territoryBase: 3.2,
  // The card hides what an ally's objection costs; leaders guess (per ally, per round, before scaling).
  objectionGuess: { prosperity: 4, security: 2 },
};

const LEVEL_P = { low: 0.12, medium: 0.22, high: 0.35 };

/**
 * A leader's read of a territory card: its average worth per round over the rest of the game,
 * in score points, from what the card shows (bonus, cost of taking it, risk levels, the ally
 * warning). The ally objection's real cost is hidden, so it is a guess.
 */
function readTerritory(card, mode, sit, weights, wsum) {
  const m = card.modes.find((x) => x.mode === mode);
  const k = TERRITORY_SCALE.value;
  const per = { prosperity: 0, security: 0, ethics: 0, transparency: 0 };
  for (const [key, v] of Object.entries(m.gain)) per[key] += v;
  per.prosperity -= JUDGMENT.objectionGuess.prosperity * k * card.objectors.length;
  per.security -= JUDGMENT.objectionGuess.security * k * card.objectors.length;
  let survive = 1;
  for (const r of card.risks) {
    const p = LEVEL_P[r.level[mode]];
    per.security -= p * 4 * k * 0.5;
    if (r.canLose) survive *= 1 - p * 0.3;
  }
  const n = sit.roundsLeft + 1;
  let held = 0;
  for (let i = 0; i < n; i++) held += survive ** i;
  const weigh = (d) => METRICS.reduce((a, key) => a + (weights[key] * (d[key] ?? 0)) / wsum, 0);
  // Score is the mean of four metrics; weights already average them, so weigh() is in score points.
  return { value: (weigh(per) * held) / n + (weigh(m.take) * 2.5) / n, d: per };
}

/**
 * Choose policies for a computer-run country.
 * Fair play: a virtual leader sees what a human sees (the crisis card, its own weak spots,
 * stockpiles, trust, the club, the rounds left) and picks one of the same response cards.
 * It does not run the simulation, does not know the cards' hidden weights, and does not
 * know what anyone else will play.
 * @returns {{ actions: object[], profileMove: object|null, deliberation: object|null }}
 */
export function chooseAI(w, c, event, rng = Math.random, opts = {}) {
  const leader = getLeader(getCountry(c).leaderId);
  const actions = [];
  let profileMove = null;

  const resp = leader && isPlayable(leader) ? PROFILE_RESPONSES[leader.id] : null;
  // How this leader plays this round: in character (persona), a plain read of the cards (neutral),
  // or an unpredictable card (random). The mix per country keeps every seat's chance to win level.
  const mode = opts.mode ?? drawMode(c, rng);
  // An event links to a leader's scenario through a field named after the leader id
  // (e.g. `trump: 'rare-earths-cut-off'`).
  const linked = resp && event && mode === 'persona' ? event[leader.id] : null;
  if (linked) {
    const scenario = leader.scenarios.find((s) => s.id === linked);
    const map = resp.scenarios[linked];
    if (scenario && map) {
      const meters = resp.meters(w);
      const odds = adjustedOdds(scenario, meters);
      const pick = drawOutcome(odds, rng);
      const opt = scenario.options[pick];
      profileMove = {
        country: c, leader: leader.name, scenario: scenario.title, choice: pick, text: opt.text,
        pattern: opt.pattern, odds, options: scenario.options.map((o) => ({ text: o.text, pattern: o.pattern })),
      };
      for (const raw of map[pick]) {
        if (actions.length >= ACTIONS_PER_ROUND) break;
        try {
          const a = normalizeAction(c, raw);
          if (!actions.some((x) => JSON.stringify(x) === JSON.stringify(a))) actions.push(a);
        } catch {
          /* skip invalid */
        }
      }
    }
  }

  let deliberation = null;
  if (actions.length < ACTIONS_PER_ROUND && event?.dilemma) {
    const persona = resp?.persona ?? genericPersona(c);
    const meters = resp?.meters ? resp.meters(w) : null;
    deliberation = mode === 'random'
      ? randomCard(w, c, event, rng, persona)
      : judge(w, c, event, rng, { persona, meters, fixed: actions, neutral: mode === 'neutral' });
    if (deliberation) {
      deliberation.leader = leader?.name ?? getCountry(c).name;
      deliberation.persona = resp?.persona ? 'profile' : 'generic';
      deliberation.mode = mode;
      actions.splice(0, actions.length, ...deliberation.plan);
      delete deliberation.plan;
    }
  }
  // A territory move is the whole turn; otherwise top up to a full plan.
  if (actions.length < ACTIONS_PER_ROUND && !actions.some((a) => a.type === 'territory')) {
    const cands = opts.pool?.[c] ? [...opts.pool[c]] : genericCandidates(w, c, event, biasFor(c, leader));
    while (actions.length < ACTIONS_PER_ROUND && cands.length) {
      const pick = weightedPick(cands, rng);
      const [cand] = cands.splice(pick, 1);
      if (clash(actions, cand.action)) continue;
      actions.push(cand.action);
    }
  }
  return { actions, profileMove, deliberation };
}

const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/** Read the visible clues, weigh each response card, and pick one (softmax over a noisy read). */
function judge(w, c, event, rng, { persona, meters, fixed, neutral = false }) {
  const sit = situation(w, c, event);
  const rival = mainRival(w, c);
  const affinity = persona.adjust && meters ? persona.adjust(meters, persona.affinity) : persona.affinity;
  // Each leader weighs a card's payoff by its own persona's priorities (e.g. security over ethics),
  // then adds its leanings toward kinds of move. Personality decides the pick, not perfect play.
  const weights = neutral ? Object.fromEntries(METRICS.map((m) => [m, 1])) : persona.weights;
  const wsum = METRICS.reduce((a, m) => a + (weights[m] ?? 1), 0);
  const options = [];
  for (const o of event.dilemma.options) {
    const plan = [...fixed];
    for (const raw of o.actions) {
      if (plan.length >= ACTIONS_PER_ROUND) break;
      try {
        const a = normalizeAction(c, raw.target === '$rival' ? { ...raw, target: rival } : raw);
        if (!plan.some((x) => key(x) === key(a))) plan.push(a); // a card may hold two of a kind (e.g. two stockpiles)
      } catch {
        /* this response isn't open to this country */
      }
    }
    if (plan.length === fixed.length) continue;
    // The leader expects a competent operation and doesn't know what rivals will play.
    const fits = policyFit(sit, c, plan.map((a) => ({ ...a, op: 0.65 })), {});
    const d = Object.fromEntries(METRICS.map((m) => [m, 0]));
    for (const f of fits) for (const [m, v] of Object.entries(f.d)) d[m] += v;
    const read = METRICS.reduce((a, m) => a + ((weights[m] ?? 1) * d[m]) / wsum, 0);
    const lean = neutral ? 0 : (plan.reduce((a, x) => a + (affinity[x.type] ?? 0), 0) / 2) * JUDGMENT.lean;
    options.push({ label: o.label, actions: plan, text: plan.map(describeAction), eu: JUDGMENT.cardBase + read + lean + gauss(rng) * JUDGMENT.noise, d });
  }
  // The territory card in play this round, if any.
  const t = event.territory && getTerritory(event.territory);
  if (t && !fixed.length) {
    const card = territoryCard(t, c, w.s.territories ?? {});
    for (const m of card.modes) {
      if (!m.open) continue;
      const { value, d } = readTerritory(card, m.mode, sit, weights, wsum);
      const lean = neutral ? 0 : ((affinity.territory ?? 0) + (m.mode === 'seize' ? (affinity.tariff ?? 0) / 2 - 0.5 : 0)) * JUDGMENT.lean;
      options.push({ label: `${m.mode === 'seize' ? 'Seize' : 'Deal for'} ${t.name}`, actions: [{ type: 'territory', territory: t.id, mode: m.mode }], text: [describeAction({ type: 'territory', territory: t.id, mode: m.mode })], eu: JUDGMENT.territoryBase + value + lean + gauss(rng) * JUDGMENT.noise, d });
    }
  }
  if (!options.length) return null;
  const top = Math.max(...options.map((o) => o.eu));
  const ex = options.map((o) => Math.exp((o.eu - top) / JUDGMENT.temperature));
  const z = ex.reduce((a, b) => a + b, 0);
  let r = rng() * z;
  let choice = options.length - 1;
  for (let i = 0; i < ex.length; i++) {
    r -= ex[i];
    if (r <= 0) {
      choice = i;
      break;
    }
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    plan: options[choice].actions,
    choice,
    sims: 0,
    personaLabel: persona.label,
    options: options.map((o, i) => ({ label: o.label, text: o.text, eu: r1(o.eu), p: Math.round((ex[i] / z) * 1000) / 1000, d: Object.fromEntries(METRICS.map((m) => [m, r1(o.d[m])])) })),
  };
}

/**
 * Fairness mix: how often each country's virtual leader plays in character, reads the cards plainly,
 * or plays an unpredictable card. Measured with tools/fair-mix.js so that, across many games, every
 * seat wins about equally often (sim/world.js). Personas whose instincts happen to fit the crisis
 * deck well are toned down; ones that fit badly lean more on a plain read.
 */
export const FAIR_MIX = {
  US: { persona: 0.48, neutral: 0.52, random: 0 },
  CN: { persona: 0.86, neutral: 0, random: 0.14 },
  EU: { persona: 0.42, neutral: 0, random: 0.58 },
  CA: { persona: 0.79, neutral: 0.21, random: 0 },
  MX: { persona: 0.75, neutral: 0, random: 0.25 },
  IN: { persona: 0.46, neutral: 0.54, random: 0 },
  JP: { persona: 0.5, neutral: 0.5, random: 0 },
};

function drawMode(c, rng) {
  const mix = FAIR_MIX[c] ?? { persona: 1 };
  let r = rng() * Object.values(mix).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(mix)) if ((r -= v) <= 0) return k;
  return 'persona';
}

/** An unpredictable turn: any response card, equally likely. */
function randomCard(w, c, event, rng, persona) {
  const rival = mainRival(w, c);
  const options = [];
  for (const o of event.dilemma.options) {
    const plan = [];
    for (const raw of o.actions) {
      try {
        const a = normalizeAction(c, raw.target === '$rival' ? { ...raw, target: rival } : raw);
        if (!plan.some((x) => key(x) === key(a))) plan.push(a);
      } catch {
        /* not open to this country */
      }
    }
    if (plan.length) options.push({ label: o.label, actions: plan, text: plan.map(describeAction) });
  }
  if (!options.length) return null;
  const choice = Math.floor(rng() * options.length);
  const d0 = Object.fromEntries(METRICS.map((m) => [m, 0]));
  return {
    plan: options[choice].actions, choice, sims: 0, personaLabel: `${persona.label} · kept them guessing`,
    options: options.map((o) => ({ label: o.label, text: o.text, eu: 0, p: Math.round(1000 / options.length) / 1000, d: d0 })),
  };
}

/** Operation quality for a computer-run country: varies like a human's, averaging about the same. */
export const aiOpScore = (rng = Math.random) => Math.round((0.35 + 0.55 * rng()) * 100) / 100;

function biasFor(c, leader) {
  return { ...(AI_BIAS[c] || {}), ...(leader && PATTERN_BIAS[leader.id] && isPlayable(leader) ? PATTERN_BIAS[leader.id] : {}) };
}

const key = (a) => JSON.stringify(a);
const clash = (list, a) => list.some((x) => key(x) === key(a) || (x.type === a.type && x.type !== 'invest'));

/** How likely country d is to hit back at c next round (tit-for-tat, softened by trust). */
export function retaliationOdds(w, d, c) {
  const lean = (AI_BIAS[d]?.retaliate ?? 0) / 4;
  return Math.max(0.1, Math.min(0.95, 0.35 + (60 - w.s.trust[d][c]) / 80 + lean));
}

/** Likely options for every country, computed once per round and reused by every rollout. */
export function candidatePool(w, event) {
  return Object.fromEntries(COUNTRY_IDS.map((c) => [c, genericCandidates(w, c, event, biasFor(c, getLeader(getCountry(c).leaderId)))]));
}

function weightedPick(cands, rng) {
  const ws = cands.map((x) => Math.max(0.05, x.w) ** 2);
  let r = rng() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ws.length; i++) {
    r -= ws[i];
    if (r <= 0) return i;
  }
  return ws.length - 1;
}

function genericCandidates(w, c, event, bias) {
  const m = w.metrics(c);
  const s = w.s;
  const out = [];
  const trustOf = (d) => s.trust[c][d];
  const others = COUNTRY_IDS.filter((d) => d !== c);
  const lowest = [...others].sort((a, b) => trustOf(a) - trustOf(b))[0];
  const add = (action, weight, biasKey = action.type) => {
    let wgt = weight + (bias[biasKey] ?? 0);
    const h = event?.hints?.[action.type];
    if (typeof h === 'number') wgt += h;
    else if (h && (!h.onlyCN || c === 'CN')) wgt += h[action.chain] ?? 0;
    out.push({ action, w: wgt });
  };

  const pics = Object.fromEntries(CHAIN_IDS.map((k) => [k, w.chainPicture(c, k)]));
  const byRisk = [...CHAIN_IDS].sort((a, b) => avgRisk(pics[b]) - avgRisk(pics[a]));
  const bySec = [...CHAIN_IDS].sort((a, b) => pics[a].security - pics[b].security);
  const byOpacity = [...CHAIN_IDS].sort((a, b) => avgT(pics[a]) - avgT(pics[b]));

  // Ethics
  for (const k of byRisk.slice(0, 2)) {
    if (!s.bans[c].includes(k) && !s.bans[c].includes('all')) add({ type: 'forcedLaborBan', chain: k }, 0.6 + (62 - m.ethics) / 10);
  }
  // Transparency
  if (!s.laws[c]) add({ type: 'dueDiligence' }, 0.6 + (55 - m.transparency) / 10);
  const opaque = byOpacity.find((k) => w.depthFor(c, k) < 2);
  if (opaque) add({ type: 'audit', chain: opaque }, 0.4 + (55 - m.transparency) / 12);
  // Security
  for (const k of bySec.slice(0, 2)) {
    const sec = pics[k].security;
    const weakStage = pics[k].stages.reduce((best, x, i, arr) => (x.concentration > arr[best].concentration ? i : best), 0);
    add({ type: 'invest', chain: k, stage: weakStage }, 0.2 + (0.7 - sec) * 4);
    if (!s.stockpile[c][k]) add({ type: 'stockpile', chain: k }, (0.6 - sec) * 4);
  }
  // Retaliation
  for (const d of new Set(s.hitBy[c])) add({ type: 'tariff', target: d }, 1.2 + (50 - trustOf(d)) / 20, 'retaliate');
  // Leverage through export controls where this country dominates a stage
  for (const k of CHAIN_IDS) {
    const dominant = [0, 1, 2].some((st) => NODES.filter((n) => n.chain === k && n.stage === st && n.owner === c).reduce((a, n) => a + n.share, 0) >= 0.5);
    if (dominant && trustOf(lowest) < 45 && !s.controls[c].some((x) => x.chain === k)) {
      add({ type: 'exportControl', chain: k, target: lowest }, 0.2 + (s.hitBy[c].includes(lowest) ? 1 : 0));
    }
  }
  // Alliances
  if (!s.club.includes(c)) add({ type: 'joinClub' }, 0.5 + s.club.length * 0.3, 'club');
  if (trustOf(lowest) < 50) add({ type: 'diplomacy', target: lowest }, 0.5);
  // Undo costly trade barriers when the economy hurts
  const tariffed = Object.entries(s.tariffs[c]).sort((a, b) => b[1] - a[1])[0];
  if (tariffed && m.prosperity < 60) add({ type: 'liftTariffs', target: tariffed[0] }, 0.6 + (60 - m.prosperity) / 6);
  if (s.controls[c].length && m.prosperity < 55) add({ type: 'liftControls' }, 0.5);
  // Plain tariff pressure on the least-trusted partner
  if (trustOf(lowest) < 45 && (s.tariffs[c][lowest] ?? 0) < 50) add({ type: 'tariff', target: lowest }, 0.3);

  return out;
}

const avgRisk = (pic) => pic.stages.reduce((a, x) => a + x.risk, 0) / 3;
const avgT = (pic) => pic.stages.reduce((a, x) => a + x.transparency, 0) / 3;
