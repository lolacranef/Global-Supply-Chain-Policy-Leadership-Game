// Room / game state machine. Transport-agnostic and browser-safe: it runs inside
// the Node server (server/index.js) and, in peer-to-peer mode, inside the host's
// browser. shared/hub.js wires it to connections.
//
// Phases: lobby -> forecast -> reveal -> forecast -> ... -> final -> (lobby)

import {
  LETTERS, CONFIDENCES, adjustedOdds, applyEffects, drawOutcome, initialMeters,
  scoreForecast, scoreVector, grade, isPlayable,
} from './engine.js';
import { LEADERS, getLeader } from './leaders/index.js';

export const MAX_PLAYERS = 40;
export const TIMER_CHOICES = [0, 45, 60, 90, 120, 180]; // 0 = no timer, host reveals
const NAME_MAX = 24;
const BOT_CONFIDENCE = 40; // best fixed confidence per the Monte Carlo study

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
    const bytes = randomBytes(4);
    const code = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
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

const argmax = (xs) => xs.reduce((best, x, i) => (x > xs[best] ? i : best), 0);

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
    this.players = new Map(); // id -> player
    this.hostId = null;
    const defaultLeader = LEADERS.find(isPlayable);
    this.settings = {
      leaderId: defaultLeader.id,
      rounds: defaultLeader.scenarios.length,
      timerSec: 90,
      order: 'fixed', // fixed | shuffle
      showOdds: false, // training mode: show profile odds while forecasting
    };
    this.phase = 'lobby';
    this.timer = null;
    this.lastActivity = this.now();
    this.resetGame();
  }

  get leader() {
    return getLeader(this.settings.leaderId);
  }

  resetGame() {
    clearTimeout(this.timer);
    this.timer = null;
    this.order = [];
    this.roundIndex = -1;
    this.meters = initialMeters(this.leader);
    this.current = null; // { scenarioIdx, odds, metersBefore, submissions: Map, deadline }
    this.lastReveal = null;
    this.history = [];
    this.bot = { score: 0 };
    for (const p of this.players.values()) p.score = 0;
  }

  touch() {
    this.lastActivity = this.now();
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
    const player = {
      id: randomUUID(),
      token: randomUUID(),
      name,
      connected: true,
      score: 0,
      joinedRound: Math.max(0, this.roundIndex),
    };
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
    this.current?.submissions.delete(playerId);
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

  // ---------- settings ----------

  updateSettings(playerId, patch = {}) {
    this.requireHost(playerId);
    if (this.phase !== 'lobby') throw new GameError('Settings can only change in the lobby.');
    const s = { ...this.settings };
    if (patch.leaderId !== undefined) {
      const leader = getLeader(patch.leaderId);
      if (!leader) throw new GameError('Unknown leader.');
      if (!isPlayable(leader)) throw new GameError(`${leader.name}'s profile is still a shell.`);
      if (leader.id !== s.leaderId) s.rounds = leader.scenarios.length;
      s.leaderId = leader.id;
    }
    const max = getLeader(s.leaderId).scenarios.length;
    if (patch.rounds !== undefined) {
      const r = Math.round(Number(patch.rounds));
      if (!(r >= 1 && r <= max)) throw new GameError(`Rounds must be between 1 and ${max}.`);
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
    if (patch.showOdds !== undefined) s.showOdds = Boolean(patch.showOdds);
    this.settings = s;
    this.meters = initialMeters(this.leader);
    this.touch();
  }

  // ---------- game flow ----------

  start(playerId) {
    this.requireHost(playerId);
    if (this.phase !== 'lobby') throw new GameError('The game has already started.');
    this.resetGame();
    const idx = this.leader.scenarios.map((_, i) => i);
    const ordered = this.settings.order === 'shuffle' ? shuffle(idx, this.rng) : idx;
    this.order = ordered.slice(0, this.settings.rounds);
    for (const p of this.players.values()) p.joinedRound = 0;
    this.beginRound(0);
  }

  beginRound(i) {
    const scenarioIdx = this.order[i];
    const scenario = this.leader.scenarios[scenarioIdx];
    this.roundIndex = i;
    this.phase = 'forecast';
    const timerSec = this.settings.timerSec;
    this.current = {
      scenarioIdx,
      odds: adjustedOdds(scenario, this.meters),
      metersBefore: { ...this.meters },
      submissions: new Map(),
      deadline: timerSec ? this.now() + timerSec * 1000 : null,
    };
    this.scheduleTimer();
    this.touch();
  }

  scheduleTimer() {
    clearTimeout(this.timer);
    this.timer = null;
    const deadline = this.current?.deadline;
    if (this.phase !== 'forecast' || !deadline) return;
    const round = this.roundIndex;
    this.timer = setTimeout(() => {
      if (this.phase === 'forecast' && this.roundIndex === round) {
        this.resolve();
        this.onChange();
      }
    }, Math.max(0, deadline - this.now()));
    this.timer.unref?.();
  }

  submit(playerId, choice, confidence) {
    if (this.phase !== 'forecast') throw new GameError('Forecasting is closed.');
    if (!this.players.has(playerId)) throw new GameError('You are not in this room.');
    if (!Number.isInteger(choice) || choice < 0 || choice >= LETTERS.length) throw new GameError('Pick a move.');
    if (!CONFIDENCES.includes(confidence)) throw new GameError('Pick a confidence level.');
    this.current.submissions.set(playerId, { choice, confidence, at: this.now() });
    this.touch();
    this.maybeAutoResolve();
  }

  /** Withdraw a forecast to change it (allowed until the reveal). */
  unsubmit(playerId) {
    if (this.phase !== 'forecast') return;
    this.current.submissions.delete(playerId);
  }

  maybeAutoResolve() {
    if (this.phase !== 'forecast') return;
    const active = [...this.players.values()].filter((p) => p.connected);
    if (active.length > 0 && active.every((p) => this.current.submissions.has(p.id))) this.resolve();
  }

  forceReveal(playerId) {
    this.requireHost(playerId);
    if (this.phase !== 'forecast') throw new GameError('Nothing to reveal.');
    this.resolve();
  }

  resolve() {
    clearTimeout(this.timer);
    this.timer = null;
    const { scenarioIdx, odds, metersBefore, submissions } = this.current;
    const scenario = this.leader.scenarios[scenarioIdx];
    const outcome = drawOutcome(odds, this.rng);
    const effects = scenario.options[outcome].effects || {};
    const metersAfter = applyEffects(metersBefore, effects);

    const results = [];
    for (const p of this.players.values()) {
      const sub = submissions.get(p.id);
      const points = sub ? scoreForecast(sub.choice, sub.confidence, outcome) : 0;
      p.score += points;
      results.push({ id: p.id, name: p.name, choice: sub?.choice ?? null, confidence: sub?.confidence ?? null, points });
    }
    results.sort((a, b) => b.points - a.points);

    // Crowd forecast: the average of every submitted probability vector.
    const subs = [...submissions.values()];
    let crowd = null;
    let crowdPoints = null;
    if (subs.length) {
      crowd = LETTERS.map((_, i) =>
        subs.reduce((s, x) => s + (i === x.choice ? x.confidence / 100 : (1 - x.confidence / 100) / 3), 0) / subs.length,
      );
      crowdPoints = scoreVector(crowd, outcome);
    }

    // Profile baseline bot: always picks the profile's most likely move at 40%.
    const botChoice = argmax(odds);
    const botPoints = scoreForecast(botChoice, BOT_CONFIDENCE, outcome);
    this.bot.score += botPoints;

    this.meters = metersAfter;
    this.lastReveal = {
      outcome, odds, crowd, crowdPoints, results, metersBefore, metersAfter, effects,
      bot: { choice: botChoice, confidence: BOT_CONFIDENCE, points: botPoints },
    };
    this.history.push({
      round: this.roundIndex,
      scenarioIdx,
      title: scenario.title,
      category: scenario.category,
      outcome,
      pattern: scenario.options[outcome].pattern,
      odds,
      crowdPoints,
      botPoints,
      submitted: subs.length,
      results: Object.fromEntries(results.map((r) => [r.id, { choice: r.choice, confidence: r.confidence, points: r.points }])),
    });
    this.phase = 'reveal';
    this.touch();
  }

  next(playerId) {
    this.requireHost(playerId);
    if (this.phase !== 'reveal') throw new GameError('Wait for the reveal.');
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
      v: 1,
      code: this.code,
      players: [...this.players.values()],
      hostId: this.hostId,
      settings: this.settings,
      phase: this.phase,
      order: this.order,
      roundIndex: this.roundIndex,
      meters: this.meters,
      current: this.current && { ...this.current, submissions: [...this.current.submissions] },
      lastReveal: this.lastReveal,
      history: this.history,
      bot: this.bot,
      lastActivity: this.lastActivity,
    };
  }

  static fromJSON(data, hooks = {}) {
    if (data?.v !== 1) throw new Error('Unsupported saved room');
    const room = new Room(data.code, hooks);
    room.players = new Map(data.players.map((p) => [p.id, { ...p, connected: false }]));
    room.hostId = data.hostId;
    if (getLeader(data.settings.leaderId)) room.settings = data.settings;
    Object.assign(room, {
      phase: data.phase,
      order: data.order,
      roundIndex: data.roundIndex,
      meters: data.meters,
      current: data.current && { ...data.current, submissions: new Map(data.current.submissions) },
      lastReveal: data.lastReveal,
      history: data.history,
      bot: data.bot,
      lastActivity: data.lastActivity,
    });
    room.scheduleTimer();
    return room;
  }

  // ---------- views ----------

  standings() {
    const rounds = Math.max(1, this.history.length);
    const rows = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      connected: p.connected,
      grade: grade(p.score, rounds),
    }));
    rows.sort((a, b) => b.score - a.score);
    return rows;
  }

  snapshotFor(playerId) {
    const leader = this.leader;
    const me = this.players.get(playerId);
    const snap = {
      code: this.code,
      phase: this.phase,
      serverNow: this.now(),
      you: me ? { id: me.id, name: me.name, isHost: me.id === this.hostId } : null,
      hostId: this.hostId,
      settings: this.settings,
      timerChoices: TIMER_CHOICES,
      confidences: CONFIDENCES,
      leaders: LEADERS.map((l) => ({
        id: l.id, name: l.name, role: l.role, country: l.country, status: l.status,
        playable: isPlayable(l), scenarioCount: l.scenarios.length, summary: l.summary,
      })),
      leader: {
        id: leader.id, name: leader.name, role: leader.role, country: leader.country,
        summary: leader.summary, source: leader.source, asOf: leader.asOf, meters: leader.meters,
      },
      meters: this.meters,
      round: this.roundIndex,
      totalRounds: this.order.length || this.settings.rounds,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        connected: p.connected,
        score: p.score,
        isHost: p.id === this.hostId,
        submitted: this.phase === 'forecast' ? this.current.submissions.has(p.id) : undefined,
      })),
      bot: { score: this.bot.score },
      history: this.history.map((h) => ({
        title: h.title, category: h.category, outcome: h.outcome, pattern: h.pattern,
        crowdPoints: h.crowdPoints, botPoints: h.botPoints, submitted: h.submitted,
        you: me ? h.results[me.id] ?? null : null,
      })),
    };

    if (this.phase === 'forecast' || this.phase === 'reveal') {
      const scenario = leader.scenarios[this.current.scenarioIdx];
      const revealed = this.phase === 'reveal';
      snap.scenario = {
        title: scenario.title,
        category: scenario.category,
        setup: scenario.setup,
        indicators: scenario.indicators,
        options: scenario.options.map((o) => ({
          text: o.text,
          ...(revealed ? { pattern: o.pattern, effects: o.effects } : {}),
        })),
        ...(revealed ? { rationale: scenario.rationale } : {}),
      };
      if (this.phase === 'forecast') {
        snap.deadline = this.current.deadline;
        if (this.settings.showOdds) snap.odds = this.current.odds;
        const mine = me && this.current.submissions.get(me.id);
        snap.yourSubmission = mine ? { choice: mine.choice, confidence: mine.confidence } : null;
      } else {
        snap.reveal = this.lastReveal;
      }
    }

    if (this.phase === 'final') {
      const rounds = this.history.length;
      snap.final = {
        standings: this.standings(),
        bot: { score: this.bot.score, grade: grade(this.bot.score, rounds) },
        path: this.history.map((h) => LETTERS[h.outcome]).join(''),
        startMeters: initialMeters(leader),
        endMeters: this.meters,
        maxScore: rounds * 100,
        rounds,
      };
    }
    return snap;
  }
}
