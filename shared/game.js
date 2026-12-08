// Room / game state machine for the policy game. Transport-agnostic and browser-safe:
// it runs inside the Node server and, in peer-to-peer mode, inside the host's browser.
//
// Phases: lobby -> decide -> resolve -> decide -> ... -> final -> (lobby)
// Players claim a country (several players can share one, as a team) or spectate.
// Countries nobody claims are run by the computer (shared/world/ai.js).

import { isPlayable } from './engine.js';
import { getLeader } from './leaders/index.js';
import { World } from './world/sim.js';
import { EVENTS, getEvent } from './world/events.js';
import { chooseAI, candidatePool, PROFILE_RESPONSES, aiOpScore } from './world/ai.js';
import { cardIndex, situation } from './world/fit.js';
import { getTerritory, territoryCard, TERRITORIES } from './world/territory.js';
import { normalizeActions, normalizeAction, ACTIONS, ACTIONS_PER_ROUND } from './world/actions.js';
import { COUNTRIES, COUNTRY_IDS, CHAINS, CHAIN_IDS, REGIONS, TIER_LABEL, RISK_HIGH } from './world/data.js';
import { METRICS } from './world/sim.js';
import { opKind, MISSED_OP, DEFAULT_OP } from './world/ops.js';
import { drawAgendas, getAgenda, evaluateAgendas } from './world/agendas.js';
import { leadershipRatings, worldOutcome, judgmentPoints, WEIGHTS, OUTCOME_SHARE, AGENDA_BONUS } from './world/scoring.js';
import { payoffMatrix, strategyProfiles, mainRival } from './world/strategy.js';

export const MAX_PLAYERS = 40;
export const TIMER_CHOICES = [0, 60, 90, 120, 180, 300]; // 0 = no timer, host resolves
const NAME_MAX = 24;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O

function randomBytes(n) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

// crypto.randomUUID needs a secure context; fall back to getRandomValues elsewhere.
function randomUUID() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function makeRoomCode(taken = new Set()) {
  for (let tries = 0; tries < 1000; tries++) {
    const code = Array.from(randomBytes(4), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
    if (!taken.has(code)) return code;
  }
  throw new Error('Could not allocate a room code');
}

export class GameError extends Error {}

function cleanName(raw) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  if (!name) throw new GameError('Enter a name.');
  return name;
}

function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Room {
  /**
   * @param {string} code
   * @param {{ onChange?: () => void, rng?: () => number, now?: () => number }} hooks
   */
  constructor(code, hooks = {}) {
    this.code = code;
    this.onChange = hooks.onChange ?? (() => {});
    this.rng = hooks.rng ?? Math.random;
    this.now = hooks.now ?? Date.now;
    this.players = new Map(); // id -> { id, token, name, connected, country }
    this.hostId = null;
    this.creatorId = null; // whoever made the room gets host back when they reconnect
    this.settings = { rounds: 8, timerSec: 120, order: 'fixed' };
    this.phase = 'lobby';
    this.timer = null;
    this.lastActivity = this.now();
    this.resetGame();
  }

  resetGame() {
    clearTimeout(this.timer);
    this.timer = null;
    this.world = new World();
    this.order = [];
    this.roundIndex = -1;
    this.decisions = {}; // country -> { actions, lockedBy, ops: [{ i, kind, chain, score }] }
    this.deadline = null;
    this.report = null;
    this.reports = [];
    this.agendas = null; // country -> secret agenda id
    this.matrices = {}; // `${round}:${country}` -> payoff matrix (cached; not saved)
  }

  touch() {
    this.lastActivity = this.now();
  }

  get event() {
    return this.roundIndex >= 0 ? getEvent(this.order[this.roundIndex]) : null;
  }

  // ---------- players ----------

  addPlayer(rawName) {
    if (this.players.size >= MAX_PLAYERS) throw new GameError('This room is full.');
    let name = cleanName(rawName);
    const names = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    if (names.has(name.toLowerCase())) {
      let n = 2;
      while (names.has(`${name} ${n}`.toLowerCase())) n++;
      name = `${name} ${n}`;
    }
    const player = { id: randomUUID(), token: randomUUID(), name, connected: true, country: null };
    this.players.set(player.id, player);
    if (!this.creatorId) this.creatorId = player.id;
    if (!this.hostId || !this.players.get(this.hostId)?.connected) this.hostId = player.id;
    this.touch();
    return player;
  }

  resume(token) {
    const player = [...this.players.values()].find((p) => p.token === token);
    if (!player) return null;
    player.connected = true;
    if (player.id === this.creatorId || !this.players.get(this.hostId)?.connected) this.hostId = player.id;
    this.touch();
    return player;
  }

  disconnect(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.connected = false;
    if (this.hostId === playerId) this.passHost();
    this.maybeAutoResolve();
  }

  leave(playerId) {
    if (!this.players.has(playerId)) return;
    this.players.delete(playerId);
    if (this.hostId === playerId) this.passHost();
    this.maybeAutoResolve();
  }

  passHost() {
    const next = [...this.players.values()].find((p) => p.connected);
    this.hostId = next ? next.id : null;
  }

  connectedCount() {
    return [...this.players.values()].filter((p) => p.connected).length;
  }

  requireHost(playerId) {
    if (playerId !== this.hostId) throw new GameError('Only the host can do that.');
  }

  /** Countries with at least one connected player. */
  humanCountries() {
    return new Set([...this.players.values()].filter((p) => p.connected && p.country).map((p) => p.country));
  }

  claim(playerId, country) {
    const p = this.players.get(playerId);
    if (!p) throw new GameError('You are not in this room.');
    if (country !== null && !COUNTRY_IDS.includes(country)) throw new GameError('Unknown country.');
    if (this.phase === 'resolve' || this.phase === 'final') {
      // Allowed, but takes effect from the next decision round.
    }
    p.country = country;
    this.touch();
  }

  // ---------- settings ----------

  updateSettings(playerId, patch = {}) {
    this.requireHost(playerId);
    if (this.phase !== 'lobby') throw new GameError('Settings can only change in the lobby.');
    const s = { ...this.settings };
    if (patch.rounds !== undefined) {
      const r = Math.round(Number(patch.rounds));
      if (!(r >= 1 && r <= EVENTS.length)) throw new GameError(`Rounds must be between 1 and ${EVENTS.length}.`);
      s.rounds = r;
    }
    if (patch.timerSec !== undefined) {
      const t = Number(patch.timerSec);
      if (!TIMER_CHOICES.includes(t)) throw new GameError('Invalid timer.');
      s.timerSec = t;
    }
    if (patch.order !== undefined) {
      if (!['fixed', 'shuffle'].includes(patch.order)) throw new GameError('Invalid order.');
      s.order = patch.order;
    }
    this.settings = s;
    this.touch();
  }

  // ---------- game flow ----------

  start(playerId) {
    this.requireHost(playerId);
    if (this.phase !== 'lobby') throw new GameError('The game has already started.');
    if (!this.humanCountries().size) throw new GameError('At least one player needs to pick a country.');
    this.resetGame();
    const ids = EVENTS.map((e) => e.id);
    this.order = (this.settings.order === 'shuffle' ? shuffle(ids, this.rng) : ids).slice(0, this.settings.rounds);
    this.agendas = drawAgendas(this.rng);
    this.world.s.fit = true; // policies pay off according to the situation (shared/world/fit.js)
    this.world.s.seed = Math.floor(this.rng() * 1e9); // territory risk dice
    this.beginRound(0);
  }

  beginRound(i) {
    this.roundIndex = i;
    this.phase = 'decide';
    this.decisions = {};
    this.world.s.roundsLeft = this.order.length - i - 1;
    this.world.startRound(this.event);
    this.deadline = this.settings.timerSec ? this.now() + this.settings.timerSec * 1000 : null;
    this.scheduleTimer();
    this.touch();
  }

  scheduleTimer() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.phase !== 'decide' || !this.deadline) return;
    const round = this.roundIndex;
    this.timer = setTimeout(() => {
      if (this.phase === 'decide' && this.roundIndex === round) {
        this.resolve();
        this.onChange();
      }
    }, Math.max(0, this.deadline - this.now()));
    this.timer.unref?.();
  }

  submit(playerId, actions) {
    if (this.phase !== 'decide') throw new GameError('Policy-making is closed for this round.');
    const p = this.players.get(playerId);
    if (!p?.country) throw new GameError('Pick a country to make policy.');
    let list;
    try {
      list = normalizeActions(p.country, actions);
    } catch (err) {
      throw new GameError(err.message);
    }
    // Enforcement policies send the player into an operation; its result sets their strength.
    // One operation per kind: an audit plus a disclosure law share a single ownership trace.
    const ops = [];
    list.forEach((a, i) => {
      const kind = opKind(a.type);
      if (!kind) return;
      const same = ops.find((x) => x.kind === kind);
      if (same) return void same.also.push(i);
      let chain = a.chain;
      if (a.type === 'dueDiligence') chain = this.world.leastMapped(p.country);
      if (!chain || chain === 'all') chain = CHAIN_IDS[Math.floor(this.rng() * CHAIN_IDS.length)];
      ops.push({ i, also: [], kind, chain, score: null });
    });
    this.decisions[p.country] = { actions: list, lockedBy: p.name, ops };
    this.touch();
    this.maybeAutoResolve();
  }

  reportOp(playerId, index, score) {
    if (this.phase !== 'decide') throw new GameError('The round has already resolved.');
    const p = this.players.get(playerId);
    const d = p?.country && this.decisions[p.country];
    const op = d?.ops.find((x) => x.i === Number(index));
    if (!op) throw new GameError('No operation to report.');
    const v = Number(score);
    op.score = Number.isFinite(v) ? Math.round(Math.max(0, Math.min(1, v)) * 100) / 100 : 0;
    this.touch();
    this.maybeAutoResolve();
  }

  /** A country is ready when its policies are locked and every operation is done. */
  isReady(c) {
    const d = this.decisions[c];
    return Boolean(d) && d.ops.every((x) => x.score != null);
  }

  /**
   * What-if for one player's draft: the same round resolved with and without these
   * policies (other countries hold course), so the difference is the policies' own effect.
   */
  preview(playerId, rawActions) {
    // Forecasts are hidden in play: players read the situation, and the reveal explains the result.
    if (this.world.s.fit) throw new GameError('Forecasts are hidden. Read the situation and make the call.');
    if (this.phase !== 'decide') throw new GameError('Previews are only available while deciding.');
    const p = this.players.get(playerId);
    if (!p?.country) throw new GameError('Pick a country first.');
    const c = p.country;
    const list = [];
    for (const raw of Array.isArray(rawActions) ? rawActions.slice(0, ACTIONS_PER_ROUND) : []) {
      try {
        list.push({ ...normalizeAction(c, raw), op: DEFAULT_OP });
      } catch {
        /* ignore incomplete drafts */
      }
    }
    const run = (own) => {
      const w = this.world.clone();
      const r = w.resolveRound({ [c]: own }, this.event);
      w.startRound(null);
      const next = w.resolveRound({}, null);
      return { now: r.after[c], later: next.after[c], headlines: r.headlines, trust: w.s.trust[c] };
    };
    const base = run([]);
    const withIt = run(list);
    const r1 = (v) => Math.round(v * 10) / 10;
    const deltas = Object.fromEntries([...METRICS, 'score'].map((m) => [m, r1(withIt.now[m] - base.now[m])]));
    const later = Object.fromEntries([...METRICS, 'score'].map((m) => [m, r1(withIt.later[m] - base.later[m])]));
    const trust = Object.fromEntries(COUNTRY_IDS.filter((d) => d !== c).map((d) => [d, r1(withIt.trust[d] - base.trust[d])]).filter(([, v]) => v));
    return { deltas, later, trust, notes: withIt.headlines.filter((x) => x.country === c && x.note).map((x) => x.note) };
  }

  unsubmit(playerId) {
    const p = this.players.get(playerId);
    if (this.phase !== 'decide' || !p?.country) return;
    delete this.decisions[p.country];
  }

  maybeAutoResolve() {
    if (this.phase !== 'decide') return;
    const humans = this.humanCountries();
    if (humans.size > 0 && [...humans].every((c) => this.isReady(c))) this.resolve();
  }

  forceResolve(playerId) {
    this.requireHost(playerId);
    if (this.phase !== 'decide') throw new GameError('Nothing to resolve.');
    this.resolve();
  }

  resolve() {
    clearTimeout(this.timer);
    this.timer = null;
    const event = this.event;
    const humans = this.humanCountries();
    const actions = {};
    const control = {};
    const profileMoves = [];
    const deliberations = [];
    const opResults = {};
    const pool = candidatePool(this.world, event);
    for (const c of COUNTRY_IDS) {
      if (this.decisions[c]) {
        const d = this.decisions[c];
        // An operation the player never finished counts as a weak one.
        actions[c] = d.actions.map((a, i) => {
          const op = d.ops.find((x) => x.i === i || x.also?.includes(i));
          return op ? { ...a, op: op.score ?? MISSED_OP } : a;
        });
        opResults[c] = d.ops.map((x) => ({ kind: x.kind, chain: x.chain, score: x.score ?? MISSED_OP, missed: x.score == null }));
        control[c] = 'human';
      } else if (humans.has(c)) {
        actions[c] = []; // a team that didn't lock in in time does nothing
        control[c] = 'idle';
      } else {
        const { actions: list, profileMove, deliberation } = chooseAI(this.world, c, event, this.rng, { pool });
        actions[c] = list.map((a) => (opKind(a.type) ? { ...a, op: aiOpScore(this.rng) } : a));
        control[c] = 'ai';
        if (profileMove) profileMoves.push(profileMove);
        if (deliberation) deliberations.push({ country: c, ...deliberation });
      }
    }
    // Every seat is judged the same way: its move against the other moves in its hand.
    const why = this.explain(actions, event, COUNTRY_IDS);
    const report = this.world.resolveRound(actions, event);
    const judgment = {};
    for (const [c, x] of Object.entries(why)) {
      x.mine = [...(report.fit?.[c] ?? []).filter((f) => f.type !== 'card').map((f) => ({ why: f.why, good: f.good })), ...(report.territory?.[c] ?? [])];
      x.actual = Math.round((report.after[c].score - report.before[c].score) * 10) / 10;
      x.judgment = judgmentPoints(x.actual, x.cards.map((k) => k.score));
      judgment[c] = x.judgment;
    }
    this.world.s.history[this.world.s.history.length - 1].judgment = judgment;
    report.why = why;
    report.control = control;
    report.profileMoves = profileMoves;
    report.deliberations = deliberations;
    report.opResults = opResults;
    report.actions = actions;
    this.report = report;
    this.reports.push({ round: report.round, event: event.id, headlines: report.headlines, profileMoves, control, actions: stripOps(actions) });
    this.phase = 'resolve';
    this.touch();
  }

  /**
   * After the reveal: what each response card would have scored for each country,
   * against what everyone else actually played. Run before the real round resolves.
   */
  explain(actions, event, humans) {
    const out = {};
    if (!event?.dilemma) return out;
    const t = getTerritory(event.territory);
    for (const c of humans) {
      const played = actions[c] ?? [];
      const rival = mainRival(this.world, c);
      const opFor = (type) => played.find((a) => a.type === type)?.op ?? DEFAULT_OP;
      const base = this.world.metrics(c).score;
      const options = event.dilemma.options.map((o) => ({ label: o.label, tag: o.tag, raw: o.actions }));
      const card = t ? territoryCard(t, c, this.world.s.territories) : null;
      for (const m of card?.modes ?? []) {
        if (m.open) options.push({ label: `${m.mode === 'seize' ? 'Seize' : 'Deal for'} ${t.name}`, tag: 'Territory', raw: [{ type: 'territory', territory: t.id, mode: m.mode }], territory: true });
      }
      const cards = options.map((o) => {
        const own = [];
        for (const raw of o.raw) {
          try {
            const a = normalizeAction(c, raw.target === '$rival' ? { ...raw, target: rival } : raw);
            own.push(opKind(a.type) ? { ...a, op: opFor(a.type) } : a);
          } catch {
            /* not open to this country */
          }
        }
        const sim = this.world.clone();
        const r = sim.resolveRound({ ...actions, [c]: own }, event);
        const reasons = (r.fit?.[c] ?? []).filter((f) => f.type !== 'card').map((f) => ({ why: f.why, good: f.good }));
        // Territory cards explain the grab and its first round; other cards skip upkeep that happens either way.
        if (o.territory) reasons.push(...(r.territory?.[c] ?? []).filter((x) => x.why.includes(t.name)));
        if (!reasons.length) reasons.push({ why: 'Nothing about the situation helped or hurt this response.', good: true });
        return { label: o.label, tag: o.tag, territory: Boolean(o.territory), score: Math.round((r.after[c].score - base) * 10) / 10, reasons };
      });
      const ti = played[0]?.type === 'territory' ? options.findIndex((o) => o.territory && o.raw[0].mode === played[0].mode && played[0].territory === t?.id) : -1;
      out[c] = { played: ti >= 0 ? ti : cardIndex(event, played), cards };
    }
    return out;
  }

  next(playerId) {
    this.requireHost(playerId);
    if (this.phase !== 'resolve') throw new GameError('Wait for the round to resolve.');
    if (this.roundIndex + 1 < this.order.length) this.beginRound(this.roundIndex + 1);
    else this.phase = 'final';
    this.touch();
  }

  backToLobby(playerId) {
    this.requireHost(playerId);
    this.phase = 'lobby';
    this.resetGame();
    this.touch();
  }

  // ---------- persistence (lets a P2P host survive a page refresh) ----------

  toJSON() {
    return {
      v: 2,
      code: this.code,
      players: [...this.players.values()],
      hostId: this.hostId,
      creatorId: this.creatorId,
      settings: this.settings,
      phase: this.phase,
      order: this.order,
      roundIndex: this.roundIndex,
      world: this.world.toJSON(),
      decisions: this.decisions,
      deadline: this.deadline,
      report: this.report,
      reports: this.reports,
      agendas: this.agendas,
      lastActivity: this.lastActivity,
    };
  }

  static fromJSON(data, hooks = {}) {
    if (data?.v !== 2) throw new Error('Unsupported saved room');
    const room = new Room(data.code, hooks);
    room.players = new Map(data.players.map((p) => [p.id, { ...p, connected: false }]));
    Object.assign(room, {
      hostId: data.hostId,
      creatorId: data.creatorId ?? data.hostId,
      settings: data.settings,
      phase: data.phase,
      order: data.order,
      roundIndex: data.roundIndex,
      world: new World(data.world),
      decisions: data.decisions,
      deadline: data.deadline,
      report: data.report,
      reports: data.reports,
      agendas: data.agendas ?? null,
      lastActivity: data.lastActivity,
    });
    for (const d of Object.values(room.decisions ?? {})) d.ops ??= [];
    room.scheduleTimer();
    return room;
  }

  // ---------- views ----------

  /** Final ranking: the Leadership rating (short term, long term, efficiency, agenda). */
  leadership() {
    const agendas = evaluateAgendas(this.world, this.agendas);
    const met = Object.fromEntries(Object.entries(agendas).map(([c, a]) => [c, Boolean(a?.met)]));
    const players = (c) => [...this.players.values()].filter((p) => p.country === c).map((p) => p.name);
    return {
      ratings: leadershipRatings(this.world.s, met).map((r) => ({ ...r, players: players(r.country), human: players(r.country).length > 0 })),
      agendas,
      outcome: worldOutcome(this.world.s),
      strategies: strategyProfiles(this.reports.map((r) => ({ actions: r.actions ?? {} }))),
      weights: WEIGHTS, outcomeShare: OUTCOME_SHARE,
      agendaBonus: AGENDA_BONUS,
    };
  }

  /** This round's strategic standoff for a country, simulated once and cached. */
  matrixFor(c) {
    const key = `${this.roundIndex}:${c}`;
    this.matrices[key] ??= payoffMatrix(this.world, c, this.event);
    return this.matrices[key];
  }

  /** Live pressure gauges for leaders whose profile is wired into the game. */
  pressures() {
    const out = {};
    for (const c of COUNTRIES) {
      const leader = getLeader(c.leaderId);
      const resp = leader && isPlayable(leader) ? PROFILE_RESPONSES[leader.id] : null;
      if (!resp?.meters) continue;
      const vals = resp.meters(this.world);
      out[c.id] = leader.meters.map((m) => ({ id: m.id, label: m.label, value: Math.round(vals[m.id] ?? m.start), hot: m.hotAbove != null && (vals[m.id] ?? 0) > m.hotAbove }));
    }
    return out;
  }

  standings() {
    const start = this.world.s.history[0].metrics;
    const now = this.world.allMetrics();
    const humans = new Set([...this.players.values()].filter((p) => p.country).map((p) => p.country));
    return COUNTRY_IDS.map((c) => ({
      country: c,
      score: now[c].score,
      change: Math.round((now[c].score - start[c].score) * 10) / 10,
      human: humans.has(c),
      players: [...this.players.values()].filter((p) => p.country === c).map((p) => p.name),
    })).sort((a, b) => b.change - a.change);
  }

  snapshotFor(playerId) {
    const me = this.players.get(playerId);
    const myCountry = me?.country ?? null;
    const humans = this.humanCountries();
    const started = this.phase !== 'lobby';
    const snap = {
      code: this.code,
      phase: this.phase,
      serverNow: this.now(),
      you: me ? { id: me.id, name: me.name, isHost: me.id === this.hostId, country: myCountry } : null,
      hostId: this.hostId,
      settings: this.settings,
      timerChoices: TIMER_CHOICES,
      maxRounds: EVENTS.length,
      actionsPerRound: ACTIONS_PER_ROUND,
      static: STATIC,
      countries: COUNTRIES.map((c) => {
        const leader = getLeader(c.leaderId);
        return {
          ...c,
          leader: leader ? { name: leader.name, role: leader.role, ready: isPlayable(leader) } : null,
          players: [...this.players.values()].filter((p) => p.country === c.id).map((p) => ({ name: p.name, connected: p.connected })),
          control: humans.has(c.id) ? 'human' : 'ai',
          locked: this.phase === 'decide' ? this.isReady(c.id) : undefined,
        };
      }),
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, connected: p.connected, country: p.country, isHost: p.id === this.hostId })),
      round: this.roundIndex,
      totalRounds: this.order.length || this.settings.rounds,
      deadline: this.phase === 'decide' ? this.deadline : null,
      world: this.world.publicState(),
      // Spectators see everything; a country's players see only what that country knows.
      view: started || myCountry ? (myCountry ? this.world.view(myCountry) : this.world.view('US', true)) : null,
      spectatorViews: started && !myCountry ? Object.fromEntries(COUNTRY_IDS.map((c) => [c, this.world.view(c, true)])) : null,
    };
    if (this.event) {
      const e = this.event;
      snap.event = { id: e.id, title: e.title, category: e.category, icon: e.icon, art: e.art, focus: e.focus, place: e.place, text: e.text, bullets: e.bullets, dilemma: e.dilemma };
      const t = getTerritory(e.territory);
      if (t) snap.event.territory = territoryCard(t, myCountry ?? 'US', this.world.s.territories);
    }
    if (this.phase === 'decide' && myCountry) {
      const d = this.decisions[myCountry];
      snap.myDecision = d ? { actions: d.actions, lockedBy: d.lockedBy, ops: d.ops } : null;
    }
    if (this.phase === 'decide' && myCountry) {
      snap.matrix = this.matrixFor(myCountry);
      // The clues every leader (human or virtual) reads before choosing.
      const sit = situation(this.world, myCountry, this.event);
      snap.situation = { ...sit, rival: mainRival(this.world, myCountry) };
    }
    if (started) {
      snap.pressures = this.pressures();
      const a = myCountry && this.agendas ? getAgenda(myCountry, this.agendas[myCountry]) : null;
      snap.myAgenda = a ? { id: a.id, text: a.text, met: Boolean(a.check(this.world, myCountry)) } : null;
    }
    if (this.phase === 'resolve' || this.phase === 'final') {
      const r = this.report;
      snap.report = {
        round: r.round, event: r.event, headlines: r.headlines, adjustments: r.adjustments,
        before: r.before, after: r.after, control: r.control, profileMoves: r.profileMoves,
        deliberations: r.deliberations ?? [], opResults: r.opResults ?? {},
        why: myCountry ? r.why?.[myCountry] ?? null : null,
        statusBefore: myCountry ? r.beforeStatus[myCountry] : r.beforeStatus.US,
      };
      snap.reports = this.reports.map((x) => ({ round: x.round, event: x.event, headlines: x.headlines }));
    }
    if (this.phase === 'final') snap.final = { standings: this.standings(), ...this.leadership() };
    return snap;
  }
}

const stripOps = (actions) => Object.fromEntries(Object.entries(actions).map(([c, list]) => [c, list.map(({ op, ...a }) => a)]));

/** Static reference data sent once per snapshot (small). */
const STATIC = {
  chains: CHAINS,
  regions: REGIONS,
  actions: ACTIONS,
  tierLabels: TIER_LABEL,
  riskHigh: RISK_HIGH,
  events: EVENTS.map((e) => ({ id: e.id, title: e.title, icon: e.icon, art: e.art, category: e.category, place: e.place })),
  territories: TERRITORIES.map((t) => ({ id: t.id, name: t.name, place: t.place, kind: t.kind, chain: t.chain, loc: t.loc })),
};
