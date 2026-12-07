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
import { chooseAI } from './world/ai.js';
import { normalizeActions, ACTIONS, ACTIONS_PER_ROUND } from './world/actions.js';
import { COUNTRIES, COUNTRY_IDS, CHAINS, REGIONS, TIER_LABEL, RISK_HIGH } from './world/data.js';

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
    this.decisions = {}; // country -> { actions, lockedBy }
    this.deadline = null;
    this.report = null;
    this.reports = [];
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
    if (!this.hostId || !this.players.get(this.hostId)?.connected) this.hostId = player.id;
    this.touch();
    return player;
  }

  resume(token) {
    const player = [...this.players.values()].find((p) => p.token === token);
    if (!player) return null;
    player.connected = true;
    if (!this.players.get(this.hostId)?.connected) this.hostId = player.id;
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
    this.beginRound(0);
  }

  beginRound(i) {
    this.roundIndex = i;
    this.phase = 'decide';
    this.decisions = {};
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
    this.decisions[p.country] = { actions: list, lockedBy: p.name };
    this.touch();
    this.maybeAutoResolve();
  }

  unsubmit(playerId) {
    const p = this.players.get(playerId);
    if (this.phase !== 'decide' || !p?.country) return;
    delete this.decisions[p.country];
  }

  maybeAutoResolve() {
    if (this.phase !== 'decide') return;
    const humans = this.humanCountries();
    if (humans.size > 0 && [...humans].every((c) => this.decisions[c])) this.resolve();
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
    for (const c of COUNTRY_IDS) {
      if (this.decisions[c]) {
        actions[c] = this.decisions[c].actions;
        control[c] = 'human';
      } else if (humans.has(c)) {
        actions[c] = []; // a team that didn't lock in in time does nothing
        control[c] = 'idle';
      } else {
        const { actions: list, profileMove } = chooseAI(this.world, c, event, this.rng);
        actions[c] = list;
        control[c] = 'ai';
        if (profileMove) profileMoves.push(profileMove);
      }
    }
    const report = this.world.resolveRound(actions, event);
    report.control = control;
    report.profileMoves = profileMoves;
    report.actions = actions;
    this.report = report;
    this.reports.push({ round: report.round, event: event.id, headlines: report.headlines, profileMoves, control });
    this.phase = 'resolve';
    this.touch();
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
      settings: this.settings,
      phase: this.phase,
      order: this.order,
      roundIndex: this.roundIndex,
      world: this.world.toJSON(),
      decisions: this.decisions,
      deadline: this.deadline,
      report: this.report,
      reports: this.reports,
      lastActivity: this.lastActivity,
    };
  }

  static fromJSON(data, hooks = {}) {
    if (data?.v !== 2) throw new Error('Unsupported saved room');
    const room = new Room(data.code, hooks);
    room.players = new Map(data.players.map((p) => [p.id, { ...p, connected: false }]));
    Object.assign(room, {
      hostId: data.hostId,
      settings: data.settings,
      phase: data.phase,
      order: data.order,
      roundIndex: data.roundIndex,
      world: new World(data.world),
      decisions: data.decisions,
      deadline: data.deadline,
      report: data.report,
      reports: data.reports,
      lastActivity: data.lastActivity,
    });
    room.scheduleTimer();
    return room;
  }

  // ---------- views ----------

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
          locked: this.phase === 'decide' ? Boolean(this.decisions[c.id]) : undefined,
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
      snap.event = { id: e.id, title: e.title, category: e.category, icon: e.icon, art: e.art, text: e.text, bullets: e.bullets };
    }
    if (this.phase === 'decide' && myCountry) {
      const d = this.decisions[myCountry];
      snap.myDecision = d ? { actions: d.actions, lockedBy: d.lockedBy } : null;
    }
    if (this.phase === 'resolve' || this.phase === 'final') {
      const r = this.report;
      snap.report = {
        round: r.round, event: r.event, headlines: r.headlines, adjustments: r.adjustments,
        before: r.before, after: r.after, control: r.control, profileMoves: r.profileMoves,
        statusBefore: myCountry ? r.beforeStatus[myCountry] : r.beforeStatus.US,
      };
      snap.reports = this.reports.map((x) => ({ round: x.round, event: x.event, headlines: x.headlines }));
    }
    if (this.phase === 'final') snap.final = { standings: this.standings() };
    return snap;
  }
}

/** Static reference data sent once per snapshot (small). */
const STATIC = {
  chains: CHAINS,
  regions: REGIONS,
  actions: ACTIONS,
  tierLabels: TIER_LABEL,
  riskHigh: RISK_HIGH,
  events: EVENTS.map((e) => ({ id: e.id, title: e.title, icon: e.icon, category: e.category })),
};
