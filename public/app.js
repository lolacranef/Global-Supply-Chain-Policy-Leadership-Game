import { fill, h, hideTip, withTip, countUp } from './dom.js';
import { detectMode, ServerTransport, HostTransport, GuestTransport } from './net.js';
import { World, METRIC_LABELS } from './shared/world/sim.js';
import { COUNTRIES, REGIONS, CHAINS, RISK_HIGH, NODES, ownerName } from './shared/world/data.js';
import { leadershipRatings } from './shared/world/scoring.js';
import { renderMap, mapLegend, STATUS_TEXT } from './viz/map.js';
import { createGlobe } from './viz/globe.js';
import { renderTiers, inkOn } from './viz/tiers.js';
import { statTile, lineChart, oddsBars, METRIC_COLORS } from './viz/charts.js';
import { intelMap } from './viz/intel.js';
import { icon } from './viz/icons.js';
import { customsOp } from './ops/customs.js';
import { ownershipOp } from './ops/ownership.js';
import { avatar, openDossier } from './dossier.js';
import { getLeader } from './shared/leaders/index.js';
import { doctrine, shiftOf, radar, holo, faceOff, roundTable, podium, signOrder, confetti } from './leader.js';
import { narrator, orb, bigNum, effectBars } from './narrator.js';
import { gameBoard, crisisCard, turnBar, vpOf } from './board.js';

const $app = document.getElementById('app');
const $topRight = document.getElementById('topbar-right');
const $toast = document.getElementById('toast');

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
let draft = { key: null, slots: [] };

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
  ui.welcomeBack = !!s && performance.getEntriesByType('navigation')[0]?.type === 'reload';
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
    case 'state': {
      clockOffset = msg.state.serverNow - Date.now();
      const hadCountry = state?.you?.country ?? null;
      state = msg.state;
      // Taking a seat opens that leader's briefing straight away.
      const seat = state.you?.country;
      if (seat && seat !== hadCountry && state.phase === 'lobby') {
        setTimeout(() => {
          if (state?.you?.country !== seat) return;
          document.querySelectorAll('.modal, .scene').forEach((x) => x.remove());
          briefing(seat);
        }, 250);
      }
      // An operation window must not outlive its round (e.g. the host forced the reveal).
      if (!state.myDecision?.ops?.some((x) => x.score == null)) {
        document.querySelectorAll('.op-overlay').forEach((x) => x.remove());
        ui.opOpen = false;
      }
      if (state.phase === 'lobby') {
        ui.previews = {};
        ui.introSeen.clear();
        ui.lastScene = null;
        draft = { key: null, slots: [] };
      }
      if (ui.pendingRestart && state.phase === 'lobby' && state.you?.isHost) {
        ui.pendingRestart = false;
        send({ type: 'start' });
        toast('New game started');
        break;
      }
      render();
      if (ui.welcomeBack) {
        ui.welcomeBack = false;
        if (state.phase !== 'lobby') welcomeBack();
      }
      break;
    }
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
    case 'preview':
      if (String(msg.key).startsWith('dl:')) {
        ui.previews[msg.key] = msg;
        ui.repaintDilemma?.();
        break;
      }
      if (msg.key === ui.previewKey) {
        ui.preview = msg;
        ui.repaintPreview?.();
      }
      break;
    case 'error':
      toast(msg.message, true);
      break;
  }
}

/** Restart the room's game from round 1 with the same players and countries (host only). */
function restartGame(ask = true) {
  if (!state?.you?.isHost) return;
  const others = state.players.filter((p) => p.id !== state.you.id).length;
  if (ask && !confirm(others ? 'Restart the game from round 1 for everyone in the room?' : 'Restart the game from round 1?')) return;
  ui.pendingRestart = true;
  send({ type: 'lobby' });
}

/** Shown after a page reload mid-game: carry on, or start over. */
function welcomeBack() {
  document.querySelector('.welcome')?.remove();
  const me = myCountry() ? countryOf(myCountry()) : null;
  const where = state.phase === 'final' ? 'Final results' : `Round ${state.round + 1} of ${state.totalRounds}`;
  const close = () => el.remove();
  const el = h('div', { class: 'modal welcome', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Game in progress' },
    h('div', { class: 'modal-panel welcome-panel' },
      h('div', { class: 'eyebrow' }, h('i', { class: 'live-dot' }), ` Mission in progress · Room ${state.code}`),
      h('h2', {}, 'Welcome back'),
      h('p', { class: 'muted' }, `${where}${me ? ` · leading ${me.name}` : ''}. Pick up where you left off, or start over.`),
      h('div', { class: 'welcome-actions' },
        h('button', { class: 'primary big', onclick: close }, 'Resume mission'),
        state.you?.isHost
          ? h('button', { class: 'accent', onclick: () => { close(); restartGame(false); } }, state.players.length > 1 ? 'Restart from round 1 (for everyone)' : 'Restart from round 1')
          : null,
        h('button', { class: 'ghost', onclick: () => { close(); if (isP2PHost() && state.players.length > 1 && !confirm('Close the room for everyone?')) return; if (mode === 'server') return send({ type: 'leave' }); if (!isP2PHost()) net?.send({ type: 'leave' }); net?.close(); net = null; session.clear(); state = null; setRoomInUrl(null); render(); } },
          state.you?.isHost ? 'Close room and go home' : 'Leave and start a new game'))));
  document.body.append(el);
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
const ui = {
  chain: 'battery', viewAs: 'US', homeChain: 0, supplyView: 'globe', group: 'All',
  introSeen: new Set(), opOpen: false, preview: null, previewKey: null, previews: {}, lastScene: null,
  flow: { key: null, i: 0, shown: null, autoRivals: false }, cheered: null, showHand: false, welcomeBack: false, pendingRestart: false,
};
let homeTimer = null;
let previewTimer = null;

const countryOf = (id) => state.countries.find((c) => c.id === id);
const chainMeta = (id) => state.static.chains.find((c) => c.id === id);
const myCountry = () => state.you?.country ?? null;
const viewFor = () => (myCountry() ? state.view : state.spectatorViews?.[ui.viewAs] ?? state.view);
const fmt = (v, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;
const chip = (c) => h('span', { class: 'mini-chip', style: `background:${c.color};color:${inkOn(c.color)}` }, c.short);
const actionDef = (id) => state.static.actions.find((x) => x.id === id);

function render() {
  renderTopbar();
  renderTicker();
  clearInterval(homeTimer);
  hideTip();
  fill($app);
  if (!state) return $app.append(renderHome());
  $app.append(h('div', { class: 'banner-warn', id: 'room-conn-banner', hidden: connected }, connText || 'Reconnecting…'));
  const view = { lobby: renderLobby, decide: renderDecide, resolve: renderResolve, final: renderFinal }[state.phase];
  $app.append(view());
  sceneTransition();
  if (state.phase === 'decide') {
    maybeShowIntel();
    maybeRunOp();
  }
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
  const steps = document.getElementById('round-steps');
  fill(steps);
  if (state && state.phase !== 'lobby') {
    for (let i = 0; i < state.totalRounds; i++) {
      const cls = state.phase === 'final' || i < state.round || (i === state.round && state.phase === 'resolve') ? 'done' : i === state.round ? 'now' : '';
      steps.append(h('span', { class: `step ${cls}`, title: `Round ${i + 1}` }, i + 1));
    }
  }
  const me = state && myCountry() ? countryOf(myCountry()) : null;
  fill($topRight, ...[
    me && state.phase !== 'lobby' ? h('button', { class: 'ghost small-btn', onclick: () => briefing(me.id) }, icon('intel', 15), ' Briefing') : null,
    state?.you?.isHost && state.phase !== 'lobby' ? h('button', { class: 'ghost small-btn', title: 'Restart the game from round 1', onclick: () => restartGame() }, '↻ Restart') : null,
    me ? h('span', { class: 'you-chip', style: `--cc:${me.color}` }, h('i', {}), me.name) : null,
    state ? h('button', { class: 'room-chip', title: 'Copy invite link', onclick: copyInvite }, state.code) : null,
    mode === 'p2p' ? h('span', { class: 'small muted', title: 'Peer-to-peer: the host’s browser runs the room' }, 'P2P') : null,
    h('span', { class: `conn-dot${connected ? '' : ' off'}`, title: connected ? 'Connected' : connText || 'Not connected' }),
  ].filter(Boolean));
}

function briefing(cid) {
  openDossier(cid, {
    pressures: state?.pressures,
    agenda: cid === myCountry() ? state.myAgenda : null,
    live: state && state.phase !== 'lobby' ? state.world.metrics[cid] : null,
  });
}

function renderTicker() {
  const $t = document.getElementById('ticker');
  if (!state || state.phase === 'lobby') {
    $t.hidden = true;
    return;
  }
  const items = [];
  if (state.event) items.push({ tag: state.phase === 'decide' ? 'Breaking' : 'Developing', text: `${state.event.title} · ${state.event.place ?? ''}` });
  const reports = state.reports ?? [];
  const last = state.phase === 'decide' ? reports[reports.length - 1] : state.report;
  for (const hl of last?.headlines ?? []) items.push({ country: hl.country, text: hl.text });
  for (const pm of state.report?.profileMoves ?? []) items.push({ tag: pm.leader, text: pm.text });
  if (!items.length) {
    $t.hidden = true;
    return;
  }
  const row = () => items.map((it) => {
    const c = it.country && countryOf(it.country);
    return h('span', { class: 'tick' }, it.tag ? h('b', { class: 'tick-tag' }, it.tag) : chip(c), it.text);
  });
  const duration = Math.max(30, items.length * 7);
  fill($t, h('div', { class: 'ticker-track', style: `animation-duration:${duration}s` }, row(), row()));
  $t.hidden = false;
}

function copyInvite() {
  const url = inviteUrl();
  navigator.clipboard?.writeText(url).then(() => toast('Invite link copied'), () => toast(url));
}

// ---------- home ----------
function renderHome() {
  const params = new URLSearchParams(location.search);
  const presetCode = (params.get('room') || '').toUpperCase();
  const prepared = h('b', {}, localStorage.getItem(NAME_KEY) || 'Unassigned');
  const nameInput = h('input', { id: 'name', maxlength: 24, placeholder: 'Your codename', 'aria-label': 'Your name', autocomplete: 'nickname', value: localStorage.getItem(NAME_KEY) || '',
    oninput: (e) => { prepared.textContent = e.target.value.trim() || 'Unassigned'; } });
  const codeInput = h('input', { class: 'code-input', maxlength: 4, placeholder: 'CODE', value: presetCode, 'aria-label': 'Room code' });
  const getName = () => {
    const name = nameInput.value.trim();
    if (!name) {
      toast('Enter a codename first', true);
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

  // Hero globe: every chain's flows in the starting world.
  const demo = new World();
  const demoView = { ...demo.view('US', true), country: null };
  const globeHost = h('div', { class: 'hero-globe', 'aria-hidden': 'true' });
  requestAnimationFrame(() => {
    if (!globeHost.isConnected) return;
    createGlobe(globeHost, { countries: COUNTRIES, start: [60, 22], label: 'Rotating globe of the game’s supply routes', ...globeData(demoView, CHAINS.map((c) => c.id), null, COUNTRIES, CHAINS, 70) });
  });

  // Flat map section with chain switcher.
  const mapBox = h('div', { class: 'hero-map' });
  const caption = h('div', { class: 'hero-caption' });
  const stages = h('div', { class: 'stage-row' });
  const drawDemo = () => {
    const chain = CHAINS[ui.homeChain % CHAINS.length];
    fill(mapBox, renderMap({ view: demoView, chain: chain.id, countries: COUNTRIES, regions: REGIONS, chainMeta: chain, riskHigh: RISK_HIGH, compact: true }));
    fill(caption, ...CHAINS.map((ch, i) => h('button', {
      class: `chain-pill${ch.id === chain.id ? ' on' : ''}`, 'aria-pressed': String(ch.id === chain.id),
      onclick: () => { ui.homeChain = i; drawDemo(); restart(); },
    }, icon(ch.id, 15), ` ${ch.name}`, ch.id === chain.id ? h('i', { class: 'pill-timer' }) : null)));
    fill(stages, chain.stages.map((st, i) => h('span', { class: 'stage-step' }, h('b', {}, `0${i + 1}`), st)));
  };
  const restart = () => {
    clearInterval(homeTimer);
    homeTimer = setInterval(() => {
      ui.homeChain++;
      drawDemo();
    }, 8000);
  };
  drawDemo();
  restart();

  const step = (n, title, text, ic) => h('div', { class: 'step-card', 'data-tilt': '' },
    h('span', { class: 'step-n' }, n), h('span', { class: 'step-ico' }, icon(ic, 22)), h('b', {}, title), h('p', {}, text));
  return h('div', { class: 'stack home' },
    h('section', { class: 'hero3d' },
      globeHost,
      h('div', { class: 'hero-copy' },
        h('div', { class: 'kicker' }, h('i', { class: 'live-dot' }), 'Supply-chain intelligence · multiplayer strategy'),
        h('div', { class: 'title-box' }, h('h1', { class: 'mega' }, 'Heads of Supply')),
        h('div', { class: 'spaced' }, 'Intelligence briefing'),
        h('p', { class: 'hero-lead' }, 'Lead a nation. Survive 8 supply-chain crises. Beat 6 rival leaders.'),
        h('div', { class: 'join-card' },
          h('label', { class: 'field' }, 'Codename', nameInput),
          presetCode
            ? h('div', { class: 'stack tight' },
                h('div', { class: 'row' }, codeInput, h('button', { class: 'primary grow', onclick: join }, `Join room ${presetCode}`)),
                h('button', { class: 'ghost', onclick: create }, 'Create a new room'))
            : h('div', { class: 'stack tight' },
                h('button', { class: 'primary big', onclick: create, style: 'width:100%' }, 'Start a mission'),
                h('div', { class: 'row' }, codeInput, h('button', { class: 'grow', onclick: join }, 'Join with code'))),
          h('div', { class: 'banner-warn', id: 'conn-banner', hidden: !connText && (connected || mode !== 'server') }, connText || 'Connecting to the game server…'),
          mode === 'p2p' ? h('p', { class: 'small muted' }, 'Peer-to-peer: whoever creates the room hosts it from their browser tab.') : null)),
      h('div', { class: 'presented' }, h('span', {}, 'Briefing prepared for'), prepared)),
    leadersStrip(),
    statStrip(),
    h('section', { class: 'ed-section' },
      h('div', { class: 'ed-head compact' }, h('span', { class: 'ed-num' }, '01'), h('h2', {}, 'How to play')),
      h('div', { class: 'steps' },
        step('01', 'Get the briefing', 'A crisis hits your supply chain.', 'intel'),
        step('02', 'Make the call', 'Play a response card or claim a territory. Read the clues; the payoff is revealed after.', 'target'),
        step('03', 'Beat your rivals', 'Everyone moves at once. Top the podium.', 'trophy'))),
    h('details', { class: 'more background' }, h('summary', {}, 'Background: where supply chains break, and the sourcing watchlist'), breaksSection(), watchlistSection()),
    h('section', { class: 'panel map-panel' },
      h('div', { class: 'spread' }, h('div', {}, h('div', { class: 'eyebrow' }, 'III · Live model'), h('h2', { class: 'map-title' }, 'Follow the supply, mine to market')), h('div', { class: 'chain-pills' }, caption)),
      stages,
      h('div', { class: 'map-frame' }, mapBox),
      mapLegend()));
}

/** Globe nodes + arcs for some chains, seen from `viewer` (null = no destination). */
function globeData(view, chainIds, viewer, countries, chains, maxArcs = 50) {
  const colorOf = Object.fromEntries(countries.map((c) => [c.id, c.color]));
  const vc = viewer ? countries.find((c) => c.id === viewer) : null;
  const pc = (x) => `${Math.round(x * 100)}%`;
  const nodes = [];
  const arcs = [];
  for (const id of chainIds) {
    const ch = chains.find((c) => c.id === id);
    const list = view.nodes.filter((n) => n.chain === id);
    const by = [0, 1, 2].map((st) => list.filter((n) => n.stage === st));
    for (const n of list) {
      nodes.push({
        lon: n.loc[0], lat: n.loc[1], h: 0.04 + 0.34 * Math.sqrt(Math.max(n.share, 0.01)), color: colorOf[n.owner] ?? '#8aa0b8',
        hot: n.risk >= RISK_HIGH && n.a > 0, dim: n.a === 0,
        title: n.label, lines: [`${n.ownerName} · ${ch.name}: ${ch.stages[n.stage]}`, `Global share ${pc(n.share)}`, `Status: ${STATUS_TEXT[n.status] ?? n.status}`, n.risk >= RISK_HIGH ? `High labor-rights risk (${pc(n.risk)})` : `Labor-rights risk ${pc(n.risk)}`],
      });
    }
    const st = (a, b) => (a.a === 0 || b.a === 0 ? 'blocked' : a.status === 'disrupted' || b.status === 'disrupted' ? 'disrupted' : 'ok');
    for (let s = 0; s < 2; s++) {
      for (const a of by[s]) for (const b of by[s + 1]) {
        const w = a.share * b.share;
        if (w >= 0.01) arcs.push({ from: a.loc, to: b.loc, w, status: st(a, b) });
      }
    }
    if (vc) for (const n of by[2]) if (n.owner !== viewer && n.share >= 0.02) arcs.push({ from: n.loc, to: vc.loc, w: n.share, status: n.a === 0 ? 'blocked' : n.status === 'disrupted' ? 'disrupted' : 'ok' });
  }
  arcs.sort((a, b) => b.w - a.w);
  return { nodes, arcs: arcs.slice(0, maxArcs) };
}

// ---------- scene transitions (a short briefing card between screens) ----------
function sceneTransition() {
  const key = `${state.phase}:${state.phase === 'lobby' ? state.code : state.round}`;
  const prev = ui.lastScene;
  ui.lastScene = key;
  if (prev === key) return;
  const lines = {
    lobby: ['Secure channel open', `Room ${state.code}`, 'Assemble your cabinet. Choose a country.'],
    resolve: ['Debrief', `Round ${state.round + 1} results`, 'Every leader moved at once. Here is what happened.'],
    final: ['Final assessment', 'The decade in review', 'One leader comes out on top.'],
  }[state.phase];
  if (!lines || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('.scene')?.remove();
  const title = h('div', { class: 'scene-title' }, '');
  const el = h('div', { class: 'scene', role: 'status', onclick: () => el.remove() },
    h('div', { class: 'scene-grid' }),
    h('div', { class: 'scene-inner' },
      h('div', { class: 'scene-kicker' }, h('i', { class: 'live-dot' }), lines[0]),
      title,
      h('div', { class: 'scene-sub' }, lines[2]),
      h('div', { class: 'scene-bar' }, h('i', {}))));
  document.body.append(el);
  let k = 0;
  const glyphs = '█▓▒░<>/\\#%';
  const timer = setInterval(() => {
    k++;
    const done = Math.floor(k / 2);
    title.textContent = lines[1].slice(0, done) + (done < lines[1].length ? glyphs[k % glyphs.length] : '');
    if (done >= lines[1].length) clearInterval(timer);
  }, 22);
  setTimeout(() => el.classList.add('out'), 1500);
  setTimeout(() => el.remove(), 1900);
}

// ---------- 3D tilt on cards ----------
let tiltEl = null;
document.addEventListener('pointermove', (e) => {
  const el = e.target.closest?.('[data-tilt]');
  if (tiltEl && tiltEl !== el) {
    tiltEl.style.removeProperty('--rx');
    tiltEl.style.removeProperty('--ry');
  }
  tiltEl = el;
  if (!el || e.pointerType === 'touch') return;
  const r = el.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width - 0.5;
  const py = (e.clientY - r.top) / r.height - 0.5;
  el.style.setProperty('--rx', `${(-py * 9).toFixed(2)}deg`);
  el.style.setProperty('--ry', `${(px * 11).toFixed(2)}deg`);
  el.style.setProperty('--gx', `${((px + 0.5) * 100).toFixed(1)}%`);
  el.style.setProperty('--gy', `${((py + 0.5) * 100).toFixed(1)}%`);
});

/** The most concentrated stage in the model: one country's share of a chain stage. */
/** Home: the seven seats at the table. You take one in the lobby. */
function leadersStrip() {
  return h('section', { class: 'ed-section' },
    h('div', { class: 'ed-head compact' }, h('span', { class: 'ed-num' }, '00'), h('h2', {}, 'Take a seat at the table')),
    h('p', { class: 'muted big-line' }, 'Pick a country. You run its cabinet. Click a card for the dossier.'),
    h('div', { class: 'seat-grid' }, COUNTRIES.map((c, i) => {
      const L = getLeader(c.leaderId);
      return h('button', { class: 'seat-card', style: `--cc:${c.color};--i:${i}`, 'data-tilt': '', onclick: () => openDossier(c.id, {}) },
        holo(c, L?.name, 'lg'),
        h('b', { class: 'seat-country' }, c.name),
        h('span', { class: 'seat-leader' }, L?.name ?? ''),
        h('span', { class: 'seat-role' }, L?.role ?? ''),
        h('span', { class: 'seat-open' }, icon('intel', 13), ' Dossier'));
    })));
}

function topConcentration() {
  let best = { share: 0 };
  for (const ch of CHAINS) {
    for (let st = 0; st < 3; st++) {
      const by = {};
      for (const n of NODES) if (n.chain === ch.id && n.stage === st) by[n.owner] = (by[n.owner] ?? 0) + n.share;
      for (const [owner, share] of Object.entries(by)) if (share > best.share) best = { share, owner, chain: ch, stage: ch.stages[st] };
    }
  }
  return best;
}

function statStrip() {
  const top = topConcentration();
  const items = [
    [CHAINS.length, '', 'critical supply chains'],
    [NODES.length, '', 'mines, refineries and plants on the map'],
    [NODES.filter((n) => n.risk >= RISK_HIGH).length, '', 'sites with high labor-rights risk'],
    [Math.round(top.share * 100), '%', `of ${top.stage.toLowerCase()} in one country (${ownerName(top.owner)})`],
  ];
  return h('div', { class: 'stat-strip' }, items.map(([n, unit, label]) => {
    const b = h('span', {}, '0');
    queueMicrotask(() => countUp(b, 0, n, 0, 1100));
    return h('div', {}, h('b', {}, b, unit), h('span', {}, label));
  }));
}

const shareOf = (chain, stage, owner) => NODES.filter((n) => n.chain === chain && n.stage === stage && n.owner === owner).reduce((a, n) => a + n.share, 0);

function breaksSection() {
  const pc = (x) => `${Math.round(x * 100)}%`;
  const item = (n, title, text, example) => h('div', { class: 'break' },
    h('span', { class: 'feature-n' }, n), h('b', {}, title), h('p', {}, text), h('p', { class: 'break-ex' }, h('span', {}, 'In the game: '), example));
  return h('section', { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('span', { class: 'ed-num' }, 'I'), h('h2', {}, 'Where supply chains break'),
      h('p', { class: 'caps justify' }, 'Disruption rarely starts where the shortage shows up. It starts at a strait, a refinery, a licence office or a flooded industrial park, often several tiers away from the buyer.')),
    h('div', { class: 'breaks' },
      item('01', 'Chokepoints', 'A handful of straits carry most of the freight between Asia and Europe. Close one and ships detour for weeks.', 'attacks in the Red Sea and Hormuz cut Asian imports to 75%.'),
      item('02', 'Concentration', `In this model one country refines ${pc(shareOf('battery', 1, 'CN'))} of battery materials and separates ${pc(shareOf('magnet', 1, 'CN'))} of rare earths.`, 'a single licensing change slows a whole chain.'),
      item('03', 'Export controls', 'Governments turn chokepoints into leverage: licences, quotas and outright bans on strategic materials.', 'rare-earth licensing, gallium and germanium restrictions.'),
      item('04', 'Disasters', 'When production clusters in one region, a local typhoon or earthquake becomes a global shortage.', 'a typhoon floods Malaysian and Vietnamese plants; an earthquake stops Taiwan’s fabs.'),
      item('05', 'Hidden tiers', 'Most importers see only their direct suppliers. The mine, two or three tiers down, stays invisible until it is a headline.', 'unmapped suppliers appear as fog on your map until you audit them.')));
}

function watchlistSection() {
  const rows = NODES.filter((n) => n.note && n.risk >= 0.3).sort((a, b) => b.risk - a.risk);
  return h('section', { class: 'ed-section' },
    h('div', { class: 'ed-head' }, h('span', { class: 'ed-num' }, 'II'), h('h2', {}, 'The ethical sourcing problem'),
      h('p', { class: 'caps justify' }, 'Cheap inputs can carry hidden costs: child labor, forced labor, debt bondage, conflict financing and damage to land and water. Importers answer for what flows in, whether or not they can see it.')),
    h('div', { class: 'watch-wrap' },
      h('table', { class: 'watchlist' },
        h('caption', {}, 'Sourcing watchlist: sites in the game flagged for labor, human-rights or environmental risk'),
        h('thead', {}, h('tr', {}, h('th', {}, 'Site'), h('th', {}, 'Supply chain'), h('th', {}, 'Issue'), h('th', { class: 'num' }, 'Risk'))),
        h('tbody', {}, rows.map((n) => {
          const ch = CHAINS.find((c) => c.id === n.chain);
          return h('tr', { class: n.risk >= RISK_HIGH ? 'hot' : '' },
            h('td', {}, h('b', {}, n.label.split(',')[0]), h('span', { class: 'muted' }, ` ${n.label.split(',')[1]?.trim() ?? ''}, ${ownerName(n.owner)}`)),
            h('td', {}, icon(n.chain, 14), ` ${ch.name}`, h('span', { class: 'muted' }, ` · ${ch.stages[n.stage]}`)),
            h('td', {}, n.note),
            h('td', { class: 'num' }, h('span', { class: 'risk-meter' }, h('i', { style: `width:${Math.round(n.risk * 100)}%` })), h('span', { class: 'mono' }, `${Math.round(n.risk * 100)}%`)));
        }))),
      h('p', { class: 'small muted' }, 'Risk: an illustrative likelihood that output involves forced or child labor or severe abuses. Tools in the game: forced-labor import bans (enforced with customs document checks), supplier audits and due-diligence laws (with beneficial-ownership traces), and the critical-minerals club’s shared supplier maps.')));
}

// ---------- lobby ----------
function controlLabel(c) {
  if (c.players.length) return `Played by ${c.players.map((p) => p.name).join(', ')}`;
  if (c.leader?.ready) return 'Virtual leader · profile-driven persona';
  return 'Virtual leader · generic strategy';
}

function renderLobby() {
  const isHost = state.you?.isHost;
  const s0 = state.settings;
  const set = (patch) => send({ type: 'settings', patch });
  const mine = myCountry();

  const cards = h('div', { class: 'country-grid' },
    state.countries.map((c) => h('div', { class: `country-card${c.id === mine ? ' mine' : ''}`, style: `--cc:${c.color}`, 'data-tilt': '' },
      h('div', { class: 'cc-top' },
        holo(c, c.leader?.name, 'md', { you: c.id === mine }),
        h('div', { class: 'grow' }, h('div', { class: 'cc-name' }, c.name), h('div', { class: 'cc-leader' }, c.leader ? `${c.leader.name}` : ''), h('div', { class: 'cc-role' }, c.leader?.role ?? '')),
        c.leader?.ready ? h('span', { class: 'badge' }, 'Profile') : h('span', { class: 'badge pending' }, 'Shell')),
      h('div', { class: 'cc-control' }, controlLabel(c)),
      h('div', { class: 'row' },
        h('button', { class: 'ghost', onclick: () => briefing(c.id) }, icon('intel', 15), ' Briefing'),
        c.id === mine
          ? h('button', { class: 'ghost grow', onclick: () => send({ type: 'claim', country: null }) }, 'Leave')
          : h('button', { class: `grow ${c.players.length ? '' : 'primary'}`, onclick: () => send({ type: 'claim', country: c.id }) }, c.players.length ? `Join ${c.short}` : `Lead ${c.short}`)),
    )));

  const roundsSel = h('select', { disabled: !isHost, onchange: (e) => set({ rounds: Number(e.target.value) }) },
    Array.from({ length: state.maxRounds }, (_, i) => i + 1).map((n) => h('option', { value: n, selected: n === s0.rounds }, `${n} rounds`)));
  const timerSel = h('select', { disabled: !isHost, onchange: (e) => set({ timerSec: Number(e.target.value) }) },
    state.timerChoices.map((t) => h('option', { value: t, selected: t === s0.timerSec }, t ? `${t / 60 >= 1 && t % 60 === 0 ? `${t / 60} min` : `${t} seconds`}` : 'No timer (host resolves)')));
  const orderSel = h('select', { disabled: !isHost, onchange: (e) => set({ order: e.target.value }) },
    h('option', { value: 'fixed', selected: s0.order === 'fixed' }, 'Fixed order'),
    h('option', { value: 'shuffle', selected: s0.order === 'shuffle' }, 'Shuffled'));

  return h('div', { class: 'stack' },
    h('div', { class: 'grid-2' },
    h('section', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('div', { class: 'spread' },
          h('div', {}, h('div', { class: 'eyebrow' }, 'Room code'), h('div', { class: 'room-code' }, state.code)),
          h('button', { onclick: copyInvite }, 'Copy invite link')),
        h('p', { class: 'muted small' }, 'Share the code or link. Several players can lead one country as a cabinet. Countries nobody picks are run by virtual leaders that plan by Monte Carlo simulation.'),
        isP2PHost()
          ? h('p', { class: 'banner-warn' }, 'You’re hosting from this browser tab. Keep it open until the game ends. If it closes or refreshes, the game pauses and picks up again when you reopen the page.')
          : null),
      h('div', { class: 'panel stack' },
        h('div', { class: 'spread' }, h('h2', {}, 'Choose your country'),
          mine ? null : h('span', { class: 'muted small' }, 'You’re observing until you pick one.')),
        cards)),
    h('aside', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('h3', {}, `Players (${state.players.length})`),
        h('ul', { class: 'players' }, state.players.map((p) => {
          const c = p.country && countryOf(p.country);
          return h('li', { class: `${p.id === state.you?.id ? 'me' : ''} ${p.connected ? '' : 'offline'}` },
            h('span', { class: 'pname' }, h('span', { class: 'n' }, p.name), p.isHost ? h('span', { class: 'badge host' }, 'Host') : null),
            c ? chip(c) : h('span', { class: 'small muted' }, 'observer'));
        })),
        isHost
          ? h('button', { class: 'accent', style: 'width:100%', onclick: () => send({ type: 'start' }) }, 'Start the game')
          : h('p', { class: 'muted small' }, 'Waiting for the host to start…'),
        h('button', { class: 'ghost', style: 'width:100%', onclick: leaveRoom }, isP2PHost() ? 'Close room' : 'Leave room')),
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Game settings'),
        h('label', { class: 'field' }, 'Length', roundsSel),
        h('label', { class: 'field' }, 'Time to decide each round', timerSel),
        h('label', { class: 'field' }, 'Crisis order', orderSel),
        isHost ? null : h('p', { class: 'muted small' }, 'Only the host can change settings.')),
      howJudged())));
}

function howJudged() {
  return h('div', { class: 'panel stack small' },
    h('h3', {}, 'How the winner is decided'),
    h('p', {}, 'Only your moves score. Every seat has the same chance to win.'),
    h('ul', { class: 'dlist' },
      h('li', {}, h('b', {}, 'Each round: '), 'your move is replayed against every other move in your hand, given what everyone else actually did, and ranked. The best move earns +3, the worst −3, the rest evenly between.'),
      h('li', {}, h('b', {}, 'Real-world implications decide which card is best: '), 'the crisis, your supply chains, who holds what. They never score on their own, so a crisis in your region, a weak starting hand or a volatile economy can’t cost you the game.'),
      h('li', {}, h('b', {}, 'Leadership rating: '), 'the sum of your rounds. Seats level on rating and best calls share the place.'),
      h('li', {}, h('b', {}, 'Virtual leaders: '), 'every one plays its hand with the same skill, about an attentive human’s, whatever its personality or region.'),
      h('li', {}, h('b', {}, 'Secret agenda: '), 'a strategic goal to steer by. Not scored.')),
    h('p', { class: 'muted' }, 'Country scores and the world outcome show what your choices did. They’re context, not points.'));
}

// ---------- intel briefing (opens each round) ----------
function maybeShowIntel() {
  const e = state.event;
  if (!e) return;
  const key = `${state.code}:${state.round}`;
  if (ui.introSeen.has(key) || document.querySelector('.intel-overlay')) return;
  ui.introSeen.add(key);
  const lines = [firstSentence(e.text), ...e.bullets];
  const typed = h('div', { class: 'intel-text' });
  const globeHost = h('div', { class: 'intel-globe' });
  const globeBox = h('div', { class: 'intel-visual' }, globeHost,
    h('div', { class: 'intel-place' }, icon(e.art, 16), ` ${e.place ?? ''}`),
    h('div', { class: 'intel-coords mono' }, `${Math.abs(e.focus[1]).toFixed(1)}°${e.focus[1] >= 0 ? 'N' : 'S'} ${Math.abs(e.focus[0]).toFixed(1)}°${e.focus[0] >= 0 ? 'E' : 'W'}`));
  const close = () => {
    overlay.classList.add('out');
    setTimeout(() => overlay.remove(), 250);
  };
  const overlay = h('div', { class: 'intel-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Intelligence briefing: ${e.title}` },
    h('div', { class: 'intel-panel dark' },
      h('div', { class: 'intel-head' },
        h('span', { class: 'classif' }, 'Priority intelligence'),
        h('span', { class: 'mono muted' }, `Round ${state.round + 1} / ${state.totalRounds} · ${e.category}`)),
      globeBox,
      h('h1', { class: 'intel-title' }, e.title),
      typed,
      h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: close }, 'Enter the situation room'))));
  document.body.append(overlay);
  requestAnimationFrame(() => {
    const g = createGlobe(globeHost, { countries: state.countries, start: [e.focus[0] - 70, 10], target: e.focus, autoRotate: false, interactive: true, zoom: 0.9, label: `Globe turning to ${e.place}`, flags: territoryFlags(state.you?.country) });
    setTimeout(() => g.flyTo(e.focus, 1.9, 2200), 250);
  });
  // Teletype reveal.
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let li = 0;
  const next = () => {
    if (li >= lines.length || !overlay.isConnected) return;
    const p = h('p', { class: li === 0 ? '' : 'bullet' });
    typed.append(p);
    const text = lines[li++];
    if (reduce) {
      p.textContent = text;
      return next();
    }
    let k = 0;
    const t = setInterval(() => {
      k += 3;
      p.textContent = text.slice(0, k);
      if (k >= text.length) {
        clearInterval(t);
        setTimeout(next, 180);
      }
    }, 16);
  };
  setTimeout(next, 500);
}

// ---------- enforcement operations ----------
function maybeRunOp() {
  const d = state.myDecision;
  if (!d || ui.opOpen) return;
  const op = d.ops?.find((x) => x.score == null);
  if (!op) return;
  ui.opOpen = true;
  const chainName = chainMeta(op.chain)?.name ?? '';
  const start = () => {
    const el = (op.kind === 'customs' ? customsOp : ownershipOp)({
      chain: op.chain, chainName,
      onDone: (score) => {
        ui.opOpen = false;
        send({ type: 'op', index: op.i, score });
      },
    });
    document.body.append(el);
  };
  // A short hand-off card so the operation doesn't ambush the player.
  const def = actionDef(d.actions[op.i].type);
  const card = h('div', { class: 'op-overlay' },
    h('div', { class: 'op-panel narrow' },
      h('div', { class: 'eyebrow' }, icon(op.kind === 'customs' ? 'doc' : 'network', 14), ` Operation required · ${def.label}`),
      h('h2', {}, op.kind === 'customs' ? 'Customs document check' : 'Beneficial-ownership trace'),
      h('p', {}, op.kind === 'customs'
        ? `Your ban is only as strong as its enforcement. Inspect three ${chainName} shipments and flag falsified fields. Every miss lets banned goods leak through.`
        : `Map the ${chainName} supply chain by tracing who really owns a supplier, through holding companies and nominees. A clean trace maps the chain to the mine.`),
      h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: () => { card.remove(); start(); } }, 'Begin operation'))));
  document.body.append(card);
}

// ---------- shared game pieces ----------
function intelCard() {
  const e = state.event;
  if (!e) return null;
  return h('article', { class: 'panel intel-card dark' },
    h('div', { class: 'intel-card-map' }, intelMap(e.focus, { zoom: 2.4 }), h('div', { class: 'intel-place' }, icon(e.art, 14), ` ${e.place ?? ''}`)),
    h('div', { class: 'intel-card-body' },
      h('div', { class: 'row' }, h('span', { class: 'badge cat' }, e.category), h('span', { class: 'small muted' }, `Round ${state.round + 1} of ${state.totalRounds}`)),
      h('h2', {}, e.title),
      h('ul', { class: 'event-bullets' }, e.bullets.map((b) => h('li', {}, b)))));
}

function kpiRow(c, before) {
  const metrics = state.world.metrics[c];
  const hist = state.world.history.map((x) => x.metrics[c]);
  const color = countryOf(c).color;
  const HINTS = {
    prosperity: 'Exports, import prices, shortages and the cost of your policies.',
    security: 'Your weakest stage in each chain, discounted for dependence on one rival.',
    transparency: 'Share of your supply, across all tiers, that you can trace.',
    ethics: 'Labor-rights risk in what actually flows in, mapped or not, plus reputation.',
  };
  return h('div', { class: 'kpi-row' },
    ['prosperity', 'security', 'transparency', 'ethics'].map((m) => statTile({
      label: METRIC_LABELS[m], value: metrics[m], prev: before ? before[c][m] : null,
      series: hist.map((x) => x[m]), color, hint: HINTS[m], metric: m,
    })));
}

function chainTabs(onPick) {
  const v = viewFor();
  return h('div', { class: 'chain-tabs', role: 'tablist' },
    state.static.chains.map((ch) => {
      const sec = v.chains[ch.id].security;
      return h('button', {
        role: 'tab', 'aria-selected': String(ui.chain === ch.id), class: `chain-tab${ui.chain === ch.id ? ' on' : ''}`,
        onclick: () => { ui.chain = ch.id; onPick(); },
      }, icon(ch.id, 16), h('span', {}, ch.name), h('span', { class: `ct-sec ${sec < 45 ? 'bad' : sec < 65 ? 'mid' : 'ok'}` }, `${Math.round(sec)}`));
    }));
}

function supplyPanel(statusBefore) {
  const box = h('div', { class: 'supply-box stack' });
  const draw = () => {
    const v = viewFor();
    const ch = chainMeta(ui.chain);
    const info = v.chains[ui.chain];
    const spectatorPicker = myCountry() ? null : h('label', { class: 'field inline' }, 'View as',
      h('select', { onchange: (e) => { ui.viewAs = e.target.value; draw(); } },
        state.countries.map((c) => h('option', { value: c.id, selected: c.id === ui.viewAs }, c.name))));
    const toggle = h('div', { class: 'seg' },
      ['globe', 'map', 'tiers'].map((k) => h('button', { class: ui.supplyView === k ? 'on' : '', onclick: () => { ui.supplyView = k; draw(); } }, { globe: '3D globe', map: 'Map', tiers: 'Supplier tiers' }[k])));
    let globeHost = null;
    if (ui.supplyView === 'globe') {
      globeHost = h('div', { class: 'globe-wrap' });
      const me = state.countries.find((x) => x.id === v.country);
      requestAnimationFrame(() => globeHost.isConnected && createGlobe(globeHost, {
        countries: state.countries, start: me ? [me.loc[0] + 50, 20] : [60, 20], label: `${ch.name} supply routes`,
        ...globeData(v, [ui.chain], v.country, state.countries, state.static.chains, 40),
      }));
    }
    fill(box,      h('div', { class: 'spread' }, chainTabs(draw), h('div', { class: 'row' }, spectatorPicker, toggle)),
      h('div', { class: 'supply-facts' },
        fact('Supply security', `${Math.round(info.security)}`),
        fact('Bottleneck supply', `${Math.round(info.bottleneck * 100)}%`),
        fact('Top foreign dependence', `${Math.round(info.concentration * 100)}%`),
        fact('Tiers mapped', ['Tier 1 only', 'Down to tier 2', 'Down to the mine'][info.depth]),
        info.stockpile ? fact('Stockpile', `${info.stockpile} rounds left`) : null),
      ui.supplyView === 'globe'
        ? globeHost
        : ui.supplyView === 'map'
          ? h('div', { class: 'map-wrap' }, renderMap({ view: v, chain: ui.chain, countries: state.countries, regions: state.static.regions, chainMeta: ch, riskHigh: state.static.riskHigh, statusBefore }))
          : renderTiers({ view: v, chain: ui.chain, countries: state.countries, chainMeta: ch, tierLabels: state.static.tierLabels, riskHigh: state.static.riskHigh }),
      ui.supplyView === 'map' ? mapLegend() : null,
      ui.supplyView === 'globe' ? h('div', { class: 'map-legend' },
        h('span', { class: 'lg' }, h('i', { class: 'lg-pillar' }), 'Pillar height: global share · color: owner'),
        h('span', { class: 'lg' }, h('i', { class: 'lg-line' }), 'Supply flow'),
        h('span', { class: 'lg' }, h('i', { class: 'lg-line disrupted' }), 'Disrupted'),
        h('span', { class: 'lg' }, h('i', { class: 'lg-line blocked' }), 'Blocked'),
        h('span', { class: 'lg' }, h('i', { class: 'lg-pulse' }), 'Pulsing: high labor-rights risk, still flowing'),
        h('span', { class: 'lg muted' }, 'Drag to rotate · hover a pillar')) : null);
  };
  draw();
  return h('section', { class: 'panel' }, box);
}
const fact = (k, v) => h('div', { class: 'fact' }, h('span', {}, k), h('b', {}, v));

/** Every country and its leader: humans show lock state; virtual leaders "deliberate". */
function leaderRoster() {
  return h('ul', { class: 'roster' }, state.countries.map((c) => {
    const isMine = c.id === myCountry();
    const human = c.control === 'human';
    let status;
    if (state.phase === 'decide') {
      status = human
        ? h('span', { class: `lock ${c.locked ? 'done' : ''}` }, c.locked ? 'Ready' : 'Deciding')
        : h('span', { class: 'lock sim' }, h('i', { class: 'dots' }, h('b', {}), h('b', {}), h('b', {})), 'Simulating');
    } else status = h('span', { class: 'mono' }, state.world.metrics[c.id].score.toFixed(1));
    return h('li', { class: isMine ? 'me' : '' },
      avatar(c, c.leader?.name, 'sm'),
      h('button', { class: 'linkish', onclick: () => briefing(c.id), title: 'Open briefing' },
        h('b', {}, c.leader?.name ?? c.name),
        h('span', { class: 'small muted' }, `${c.short} · ${human ? (isMine ? 'your cabinet' : c.players.map((p) => p.name).join(', ')) : c.leader?.ready ? 'virtual · profile persona' : 'virtual · generic'}`)),
      status);
  }));
}

function policiesInForce(c) {
  const w = state.world;
  const items = [];
  for (const [d, t] of Object.entries(w.tariffs[c] ?? {})) items.push(['tariff', `${t}% tariff on ${countryOf(d).short}`]);
  for (const x of w.controls[c] ?? []) items.push(['exportControl', `${chainMeta(x.chain).name} export controls → ${x.target === 'ALL' ? 'non-club' : countryOf(x.target).short}`]);
  for (const k of w.bans[c] ?? []) {
    const leak = w.leak?.[c]?.[k];
    items.push(['forcedLaborBan', `Forced-labor ban: ${k === 'all' ? 'all chains' : chainMeta(k).name}${leak ? ` (${Math.round(leak * 100)}% leaking)` : ''}`]);
  }
  if (w.laws[c]) items.push(['dueDiligence', 'Due-diligence law in force']);
  if (w.club.includes(c)) items.push(['joinClub', `Minerals club (${w.club.map((m) => countryOf(m).short).join(', ')})`]);
  for (const [k, n] of Object.entries(w.stockpile[c] ?? {})) items.push(['stockpile', `${chainMeta(k).name} stockpile (${n})`]);
  for (const [d, t] of Object.entries(w.tariffs)) if (t[c]) items.push(['warn', `${countryOf(d).short} charges you ${t[c]}%`]);
  for (const [d, list] of Object.entries(w.controls)) for (const x of list) if (x.target === c || (x.target === 'ALL' && !(w.club.includes(c) && w.club.includes(d)))) items.push(['warn', `${countryOf(d).short} controls ${chainMeta(x.chain).name} exports to you`]);
  return items.length
    ? h('ul', { class: 'in-force' }, items.map(([ic, t]) => h('li', { class: ic === 'warn' ? 'warn' : '' }, icon(ic, 14), t)))
    : h('p', { class: 'muted small' }, 'No policies in force yet.');
}

// ---------- game theory panel ----------
function matrixPanel() {
  const m = state.matrix;
  if (!m) return null;
  const me = countryOf(myCountry());
  const rv = countryOf(m.rival);
  const isNash = (i, j) => m.nash.some(([a, b]) => a === i && b === j);
  const cell = (i, j) => {
    const v = m.cells[i][j];
    return h('td', { class: `mx-cell${isNash(i, j) ? ' nash' : ''}${m.best[0] === i && m.best[1] === j ? ' best' : ''}` },
      h('span', { class: `mx-you ${v.you >= 0 ? 'pos' : 'neg'}` }, fmt(v.you)),
      h('span', { class: `mx-them ${v.them >= 0 ? 'pos' : 'neg'}` }, fmt(v.them)),
      isNash(i, j) ? h('span', { class: 'mx-tag' }, 'Nash') : null);
  };
  return h('section', { class: 'panel stack matrix-panel' },
    h('div', { class: 'spread' },
      h('div', {}, h('div', { class: 'eyebrow' }, icon('matrix', 14), ' Strategic analysis'), h('h3', {}, `Your standoff with ${rv.name}`)),
      h('span', { class: 'badge cat' }, m.kind)),
    h('table', { class: 'matrix' },
      h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'mx-axis' }, `${me.short} ↓  ${rv.short} →`)),
        h('th', {}, 'Escalate', h('div', { class: 'small muted' }, m.moves.them[0])),
        h('th', {}, 'Cooperate', h('div', { class: 'small muted' }, m.moves.them[1])))),
      h('tbody', {},
        h('tr', {}, h('th', {}, 'Escalate', h('div', { class: 'small muted' }, m.moves.you[0])), cell(0, 0), cell(0, 1)),
        h('tr', {}, h('th', {}, 'Cooperate', h('div', { class: 'small muted' }, m.moves.you[1])), cell(1, 0), cell(1, 1)))),
    h('div', { class: 'mx-legend small' },
      h('span', {}, h('i', { class: 'sw you' }), `${me.short} score change`), h('span', {}, h('i', { class: 'sw them' }), `${rv.short} score change`),
      h('span', {}, h('i', { class: 'sw nash' }), 'Nash equilibrium'), h('span', {}, h('i', { class: 'sw best' }), 'Best joint outcome')),
    h('details', { class: 'more' }, h('summary', {}, 'What does this mean?'),
      h('p', { class: 'small' }, m.advice),
      h('p', { class: 'small muted' }, 'Payoffs: simulated change in overall score two rounds ahead, other countries holding course. Retaliation and trust carry over into later rounds.')));
}

// ---------- guided flow ----------
/**
 * One step on screen at a time: a step bar, the step's content and back/next buttons.
 * steps: [{ id, label, icon, render, done, next }] where next (optional) replaces the default next button.
 */
function guided(key, steps, startAt = 0) {
  if (ui.flow.key !== key) ui.flow = { key, i: startAt, shown: null, autoRivals: false };
  const i = Math.max(0, Math.min(ui.flow.i, steps.length - 1));
  const go = (k) => {
    ui.flow.i = k;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  ui.flowGo = (id) => go(Math.max(0, steps.findIndex((s) => s.id === id)));
  const st = steps[i];
  const enter = ui.flow.shown !== `${key}:${i}`;
  ui.flow.shown = `${key}:${i}`;
  const nav = h('nav', { class: 'flow-nav', 'aria-label': 'Steps' },
    steps.map((s, k) => h('button', {
      class: `flow-step${k === i ? ' now' : ''}${s.done || k < i ? ' done' : ''}`, 'aria-current': k === i ? 'step' : null,
      onclick: () => go(k),
    }, h('b', {}, s.done && k !== i ? '✓' : k + 1), h('span', {}, s.label))));
  const nextStep = steps[i + 1];
  const foot = h('div', { class: 'flow-foot' },
    i > 0 ? h('button', { class: 'ghost', onclick: () => go(i - 1) }, `← ${steps[i - 1].label}`) : h('span'),
    st.next !== undefined ? st.next : nextStep ? h('button', { class: 'primary', onclick: () => go(i + 1) }, `${nextStep.label} →`) : h('span'));
  return [nav, h('div', { class: `flow-body${enter ? ' enter' : ''}` }, st.render()), foot];
}

/** Every policy a country enacted, from the round reports (optionally only the first n reports). */
function movesOf(cid, n = Infinity) {
  return (state.reports ?? []).slice(0, n).flatMap((r) => (r.headlines ?? []).filter((x) => x.country === cid && x.kind === 'policy'));
}
const doctrineFor = (cid, n) => doctrine(movesOf(cid, n), state.static.actions);

/** Your doctrine as a card: radar, title, and what it means. */
function doctrineCard(c, { ghostN = null, title = 'Your doctrine', compact = false } = {}) {
  const d = doctrineFor(c);
  const ghost = ghostN != null ? doctrineFor(c, ghostN).axes : null;
  return h('section', { class: 'panel doctrine', style: `--cc:${countryOf(c).color}` },
    h('div', { class: 'eyebrow' }, icon('person', 14), ` ${title}`),
    h('div', { class: 'doc-body' },
      radar(d.axes, { size: 190, color: countryOf(c).color, ghost }),
      h('div', { class: 'doc-copy' },
        h('b', { class: 'doc-title' }, d.title),
        h('p', { class: 'small muted' }, d.text),
        compact ? null : h('p', { class: 'small' }, 'Your choices build this. Each response shows how it moves you.'))));
}

/** Briefing narration: the crisis, your worst exposure, your move. */
function briefBeats(c) {
  const e = state.event;
  const top = watchItems()[0];
  return [
    { big: e.title, small: firstSentence(e.text), graphic: orb(e.art ?? 'warn', 'bad'), tone: 'bad' },
    top
      ? { big: `${top.kind}: ${top.stat} ${top.what}`, small: `${top.text} · ${chainMeta(top.chain).name}`, graphic: bigNum(top.stat, top.sev >= 3 ? 'bad' : 'warn'), tone: top.sev >= 3 ? 'bad' : 'warn' }
      : { big: 'Your supply looks clear.', small: 'For now. Hidden tiers can still bite.', graphic: orb('check', 'good'), tone: 'good' },
    { big: `Your move: pick 1 of ${state.event?.territory ? 4 : 3} cards.`, small: state.event?.territory ? 'Three responses or the territory card. Read the clues: payoffs are revealed after you lock in.' : 'Read the clues: payoffs are revealed after you lock in.', graphic: orb('target', 'info') },
  ];
}

/** Supply narration: your weakest chain and how much of it you can see. */
function supplyBeats() {
  const v = viewFor();
  const [cid, info] = Object.entries(v.chains).sort((a, b) => a[1].security - b[1].security)[0];
  const ch = chainMeta(cid);
  const sec = Math.round(info.security);
  return [
    { big: `Weakest link: ${ch.name}`, small: `Supply security ${sec} of 100 · ${Math.round(info.concentration * 100)}% from one foreign supplier.`, graphic: bigNum(String(sec), sec < 45 ? 'bad' : 'warn'), tone: sec < 45 ? 'bad' : 'warn' },
    { big: ['You only see your direct suppliers.', 'You can see two tiers down.', 'You can see all the way to the mine.'][info.depth], small: 'Hidden tiers can hide forced labor and chokepoints.', graphic: orb('audit', info.depth === 2 ? 'good' : 'warn'), tone: info.depth === 2 ? 'good' : 'warn' },
    { big: 'Spin the globe. Hover a pillar.', small: 'Tall pillars are big producers. Red pulses are labor-rights risks.', graphic: orb('globe', 'info') },
  ];
}

/** Your leader on deck: portrait, codename, doctrine, scores, rank, agenda and timer. */
function leaderHud(c, timer) {
  const me = countryOf(c);
  const m = state.world.metrics[c];
  const rows = currentRatings();
  const rank = placeOf(rows, c);
  const d = doctrineFor(c);
  return h('div', { class: 'leader-hud', style: `--cc:${me.color}` },
    holo(me, me.leader?.name, 'lg', { you: true }),
    h('div', { class: 'lh-id' },
      h('span', { class: 'eyebrow' }, `Round ${state.round + 1} / ${state.totalRounds} · ${state.event?.category ?? ''}`),
      h('b', { class: 'lh-name' }, state.you?.name ?? 'Commander'),
      h('span', { class: 'lh-sub' }, `${me.name} cabinet · `, h('em', {}, d.title))),
    h('div', { class: 'mb-metrics' }, ['prosperity', 'security', 'transparency', 'ethics'].map((k) =>
      withTip(h('span', { class: 'mb-m', style: `--mc:${METRIC_COLORS[k]};--v:${m[k]}` }, h('span', { class: 'mb-ring' }, h('b', { class: 'mono' }, m[k].toFixed(0))), h('small', {}, { prosperity: 'Prosperity', security: 'Security', transparency: 'Transparency', ethics: 'Ethics' }[k])),
        () => [h('strong', {}, METRIC_LABELS[k]), h('div', {}, `${m[k].toFixed(1)} of 100`)]))),
    h('span', { class: 'mb-rank' }, h('small', {}, 'Rank'), h('b', {}, `#${rank}`), h('small', {}, `of ${rows.length}`)),
    state.myAgenda ? withTip(h('span', { class: `mb-agenda ${state.myAgenda.met ? 'met' : ''}` }, icon('target', 14), state.myAgenda.met ? 'Mandate on track' : 'Secret mandate'), () => [h('strong', {}, 'Your secret mandate'), h('div', {}, state.myAgenda.text)]) : null,
    timer);
}

/** Compact always-visible status: round, crisis, your four scores, rank and timer. */
function missionBar(c, timer) {
  if (c) return leaderHud(c, timer);
  const m = c ? state.world.metrics[c] : null;
  const rows = c ? currentRatings() : [];
  const rank = c ? placeOf(rows, c) : 0;
  const me = c ? countryOf(c) : null;
  return h('div', { class: 'mission-bar', style: me ? `--cc:${me.color}` : '' },
    h('div', { class: 'mb-event' },
      h('span', { class: 'eyebrow' }, `Round ${state.round + 1} / ${state.totalRounds}`),
      h('b', {}, state.event?.title ?? '')),
    c ? h('div', { class: 'mb-metrics' }, ['prosperity', 'security', 'transparency', 'ethics'].map((k) =>
      withTip(h('span', { class: 'mb-m' }, h('i', { class: 'mdot', style: `background:${METRIC_COLORS[k]}` }), h('small', {}, METRIC_LABELS[k]), h('b', { class: 'mono' }, m[k].toFixed(1))),
        () => [h('strong', {}, METRIC_LABELS[k]), h('div', {}, `${m[k].toFixed(1)} of 100`)]))) : null,
    c ? h('span', { class: 'mb-rank' }, h('small', {}, 'Rank'), h('b', {}, `#${rank}`), h('small', {}, `of ${rows.length}`)) : null,
    c && state.myAgenda ? withTip(h('span', { class: `mb-agenda ${state.myAgenda.met ? 'met' : ''}` }, icon('target', 14), state.myAgenda.met ? 'Agenda on track' : 'Agenda not yet'), () => [h('strong', {}, 'Secret agenda'), h('div', {}, state.myAgenda.text)]) : null,
    timer);
}

// ---------- decide ----------
function renderDecide() {
  const c = myCountry();
  const timer = state.deadline ? h('div', { class: 'timer', id: 'timer' }, '') : null;
  queueMicrotask(tickTimer);
  const locked = !!state.myDecision;
  const key = `decide:${state.code}:${state.round}`;
  if (ui.flow.key !== key) {
    ui.showHand = false;
    ui.chosenBeat = null;
    if (c) ui.flow = { key, i: 0, shown: null, autoRivals: false };
  }
  const leaders = () => h('div', { class: 'panel stack' }, h('h3', {}, 'Leaders'), leaderRoster(),
    state.you?.isHost ? h('button', { class: 'ghost', style: 'width:100%', onclick: () => send({ type: 'resolve' }) }, 'Resolve the round now (host)') : null);
  if (!c) {
    return h('div', { class: 'stack flow' }, missionBar(null, timer), ...guided(key, [
      { id: 'brief', label: 'Briefing', render: () => h('div', { class: 'flow-2' }, intelCard(), leaders()) },
      { id: 'supply', label: 'Supply chains', render: () => supplyPanel(null) },
    ]));
  }
  const ev = state.event;
  const played = state.world.history.length - 1;
  // Pawns move on their own when the next crisis is drawn: from last round's square to this one's.
  const hopKey = `${state.code}:decide:${state.round}`;
  const hopNow = played >= 1 && ui.boardHop !== hopKey;
  ui.boardHop = hopKey;
  const prevVp = hopNow ? previousVp(played) : {};
  const pawns = currentRatings().map((x) => ({ country: countryOf(x.country), pos: vpOf(x.total, played), vp: vpOf(x.total, played), from: hopNow ? prevVp[x.country] : undefined, mine: x.country === c }));
  const myVp = pawns.find((p) => p.mine)?.vp ?? 0;
  const globeHost = h('div', { class: 'board-globe' });
  requestAnimationFrame(() => globeHost.isConnected && ev && createGlobe(globeHost, {
    countries: state.countries, start: [ev.focus[0] - 40, 12], target: ev.focus, autoRotate: false, zoom: 1.05, interactive: true, label: `Globe: ${ev.place}`,
    ...globeData(viewFor(), [ui.chain], c, state.countries, state.static.chains, 26),
    flags: territoryFlags(c),
  }));
  const held = heldTerritories();
  if (held.length) globeHost.append(h('div', { class: 'terr-legend' }, h('b', {}, icon('territory', 12), ' Held territories'),
    held.map((x) => h('span', { class: `tl-row${x.holder.id === c ? ' mine' : ''}`, style: `--cc:${x.holder.color}` }, h('i', {}), `${x.t.name}: ${x.holder.short}${x.mode === 'seize' ? ' (by force)' : ''}`))));
  ui.inspectSupply = () => openSheet('Your supply chain', h('div', { class: 'stack' }, narrator(supplyBeats(), { key: `${key}:supply` }), disruptionWatch(), supplyPanel(null)));
  const openRivals = () => openSheet('Your rivals', h('div', { class: 'stack' }, h('div', { class: 'flow-2' }, matrixPanel() ?? h('div'), leaders()), doctrineCard(c)));

  const pendingOp = state.myDecision?.ops?.find((x) => x.score == null);
  const waitingOn = state.countries.filter((x) => x.control === 'human' && !x.locked && x.id !== c);
  const rv = countryOf(state.matrix?.rival && state.matrix.rival !== c ? state.matrix.rival : c === 'CN' ? 'US' : 'CN');
  const beats = locked
    ? [pendingOp
        ? { big: 'Run your operation.', small: `The round waits for your ${pendingOp.kind === 'customs' ? 'customs check' : 'ownership trace'}.`, graphic: orb(pendingOp.kind === 'customs' ? 'doc' : 'network', 'warn'), tone: 'warn' }
        : waitingOn.length
          ? { big: `Waiting for ${waitingOn.map((x) => x.short).join(', ')}…`, small: 'Cards are face down until everyone plays.', graphic: orb('clock', 'info'), tone: 'info' }
          : { big: 'All cards are down. Revealing…', small: 'Every leader played at once.', graphic: orb('check', 'good'), tone: 'good' }]
    : ui.chosenBeat ? [ui.chosenBeat] : briefBeats(c);
  const n = narrator(beats, { key: `${key}:${locked ? 'wait' : 'turn'}` });
  ui.narr = n;

  const runOp = () => { document.querySelectorAll('.op-overlay').forEach((x) => x.remove()); ui.opOpen = false; maybeRunOp(); };
  // Right under the instruction, so you never have to scroll to find it.
  const opNow = locked && pendingOp
    ? h('button', { class: 'primary big lock-btn op-now', onclick: runOp }, icon(pendingOp.kind === 'customs' ? 'doc' : 'network', 16), ` Run the ${pendingOp.kind === 'customs' ? 'customs check' : 'ownership trace'} →`)
    : null;
  const playBtn = locked
    ? (pendingOp
        ? h('button', { class: 'primary big lock-btn', onclick: runOp }, 'Run operation')
        : state.you?.isHost ? h('button', { class: 'ghost', onclick: () => send({ type: 'resolve' }) }, 'Force the reveal (host)') : h('span', { class: 'small muted' }, 'Waiting for the other leaders…'))
    : h('button', { class: 'primary big lock-btn', onclick: () => {
        const max = state.actionsPerRound;
        if (draft.slots.length < max && draft.slots[0]?.type !== 'territory') return toast('Pick a card from your hand first', true);
        send({ type: 'submit', actions: draft.slots });
        const after = doctrine([...movesOf(c), ...draft.slots], state.static.actions);
        signOrder({ country: countryOf(c), name: state.you?.name ?? 'Commander', round: state.round, lines: draft.slots.map((a) => `${actionDef(a.type).label}: ${describe(a)}`), doctrineTitle: after.title });
      } }, icon('check', 16), ' Play card');

  return h('div', { class: 'stack game' },
    missionBar(c, timer),
    turnBar(locked ? 'reveal' : 'play', `Round ${state.round + 1} of ${state.totalRounds}`),
    h('div', { class: 'table-top' },
      gameBoard({ pawns, center: globeHost, caption: `You: ${myVp} pts` }),
      h('div', { class: 'stack side' }, ev ? crisisCard(ev, { key, round: state.round + 1, total: state.totalRounds }) : null, locked ? null : situationStrip(), n, opNow)),
    locked ? faceOff(countryOf(c), state.you?.name ?? 'You', rv, { a: doctrineFor(c).title, b: rv.control === 'human' ? 'human cabinet' : 'virtual leader · thinking' }) : null,
    h('div', { class: 'hand-area' }, h('div', { class: 'hand-label' }, icon('doc', 14), locked ? ' Your played card' : ' Your hand · hover a card, click to choose'), policyDesk(c)),
    h('div', { class: 'flow-foot' },
      h('div', { class: 'row' },
        h('button', { class: 'ghost', onclick: () => ui.inspectSupply() }, icon('globe', 15), ' Supply chain'),
        h('button', { class: 'ghost', onclick: openRivals }, icon('matrix', 15), ' Rivals'),
        h('button', { class: 'ghost', onclick: () => briefing(c) }, icon('intel', 15), ' Dossier'),
        !locked && state.event?.dilemma && ui.showHand ? h('button', { class: 'ghost', onclick: () => { ui.showHand = false; render(); } }, icon('doc', 15), ` Back to the ${state.event?.territory ? 4 : 3} cards`) : null),
      playBtn));
}

/** A pop-up sheet for secondary screens (supply chain, rivals). */
function openSheet(title, body) {
  document.querySelector('.sheet')?.remove();
  const close = () => el.remove();
  const el = h('div', { class: 'modal sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onclick: (e) => e.target === el && close() },
    h('div', { class: 'modal-panel stack' },
      h('div', { class: 'spread' }, h('h2', {}, title), h('button', { class: 'ghost', onclick: close }, 'Close ✕')),
      body));
  document.body.append(el);
}

/** Everything currently broken or risky in your own supply, most severe first. */
const SHORT_M = { prosperity: 'Money', security: 'Supply', transparency: 'Visibility', ethics: 'Ethics' };
const firstSentence = (txt = '') => (txt.match(/^.*?[.!?](\s|$)/)?.[0] ?? txt).trim();

/** Everything currently broken or risky in your own supply, most severe first. */
function watchItems() {
  const v = viewFor();
  const items = [];
  const pc = (x) => `${Math.round(x * 100)}%`;
  for (const n of v.nodes) {
    if (n.owner === v.country || n.share < 0.03) continue;
    const where = `${n.label}, ${n.ownerName}`;
    if (n.status === 'controlled') items.push({ sev: 3, kind: 'Cut off', chain: n.chain, stat: '0%', what: 'flowing', text: where, icon: 'exportControl' });
    else if (n.status === 'disrupted') items.push({ sev: n.a < 0.6 ? 3 : 2, kind: 'Disrupted', chain: n.chain, stat: pc(n.a), what: 'running', text: where, icon: 'storm' });
    if (n.risk >= state.static.riskHigh && n.a > 0) {
      if (n.status === 'leaking') items.push({ sev: 2, kind: 'Ban leaking', chain: n.chain, stat: pc(n.leak ?? 0), what: 'slips through', text: where, icon: 'forcedLaborBan' });
      else if (n.status !== 'banned') items.push({ sev: n.flagged ? 3 : 2, kind: n.flagged ? 'Exposed' : 'Labor risk', chain: n.chain, stat: pc(n.risk), what: 'labor risk', text: where, icon: 'person' });
    }
  }
  for (const f of v.hidden) {
    if (f.share >= 0.1) items.push({ sev: 1, kind: 'Hidden', chain: f.chain, stat: pc(f.share), what: 'unseen', text: `${chainMeta(f.chain).stages[f.stage]}, ${chainMeta(f.chain).name}`, icon: 'audit' });
  }
  return items.sort((a, b) => b.sev - a.sev);
}

/** The top risks in your supply, as big numbers. */
function disruptionWatch() {
  const items = watchItems();
  const shown = items.slice(0, 4);
  return h('div', { class: 'watch' },
    h('div', { class: 'spread' }, h('h4', {}, 'Your weak spots'), h('span', { class: 'small muted' }, items.length ? `${items.length} found` : 'All clear')),
    items.length
      ? h('ul', { class: 'watch-big' }, shown.map((it) => h('li', { class: `sev-${it.sev}` },
          h('button', { class: 'wb', title: 'Show this chain', onclick: () => { ui.chain = it.chain; ui.inspectSupply?.(); } },
            h('span', { class: 'wb-stat mono' }, it.stat), h('span', { class: 'wb-what' }, it.what),
            h('span', { class: 'wb-text' }, h('b', {}, it.kind), h('span', {}, icon(it.chain, 13), ` ${it.text}`))))))
      : h('p', { class: 'small muted' }, 'Nothing broken that you can see.'),
    items.length > shown.length ? h('p', { class: 'small muted' }, `+${items.length - shown.length} more on the map`) : null);
}

function defaultParams(def, c) {
  const a = { type: def.id };
  const others = state.countries.filter((x) => x.id !== c);
  const lowest = [...others].sort((x, y) => (state.world.trust[c][x.id] ?? 50) - (state.world.trust[c][y.id] ?? 50))[0];
  for (const p of def.params) {
    if (p === 'target' || p === 'targetOrAll') a.target = state.matrix?.rival ?? lowest.id;
    if (p === 'chain' || p === 'chainOrAll') a.chain = ui.chain;
    if (p === 'stage') a.stage = 0;
    if (p === 'territory') a.territory = state.event?.territory?.id ?? state.static.territories[0].id;
    if (p === 'mode') a.mode = 'deal';
  }
  return a;
}

function paramControls(a, c, onChange) {
  const def = actionDef(a.type);
  const sel = (label, value, options, key, num = false) => h('label', { class: 'field inline' }, label,
    h('select', { onchange: (e) => { a[key] = num ? Number(e.target.value) : e.target.value; onChange(); } },
      options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))));
  const others = state.countries.filter((x) => x.id !== c).map((x) => [x.id, x.name]);
  const chains = state.static.chains.map((x) => [x.id, x.name]);
  return def.params.map((p) => {
    if (p === 'target') return sel('Country', a.target, others, 'target');
    if (p === 'targetOrAll') return sel('Against', a.target, [...others, ['ALL', 'Everyone outside the club']], 'target');
    if (p === 'chain') return sel('Chain', a.chain, chains, 'chain');
    if (p === 'chainOrAll') return sel('Chain', a.chain, [...chains, ['all', 'All chains']], 'chain');
    if (p === 'stage') return sel('Stage', a.stage, chainMeta(a.chain).stages.map((t, i) => [i, t]), 'stage', true);
    if (p === 'territory') return sel('Territory', a.territory, state.static.territories.map((t) => [t.id, `${t.name} (${t.place})`]), 'territory');
    if (p === 'mode') return sel('How', a.mode, [['deal', 'By deal'], ['seize', 'By force']], 'mode');
    return null;
  });
}

const OP_OF = { forcedLaborBan: 'Customs check', audit: 'Ownership trace', dueDiligence: 'Ownership trace' };

function policyDesk(c) {
  const key = `${state.code}:${state.round}:${c}`;
  if (draft.key !== key) {
    draft = { key, slots: [] };
    ui.preview = null;
  }
  const locked = state.myDecision;
  const slots = locked ? locked.actions : draft.slots;
  const max = state.actionsPerRound;
  const box = h('section', { class: 'panel policy-desk' });
  const previewBox = h('div', { class: 'preview-box' });

  const requestPreview = () => paintPreview();
  // No forecasts: the clues that decide how well each policy lands. Virtual leaders read the same ones.
  const paintPreview = () => fill(previewBox, situationClues(c, locked ? locked.actions : draft.slots));
  ui.repaintPreview = paintPreview;

  const redraw = () => {
    fill(box, ...deskContent());
    box.classList.toggle('custom', !!(ui.showHand || !state.event?.dilemma || locked));
  };
  const dilemma = state.event?.dilemma;
  const rival = state.matrix?.rival && state.matrix.rival !== c ? state.matrix.rival : c === 'CN' ? 'US' : 'CN';
  const optActions = (o) => o.actions.map((a) => (a.target === '$rival' ? { ...a, target: rival } : { ...a }));
  const same = (a, b) => a.length === b.length && a.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i]));
  const dilemmaBox = h('div', { class: 'dilemma' });
  const paintDilemma = () => {
    if (!dilemma || locked) return fill(dilemmaBox);
    fill(dilemmaBox,
      h('div', { class: 'dl-opts' }, dilemma.options.map((o, i) => {
        const acts = optActions(o);
        const chosen = same(draft.slots, acts);
        // No forecast: how well a response works depends on the situation. Read the clues.
        const weigh = clueHints(acts);
        const beat = () => ({ big: o.label, small: `${o.text}${weigh.length ? ` Weigh: ${weigh.join(' · ')}.` : ''}`, graphic: orb(acts[0]?.type ?? 'target', 'info'), tone: 'info' });
        const suit = suitOf(o.tag);
        return h('button', {
          class: `dl-card pc suit-${suit.id}${chosen ? ' chosen' : ''}`, 'data-tilt': '', style: `--k:${i}`,
          onmouseenter: () => ui.narr?.say(beat()),
          onfocus: () => ui.narr?.say(beat()),
          onmouseleave: () => ui.narr?.say(ui.chosenBeat),
          onclick: () => {
            draft.slots.splice(0, draft.slots.length, ...acts.map((x) => ({ ...x })));
            ui.showHand = false;
            ui.chosenBeat = { ...beat(), big: `You picked: ${o.label}`, small: 'Check the clues, then hit Play card. The reveal explains how it worked out.' };
            ui.narr?.say(ui.chosenBeat);
            redraw();
            requestPreview();
          },
        },
        pcCorner(RANKS[i] ?? String(i + 1), suit.glyph, 'tl'),
        h('div', { class: 'dl-top' }, h('span', { class: 'dl-tag' }, o.tag)),
        h('b', { class: 'dl-label' }, o.label),
        h('span', { class: 'dl-icons' }, acts.map((a) => h('span', { title: `${actionDef(a.type).label}: ${describe(a)}` }, icon(a.type, 22)))),
        h('span', { class: 'dl-text small' }, o.text),
        h('span', { class: 'dl-shift' }, shiftOf(acts, state.static.actions)),
        pcCorner(RANKS[i] ?? String(i + 1), suit.glyph, 'br'));
      }), state.event?.territory ? territoryCardEl(state.event.territory) : null));
  };
  const SHORT3 = { prosperity: 'Pros', security: 'Sec', ethics: 'Eth', transparency: 'Trans' };
  /** The territory card: take it by deal or by force. Values up front; ally objections and risks flagged. */
  const territoryCardEl = (t) => {
    const name = (d) => countryOf(d).short;
    const metric = { prosperity: 'Prosperity', security: 'Security', ethics: 'Ethics' };
    const fx = (d, sign = '+') => Object.entries(d).map(([m, v]) => `${v > 0 ? sign : ''}${v} ${metric[m] ?? m}`).join(', ');
    const allyLine = t.objectors.length
      ? `${t.objectors.map(name).join(' and ')}, your ${t.objectors.length > 1 ? 'allies' : 'ally'}, ${t.objectors.length > 1 ? 'have' : 'has'} a stake here. They will object every round you hold it. You may lose more than you gain.`
      : 'None of your allies has a stake here.';
    const status = t.holder ? (t.holder === c ? 'Yours' : `Held by ${name(t.holder)}${t.holderMode === 'seize' ? ' (by force)' : ''}`) : 'Unclaimed';
    const beat = (mode) => {
      const m = t.modes.find((x) => x.mode === mode);
      const risks = t.risks.map((r) => `${r.name} (${r.level[mode]} risk${r.canLose ? ', could cost you control' : ''})`).join('; ');
      return { big: `${mode === 'seize' ? 'Seize' : 'Deal for'} ${t.name}`, small: `${t.pitch} Each round you hold it: ${fx(m.gain)}. Up front: ${fx(m.take)}. ${allyLine} Risks: ${risks}.`, graphic: orb(t.kind === 'chokepoint' ? 'ship' : 'mine', t.objectors.length ? 'warn' : 'info'), tone: t.objectors.length ? 'warn' : 'info' };
    };
    const modeBtn = (m) => {
      const acts = [{ type: 'territory', territory: t.id, mode: m.mode }];
      const chosen = same(draft.slots, acts);
      return h('button', {
        class: `terr-mode ${m.mode}${chosen ? ' chosen' : ''}`, disabled: !m.open,
        title: m.open ? '' : t.holder === c ? 'You already hold it' : 'Only force can take a held territory',
        onmouseenter: () => ui.narr?.say(beat(m.mode)), onfocus: () => ui.narr?.say(beat(m.mode)), onmouseleave: () => ui.narr?.say(ui.chosenBeat),
        onclick: (e) => {
          e.stopPropagation();
          draft.slots.splice(0, draft.slots.length, ...acts);
          ui.showHand = false;
          ui.chosenBeat = { ...beat(m.mode), big: `You picked: ${m.mode === 'seize' ? 'seize' : 'a deal for'} ${t.name}`, small: 'This is your whole turn. Check the risks and your allies, then hit Play card.' };
          ui.narr?.say(ui.chosenBeat);
          redraw();
        },
      },
      h('b', {}, m.mode === 'seize' ? (t.holder && t.holder !== c ? 'Force' : 'Seize') : 'Deal'),
      ...Object.entries(m.gain).map(([k, v]) => h('small', { class: 'pos' }, `+${Math.round(v)} ${SHORT3[k]}`)),
      ...Object.entries(m.take).map(([k, v]) => h('small', { class: 'neg' }, `${Math.round(v)} ${SHORT3[k]}`)));
    };
    return h('div', { class: `dl-card pc suit-star terr-card${t.objectors.length ? ' contested' : ''}`, 'data-tilt': '', style: `--k:${dilemma?.options.length ?? 3}`, tabindex: '0', onmouseenter: () => ui.narr?.say(beat('deal')) },
      pcCorner('★', '', 'tl'),
      h('div', { class: 'dl-top' }, h('span', { class: 'dl-tag' }, t.kind === 'chokepoint' ? 'Chokepoint' : 'Mineral region'), h('span', { class: 'terr-status small' }, status)),
      h('b', { class: 'dl-label' }, t.name),
      h('span', { class: 'terr-place small' }, icon(t.kind === 'chokepoint' ? 'ship' : 'mine', 13), ` ${t.place}`),
      h('div', { class: 'terr-cap' }, h('span', { class: 'pos' }, 'each round held'), ' · ', h('span', { class: 'neg' }, 'cost up front')),
      h('div', { class: 'terr-modes' }, t.modes.map(modeBtn)),
      h('div', { class: `terr-ally small ${t.objectors.length ? 'bad' : 'good'}` }, t.objectors.length ? `⚠ Against ${t.objectors.map(name).join(' & ')}'s interests (ally)` : '✓ No ally objects'),
      h('ul', { class: 'terr-risks' }, t.risks.map((r) => h('li', { class: `lvl-${r.level.deal}` }, h('i', {}), r.name))),
      pcCorner('★', '', 'br'));
  };
  ui.repaintDilemma = paintDilemma;
  const deskContent = () => {
    const slotEls = Array.from({ length: max }, (_, i) => {
      const a = slots[i];
      if (!a) return h('div', { class: 'slot empty' }, h('span', { class: 'slot-n' }, i + 1), 'Select a policy card');
      const def = actionDef(a.type);
      const op = locked?.ops?.find((x) => x.i === i || x.also?.includes(i));
      return h('div', { class: 'slot' },
        h('div', { class: 'spread' },
          h('span', { class: 'slot-title' }, h('span', { class: 'slot-n' }, i + 1), icon(a.type, 16), def.label),
          locked ? null : h('button', { class: 'link', onclick: () => { draft.slots.splice(i, 1); redraw(); requestPreview(); } }, 'Remove')),
        locked ? h('div', { class: 'small muted' }, describe(a)) : h('div', { class: 'slot-params' }, paramControls(a, c, () => { redraw(); requestPreview(); })),
        h('div', { class: 'row small muted' },
          def.cost ? h('span', {}, `Cost −${def.cost} Prosperity`) : h('span', {}, 'No direct cost'),
          OP_OF[a.type] ? h('span', { class: 'op-badge' }, icon(OP_OF[a.type] === 'Customs check' ? 'doc' : 'network', 12), op ? (op.score == null ? ` ${OP_OF[a.type]} pending` : ` ${OP_OF[a.type]} ${Math.round(op.score * 100)}%`) : ` Triggers ${OP_OF[a.type].toLowerCase()}`) : null));
    });
    const groups = ['All', ...new Set(state.static.actions.map((x) => x.group))];
    const hand = locked ? null : h('div', { class: 'hand-wrap' },
      h('div', { class: 'seg' }, groups.map((g) => h('button', { class: ui.group === g ? 'on' : '', onclick: () => { ui.group = g; redraw(); } }, g))),
      h('div', { class: 'hand' }, state.static.actions.filter((x) => ui.group === 'All' || x.group === ui.group).map((def) => {
        const chosen = draft.slots.filter((x) => x.type === def.id).length;
        const full = draft.slots.length >= max;
        return h('button', {
          class: `pcard${chosen ? ' chosen' : ''}`, disabled: full && !chosen, 'data-group': def.group, 'data-tilt': '',
          onclick: () => {
            // Taking a territory is the whole turn.
            if (def.id === 'territory' || draft.slots.some((x) => x.type === 'territory')) draft.slots.splice(0);
            if (draft.slots.length >= max || (chosen && def.id !== 'invest')) return;
            draft.slots.push(defaultParams(def, c));
            redraw();
            requestPreview();
          },
        },
        h('div', { class: 'pc-top' }, h('span', { class: 'pc-ico' }, icon(def.id, 20)), h('span', { class: 'pc-group' }, def.group), def.cost ? h('span', { class: 'pc-cost mono' }, `−${def.cost}`) : null),
        h('b', { class: 'pc-name' }, def.label),
        h('span', { class: 'pc-blurb' }, def.blurb),
        OP_OF[def.id] ? h('span', { class: 'op-badge' }, icon(OP_OF[def.id] === 'Customs check' ? 'doc' : 'network', 12), ` ${OP_OF[def.id]}`) : null,
        h('span', { class: 'pc-mark', 'aria-hidden': 'true' }, icon(def.id, 88, 'ico')));
      })));
    const pendingOp = locked?.ops?.find((x) => x.score == null);
    paintDilemma();
    const showHand = !locked && (ui.showHand || !dilemma);
    const handToggle = locked || !dilemma ? null : h('button', { class: `hand-toggle${showHand ? ' on' : ''}`, 'aria-expanded': String(showHand), onclick: () => { ui.showHand = !ui.showHand; redraw(); } },
      icon('doc', 15), showHand ? ' Hide the policy cards' : ` Build your own plan from ${state.static.actions.length} policy cards`, h('span', { class: 'caret' }, showHand ? '▴' : '▾'));
    return [
      dilemmaBox,
      h('div', { class: 'desk-grid' },
        h('div', { class: 'stack' },
          h('div', { class: 'spread' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Your plan'), h('h2', {}, `${Math.min(slots.length, max)} of ${max} policies`))),
          ...(showHand || locked ? slotEls : [h('div', { class: 'plan-chips' }, slots.length
            ? slots.map((a) => h('span', { class: 'plan-chip' }, icon(a.type, 18), h('span', {}, h('b', {}, actionDef(a.type).label), h('small', {}, describe(a)))))
            : h('span', { class: 'muted' }, 'Pick a response above.'))]),
          locked
            ? h('div', { class: 'locked-box' },
                h('b', {}, pendingOp ? 'Operation pending' : `Locked in by ${locked.lockedBy}`),
                pendingOp
                  ? h('button', { class: 'primary', onclick: () => { ui.opOpen = false; maybeRunOp(); } }, 'Run operation')
                  : h('button', { class: 'link', onclick: () => { draft.slots = locked.actions.map((x) => ({ ...x })); ui.flow.autoRivals = false; send({ type: 'unsubmit' }); } }, 'Change'))
            : h('div', { class: `ready-hint ${draft.slots.length >= max ? 'ok' : ''}` },
                draft.slots.length >= max ? '✓ Ready. Lock it in from the bar below.' : `Pick a response above, or choose ${max - draft.slots.length} more policy card${max - draft.slots.length > 1 ? 's' : ''}.`)),
        previewBox),
      handToggle,
      showHand ? hand : null,
    ];
  };
  redraw();
  paintPreview();
  return box;
}

/** Short clue phrases that matter for these policies (shown when you hover a card). */
function clueHints(acts) {
  const sit = state.situation;
  if (!sit) return [];
  const pc = (v) => `${Math.round(v * 100)}%`;
  const name = (k) => chainMeta(k)?.name ?? k;
  const trust = (t) => `${countryOf(t).short} trust ${Math.round(sit.trust[t] ?? 50)}${sit.hitBy.includes(t) ? ', hit you last round' : ''}`;
  const out = [];
  for (const a of acts) {
    const x = a.chain && sit.chains[a.chain];
    if (a.type === 'stockpile') out.push(`${name(a.chain)} ${x.disrupted ? 'disrupted' : 'flowing'}, ${x.stock ? 'already stockpiled' : 'no stockpile'}`);
    else if (a.type === 'invest') out.push(`${sit.roundsLeft} rounds left, treasury ${Math.round(sit.prosperity)}`);
    else if (a.type === 'forcedLaborBan') out.push(`${name(a.chain)}: ${x.flagged ? `flagged supplier provides ${pc(x.flaggedShare ?? 0)} of those imports` : 'no flagged foreign supplier'}`);
    else if (a.type === 'audit') out.push(`${name(a.chain)} ${pc(x.mapped)} mapped`);
    else if (a.type === 'dueDiligence') out.push(`your chains ${pc(sit.mappedAll)} mapped, treasury ${Math.round(sit.prosperity)}`);
    else if (['tariff', 'exportControl', 'diplomacy', 'liftTariffs'].includes(a.type) && a.target && a.target !== 'ALL') out.push(trust(a.target));
    else if (a.type === 'joinClub') out.push(`club has ${sit.club.length || 'no'} member${sit.club.length === 1 ? '' : 's'}`);
  }
  return [...new Set(out)];
}

/** One-glance situation strip for the play screen. */
function situationStrip() {
  const sit = state.situation;
  if (!sit) return null;
  const chip = (text, tone = '') => h('span', { class: `clue-tag ${tone}` }, text);
  const crisis = state.static.chains.filter((k) => sit.chains[k.id].crisis);
  const t = Math.round(sit.trust[sit.rival] ?? 50);
  return h('div', { class: 'sit-strip' },
    h('span', { class: 'sit-l' }, icon('intel', 13), ' Situation'),
    chip(`${sit.roundsLeft} rounds left`, sit.roundsLeft <= 1 ? 'bad' : sit.roundsLeft >= 4 ? 'good' : ''),
    chip(`Treasury ${Math.round(sit.prosperity)}`, sit.prosperity < 50 ? 'bad' : sit.prosperity >= 55 ? 'good' : ''),
    chip(`${countryOf(sit.rival).short} trust ${t}`, t < 45 ? 'bad' : t >= 60 ? 'good' : ''),
    chip(`Club: ${sit.club.length || 'empty'}`, sit.club.length >= 3 ? 'good' : ''),
    ...(sit.holdings ?? []).map((x) => chip(`You hold ${state.static.territories.find((t) => t.id === x.id)?.name}`, 'good')),
    ...crisis.map((k) => {
      const x = sit.chains[k.id];
      return chip(`${k.name}: ${[x.disrupted ? 'disrupted' : 'flowing', x.stock ? 'stockpiled' : 'no stockpile', x.flagged ? 'flagged' : null, `${Math.round(x.mapped * 100)}% mapped`].filter(Boolean).join(', ')}`, x.disrupted || x.flagged ? 'warn' : '');
    }),
    h('span', { class: 'sit-links' },
      h('button', { class: 'link small', onclick: () => openSheet('Read the situation', situationClues(myCountry(), [])) }, 'All clues'),
      state.event?.dilemma && !ui.showHand ? h('button', { class: 'link small', onclick: () => { ui.showHand = true; render(); } }, 'Build your own plan') : null));
}

/**
 * The clues that decide how well a policy lands (shared/world/fit.js reads exactly these).
 * Rows that matter for the policies in your plan are highlighted.
 */
function situationClues(c, plan = []) {
  const sit = state.situation;
  if (!sit) return h('div', { class: 'muted small' }, 'Policies locked in.');
  const types = new Set(plan.map((a) => a.type));
  const planChains = new Set(plan.map((a) => a.chain).filter(Boolean));
  const has = (...t) => t.some((x) => types.has(x));
  const pc = (v) => `${Math.round(v * 100)}%`;
  const tag = (text, tone) => h('span', { class: `clue-tag ${tone}` }, text);
  const row = (hot, label, ...tags) => h('div', { class: `clue${hot ? ' hot' : ''}` }, h('span', { class: 'clue-l' }, label), h('span', { class: 'clue-tags' }, tags));
  const rv = countryOf(sit.rival);
  const trust = Math.round(sit.trust[sit.rival] ?? 50);
  const chains = state.static.chains.map((k) => {
    const x = sit.chains[k.id];
    return row(planChains.has(k.id) || (x.crisis && !plan.length), h('span', {}, icon(k.id, 14), ` ${k.name}`),
      x.disrupted ? tag('Disrupted', 'bad') : tag('Flowing', 'good'),
      x.stock ? tag('Stockpiled', 'good') : tag('No stockpile', 'muted'),
      x.flagged ? tag('Flagged source', 'bad') : null,
      tag(`${pc(x.mapped)} mapped`, x.mapped < 0.5 ? 'warn' : 'muted'),
      x.dependency >= 0.55 ? tag(`${pc(x.dependency)} from one supplier`, 'warn') : null,
      x.crisis ? tag('In this crisis', 'warn') : null);
  });
  return h('div', { class: 'clues stack' },
    h('div', { class: 'spread' }, h('b', {}, 'Read the situation'), h('span', { class: 'small muted' }, 'No forecasts: these decide what works')),
    row(has('invest'), 'Rounds left', tag(String(sit.roundsLeft), sit.roundsLeft <= 1 ? 'bad' : sit.roundsLeft >= 4 ? 'good' : 'muted'),
      h('small', { class: 'muted' }, sit.roundsLeft <= 1 ? ' too late for new plants' : sit.roundsLeft >= 4 ? ' time for slow bets' : '')),
    row(has('invest', 'dueDiligence', 'tariff', 'exportControl'), 'Treasury (Prosperity)', tag(String(Math.round(sit.prosperity)), sit.prosperity < 50 ? 'bad' : sit.prosperity >= 55 ? 'good' : 'muted')),
    row(has('tariff', 'exportControl', 'diplomacy', 'liftTariffs'), `Main rival: ${rv.short}`,
      tag(`trust ${trust}`, trust < 45 ? 'bad' : trust >= 60 ? 'good' : 'muted'),
      sit.hitBy.includes(sit.rival) ? tag('hit you last round', 'bad') : null),
    row(has('joinClub'), 'Minerals club', tag(sit.club.length ? `${sit.club.length} member${sit.club.length > 1 ? 's' : ''}` : 'empty', sit.club.length >= 3 ? 'good' : sit.club.length ? 'muted' : 'bad'), sit.inClub ? tag('you’re in', 'good') : null),
    row(has('dueDiligence', 'audit'), 'Supply chains mapped', tag(pc(sit.mappedAll), sit.mappedAll < 0.55 ? 'warn' : 'good')),
    ...chains,
    h('div', { class: 'small muted' }, 'Rivals play at the same time. What they choose changes how trade moves land.'));
}

const barStyle = (v, max) => {
  const w = Math.min(50, (Math.abs(v) / max) * 50);
  return v >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`;
};

function describe(a) {
  const def = actionDef(a.type);
  const parts = [];
  if (a.chain) parts.push(a.chain === 'all' ? 'all chains' : chainMeta(a.chain).name);
  if (a.stage != null) parts.push(chainMeta(a.chain).stages[a.stage]);
  if (a.target) parts.push(a.target === 'ALL' ? 'everyone outside the club' : countryOf(a.target).name);
  return parts.length ? parts.join(' · ') : def.blurb;
}

function tickTimer() {
  const el = document.getElementById('timer');
  if (!el || !state?.deadline) return;
  const left = Math.max(0, Math.ceil((state.deadline - (Date.now() + clockOffset)) / 1000));
  fill(el, icon('clock', 15), ` ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  el.classList.toggle('low', left <= 15);
}
setInterval(tickTimer, 250);

// ---------- resolve ----------
function deliberationCard(d) {
  const c = countryOf(d.country);
  return h('div', { class: 'delib', style: `--cc:${c.color}` },
    h('div', { class: 'delib-head' }, avatar(c, d.leader, 'sm'),
      h('div', { class: 'grow' }, h('b', {}, d.leader), h('div', { class: 'small muted' }, `${c.name} · ${d.persona === 'profile' ? d.personaLabel : 'generic strategy (profile pending)'}`)),
      h('span', { class: 'badge cat' }, icon('intel', 12), ' read the clues')),
    h('div', { class: 'delib-opts' }, d.options.map((o, i) => h('div', { class: `dopt${i === d.choice ? ' chosen' : ''}` },
      h('span', { class: 'dopt-text' }, o.label ? h('b', {}, `${o.label}: `) : null, o.text.join(' + ')),
      h('span', { class: 'dopt-track' }, h('span', { class: 'dopt-fill', style: `width:${Math.max(2, o.p * 100).toFixed(1)}%` })),
      h('span', { class: 'mono small' }, `${Math.round(o.p * 100)}%`),
      withTip(h('span', { class: `mono small ${o.eu >= 0 ? 'pos' : 'neg'}` }, fmt(o.eu)), () => [
        h('strong', {}, o.text.join(' + ')),
        h('div', {}, 'How the leader read the clues (it can misjudge, like anyone):'),
        ...['prosperity', 'security', 'transparency', 'ethics'].map((m) => h('div', { class: 'tip-row' }, h('span', {}, METRIC_LABELS[m]), h('b', {}, fmt(o.d[m])))),
        h('div', { class: 'tip-muted' }, 'Its first read of the situation plus its leanings. The final pick uses the same skill as every other seat.'),
      ])))),
    h('div', { class: 'small muted' }, 'Bars: how strongly this leader’s instincts pulled toward each card. Highlighted: what it played after weighing the hand like every other seat.'));
}

function renderResolve() {
  const r = state.report;
  const c = myCountry();
  const e = state.static.events.find((x) => x.id === r.event);
  const last = state.round + 1 >= state.totalRounds;

  const feed = h('ol', { class: 'feed' });
  let i = 0;
  for (const cc of state.countries) {
    const items = r.headlines.filter((hl) => hl.country === cc.id);
    const ctrl = r.control[cc.id];
    feed.append(h('li', { class: `feed-item${cc.id === c ? ' me' : ''}`, style: `animation-delay:${0.12 * i++}s;--cc:${cc.color}` },
      h('div', { class: 'feed-head' }, avatar(cc, cc.leader?.name, 'xs'), h('b', {}, cc.name),
        h('span', { class: 'small muted' }, ctrl === 'human' ? 'players' : ctrl === 'idle' ? 'did not decide in time' : 'virtual leader')),
      items.length ? h('ul', {}, items.map((hl) => h('li', {}, icon(hl.type, 14), ` ${hl.text}`, hl.note ? h('span', { class: 'small muted' }, ` · ${hl.note}`) : null))) : h('div', { class: 'small muted' }, 'No new policy.')));
  }

  const profile = r.profileMoves.map((pm) => h('div', { class: 'panel profile-move' },
    h('div', { class: 'eyebrow' }, icon('person', 14), ` Profile-driven move · ${pm.leader}`),
    h('h3', { class: 'pm-title' }, pm.text),
    h('div', { class: 'row' }, h('span', { class: 'badge cat' }, pm.pattern), h('span', { class: 'small muted' }, `Profile scenario: ${pm.scenario}. Drawn from the profile’s odds at today’s pressures.`)),
    oddsBars(pm.odds, pm.choice),
    h('div', { class: 'small muted' }, pm.options.map((o, k) => `${'ABCD'[k]}: ${o.text}`).join(' · '))));

  const ops = c && r.opResults?.[c]?.length
    ? h('div', { class: 'panel stack' }, h('h3', {}, 'Your operations'),
        r.opResults[c].map((o) => h('div', { class: 'op-line' }, icon(o.kind === 'customs' ? 'doc' : 'network', 16),
          h('span', { class: 'grow' }, `${o.kind === 'customs' ? 'Customs document check' : 'Beneficial-ownership trace'} · ${chainMeta(o.chain).name}`),
          h('b', { class: 'mono' }, o.missed ? 'not run (25%)' : `${Math.round(o.score * 100)}%`))))
    : null;

  const adj = r.adjustments.filter((a) => !a.reason.endsWith('(cost)'));
  const prevRanks = previousRanks();
  const nextBtn = () => state.you?.isHost
    ? h('button', { class: 'accent big', onclick: () => send({ type: 'next' }) }, last ? 'See final results →' : 'Next crisis →')
    : h('span', { class: 'muted small' }, 'Waiting for the host to continue…');
  const minds = [...(r.deliberations?.length ? [h('div', { class: 'panel stack' },
    h('div', {}, h('div', { class: 'eyebrow' }, icon('dice', 14), ' Inside the virtual leaders’ heads'), h('h3', {}, 'Monte Carlo deliberations')),
    h('p', { class: 'small muted' }, 'Virtual leaders play fair: they choose from the same cards, run operations with uneven results like a person, and every one plays its hand at the same skill level, so no seat has an edge.'),
    h('div', { class: 'delib-grid' }, r.deliberations.map(deliberationCard)))] : []), ...profile];
  const steps = [
    { id: 'world', label: 'Reveal',
      render: () => {
        const detail = h('div', { class: 'panel stack seat-detail' });
        const showSeat = (st) => {
          document.querySelectorAll('.rt-seat.picked').forEach((x) => x.classList.remove('picked'));
          document.querySelector(`.rt-seat[data-cid="${st.country.id}"]`)?.classList.add('picked');
          const ctrl = r.control[st.country.id];
          fill(detail,
            h('div', { class: 'row' }, holo(st.country, st.country.leader?.name, 'md', { you: st.mine }),
              h('div', {}, h('b', {}, st.country.leader?.name ?? st.country.name), h('div', { class: 'small muted' }, `${st.country.name} · ${ctrl === 'human' ? (st.mine ? 'your cabinet' : 'human cabinet') : ctrl === 'idle' ? 'missed the deadline' : 'virtual leader'}`))),
            st.moves.length ? h('ul', { class: 'seat-moves' }, st.moves.map((m) => h('li', {}, icon(m.type, 15), ` ${m.text}`, m.note ? h('span', { class: 'small muted' }, ` · ${m.note}`) : null))) : h('p', { class: 'small muted' }, 'No new policy this round.'),
            h('div', { class: 'spread small' }, h('span', { class: 'muted' }, 'Overall score this round'), h('b', { class: `mono ${st.delta >= 0 ? 'pos' : 'neg'}` }, fmt(st.delta))));
        };
        const seats = state.countries.map((cc) => ({
          country: cc, mine: cc.id === c,
          delta: state.world.metrics[cc.id].score - r.before[cc.id].score,
          moves: r.headlines.filter((hl) => hl.country === cc.id && (hl.kind === 'policy' || hl.kind === 'territory')),
        }));
        const tableEl = roundTable(seats, { onPick: showSeat });
        requestAnimationFrame(() => showSeat(seats.find((x) => x.mine) ?? seats[0]));
        const best = [...seats].sort((a, b) => b.delta - a.delta);
        const mine = seats.find((x) => x.mine);
        const tableBeats = [
          { big: `${best[0].country.name} gained the most: ${fmt(best[0].delta)}`, small: best[0].moves.map((m) => m.text).join(' + ') || 'Held course.', graphic: holo(best[0].country, best[0].country.leader?.name, 'xl'), tone: 'good' },
          mine ? { big: `You: ${fmt(mine.delta)} this round`, small: mine.moves.map((m) => m.text).join(' + '), graphic: bigNum(fmt(mine.delta), mine.delta >= 0 ? 'good' : 'bad', mine.delta >= 0 ? 'up' : 'down'), tone: mine.delta >= 0 ? 'good' : 'bad' } : null,
          { big: `${best[best.length - 1].country.name} lost the most: ${fmt(best[best.length - 1].delta)}`, small: 'Click any seat to see what they did.', graphic: holo(best[best.length - 1].country, best[best.length - 1].country.leader?.name, 'xl'), tone: 'bad' },
        ].filter(Boolean);
        return h('div', { class: 'stack' }, narrator(tableBeats, { key: `res:${state.code}:${state.round}:table` }), h('div', { class: 'flow-2 wide-left' },
          h('div', { class: 'panel stack' }, h('div', {}, h('div', { class: 'eyebrow' }, icon('person', 14), ' Click a seat')), tableEl),
          h('div', { class: 'stack' }, detail,
          ops,
          adj.length ? h('div', { class: 'panel stack' }, h('h3', {}, 'Fallout'),
            h('ul', { class: 'fallout-big' }, Object.values(adj.reduce((g, a) => {
              const k = `${a.reason}|${a.metric}|${a.delta}`;
              (g[k] ??= { ...a, who: [] }).who.push(a.country);
              return g;
            }, {})).map((g) => h('li', { class: g.delta < 0 ? 'down' : 'up' },
              h('span', { class: 'fb-num mono' }, fmt(g.delta)), h('span', { class: 'fb-m' }, METRIC_LABELS[g.metric]),
              h('span', { class: 'fb-why' }, g.reason, h('span', { class: 'fb-who' }, g.who.length === state.countries.length ? h('span', { class: 'mini-chip all' }, 'Everyone') : g.who.map((x) => chip(countryOf(x)))))))))
            : h('div', { class: 'panel muted small' }, 'No extra fallout this round.')),
          minds.length ? h('details', { class: 'more panel' }, h('summary', {}, 'Inside the virtual leaders’ heads'), ...minds) : null));
      } },
    { id: 'board', label: 'Standings',
      render: () => h('div', { class: 'stack' }, narrator(c ? [...resultBeats(c, r, prevRanks), ...boardBeats(c)] : boardBeats(c), { key: `res:${state.code}:${state.round}:board` }),
        whyPanel(r.why),
        medalsRow(r),
        h('div', { class: 'flow-2' },
        h('div', { class: 'panel stack' }, h('h3', {}, 'The podium'), podium(currentRatings().map((x) => ({ country: countryOf(x.country), total: x.total, place: x.place, mine: x.country === c })))),
        h('div', { class: 'panel stack' }, h('h3', {}, 'Leadership rating so far'), ratingTable(true, prevRanks))),
        c ? h('div', { class: 'flow-2 wide-left' }, h('div', { class: 'panel stack' }, h('h3', {}, 'Your scores this round'), kpiRow(c, r.before)), doctrineCard(c, { ghostN: Math.max(0, (state.reports?.length ?? 1) - 1), title: 'Your doctrine: now vs before', compact: true })) : null),
      next: nextBtn() },
  ].filter(Boolean);
  const cheerKey = `${state.code}:${state.round}`;
  if (c && ui.cheered !== cheerKey) {
    ui.cheered = cheerKey;
    const rows = currentRatings();
    const nowRank = placeOf(rows, c);
    const climbed = prevRanks && prevRanks[c] > nowRank;
    const medal = ['score', 'ethics', 'security', 'transparency'].some((m) => {
      const ids = state.countries.map((x) => x.id);
      const d = (cid) => state.world.metrics[cid][m] - r.before[cid][m];
      return ids.reduce((b, cid) => (d(cid) > d(b) ? cid : b), ids[0]) === c;
    });
    if (climbed || medal || nowRank === 1) setTimeout(() => confetti(), 1700);
  }
  const fk = `resolve:${state.code}:${state.round}`;
  const phase = 'reveal';
  return h('div', { class: 'stack flow game' },
    h('div', { class: 'mission-bar resolve-bar' },
      h('div', { class: 'mb-event' }, h('span', { class: 'eyebrow' }, `Round ${state.round + 1} of ${state.totalRounds} · results`), h('b', {}, e.title)),
      nextBtn()),
    turnBar(phase, `Round ${state.round + 1} of ${state.totalRounds}`),
    ...guided(fk, steps));
}

/** After the reveal: what each response card would have scored against what everyone really played, and why. */
function whyPanel(why) {
  if (!why?.cards?.length) return null;
  const scores = why.cards.map((x) => x.score);
  const best = scores.indexOf(Math.max(...scores));
  const mine = why.played;
  const verdict = mine === best
    ? 'You read the situation right: your card was the best play this round.'
    : mine >= 0
      ? `“${why.cards[best].label}” would have done ${fmt(scores[best] - scores[mine])} better.`
      : `You built your own plan. Of the cards in your hand, “${why.cards[best].label}” would have scored best.`;
  return h('section', { class: 'panel stack why' },
    h('div', { class: 'spread' }, h('h3', {}, 'Why it played out'), h('span', { class: 'small muted' }, 'Each card vs. what your rivals actually did')),
    h('p', { class: `why-verdict ${mine === best ? 'good' : 'warn'}` }, verdict),
    why.cards.some((x) => x.territory) ? h('p', { class: 'small muted' }, 'Scores are for this round only. A territory you keep pays again every round, and its risks and your allies’ objections come back every round too.') : null,
    h('div', { class: 'why-cards' }, why.cards.map((x, i) => h('article', { class: `why-card${i === best ? ' best' : ''}${i === mine ? ' mine' : ''}` },
      h('div', { class: 'spread' }, h('span', { class: 'dl-tag' }, x.tag), h('b', { class: `mono ${x.score >= 0 ? 'pos' : 'neg'}` }, fmt(x.score))),
      h('b', {}, x.label),
      h('div', { class: 'why-badges' }, i === mine ? h('span', { class: 'chip' }, 'You played') : null, i === best ? h('span', { class: 'chip good' }, '★ Best this round') : null),
      h('ul', { class: 'why-reasons' }, x.reasons.map((y) => h('li', { class: y.good ? 'good' : 'bad' }, y.why)))))));
}

/** Results narration: your rank, what hit you hardest, any medal. */
function resultBeats(c, r, prevRanks) {
  const rows = currentRatings();
  const rank = placeOf(rows, c);
  const before = prevRanks?.[c];
  const moved = before ? before - rank : 0;
  const m = state.world.metrics[c];
  const changes = ['prosperity', 'security', 'transparency', 'ethics'].map((k) => [k, m[k] - r.before[c][k]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const [bk, bv] = changes[0];
  const why = r.adjustments.find((a) => a.country === c && a.metric === bk && !a.reason.endsWith('(cost)'))?.reason;
  const j = r.why?.judgment;
  const beats = [
    j != null ? { big: `Judgment this round: ${fmt(j)}`, small: j >= 3 ? 'Among the best moves in your hand. It counts straight toward your rating.' : j <= -3 ? 'One of the weaker moves in your hand. The panel below shows what would have worked.' : 'A middling call compared with the rest of your hand.', graphic: bigNum(fmt(j), j >= 0 ? 'good' : 'bad', j >= 0 ? 'up' : 'down'), tone: j >= 1 ? 'good' : j <= -1 ? 'bad' : 'warn' } : null,
    { big: rank === 1 ? (rows.filter((x) => x.place === 1).length > 1 ? 'You’re tied for the lead.' : 'You lead the world.') : `You are #${rank} of ${rows.length}.`, small: moved > 0 ? `Up ${moved} place${moved > 1 ? 's' : ''}.` : moved < 0 ? `Down ${-moved} place${moved < -1 ? 's' : ''}.` : rank === 1 ? 'Hold on to it.' : `${countryOf(rows[0].country).name} leads.`, graphic: bigNum(`#${rank}`, rank <= 2 ? 'good' : rank >= 6 ? 'bad' : 'warn', moved > 0 ? 'up' : moved < 0 ? 'down' : null), tone: rank <= 2 ? 'good' : rank >= 6 ? 'bad' : 'warn' },
    Math.abs(bv) >= 0.1 ? { big: `${METRIC_LABELS[bk]} ${fmt(bv)}`, small: why ?? 'Your biggest change this round.', graphic: bigNum(fmt(bv), bv >= 0 ? 'good' : 'bad', bv >= 0 ? 'up' : 'down'), tone: bv >= 0 ? 'good' : 'bad' } : null,
    { big: `Your doctrine: ${doctrineFor(c).title}`, small: doctrineFor(c).text, graphic: radar(doctrineFor(c).axes, { size: 120, color: countryOf(c).color, labels: false }), tone: 'info' },
  ];
  return beats.filter(Boolean);
}

/** Leaderboard narration. */
function boardBeats(c) {
  const rows = currentRatings();
  const lead = countryOf(rows[0].country);
  const leaders = rows.filter((x) => (x.place ?? 1) === 1);
  const me = c ? rows.find((x) => x.country === c) : null;
  const others = leaders.filter((x) => x.country !== c).map((x) => countryOf(x.country).short);
  const runnerUp = rows.find((x) => (x.place ?? 1) > 1);
  const left = state.totalRounds - state.round - 1;
  return [
    leaders.length > 1
      ? { big: `${leaders.map((x) => countryOf(x.country).short).join(' & ')} share the lead.`, small: `Tied on rating (${fmt(rows[0].total)}) and best calls.`, graphic: orb('trophy', 'good'), tone: 'good' }
      : { big: `${lead.name} leads.`, small: `Rating ${fmt(rows[0].total)}.`, graphic: holo(lead, lead.leader?.name, 'xl'), tone: 'good' },
    me && (me.place ?? 1) > 1
      ? me.total === rows[0].total
        ? { big: 'Level on points with the leader.', small: `${countryOf(rows[0].country).short} has more best calls. ${left} rounds left.`, graphic: bigNum('0.0', 'warn'), tone: 'warn' }
        : { big: `You are ${(rows[0].total - me.total).toFixed(1)} points behind.`, small: `${left} rounds left to close it.`, graphic: bigNum((rows[0].total - me.total).toFixed(1), 'warn'), tone: 'warn' }
      : null,
    me && (me.place ?? 1) === 1
      ? { big: others.length ? 'You share the lead.' : 'Stay on top.', small: others.length ? `Tied with ${others.join(' & ')}. Win a round outright to pull clear.` : `Your lead: ${((me.total - (runnerUp?.total ?? me.total))).toFixed(1)} points.`, graphic: orb('trophy', 'good'), tone: 'good' }
      : null,
  ].filter(Boolean);
}

/** Playing-card dress for the hand: rank and suit in two corners, like a real deck. */
const RANKS = ['A', 'K', 'Q', 'J'];
const SUITS = {
  heart: { id: 'heart', glyph: '♥', tags: ['Ethics first', 'Transparency', 'Targeted'] },
  diamond: { id: 'diamond', glyph: '♦', tags: ['Resilience', 'Stockpile', 'Buffer', 'Growth'] },
  club: { id: 'club', glyph: '♣', tags: ['Alliance', 'Diplomacy', 'De-escalate', 'Cooperate'] },
  spade: { id: 'spade', glyph: '♠', tags: ['Escalate'] },
};
const suitOf = (tag) => Object.values(SUITS).find((x) => x.tags.includes(tag)) ?? SUITS.diamond;
const pcCorner = (rank, glyph, where) => h('span', { class: `pc-corner ${where}`, 'aria-hidden': 'true' }, h('b', {}, rank), glyph ? h('i', {}, glyph) : null);

/** Territories someone holds, with their holder, for the globe and its key. */
function heldTerritories() {
  const held = state.world?.territories ?? {};
  return (state.static.territories ?? []).filter((t) => held[t.id]?.holder).map((t) => ({ t, holder: countryOf(held[t.id].holder), mode: held[t.id].mode }));
}
const territoryFlags = (c) => heldTerritories().map((x) => ({ lon: x.t.loc[0], lat: x.t.loc[1], color: x.holder.color, label: x.holder.short, force: x.mode === 'seize', mine: x.holder.id === c }));

/** Each country's board square before the latest round was scored. */
function previousVp(played) {
  const hist = state.world.history;
  const rows = hist.length >= 3 ? leadershipRatings({ history: hist.slice(0, -1), spent: state.world.spent ?? {} }, {}) : state.countries.map((x) => ({ country: x.id, total: 0 }));
  return Object.fromEntries(rows.map((x) => [x.country, vpOf(x.total, played - 1)]));
}

/** Rank of every country before this round's results (null in round 1). */
function previousRanks() {
  const hist = state.world.history;
  if (hist.length < 3) return null;
  const rows = leadershipRatings({ history: hist.slice(0, -1), spent: state.world.spent ?? {} }, {});
  return Object.fromEntries(rows.map((x, i) => [x.country, x.place ?? i + 1]));
}

function moveBadge(now, before) {
  if (!before || before === now) return h('span', { class: 'mv flat' }, '–');
  return before > now ? h('span', { class: 'mv up' }, `▲${before - now}`) : h('span', { class: 'mv down' }, `▼${now - before}`);
}

function standingHero(c, prevRanks) {
  const rows = currentRatings();
  const i = rows.findIndex((x) => x.country === c);
  const me = rows[i];
  const lead = rows[0];
  const place = me.place ?? i + 1;
  const shared = rows.filter((x) => (x.place ?? 0) === place).length > 1;
  const runnerUp = rows.find((x) => (x.place ?? 1) > 1);
  const gap = place === 1 ? (runnerUp ? me.total - runnerUp.total : 0) : lead.total - me.total;
  const rank = h('b', { class: 'sh-rank' }, shared ? '=' : '#', h('span', {}, String(place)));
  return h('section', { class: 'panel standing', style: `--cc:${countryOf(c).color}` },
    h('div', { class: 'sh-main' }, h('div', { class: 'eyebrow' }, 'Your standing'), rank, h('span', { class: 'muted' }, `of ${rows.length}`), moveBadge(place, prevRanks?.[c])),
    h('div', { class: 'sh-side' },
      h('div', {}, h('span', {}, 'Leadership rating'), h('b', { class: 'mono' }, fmt(me.total))),
      h('div', {}, h('span', {}, place === 1 ? 'Lead over the chasers' : 'Behind the leader'), h('b', { class: 'mono' }, fmt(Math.abs(gap)))),
      h('div', {}, h('span', {}, 'Rounds left'), h('b', { class: 'mono' }, String(state.totalRounds - state.round - 1)))),
    h('p', { class: 'sh-note small' }, place === 1 ? (shared ? 'You share the lead. Win a round outright to pull clear.' : 'You lead the world. Everyone is coming for you.') : `${countryOf(lead.country).short} leads. Close the gap of ${Math.abs(gap).toFixed(1)}.`));
}

/** Round medals: who did best (and worst) on each front this round. */
function medalsRow(r) {
  const now = state.world.metrics;
  const before = r.before;
  const ids = state.countries.map((x) => x.id);
  const d = (cid, m) => now[cid][m] - before[cid][m];
  const top = (m, sign = 1) => ids.reduce((best, cid) => (sign * d(cid, m) > sign * d(best, m) ? cid : best), ids[0]);
  const medals = [
    ['trophy', 'Crisis manager', 'Biggest overall gain', 'score', 1],
    ['person', 'Clean hands', 'Best Ethics move', 'ethics', 1],
    ['intel', 'Supply guardian', 'Best Supply security move', 'security', 1],
    ['audit', 'Open book', 'Best Transparency move', 'transparency', 1],
    ['warn', 'Hardest hit', 'Biggest overall loss', 'score', -1],
  ].map(([ic, title, sub, m, sign]) => {
    const cid = top(m, sign);
    const cc = countryOf(cid);
    const mine = cid === myCountry();
    return h('div', { class: `medal${sign < 0 ? ' bad' : ''}${mine ? ' mine' : ''}`, style: `--cc:${cc.color}`, 'data-tilt': '' },
      h('span', { class: 'medal-ico' }, icon(ic, 20)),
      h('b', {}, title), h('span', { class: 'small muted' }, sub),
      h('span', { class: 'medal-who' }, avatar(cc, cc.leader?.name, 'xs'), ` ${cc.short}`, mine ? h('span', { class: 'you-tag' }, 'You') : null),
      h('span', { class: `mono ${d(cid, m) >= 0 ? 'pos' : 'neg'}` }, fmt(d(cid, m))));
  });
  return h('section', { class: 'medals' }, medals);
}

/** Provisional (or final) Leadership ratings, computed from the public history. */
/** A seat's place in the standings; seats level on points and best calls share a place. */
function placeOf(rows, c) {
  const i = rows.findIndex((x) => x.country === c);
  return i < 0 ? 0 : rows[i].place ?? i + 1;
}

function currentRatings() {
  if (state.final?.ratings) return state.final.ratings;
  return leadershipRatings({ history: state.world.history, spent: state.world.spent ?? {} }, {});
}

function ratingTable(compact, prevRanks = null) {
  const rows = currentRatings();
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.total)));
  return h('table', { class: 'standings' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Leader'), h('th', { class: 'num', title: 'Rounds where you played the best move in your hand' }, 'Best calls'), h('th', { class: 'num', title: 'Each round: your move ranked against the other moves in your hand (best +3, worst −3)' }, 'Rating'))),
    h('tbody', {}, rows.map((x, k) => {
      const cc = countryOf(x.country);
      return h('tr', { class: x.country === myCountry() ? 'me' : '' },
        h('td', {}, h('span', { class: 'rank mono' }, x.place ?? k + 1), prevRanks ? moveBadge(x.place ?? k + 1, prevRanks[x.country]) : null, ' ', avatar(cc, cc.leader?.name, 'xs'), ` ${cc.short}`, cc.control === 'human' ? '' : h('span', { class: 'small muted' }, ' · virtual')),
        h('td', { class: 'num' }, `${x.bestCalls ?? 0}/${x.rounds ?? 0}`),
        h('td', { class: 'num' }, h('span', { class: 'rt-bar' }, h('i', { style: `width:${Math.max(0, (x.total / max) * 100)}%;background:${cc.color}` })), h('b', {}, fmt(x.total))));
    })));
}

// ---------- final ----------
function renderFinal() {
  const f = state.final;
  const hist = state.world.history;
  const start = hist[0].metrics;
  const win = f.ratings[0];
  const co = f.ratings.filter((x) => (x.place ?? 1) === 1);
  const winLine = co.length > 1 ? `${co.map((x) => countryOf(x.country).short).join(' & ')} share the win` : `${countryOf(win.country).short} wins`;
  const wc = countryOf(win.country);
  const series = state.countries.map((c) => ({
    id: c.id, name: c.short, color: c.color, emphasis: c.control === 'human',
    values: hist.map((x) => Math.round((x.metrics[c.id].score - start[c.id].score) * 10) / 10),
  }));
  const c = myCountry();
  const o = f.outcome;
  if (c && co.some((x) => x.country === c) && ui.cheered !== `final:${state.code}`) {
    ui.cheered = `final:${state.code}`;
    setTimeout(() => confetti(), 1900);
  }

  const again = () => h('div', { class: 'row' },
    state.you?.isHost
      ? h('button', { class: 'accent', onclick: () => restartGame(false) }, '↻ Play again')
      : h('span', { class: 'muted small' }, 'The host can start another game.'),
    state.you?.isHost ? h('button', { class: 'ghost', onclick: () => send({ type: 'lobby' }) }, 'Back to lobby') : null,
    h('button', { class: 'ghost', onclick: leaveRoom }, isP2PHost() ? 'Close room' : 'Leave room'));
  const steps = [
    { id: 'winner', label: 'The winner',
      render: () => h('div', { class: 'stack' },
        h('div', { class: 'game-over', style: `--cc:${wc.color}` }, h('span', {}, 'Game over'), h('b', {}, winLine), state.you?.isHost ? h('button', { class: 'primary big', onclick: () => restartGame(false) }, '↻ Play again') : null),
        narrator([
          { big: co.length > 1 ? `${winLine}.` : `${wc.leader?.name ?? wc.name} wins.`, small: `${co.length > 1 ? 'Tied on rating and best calls' : wc.name} · Leadership rating ${fmt(win.total)}.`, graphic: holo(wc, wc.leader?.name, 'xl'), tone: 'good' },
          c ? (() => { const k = placeOf(f.ratings, c); return { big: k === 1 ? (co.length > 1 ? 'That’s you. You share the win.' : 'That’s you. You won.') : `You finished #${k} of ${f.ratings.length}.`, small: `Your doctrine: ${doctrineFor(c).title}.`, graphic: bigNum(`#${k}`, k === 1 ? 'good' : k <= 3 ? 'warn' : 'bad'), tone: k === 1 ? 'good' : 'warn' }; })() : null,
          { big: o.title, small: firstSentence(o.text), graphic: orb('globe', 'info') },
        ].filter(Boolean), { key: `final:${state.code}` }),
        h('section', { class: 'winner', style: `--cc:${wc.color}` },
          h('div', { class: 'winner-main' },
            avatar(wc, wc.leader?.name, 'xl'),
            h('div', {},
              h('div', { class: 'eyebrow' }, icon('trophy', 14), co.length > 1 ? ` Co-leaders of the game · tied with ${co.slice(1).map((x) => countryOf(x.country).short).join(', ')}` : ' Leader of the game'),
              h('h1', {}, wc.leader?.name ?? wc.name),
              h('div', { class: 'muted' }, `${wc.name}${win.players.length ? ` · led by ${win.players.join(', ')}` : ' · virtual leader'}`),
              h('div', { class: 'comps' },
                h('div', { class: 'comp' }, h('span', { class: 'muted small' }, 'Best calls'), h('b', { class: 'mono' }, `${win.bestCalls} of ${win.rounds}`)),
                h('div', { class: 'comp' }, h('span', { class: 'muted small' }, 'Country change (not scored)'), h('b', { class: 'mono' }, fmt(win.gain))),
                h('div', { class: 'comp total' }, h('span', { class: 'muted small' }, 'Leadership rating'), h('b', { class: 'mono' }, fmt(win.total)))))),
          h('div', { class: 'outcome' },
            h('div', { class: 'eyebrow' }, icon('globe', 14), ' How the world ended up'),
            h('h2', {}, o.title), h('p', {}, o.text),
            h('div', { class: 'outcome-stats small' },
              h('span', {}, `Avg transparency ${o.stats.transparency}`), h('span', {}, `Avg ethics ${o.stats.ethics}`),
              h('span', {}, `Avg security ${o.stats.security}`), h('span', {}, `Trade barriers ${o.stats.barriers}`)))),
        h('div', { class: 'flow-2' },
          h('div', { class: 'panel stack' }, h('h3', {}, 'Final podium'), podium(f.ratings.map((x) => ({ country: countryOf(x.country), total: x.total, place: x.place, mine: x.country === c })))),
          c ? doctrineCard(c, { title: 'The leader you became' }) : h('div')),
        c ? h('div', { class: 'panel stack' }, h('h3', {}, `${countryOf(c).name} over the game`), kpiRow(c, start)) : null) },
    { id: 'ratings', label: 'Ratings',
      render: () => h('div', { class: 'flow-2' },
        h('div', { class: 'panel stack' }, h('h3', {}, 'Leadership ratings'), ratingTable(false),
          h('p', { class: 'small muted' }, 'Each round, your move is replayed against every other move in your hand, given what everyone else actually did, and ranked: the best move earns +3, the worst −3, the rest evenly between. Only your choices score. How your country fared (the final scores) is shown for context and never decides the winner. Seats level on rating and best calls share a place.')),
        h('div', { class: 'panel stack' }, h('h3', {}, 'Country scores (context, not scored)'), finalTable())) },
    { id: 'race', label: 'Score race',
      render: () => h('div', { class: 'panel' }, lineChart({ series, xLabels: hist.map((x) => (x.round ? `R${x.round}` : 'Start')), yLabel: 'Country score change since the start (context, not scored)', zeroLine: true })) },
    { id: 'play', label: 'How they played',
      render: () => h('div', { class: 'panel stack' },
        h('div', {}, h('div', { class: 'eyebrow' }, icon('matrix', 14), ' Game theory read-out'), h('h3', {}, 'How each leader played the repeated game')),
        h('div', { class: 'strat-grid' }, state.countries.map((cc) => {
          const sp = f.strategies[cc.id];
          const ag = f.agendas[cc.id];
          return h('div', { class: 'strat', style: `--cc:${cc.color}` },
            h('div', { class: 'row' }, avatar(cc, cc.leader?.name, 'xs'), h('b', {}, cc.short), h('span', { class: `badge ${sp.id === 'aggressor' ? 'warn' : sp.id === 'titfortat' ? '' : 'cat'}` }, sp.label)),
            h('div', { class: 'small' }, sp.text),
            cc.control === 'human' ? h('div', { class: 'small' }, icon('person', 13), ' Doctrine: ', h('b', {}, doctrineFor(cc.id).title)) : null,
            h('div', { class: 'small muted mono' }, `${sp.firstStrikes} first strikes · ${sp.retaliations} retaliations · ${sp.friendly} cooperative moves`),
            ag ? h('div', { class: `small agenda-line ${ag.met ? 'met' : 'missed'}` }, icon(ag.met ? 'check' : 'target', 13), ` Agenda: ${ag.text}`) : null);
        }))),
      next: again() },
  ];
  return h('div', { class: 'stack flow' },
    h('div', { class: 'mission-bar resolve-bar' },
      h('div', { class: 'mb-event' }, h('span', { class: 'eyebrow' }, 'Final assessment'), h('b', {}, co.length > 1 ? winLine : `${wc.leader?.name ?? wc.name} wins`)),
      again()),
    ...guided(`final:${state.code}`, steps));
}

function finalTable() {
  const m = state.world.metrics;
  return h('table', { class: 'standings' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Country'), ...['Prosperity', 'Security', 'Transparency', 'Ethics', 'Score'].map((t) => h('th', { class: 'num' }, t)))),
    h('tbody', {}, state.countries.map((c) => h('tr', { class: c.id === myCountry() ? 'me' : '' },
      h('td', {}, h('span', { class: 'cc-dot', style: `--cc:${c.color}` }), ` ${c.short}`),
      ...['prosperity', 'security', 'transparency', 'ethics', 'score'].map((k) => h('td', { class: 'num' }, m[c.id][k].toFixed(1)))))));
}

boot();
