import { LETTERS, scoreForecast, isHot } from './shared/engine.js';
import { detectMode, ServerTransport, HostTransport, GuestTransport } from './net.js';

// ---------- tiny DOM helper ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const $app = document.getElementById('app');
const $topRight = document.getElementById('topbar-right');
const $toast = document.getElementById('toast');

const pct = (x) => `${Math.round(x * 100)}%`;
const surname = () => state.leader.name.split(' ').slice(-1)[0];
const pts = (x) => (x == null ? '—' : x.toFixed(1));

// ---------- session ----------
const SESSION_KEY = 'lfd-session';
const NAME_KEY = 'lfd-name';
const session = {
  get: () => JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'),
  set: (v) => localStorage.setItem(SESSION_KEY, JSON.stringify(v)),
  clear: () => localStorage.removeItem(SESSION_KEY),
};

// ---------- connection ----------
// mode: 'server' (Node server, WebSocket) or 'p2p' (static hosting: the host's browser runs the room).
let mode = null;
let net = null;
let connected = false;
let connText = '';
let state = null;
let clockOffset = 0;
let draft = { key: null, choice: null, confidence: null };

const isP2PHost = () => net instanceof HostTransport;

function callbacks() {
  return {
    onMessage,
    onStatus: (ok, text = '') => {
      connected = ok;
      connText = text;
      renderTopbar();
    },
    onFatal: (text) => {
      net = null;
      connected = false;
      session.clear();
      state = null;
      setRoomInUrl(null);
      render();
      toast(text, true);
    },
  };
}

function send(msg) {
  if (net) net.send(msg);
  else toast('Not connected yet', true);
}

function setRoomInUrl(code) {
  const params = new URLSearchParams(location.search);
  if (code) params.set('room', code);
  else params.delete('room');
  const q = params.toString();
  history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}`);
}

function inviteUrl() {
  const params = new URLSearchParams(location.search);
  params.set('room', state.code);
  return `${location.origin}${location.pathname}?${params}`;
}

function createRoom(name) {
  if (mode === 'server') return send({ type: 'create', name });
  net?.close();
  net = new HostTransport(callbacks());
  connText = 'Opening your room…';
  renderTopbar();
  net.create(name).catch(() => {
    net = null;
    toast('Could not open a room. Check your internet connection and try again.', true);
  });
}

function joinRoom(name, code) {
  if (mode === 'server') return send({ type: 'join', name, code });
  net?.close();
  net = new GuestTransport({ code, hello: { type: 'join', name, code }, ...callbacks() });
}

function leaveRoom() {
  if (mode === 'server') return send({ type: 'leave' });
  if (isP2PHost() && state?.players.length > 1 && !confirm('Close the room for everyone?')) return;
  if (!isP2PHost()) net?.send({ type: 'leave' });
  net?.close();
  net = null;
  session.clear();
  state = null;
  setRoomInUrl(null);
  render();
}

async function boot() {
  mode = await detectMode();
  const s = session.get();
  if (mode === 'server') {
    net = new ServerTransport(callbacks());
    net.onOpen = () => {
      const cur = session.get();
      if (cur?.mode === 'server') net.send({ type: 'resume', code: cur.code, token: cur.token });
    };
  } else if (s?.mode === 'p2p' && s.role === 'host' && HostTransport.savedRoom()) {
    net = new HostTransport(callbacks());
    net.restore(s.token).catch(() => callbacks().onFatal('Could not re-open your room.'));
  } else if (s?.mode === 'p2p' && s.role === 'guest') {
    net = new GuestTransport({ code: s.code, hello: { type: 'resume', code: s.code, token: s.token }, ...callbacks() });
  } else {
    session.clear();
  }
  render();
}

// Hosts: warn before closing the tab mid-game, since the room lives in this tab.
window.addEventListener('beforeunload', (e) => {
  if (isP2PHost() && net.inGame) {
    e.preventDefault();
    e.returnValue = '';
  }
});

function onMessage(msg) {
  switch (msg.type) {
    case 'joined':
      session.set({ mode, role: mode === 'server' ? 'player' : isP2PHost() ? 'host' : 'guest', code: msg.code, token: msg.token });
      setRoomInUrl(msg.code);
      break;
    case 'state':
      clockOffset = msg.state.serverNow - Date.now();
      state = msg.state;
      render();
      break;
    case 'resume-failed':
      if (mode === 'p2p') net = null;
      session.clear();
      state = null;
      setRoomInUrl(null);
      render();
      toast('That game is no longer available.', true);
      break;
    case 'left':
      session.clear();
      state = null;
      setRoomInUrl(null);
      render();
      break;
    case 'error':
      toast(msg.message, true);
      break;
  }
}

let toastTimer;
function toast(text, isErr = false) {
  $toast.textContent = text;
  $toast.className = `toast${isErr ? ' err' : ''}`;
  $toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($toast.hidden = true), 3200);
}

// ---------- render ----------
function render() {
  renderTopbar();
  $app.replaceChildren();
  if (!state) return $app.append(renderHome());
  $app.append(h('div', { class: 'banner-warn', id: 'room-conn-banner', hidden: connected, style: 'margin-bottom:1rem' }, connText || 'Reconnecting…'));
  const view = { lobby: renderLobby, forecast: renderRound, reveal: renderRound, final: renderFinal }[state.phase];
  $app.append(view());
}

function renderTopbar() {
  const banner = document.getElementById('conn-banner');
  if (banner) {
    banner.hidden = !connText && (connected || mode !== 'server');
    banner.textContent = connText || 'Connecting to the game server…';
  }
  const roomBanner = document.getElementById('room-conn-banner');
  if (roomBanner) {
    roomBanner.hidden = connected;
    roomBanner.textContent = connText || 'Reconnecting…';
  }
  $topRight.replaceChildren(...[
    state
      ? h('button', {
          class: 'room-chip', title: 'Copy invite link',
          onclick: () => copyInvite(),
        }, state.code)
      : null,
    mode === 'p2p' ? h('span', { class: 'small', title: 'Peer-to-peer: the host’s browser runs the room' }, 'P2P') : null,
    h('span', { class: `conn-dot${connected ? '' : ' off'}`, title: connected ? 'Connected' : connText || 'Not connected' }),
  ].filter(Boolean));
}

function copyInvite() {
  const url = inviteUrl();
  navigator.clipboard?.writeText(url).then(
    () => toast('Invite link copied'),
    () => toast(url),
  );
}

// ---------- home ----------
function renderHome() {
  const params = new URLSearchParams(location.search);
  const presetCode = (params.get('room') || '').toUpperCase();
  const nameInput = h('input', { id: 'name', maxlength: 24, placeholder: 'Your name', autocomplete: 'nickname', value: localStorage.getItem(NAME_KEY) || '' });
  const codeInput = h('input', { class: 'code-input', maxlength: 4, placeholder: 'CODE', value: presetCode, 'aria-label': 'Room code' });

  const getName = () => {
    const name = nameInput.value.trim();
    if (!name) {
      toast('Enter a name first', true);
      nameInput.focus();
      return null;
    }
    localStorage.setItem(NAME_KEY, name);
    return name;
  };
  const create = () => { const name = getName(); if (name) createRoom(name); };
  const join = () => {
    const name = getName();
    const code = codeInput.value.trim().toUpperCase();
    if (!name) return;
    if (code.length !== 4) return toast('Room codes are 4 letters', true);
    joinRoom(name, code);
  };
  nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && (presetCode ? join() : create()));
  codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && join());

  return h('div', { class: 'hero' },
    h('section', { class: 'stack' },
      h('h1', {}, 'Forecast the leader’s first move.'),
      h('p', { class: 'muted' },
        'You and your team play leadership analysts. Each round is a crisis in trade, the economy, technology or the supply chain. ',
        'Everyone forecasts the leader’s first public move within 72 hours, picks a confidence level, and is scored on calibration. ',
        'The leader’s move is then drawn from profile-based odds, and the world-state meters it moves change the odds for every round that follows.'),
      h('ol', { class: 'how' },
        h('li', {}, 'One player creates a room and shares the 4-letter code.'),
        h('li', {}, 'Each round, pick a move (A–D) and a confidence: 40, 55, 70 or 85%.'),
        h('li', {}, 'Points = 100 × (1 − Brier / 2). Overconfident misses hurt.'),
        h('li', {}, 'Beat the profile baseline: an analyst who always picks the most likely move at 40%.'),
      ),
    ),
    h('section', { class: 'panel stack' },
      h('label', { class: 'field' }, 'Name', nameInput),
      presetCode
        ? h('div', { class: 'stack' },
            h('div', { class: 'row' }, codeInput, h('button', { class: 'primary', onclick: join }, `Join room ${presetCode}`)),
            h('div', { class: 'divider' }, 'or'),
            h('button', { onclick: create }, 'Create a new room'))
        : h('div', { class: 'stack' },
            h('button', { class: 'primary', onclick: create, style: 'width:100%' }, 'Create a room'),
            h('div', { class: 'divider' }, 'or join one'),
            h('div', { class: 'row' }, codeInput, h('button', { onclick: join }, 'Join'))),
      h('div', { class: 'banner-warn', id: 'conn-banner', hidden: !connText && (connected || mode !== 'server') }, connText || 'Connecting to the game server…'),
      mode === 'p2p'
        ? h('p', { class: 'small muted' }, 'Peer-to-peer mode: whoever creates the room hosts it from their browser tab, and other players connect to them directly.')
        : null,
    ),
  );
}

// ---------- lobby ----------
function renderLobby() {
  const isHost = state.you?.isHost;
  const s = state.settings;
  const leader = state.leaders.find((l) => l.id === s.leaderId);
  const set = (patch) => send({ type: 'settings', patch });

  const leaders = h('div', { class: 'leaders' },
    state.leaders.map((l) =>
      h('button', {
        class: `leader${l.id === s.leaderId ? ' selected' : ''}${l.playable ? '' : ' shell'}`,
        disabled: !isHost || !l.playable,
        title: l.playable ? '' : 'Profile not written yet',
        onclick: () => set({ leaderId: l.id }),
      },
        h('div', {}, h('div', { class: 'who' }, l.name), h('div', { class: 'role' }, `${l.role} · ${l.country}`)),
        l.playable
          ? h('span', { class: 'badge' }, `${l.scenarioCount} scenarios`)
          : h('span', { class: 'badge pending' }, 'Profile pending'),
      )),
  );

  const roundsSel = h('select', { disabled: !isHost, onchange: (e) => set({ rounds: Number(e.target.value) }) },
    Array.from({ length: leader.scenarioCount }, (_, i) => i + 1).map((n) =>
      h('option', { value: n, selected: n === s.rounds }, n)));
  const timerSel = h('select', { disabled: !isHost, onchange: (e) => set({ timerSec: Number(e.target.value) }) },
    state.timerChoices.map((t) => h('option', { value: t, selected: t === s.timerSec }, t ? `${t} seconds` : 'No timer (host reveals)')));
  const orderSel = h('select', { disabled: !isHost, onchange: (e) => set({ order: e.target.value }) },
    h('option', { value: 'fixed', selected: s.order === 'fixed' }, 'Fixed (as designed)'),
    h('option', { value: 'shuffle', selected: s.order === 'shuffle' }, 'Shuffled'));
  const oddsSel = h('select', { disabled: !isHost, onchange: (e) => set({ showOdds: e.target.value === 'on' }) },
    h('option', { value: 'off', selected: !s.showOdds }, 'Hidden until reveal'),
    h('option', { value: 'on', selected: s.showOdds }, 'Training mode: show odds'));

  return h('div', { class: 'grid-2' },
    h('section', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('div', { class: 'spread' },
          h('div', {}, h('h3', {}, 'Room code'), h('div', { class: 'mono', style: 'font-size:2.5rem;font-weight:800;letter-spacing:.2em' }, state.code)),
          h('button', { onclick: copyInvite }, 'Copy invite link')),
        h('p', { class: 'muted small' }, 'Teammates can join from the home page with this code, or by opening the invite link. Players can also join mid-game.'),
        isP2PHost()
          ? h('p', { class: 'banner-warn' }, 'You’re hosting from this browser tab. Keep it open until the game ends. If it closes or refreshes, the game pauses and picks up again when you reopen the page.')
          : null,
      ),
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Leader profile'),
        leaders,
        h('p', { class: 'muted small' }, `Selected: ${leader.name}. ${leader.summary || ''}`),
      ),
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Game settings'),
        h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(12.5rem,1fr));gap:0.75rem' },
          h('label', { class: 'field' }, 'Rounds', roundsSel),
          h('label', { class: 'field' }, 'Timer per round', timerSel),
          h('label', { class: 'field' }, 'Scenario order', orderSel),
          h('label', { class: 'field' }, 'Profile odds', oddsSel),
        ),
        isHost ? null : h('p', { class: 'muted small' }, 'Only the host can change settings.'),
      ),
    ),
    h('aside', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('h3', {}, `Analysts (${state.players.length})`),
        renderPlayerList({ showScores: false }),
        isHost
          ? h('button', { class: 'accent', style: 'width:100%', onclick: () => send({ type: 'start' }) }, 'Start the game')
          : h('p', { class: 'muted small' }, 'Waiting for the host to start…'),
        h('button', { class: 'ghost', style: 'width:100%', onclick: leaveRoom }, isP2PHost() ? 'Close room' : 'Leave room'),
      ),
      h('div', { class: 'panel stack' }, h('h3', {}, 'Starting world state'), renderMeters(state.meters)),
    ),
  );
}

function renderPlayerList({ showScores, showSubmitted } = {}) {
  const players = [...state.players];
  if (showScores) players.sort((a, b) => b.score - a.score);
  const items = players.map((p) =>
    h('li', { class: `${p.id === state.you?.id ? 'me' : ''} ${p.connected ? '' : 'offline'}` },
      h('span', { class: 'pname' },
        showSubmitted ? h('span', { class: `status-dot${p.submitted ? ' done' : ''}`, title: p.submitted ? 'Locked in' : 'Thinking' }) : null,
        h('span', { class: 'n' }, p.name),
        p.isHost ? h('span', { class: 'badge host' }, 'Host') : null,
        p.connected ? null : h('span', { class: 'small muted' }, 'offline')),
      showScores ? h('span', { class: 'mono' }, p.score.toFixed(1)) : null,
    ));
  if (showScores && state.round >= 0 && state.history.length) {
    items.push(h('li', { class: 'bot' },
      h('span', { class: 'pname' }, h('span', { class: 'n' }, 'Profile baseline (bot)')),
      h('span', { class: 'mono' }, state.bot.score.toFixed(1))));
  }
  return h('ul', { class: 'players' }, items);
}

function renderMeters(values, before = null) {
  return h('div', { class: 'meters' },
    state.leader.meters.map((m) => {
      const v = values[m.id];
      const hot = isHot(m, v);
      const d = before ? v - before[m.id] : 0;
      // Meters with a "hot" threshold are bad when they rise.
      const dClass = !d ? '' : m.hotAbove != null ? (d > 0 ? 'up' : 'down') : d > 0 ? 'down' : 'up';
      return h('div', { class: `meter${hot ? ' hot' : ''}` },
        h('div', { class: 'meter-top' },
          h('span', {}, m.label, hot ? h('span', { class: 'small', style: 'color:var(--hot);margin-left:0.375rem' }, 'HOT') : null),
          h('span', {},
            h('span', { class: 'v' }, Math.round(v)),
            d ? h('span', { class: `delta ${dClass}` }, `${d > 0 ? '+' : ''}${Math.round(d)}`) : null)),
        h('div', { class: 'meter-bar' },
          h('div', { class: 'meter-fill', style: `width:${v}%` }),
          m.hotAbove != null ? h('div', { class: 'meter-hotline', style: `left:${m.hotAbove}%` }) : null,
          before && d ? h('div', { class: 'meter-ghost', style: `left:${before[m.id]}%` }) : null),
      );
    }));
}

function fmtEffects(effects) {
  const parts = Object.entries(effects || {}).map(([k, v]) => {
    const label = state.leader.meters.find((m) => m.id === k)?.label ?? k;
    return `${label} ${v > 0 ? '+' : ''}${v}`;
  });
  return parts.length ? parts.join(', ') : 'No meter change';
}

// ---------- round (forecast + reveal) ----------
function renderRound() {
  const sc = state.scenario;
  const isReveal = state.phase === 'reveal';
  const r = state.reveal;
  const key = `${state.code}:${state.round}`;
  if (draft.key !== key) draft = { key, choice: null, confidence: null };
  const mine = state.yourSubmission;
  const locked = !isReveal && !!mine;
  const choice = locked ? mine.choice : draft.choice;
  const confidence = locked ? mine.confidence : draft.confidence;
  const myResult = isReveal ? r.results.find((x) => x.id === state.you?.id) : null;

  const progress = h('div', { class: 'progress', 'aria-label': `Round ${state.round + 1} of ${state.totalRounds}` },
    Array.from({ length: state.totalRounds }, (_, i) =>
      h('i', { class: i < state.round ? 'done' : i === state.round ? 'now' : '' })));

  const timer = !isReveal && state.deadline ? h('div', { class: 'timer', id: 'timer' }, '') : null;

  const options = h('div', { class: 'options' },
    sc.options.map((o, i) => {
      const classes = ['option'];
      const picked = isReveal ? myResult?.choice === i : choice === i;
      if (picked) classes.push('picked');
      if (isReveal && r.outcome === i) classes.push('outcome');
      const odds = isReveal ? r.odds : state.odds;
      return h('button', {
        class: classes.join(' '),
        disabled: isReveal || locked,
        onclick: () => { draft.choice = i; render(); },
      },
        h('span', { class: 'letter' }, LETTERS[i]),
        h('span', {},
          o.text,
          isReveal ? h('span', { class: 'pattern' }, o.pattern) : null,
          isReveal ? h('span', { class: 'effects' }, fmtEffects(o.effects)) : null),
        h('span', { class: 'side' },
          odds ? h('div', { title: 'Profile odds' }, pct(odds[i])) : null,
          isReveal && r.crowd ? h('div', { title: 'Room crowd forecast', style: 'color:var(--accent-ink)' }, `crowd ${pct(r.crowd[i])}`) : null),
        odds ? h('span', { class: 'odds-fill', style: `width:${odds[i] * 100}%` }) : null,
        isReveal && r.crowd ? h('span', { class: 'crowd-fill', style: `width:${r.crowd[i] * 100}%` }) : null,
      );
    }));

  let action;
  if (!isReveal) {
    const confButtons = h('div', { class: 'confidence' },
      state.confidences.map((c) =>
        h('button', {
          class: confidence === c ? 'picked' : '',
          disabled: locked,
          onclick: () => { draft.confidence = c; render(); },
        }, `${c}%`)));
    const hint = choice != null && confidence != null
      ? `If ${LETTERS[choice]} happens: ${pts(scoreForecast(choice, confidence, choice))} pts. If not: ${pts(scoreForecast(choice, confidence, (choice + 1) % 4))} pts.`
      : 'Pick a move and a confidence level.';
    action = h('div', { class: 'panel stack' },
      h('h3', {}, 'Your confidence'),
      confButtons,
      h('div', { class: 'conf-hint' }, hint),
      locked
        ? h('div', { class: 'spread' },
            h('strong', {}, `Locked in: ${LETTERS[mine.choice]} at ${mine.confidence}%`),
            h('button', { class: 'link', onclick: () => send({ type: 'unsubmit' }) }, 'Change forecast'))
        : h('button', {
            class: 'primary', style: 'width:100%',
            disabled: choice == null || confidence == null,
            onclick: () => send({ type: 'submit', choice, confidence }),
          }, 'Lock in forecast'),
      state.you?.isHost
        ? h('button', { class: 'ghost', style: 'width:100%', onclick: () => send({ type: 'reveal' }) }, 'Reveal now (host)')
        : null,
    );
  } else {
    const banner = !myResult || myResult.choice == null
      ? h('div', { class: 'result-banner none' }, h('div', {}, 'No forecast submitted'), h('div', { class: 'big' }, '+0.0'))
      : h('div', { class: `result-banner ${myResult.choice === r.outcome ? 'good' : 'bad'}` },
          h('div', {}, myResult.choice === r.outcome
            ? `Called it: ${LETTERS[r.outcome]} at ${myResult.confidence}%`
            : `${surname()} chose ${LETTERS[r.outcome]}. You had ${LETTERS[myResult.choice]} at ${myResult.confidence}%`),
          h('div', { class: 'big' }, `+${pts(myResult.points)}`));
    const last = state.round + 1 >= state.totalRounds;
    action = h('div', { class: 'stack' },
      banner,
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Profile rationale'),
        h('p', { class: 'rationale' }, sc.rationale),
        h('div', { class: 'legend' },
          h('span', {}, h('i', { style: 'background:var(--blue)' }), 'Profile odds'),
          r.crowd ? h('span', {}, h('i', { style: 'background:var(--accent)' }), `Room crowd (scored ${pts(r.crowdPoints)})`) : null,
          h('span', {}, `Baseline bot: ${LETTERS[r.bot.choice]} at 40% → ${pts(r.bot.points)}`)),
      ),
      h('div', { class: 'panel stack' },
        h('h3', {}, 'This round'),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Analyst'), h('th', {}, 'Call'), h('th', { class: 'num' }, 'Points'))),
          h('tbody', {}, r.results.map((x) =>
            h('tr', { class: x.id === state.you?.id ? 'me' : '' },
              h('td', {}, x.name),
              h('td', { class: 'mono' }, x.choice == null ? '—' : `${LETTERS[x.choice]} @ ${x.confidence}%`),
              h('td', { class: 'num' }, pts(x.points)))))),
      ),
      state.you?.isHost
        ? h('button', { class: 'accent', style: 'width:100%', onclick: () => send({ type: 'next' }) }, last ? 'See final results' : 'Next scenario')
        : h('p', { class: 'muted small' }, 'Waiting for the host to continue…'),
    );
  }

  const main = h('section', { class: 'stack' },
    h('div', { class: 'panel stack' },
      h('div', { class: 'round-head' },
        h('div', { class: 'row' }, h('strong', {}, `Round ${state.round + 1} of ${state.totalRounds}`), progress),
        timer),
      h('div', {},
        h('span', { class: 'badge cat' }, sc.category),
        h('h2', { class: 'scenario-title' }, sc.title),
        h('p', {}, sc.setup),
        h('div', { class: 'indicators' }, sc.indicators.map((t) => h('span', { class: 'indicator' }, t)))),
      h('h3', {}, isReveal ? `${surname()}'s first public move` : `What does ${surname()} do first?`),
      options,
      !isReveal && state.odds ? h('p', { class: 'small muted' }, 'Training mode: profile odds are shown.') : null,
    ),
    action,
  );

  const aside = h('aside', { class: 'stack' },
    h('div', { class: 'panel stack' },
      h('h3', {}, isReveal ? 'Standings' : 'Analysts'),
      renderPlayerList({ showScores: true, showSubmitted: !isReveal })),
    h('div', { class: 'panel stack' },
      h('h3', {}, 'World state'),
      isReveal ? renderMeters(r.metersAfter, r.metersBefore) : renderMeters(state.meters)),
    h('div', { class: 'panel small muted' }, `${state.leader.name} · ${state.leader.role}`),
  );

  queueMicrotask(tickTimer);
  return h('div', { class: 'grid-2' }, main, aside);
}

function tickTimer() {
  const el = document.getElementById('timer');
  if (!el || !state?.deadline) return;
  const left = Math.max(0, Math.ceil((state.deadline - (Date.now() + clockOffset)) / 1000));
  el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  el.classList.toggle('low', left <= 10);
}
setInterval(tickTimer, 250);

// ---------- final ----------
function renderFinal() {
  const f = state.final;
  const top = f.standings.slice(0, 3);
  const meRow = f.standings.find((p) => p.id === state.you?.id);
  const rows = [...f.standings.map((p) => ({ ...p, bot: false })), { name: 'Profile baseline (bot)', score: f.bot.score, grade: f.bot.grade, bot: true }]
    .sort((a, b) => b.score - a.score);

  return h('div', { class: 'grid-2' },
    h('section', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Final results'),
        h('h1', {}, meRow ? `${meRow.grade}: ${meRow.score.toFixed(1)} / ${f.maxScore}` : 'Game over'),
        h('p', { class: 'muted' },
          `Grades: Senior analyst at ${Math.round(f.maxScore * 0.72)}+, Analyst at ${Math.round(f.maxScore * 0.6)}+, otherwise Trainee. `,
          `The profile baseline bot scored ${f.bot.score.toFixed(1)}.`),
        h('div', { class: 'podium' },
          top.map((p, i) => h('div', { class: `spot${i === 0 ? ' first' : ''}` },
            h('div', { class: 'rank' }, ['1st', '2nd', '3rd'][i]),
            h('div', { class: 'nm' }, p.name),
            h('div', { class: 'sc' }, p.score.toFixed(1)),
            h('div', { class: 'small muted' }, p.grade)))),
      ),
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Leaderboard'),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Analyst'), h('th', {}, 'Grade'), h('th', { class: 'num' }, 'Score'))),
          h('tbody', {}, rows.map((p, i) =>
            h('tr', { class: p.bot ? 'bot' : p.id === state.you?.id ? 'me' : '' },
              h('td', {}, i + 1), h('td', {}, p.name), h('td', {}, p.grade), h('td', { class: 'num' }, p.score.toFixed(1))))))),
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Round by round'),
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, 'Scenario'), h('th', {}, 'Leader move'), h('th', {}, 'Your call'),
            h('th', { class: 'num' }, 'You'), h('th', { class: 'num' }, 'Crowd'), h('th', { class: 'num' }, 'Bot'))),
          h('tbody', {}, state.history.map((x) =>
            h('tr', {},
              h('td', {}, x.title),
              h('td', {}, `${LETTERS[x.outcome]} · ${x.pattern}`),
              h('td', { class: 'mono' }, x.you?.choice != null ? `${LETTERS[x.you.choice]} @ ${x.you.confidence}%` : '—'),
              h('td', { class: 'num' }, pts(x.you?.points ?? null)),
              h('td', { class: 'num' }, pts(x.crowdPoints)),
              h('td', { class: 'num' }, pts(x.botPoints))))))),
    ),
    h('aside', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Path this game'),
        h('div', { class: 'path' }, f.path),
        h('p', { class: 'small muted' }, `One letter per scenario. There are 4^${f.rounds} possible paths.`)),
      h('div', { class: 'panel stack' }, h('h3', {}, 'Ending world state'), renderMeters(f.endMeters, f.startMeters)),
      state.you?.isHost
        ? h('button', { class: 'accent', style: 'width:100%', onclick: () => send({ type: 'lobby' }) }, 'Back to lobby (play again)')
        : h('p', { class: 'muted small' }, 'The host can start another game.'),
      h('button', { class: 'ghost', style: 'width:100%', onclick: leaveRoom }, isP2PHost() ? 'Close room' : 'Leave room'),
    ),
  );
}

render();
boot();
