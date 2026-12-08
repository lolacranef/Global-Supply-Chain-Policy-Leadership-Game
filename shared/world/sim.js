// World simulation. All state lives in plain data (this.s) so a room can be saved and restored.
//
// Model in one paragraph: each chain has three stages (raw → processing → components).
// A country's supply at a stage is the share-weighted availability of every facility
// to it: export controls, its own forced-labor bans, disruptions and unbuilt plants
// remove availability. Security is the bottleneck stage, discounted for dependence on
// one foreign supplier. Transparency is the share of supply the country can see
// (tier 1 always; deeper tiers through disclosure laws, audits, the minerals club or
// public revelations). Ethics reflects the true risk in what actually flows in,
// visible or not, so a ban only helps for suppliers you can see. Prosperity moves
// with exports, tariffs, shortages and policy costs.

import {
  COUNTRIES, COUNTRY_IDS, CHAINS, CHAIN_IDS, NODES, RISK_HIGH, getCountry, getChain, initialTrust, ownerName,
} from './data.js';
import { getAction, describeAction } from './actions.js';
import { opQuality } from './ops.js';
import { policyFit, situation, cardIndex } from './fit.js';
import { CARD_WEIGHTS } from './card-weights.js';
import { settleTerritories } from './territory.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
const BUILD_STEP = 0.06;
const BUILD_MAX = 0.18;
const BUILDS_PER_STAGE = 2;
// Tariffs: consumers pay IMPORT_COST, but a large economy recoups TARIFF_REVENUE through
// revenue and terms of trade (foreign exporters absorb part of the tax), so a lone tariff
// pays a little while the target loses export share. Mutual tariffs leave both worse
// off: the classic trade-war Prisoner's Dilemma.
const IMPORT_COST = 30;
const TARIFF_REVENUE = 38;
// A dominant supplier that withholds exports captures pricing power on what it still sells.
const CONTROL_RENT = 1.45;
const TARIFF_EXPORT_BITE = 120; // a 100% tariff cuts a buyer's purchases by 1/1.2
export const METRICS = ['prosperity', 'security', 'transparency', 'ethics'];
export const METRIC_LABELS = { prosperity: 'Prosperity', security: 'Supply security', transparency: 'Transparency', ethics: 'Ethics' };

const per = (fn) => Object.fromEntries(COUNTRY_IDS.map((c) => [c, fn(c)]));

export class World {
  constructor(state) {
    this.s = state ?? World.initialState();
    this.s.leak ??= per(() => ({})); // importer -> ban key -> share that slips past enforcement
    this.s.spent ??= per(() => 0); // policy costs paid, for the efficiency score
    this.s.fitAdj ??= per(() => ({ security: 0, transparency: 0 })); // situational fit (see fit.js), fades over time
    this.s.territories ??= {}; // territory id -> { holder, mode, since } (see territory.js)
    this.s.terrAdj ??= per(() => ({ prosperity: 0, security: 0 })); // what held territories add this round
    this.log = null; // collects adjustments during a resolution
  }

  static initialState() {
    const s = {
      round: 0,
      built: [], // extra facilities from investment
      disruptions: {}, // nodeId -> { factor, until, crossBorderOnly }
      revealed: [], // publicly flagged node ids
      trust: initialTrust(),
      tariffs: per(() => ({})), // importer -> exporter -> points (0–100)
      controls: per(() => []), // exporter -> [{ chain, target }]
      bans: per(() => []), // importer -> [chain]
      laws: per(() => false),
      depth: per(() => Object.fromEntries(CHAIN_IDS.map((k) => [k, 0]))),
      stockpile: per(() => ({})), // country -> chain -> rounds left
      club: [],
      prosperity: per(() => 62),
      ethicsAdj: per(() => 0),
      baseExports: null,
      history: [],
      hitBy: per(() => []), // who targeted this country last round
      leak: per(() => ({})),
      spent: per(() => 0),
    };
    const w = new World(s);
    s.baseExports = per((c) => w.exportVolume(c));
    s.history.push({ round: 0, metrics: w.allMetrics() });
    return s;
  }

  toJSON() {
    return this.s;
  }

  // ---------- helpers used by events ----------

  countries() {
    return COUNTRY_IDS;
  }

  allNodes() {
    return [...NODES, ...this.s.built];
  }

  node(id) {
    return this.allNodes().find((n) => n.id === id);
  }

  nodesWhere(pred) {
    return this.allNodes().filter(pred);
  }

  reveal(id) {
    if (!this.s.revealed.includes(id)) this.s.revealed.push(id);
  }

  disrupt(id, factor, rounds, crossBorderOnly = false) {
    this.s.disruptions[id] = { factor, until: this.s.round + rounds - 1, crossBorderOnly };
  }

  undisrupt(id) {
    delete this.s.disruptions[id];
  }

  clearTariffs(c) {
    this.s.tariffs[c] = {};
  }

  adjust(c, metric, delta, reason) {
    if (metric === 'prosperity') this.s.prosperity[c] = clamp(this.s.prosperity[c] + delta);
    else if (metric === 'ethics') this.s.ethicsAdj[c] += delta;
    else if (metric === 'security' || metric === 'transparency') this.s.fitAdj[c][metric] += delta;
    this.log?.push({ country: c, metric, delta, reason });
  }

  inClub(a, b) {
    return this.s.club.includes(a) && this.s.club.includes(b);
  }

  // ---------- visibility & availability ----------

  depthFor(c, chain) {
    let d = this.s.depth[c][chain];
    // Club members share supplier maps, one tier shallower than the best member's.
    if (this.s.club.includes(c)) for (const m of this.s.club) if (m !== c) d = Math.max(d, this.s.depth[m][chain] - 1);
    return d;
  }

  /** Can country c see this facility in its supply chain? */
  visible(c, node) {
    if (node.stage === 2 || node.owner === c || this.s.revealed.includes(node.id)) return true;
    return this.depthFor(c, node.chain) >= 2 - node.stage;
  }

  capacity(node) {
    if (!node.builtRound) return node.share;
    const age = this.s.round - node.builtRound; // online the round after it's commissioned
    return age <= 0 ? 0 : Math.min(BUILD_MAX, age * BUILD_STEP);
  }

  /** Availability (0–1) of a facility's output to country c, and why. */
  availability(c, node) {
    const cap = this.capacity(node);
    if (cap === 0) return { a: 0, status: 'building' };
    const own = node.owner === c;
    if (!own) {
      const ctl = this.s.controls[node.owner]?.find(
        (x) => x.chain === node.chain && (x.target === c || x.target === 'ALL') && !this.inClub(node.owner, c),
      );
      if (ctl) return { a: 0, status: 'controlled' };
      const ban = this.s.bans[c].find((k) => k === node.chain || k === 'all');
      if (ban && node.risk >= RISK_HIGH && this.visible(c, node)) {
        // Weak customs enforcement lets some banned goods through (relabeled or transshipped).
        const leak = this.s.leak[c]?.[ban] ?? 0;
        return { a: leak, status: 'banned', leak };
      }
    }
    const d = this.s.disruptions[node.id];
    if (d && d.until >= this.s.round && !(d.crossBorderOnly && own)) return { a: d.factor, status: 'disrupted' };
    if (!own && (this.s.tariffs[c][node.owner] ?? 0) > 0) return { a: 1, status: 'tariffed' };
    return { a: 1, status: own ? 'own' : 'ok' };
  }

  /** Per-stage supply picture of one chain for country c. */
  chainPicture(c, chain) {
    const stages = [0, 1, 2].map((stage) => {
      let supply = 0;
      let visible = 0;
      let risk = 0;
      const byOwner = {};
      for (const node of this.allNodes()) {
        if (node.chain !== chain || node.stage !== stage) continue;
        const v = this.capacity(node) * this.availability(c, node).a;
        if (!v) continue;
        supply += v;
        risk += v * node.risk;
        if (this.visible(c, node)) visible += v;
        byOwner[node.owner] = (byOwner[node.owner] ?? 0) + v;
      }
      let topForeign = 0;
      for (const [o, v] of Object.entries(byOwner)) {
        if (o !== c && !this.inClub(o, c)) topForeign = Math.max(topForeign, v);
      }
      return {
        supply: Math.min(1, supply),
        transparency: supply ? visible / supply : 1,
        risk: supply ? risk / supply : 0,
        concentration: supply ? topForeign / supply : 0,
      };
    });
    const bottleneck = Math.min(...stages.map((x) => x.supply));
    const buffered = this.s.stockpile[c][chain] > 0 ? Math.min(1, bottleneck + 0.35) : bottleneck;
    const concentration = Math.max(...stages.map((x) => x.concentration));
    return { stages, bottleneck, buffered, concentration, security: buffered * (1 - 0.6 * concentration) };
  }

  chainSecurity(c, chain) {
    return this.chainPicture(c, chain).security;
  }

  importTariff(c) {
    let total = 0;
    for (const chain of CHAIN_IDS) {
      for (const node of this.allNodes()) {
        if (node.chain !== chain || node.owner === c) continue;
        const t = this.s.tariffs[c][node.owner] ?? 0;
        if (t) total += this.capacity(node) * this.availability(c, node).a * (t / 100);
      }
    }
    return total / (CHAIN_IDS.length * 3);
  }

  /** Total capacity per chain-stage, so exports are measured as market share. */
  stageTotals() {
    const t = {};
    for (const n of this.allNodes()) t[`${n.chain}:${n.stage}`] = (t[`${n.chain}:${n.stage}`] ?? 0) + this.capacity(n);
    return t;
  }

  exportVolume(c) {
    const totals = this.stageTotals();
    let v = 0;
    for (const d of COUNTRY_IDS) {
      if (d === c) continue;
      const tariff = this.s.tariffs[d][c] ?? 0;
      for (const node of this.allNodes()) {
        if (node.owner !== c) continue;
        v += (this.capacity(node) / totals[`${node.chain}:${node.stage}`]) * this.availability(d, node).a * (1 - tariff / TARIFF_EXPORT_BITE);
      }
    }
    return v;
  }

  /** Market share a country withholds through its export controls (for pricing-power rents). */
  controlledVolume(c) {
    if (!this.s.controls[c].length) return 0;
    const totals = this.stageTotals();
    let v = 0;
    for (const d of COUNTRY_IDS) {
      if (d === c) continue;
      for (const node of this.allNodes()) {
        if (node.owner !== c) continue;
        if (this.availability(d, node).status === 'controlled') v += this.capacity(node) / totals[`${node.chain}:${node.stage}`];
      }
    }
    return v;
  }

  // ---------- metrics ----------

  metrics(c) {
    const pics = CHAIN_IDS.map((k) => this.chainPicture(c, k));
    const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const adj = this.s.fitAdj?.[c] ?? { security: 0, transparency: 0 };
    const terr = this.s.terrAdj?.[c] ?? { prosperity: 0, security: 0 };
    const security = clamp(100 * mean(pics.map((p) => p.security)) + adj.security + terr.security);
    const transparency = clamp(100 * mean(pics.flatMap((p) => p.stages.map((x) => x.transparency))) + adj.transparency);
    const exposure = mean(pics.flatMap((p) => p.stages.map((x) => x.risk)));
    const ethics = clamp(100 * (1 - 1.4 * exposure) + (this.s.laws[c] ? 4 : 0) + this.s.ethicsAdj[c]);
    const prosperity = clamp(this.s.prosperity[c] + terr.prosperity);
    const score = (prosperity + security + transparency + ethics) / 4;
    // Resilience (not part of the score): how diversified the supply is, for the long-term rating.
    const resilience = clamp(100 * mean(pics.map((p) => (1 - p.concentration) * Math.min(1, p.bottleneck + 0.15))));
    return {
      prosperity: r1(prosperity), security: r1(security), transparency: r1(transparency), ethics: r1(ethics), score: r1(score),
      resilience: r1(resilience),
    };
  }

  metric(c, name) {
    return this.metrics(c)[name];
  }

  allMetrics() {
    return per((c) => this.metrics(c));
  }

  econTarget(c) {
    // Change in export market share (summed over every buyer and stage) since the start.
    const exportGain = this.exportVolume(c) - this.s.baseExports[c];
    const avail = CHAIN_IDS.reduce((s, k) => s + this.chainPicture(c, k).buffered, 0) / CHAIN_IDS.length;
    const online = this.s.built.filter((n) => n.owner === c && this.capacity(n) > 0).length;
    return 62 + 1.1 * exportGain + CONTROL_RENT * this.controlledVolume(c) - (IMPORT_COST - TARIFF_REVENUE) * this.importTariff(c) - 35 * (1 - avail) + Math.min(online, 4) - (this.s.laws[c] ? 1.5 : 0);
  }

  leastMapped(c) {
    return CHAIN_IDS.reduce((best, x) => (this.s.depth[c][x] < this.s.depth[c][best] ? x : best), CHAIN_IDS[0]);
  }

  /** A deep copy that can be resolved without touching this world (for policy previews). */
  clone() {
    return new World(structuredClone(this.s));
  }

  // ---------- round flow ----------

  startRound(event) {
    this.s.round += 1;
    this.s.currentEvent = event?.id ?? null;
    event?.start?.(this);
  }

  /**
   * Apply every country's policies, then the event's end-of-round effects.
   * @param {Record<string, object[]>} actions  country -> normalized actions
   * @param {object} event
   * @returns {object} report
   */
  resolveRound(actions, event) {
    const before = this.allMetrics();
    const beforeStatus = this.statusSnapshot();
    // Situational fit is judged on the world as players saw it when they chose.
    const fit = {};
    if (this.s.fit) {
      for (const c of COUNTRY_IDS) {
        if (!actions[c]?.length) continue;
        const others = Object.fromEntries(COUNTRY_IDS.filter((d) => d !== c).map((d) => [d, actions[d] ?? []]));
        fit[c] = policyFit(situation(this, c, event), c, actions[c], others);
        const k = cardIndex(event, actions[c]);
        const wgt = k >= 0 ? CARD_WEIGHTS[event.id]?.[k] ?? 0 : 0;
        if (wgt) {
          const d = Object.fromEntries(METRICS.map((m) => [m, wgt]));
          fit[c].push({ type: 'card', why: `Knock-on effects of “${event.dilemma.options[k].label}”`, d, good: wgt >= 0 });
        }
      }
    }
    this.log = [];
    const headlines = [];
    const hitBy = per(() => []);
    const trust = (a, b, d) => {
      if (a === b) return;
      this.s.trust[a][b] = clamp(this.s.trust[a][b] + d);
      this.s.trust[b][a] = clamp(this.s.trust[b][a] + d);
    };

    for (const c of COUNTRY_IDS) {
      for (const a of actions[c] ?? []) {
        if (a.type === 'territory') continue; // settled below (territory.js)
        const def = getAction(a.type);
        const cost = def.cost;
        let note = '';
        switch (a.type) {
          case 'tariff': {
            const next = Math.min(100, (this.s.tariffs[c][a.target] ?? 0) + 25);
            this.s.tariffs[c][a.target] = next;
            trust(c, a.target, -12);
            hitBy[a.target].push(c);
            note = `now ${next}%`;
            break;
          }
          case 'liftTariffs':
            delete this.s.tariffs[c][a.target];
            trust(c, a.target, 6);
            break;
          case 'exportControl':
            if (!this.s.controls[c].some((x) => x.chain === a.chain && x.target === a.target)) this.s.controls[c].push({ chain: a.chain, target: a.target });
            for (const d of a.target === 'ALL' ? COUNTRY_IDS.filter((d) => d !== c && !this.inClub(c, d)) : [a.target]) {
              trust(c, d, -15);
              hitBy[d].push(c);
            }
            if (!this.allNodes().some((n) => n.owner === c && n.chain === a.chain)) note = 'symbolic: you have no facilities in this chain';
            break;
          case 'liftControls':
            for (const x of this.s.controls[c]) if (x.target !== 'ALL') trust(c, x.target, 5);
            this.s.controls[c] = [];
            break;
          case 'forcedLaborBan': {
            if (!this.s.bans[c].includes(a.chain)) this.s.bans[c].push(a.chain);
            const q = opQuality(a.op);
            const leak = Math.round(0.5 * (1 - q) * 100) / 100;
            this.s.leak[c][a.chain] = leak;
            note = leak > 0 ? `customs check ${Math.round(q * 100)}%: about ${Math.round(leak * 100)}% of banned goods still slip through` : 'airtight enforcement';
            break;
          }
          case 'liftBan':
            this.s.bans[c] = [];
            this.s.leak[c] = {};
            break;
          case 'dueDiligence': {
            this.s.laws[c] = true;
            const q = opQuality(a.op);
            if (q >= 0.6) {
              const k = this.leastMapped(c);
              this.s.depth[c][k] = Math.min(2, this.s.depth[c][k] + 1);
              note = `ownership trace ${Math.round(q * 100)}%: an extra tier of ${getChain(k).name} mapped now`;
            } else note = `ownership trace ${Math.round(q * 100)}%: no immediate breakthrough`;
            break;
          }
          case 'repealLaw':
            this.s.laws[c] = false;
            break;
          case 'audit': {
            const q = opQuality(a.op);
            const reach = q >= 0.6 ? 2 : 1;
            this.s.depth[c][a.chain] = Math.max(this.s.depth[c][a.chain], reach);
            note = reach === 2 ? `ownership trace ${Math.round(q * 100)}%: mapped down to the mine` : `ownership trace ${Math.round(q * 100)}%: only one tier mapped`;
            break;
          }
          case 'invest': {
            const mine = this.s.built.filter((n) => n.owner === c && n.chain === a.chain && n.stage === a.stage);
            if (mine.length >= BUILDS_PER_STAGE) {
              note = 'already at the build limit';
              break;
            }
            const home = getCountry(c).loc;
            const k = this.s.built.filter((n) => n.owner === c).length;
            this.s.built.push({
              id: `x-${c}-${a.chain}-${a.stage}-${mine.length}`,
              chain: a.chain, stage: a.stage, owner: c,
              label: `New ${getChain(a.chain).stages[a.stage].toLowerCase()} plant`,
              loc: [home[0] + ((k % 4) - 1.5) * 2.2, home[1] + (Math.floor(k / 4) - 0.5) * 2],
              share: 0, risk: 0.05, builtRound: this.s.round,
            });
            break;
          }
          case 'stockpile':
            this.s.stockpile[c][a.chain] = 3;
            break;
          case 'joinClub':
            if (!this.s.club.includes(c)) {
              for (const m of this.s.club) trust(c, m, 5);
              this.s.club.push(c);
            }
            break;
          case 'leaveClub':
            this.s.club = this.s.club.filter((m) => m !== c);
            break;
          case 'diplomacy':
            trust(c, a.target, 12);
            break;
        }
        if (cost) {
          this.adjust(c, 'prosperity', -cost, `${def.label} (cost)`);
          this.s.spent[c] += cost;
        }
        headlines.push({ country: c, kind: 'policy', type: a.type, text: describeAction(a), note });
      }
    }

    // Laws deepen supplier maps over time.
    for (const c of COUNTRY_IDS) {
      if (!this.s.laws[c]) continue;
      const k = this.leastMapped(c);
      this.s.depth[c][k] = Math.min(2, this.s.depth[c][k] + 1);
    }

    const territory = settleTerritories(this, actions, trust, hitBy, headlines);

    event?.resolve?.(this, actions);

    // Economy settles toward its new target.
    for (const c of COUNTRY_IDS) {
      const target = this.econTarget(c);
      this.s.prosperity[c] = clamp(0.55 * this.s.prosperity[c] + 0.45 * target);
    }

    // Reputational effects fade slowly; stockpiles run down; disruptions expire.
    for (const c of COUNTRY_IDS) {
      this.s.ethicsAdj[c] = Math.abs(this.s.ethicsAdj[c]) < 1 ? 0 : this.s.ethicsAdj[c] * 0.8;
      for (const m of ['security', 'transparency']) this.s.fitAdj[c][m] = Math.abs(this.s.fitAdj[c][m]) < 1 ? 0 : this.s.fitAdj[c][m] * 0.8;
      for (const k of Object.keys(this.s.stockpile[c])) {
        this.s.stockpile[c][k] -= 1;
        if (this.s.stockpile[c][k] <= 0) delete this.s.stockpile[c][k];
      }
    }
    for (const [id, d] of Object.entries(this.s.disruptions)) if (d.until <= this.s.round) delete this.s.disruptions[id];
    this.s.hitBy = hitBy;
    for (const [c, fits] of Object.entries(fit)) for (const f of fits) for (const [m, v] of Object.entries(f.d)) this.adjust(c, m, v, f.why);

    const after = this.allMetrics();
    this.s.history.push({ round: this.s.round, metrics: after });
    const adjustments = this.log;
    this.log = null;
    return { round: this.s.round, event: event?.id ?? null, headlines, adjustments, before, after, beforeStatus, fit, territory };
  }

  /** Statuses of every facility for every country (used to animate what changed). */
  statusSnapshot() {
    const out = {};
    for (const c of COUNTRY_IDS) {
      out[c] = {};
      for (const n of this.allNodes()) out[c][n.id] = this.availability(c, n).status;
    }
    return out;
  }

  // ---------- views sent to clients ----------

  publicState() {
    return {
      round: this.s.round,
      metrics: this.allMetrics(),
      history: this.s.history,
      club: this.s.club,
      tariffs: this.s.tariffs,
      controls: this.s.controls,
      bans: this.s.bans,
      laws: this.s.laws,
      leak: this.s.leak,
      spent: this.s.spent,
      trust: this.s.trust,
      stockpile: this.s.stockpile,
      revealed: this.s.revealed,
      territories: this.s.territories,
    };
  }

  /**
   * What country c can see of its supply chains. Hidden facilities are reported only
   * as an aggregate share per stage. Pass all=true for spectators.
   */
  view(c, all = false) {
    const nodes = [];
    const hidden = {};
    const chains = {};
    for (const chain of CHAINS) {
      const pic = this.chainPicture(c, chain.id);
      chains[chain.id] = {
        security: r1(pic.security * 100), bottleneck: pic.bottleneck, buffered: pic.buffered,
        concentration: pic.concentration, stages: pic.stages,
        stockpile: this.s.stockpile[c][chain.id] ?? 0, depth: this.depthFor(c, chain.id),
      };
    }
    for (const node of this.allNodes()) {
      const { a, status, leak } = this.availability(c, node);
      const cap = this.capacity(node);
      if (all || this.visible(c, node)) {
        nodes.push({
          id: node.id, chain: node.chain, stage: node.stage, owner: node.owner, ownerName: ownerName(node.owner),
          label: node.label, loc: node.loc, share: cap, risk: node.risk, note: node.note || '',
          status, a, leak: leak ?? null, flagged: this.s.revealed.includes(node.id), built: Boolean(node.builtRound),
          disrupted: this.s.disruptions[node.id]?.factor ?? null,
        });
      } else {
        const key = `${node.chain}:${node.stage}`;
        hidden[key] ??= { chain: node.chain, stage: node.stage, share: 0, flowing: 0, count: 0 };
        hidden[key].share += cap;
        hidden[key].flowing += cap * a;
        hidden[key].count += 1;
      }
    }
    return { country: c, nodes, hidden: Object.values(hidden), chains };
  }
}

export { COUNTRIES, CHAINS };
