import { fill, h, hideTip, withTip, countUp } from './dom.js';
import { detectMode, ServerTransport, HostTransport, GuestTransport } from './net.js';
import { World, METRIC_LABELS } from './shared/world/sim.js';
import { COUNTRIES, REGIONS, CHAINS, RISK_HIGH, NODES, ownerName } from './shared/world/data.js';
import { leadershipRatings } from './shared/world/scoring.js';
import { renderMap, mapLegend } from './viz/map.js';
import { renderTiers, inkOn } from './viz/tiers.js';
import { statTile, lineChart, oddsBars, METRIC_COLORS } from './viz/charts.js';
import { intelMap } from './viz/intel.js';
import { icon } from './viz/icons.js';
import { customsOp } from './ops/customs.js';
import { ownershipOp } from './ops/ownership.js';
import { avatar, openDossier } from './dossier.js';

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
    case 'preview':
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
  chain: 'battery', viewAs: 'US', homeChain: 0, supplyView: 'map', group: 'All',
  introSeen: new Set(), opOpen: false, preview: null, previewKey: null,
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
  const nameInput = h('input', { id: 'name', class: 'sig-input', maxlength: 24, placeholder: 'sign your name', 'aria-label': 'Your name', autocomplete: 'nickname', value: localStorage.getItem(NAME_KEY) || '' });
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

  const demo = new World();
  const demoView = demo.view('US', true);
  const mapBox = h('div', { class: 'hero-map' });
  const caption = h('div', { class: 'hero-caption' });
  const stages = h('div', { class: 'stage-row' });
  const drawDemo = () => {
    const chain = CHAINS[ui.homeChain % CHAINS.length];
    fill(mapBox, renderMap({ view: { ...demoView, country: null }, chain: chain.id, countries: COUNTRIES, regions: REGIONS, chainMeta: chain, riskHigh: RISK_HIGH, compact: true }));
    fill(caption, ...CHAINS.map((ch, i) => h('button', {
      class: `chain-pill${ch.id === chain.id ? ' on' : ''}`, 'aria-pressed': String(ch.id === chain.id),
      onclick: () => { ui.homeChain = i; drawDemo(); restart(); },
    }, icon(ch.id, 15), ` ${ch.name}`, ch.id === chain.id ? h('i', { class: 'pill-timer' }) : null)));
    fill(stages, chain.stages.map((st, i) => h('span', { class: 'stage-step' }, h('b', { class: 'mono' }, `0${i + 1}`), st)));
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

  const feature = (n, title, text) => h('div', { class: 'feature' }, h('span', { class: 'feature-n' }, n), h('b', {}, title), h('span', {}, text));
  const title = h('h1', { class: 'masthead-title' }, h('span', {}, 'Supply Chain Disruption'));
  fitToWidth(title);
  return h('div', { class: 'stack home' },
    h('section', { class: 'masthead' },
      h('div', { class: 'masthead-kicker' },
        h('span', {}, 'Global supply chains'), h('span', {}, 'Disruption · Ethical sourcing · Trade policy'), h('span', {}, 'A multiplayer strategy game')),
      title,
      h('div', { class: 'masthead-cols' },
        h('p', { class: 'caps justify' }, 'Every battery, magnet, chip and solar panel starts in a mine. Somewhere between the mine and the market, something is breaking.'),
        h('div', { class: 'sign-col' },
          h('label', { class: 'signature' }, h('span', { class: 'caps' }, 'By:'), nameInput),
          presetCode
            ? h('div', { class: 'stack tight' },
                h('div', { class: 'row' }, codeInput, h('button', { class: 'primary grow', onclick: join }, `Join room ${presetCode}`)),
                h('button', { class: 'ghost', onclick: create }, 'Create a new room'))
            : h('div', { class: 'stack tight' },
                h('button', { class: 'primary', onclick: create, style: 'width:100%' }, 'Create a room'),
                h('div', { class: 'row' }, codeInput, h('button', { class: 'grow', onclick: join }, 'Join with code'))),
          h('div', { class: 'banner-warn', id: 'conn-banner', hidden: !connText && (connected || mode !== 'server') }, connText || 'Connecting to the game server…'),
          mode === 'p2p'
            ? h('p', { class: 'small muted' }, 'Peer-to-peer: whoever creates the room hosts it from their browser tab; other players connect to them directly.')
            : null),
        h('p', { class: 'caps justify' }, 'Lead a nation through eight crises: blockades, export controls, disasters and sourcing scandals from child labor to forced labor. Map hidden suppliers, enforce bans at the border, rebuild capacity, and answer for what your economy buys.'))),
    h('figure', { class: 'plate' },
      h('img', { src: 'img/port-miami.jpg', alt: 'Aerial view of a container port: cargo ships berthed under gantry cranes beside stacked containers', loading: 'eager' }),
      h('figcaption', {}, h('span', {}, 'Fig. 1. Container terminal, Port of Miami.'), h('span', {}, 'Photo: James R. Tourtellotte, U.S. Customs and Border Protection. Public domain.'))),
    statStrip(),
    breaksSection(),
    watchlistSection(),
    h('section', { class: 'panel map-panel' },
      h('div', { class: 'spread' }, h('div', {}, h('div', { class: 'eyebrow' }, h('i', { class: 'live-dot' }), 'III · Live model'), h('h2', { class: 'map-title' }, 'Follow the supply, mine to market')), h('div', { class: 'chain-pills' }, caption)),
      stages,
      h('div', { class: 'map-frame' }, mapBox),
      mapLegend()),
    h('div', { class: 'ed-head compact' }, h('span', { class: 'ed-num' }, 'IV'), h('h2', {}, 'How the game works')),
    h('div', { class: 'features' },
      feature('01', 'A crisis every round', 'Each round opens with an intelligence briefing on a disruption or sourcing scandal somewhere in the chain.'),
      feature('02', 'Field operations', 'Enforce bans with customs document checks; trace the hidden owners behind suppliers.'),
      feature('03', 'Rivals that simulate', 'Computer-run leaders test their plans across simulated futures; a payoff matrix shows your standoff with a rival.'),
      feature('04', 'One leader wins', 'A Leadership rating weighs short-term crisis management, long-term position and efficiency.')));
}

/** Scale a one-line display heading so it spans its container exactly. */
function fitToWidth(el) {
  const fit = () => {
    if (!el.isConnected) return window.removeEventListener('resize', fit);
    const span = el.firstChild;
    el.style.fontSize = '100px';
    const w = el.clientWidth;
    const sw = span.getBoundingClientRect().width;
    if (w && sw) el.style.fontSize = `${(100 * w) / sw * 0.995}px`;
  };
  requestAnimationFrame(fit);
  document.fonts?.ready.then(fit);
  window.addEventListener('resize', fit);
}

/** The most concentrated stage in the model: one country's share of a chain stage. */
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
    state.countries.map((c) => h('div', { class: `country-card${c.id === mine ? ' mine' : ''}`, style: `--cc:${c.color}` },
      h('div', { class: 'cc-top' },
        avatar(c, c.leader?.name),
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
    h('figure', { class: 'plate slim' },
      h('img', { src: 'img/container-ship.jpg', alt: 'A container ship loaded with containers under gantry cranes at a terminal' }),
      h('figcaption', {}, h('span', {}, `Fig. 2. Room ${state.code}: the cabinet assembles.`), h('span', {}, 'Photo: Bernard Spragg, Lyttelton, New Zealand. CC0.'))),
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
    h('p', {}, 'One leader wins on a ', h('b', {}, 'Leadership rating'), ':'),
    h('ul', { class: 'dlist' },
      h('li', {}, h('b', {}, 'Short term (40%): '), 'crisis management. Average change in Prosperity and Supply security across every round.'),
      h('li', {}, h('b', {}, 'Long term (40%): '), 'progress in Transparency, Ethics, supply Resilience and Prosperity, measured as a share of the room each had to improve (so strong and weak starting positions compete fairly).'),
      h('li', {}, h('b', {}, 'Efficiency (20%): '), 'improvement per unit of policy cost.'),
      h('li', {}, h('b', {}, 'Secret agenda: '), '+6 if you meet your national objective.')),
    h('p', { class: 'muted' }, 'Everything is measured as change, so every country can win from where it starts.'));
}

// ---------- intel briefing (opens each round) ----------
function maybeShowIntel() {
  const e = state.event;
  if (!e) return;
  const key = `${state.code}:${state.round}`;
  if (ui.introSeen.has(key) || document.querySelector('.intel-overlay')) return;
  ui.introSeen.add(key);
  const lines = [e.text, ...e.bullets];
  const typed = h('div', { class: 'intel-text' });
  const close = () => {
    overlay.classList.add('out');
    setTimeout(() => overlay.remove(), 250);
  };
  const overlay = h('div', { class: 'intel-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Intelligence briefing: ${e.title}` },
    h('div', { class: 'intel-panel dark' },
      h('div', { class: 'intel-head' },
        h('span', { class: 'classif' }, 'Priority intelligence'),
        h('span', { class: 'mono muted' }, `Round ${state.round + 1} / ${state.totalRounds} · ${e.category}`)),
      h('div', { class: 'intel-visual' }, intelMap(e.focus, { highlightIso: [] }),
        h('div', { class: 'intel-place' }, icon(e.art, 16), ` ${e.place ?? ''}`)),
      h('h1', { class: 'intel-title' }, e.title),
      typed,
      h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: close }, 'Enter the situation room'))));
  document.body.append(overlay);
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
      h('p', { class: 'small' }, e.text),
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
      ['map', 'tiers'].map((k) => h('button', { class: ui.supplyView === k ? 'on' : '', onclick: () => { ui.supplyView = k; draw(); } }, k === 'map' ? 'Map' : 'Supplier tiers')));
    fill(box,      h('div', { class: 'spread' }, chainTabs(draw), h('div', { class: 'row' }, spectatorPicker, toggle)),
      h('div', { class: 'supply-facts' },
        fact('Supply security', `${Math.round(info.security)}`),
        fact('Bottleneck supply', `${Math.round(info.bottleneck * 100)}%`),
        fact('Top foreign dependence', `${Math.round(info.concentration * 100)}%`),
        fact('Tiers mapped', ['Tier 1 only', 'Down to tier 2', 'Down to the mine'][info.depth]),
        info.stockpile ? fact('Stockpile', `${info.stockpile} rounds left`) : null),
      ui.supplyView === 'map'
        ? h('div', { class: 'map-wrap' }, renderMap({ view: v, chain: ui.chain, countries: state.countries, regions: state.static.regions, chainMeta: ch, riskHigh: state.static.riskHigh, statusBefore }))
        : renderTiers({ view: v, chain: ui.chain, countries: state.countries, chainMeta: ch, tierLabels: state.static.tierLabels, riskHigh: state.static.riskHigh }),
      ui.supplyView === 'map' ? mapLegend() : null);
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
    h('p', { class: 'small' }, m.advice),
    h('p', { class: 'small muted' }, 'Payoffs: simulated change in overall score two rounds ahead, other countries holding course. Retaliation and trust carry over into later rounds.'));
}

// ---------- decide ----------
function renderDecide() {
  const c = myCountry();
  const timer = state.deadline ? h('div', { class: 'timer', id: 'timer' }, '') : null;
  queueMicrotask(tickTimer);
  return h('div', { class: 'stack' },
    h('div', { class: 'decide-top' },
      intelCard(),
      h('div', { class: 'panel stack' },
        h('div', { class: 'spread' }, h('h3', {}, c ? `${countryOf(c).name} · scorecard` : 'World leaders'), timer),
        c ? kpiRow(c, null) : leaderRoster(),
        c && state.myAgenda ? h('div', { class: 'agenda-strip' }, icon('target', 15), h('span', {}, h('b', {}, 'Secret agenda: '), state.myAgenda.text), h('span', { class: `badge ${state.myAgenda.met ? '' : 'pending'}` }, state.myAgenda.met ? 'On track' : 'Not yet')) : null,
        c ? h('details', { class: 'in-force-box' }, h('summary', {}, 'Policies in force'), policiesInForce(c)) : null,
        c ? disruptionWatch() : null)),
    c ? policyDesk(c) : h('div', { class: 'panel' }, h('p', {}, 'You’re observing. Pick a country in the lobby next game, or follow along here.')),
    h('div', { class: 'grid-2' },
      supplyPanel(null),
      h('aside', { class: 'stack' },
        c ? matrixPanel() : null,
        h('div', { class: 'panel stack' }, h('h3', {}, 'Leaders'), leaderRoster()),
        state.you?.isHost ? h('button', { class: 'ghost', style: 'width:100%', onclick: () => send({ type: 'resolve' }) }, 'Resolve the round now (host)') : null)));
}

/** Everything currently broken or risky in your own supply, most severe first. */
function disruptionWatch() {
  const v = viewFor();
  const items = [];
  const chainName = (id) => chainMeta(id).name;
  const pc = (x) => `${Math.round(x * 100)}%`;
  for (const n of v.nodes) {
    if (n.owner === v.country || n.share < 0.03) continue;
    const where = `${n.label} (${n.ownerName})`;
    if (n.status === 'controlled') items.push({ sev: 3, kind: 'Blocked', chain: n.chain, text: `${where}: cut off by export controls` });
    else if (n.status === 'disrupted') items.push({ sev: n.a < 0.6 ? 3 : 2, kind: 'Disrupted', chain: n.chain, text: `${where}: running at ${pc(n.a)}` });
    if (n.risk >= state.static.riskHigh && n.a > 0) {
      if (n.status === 'leaking') items.push({ sev: 2, kind: 'Leaking', chain: n.chain, text: `${where}: your ban leaks; about ${pc(n.leak ?? 0)} still slips through` });
      else if (n.status !== 'banned') items.push({ sev: n.flagged ? 3 : 2, kind: n.flagged ? 'Flagged' : 'Labor risk', chain: n.chain, text: `${where}: you still import from a site with ${pc(n.risk)} labor-rights risk${n.flagged ? ', now public' : ''}` });
    }
  }
  for (const f of v.hidden) {
    if (f.share >= 0.1) items.push({ sev: 1, kind: 'Unmapped', chain: f.chain, text: `${chainMeta(f.chain).stages[f.stage]} (${chainName(f.chain)}): ${pc(f.share)} from suppliers you can’t see` });
  }
  items.sort((a, b) => b.sev - a.sev);
  const shown = items.slice(0, 6);
  return h('div', { class: 'watch' },
    h('div', { class: 'spread' }, h('h4', {}, 'Disruption watch'), h('span', { class: 'small muted' }, items.length ? `${items.length} issue${items.length > 1 ? 's' : ''} in your supply` : 'All clear')),
    items.length
      ? h('ul', {}, shown.map((it) => h('li', { class: `sev-${it.sev}` },
          h('span', { class: 'w-kind' }, it.kind),
          h('button', { class: 'linkish', title: 'Show this chain on the map', onclick: () => { ui.chain = it.chain; ui.supplyView = 'map'; render(); document.querySelector('.supply-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
            h('span', {}, icon(it.chain, 13), ' ', it.text)))))
      : h('p', { class: 'small muted' }, 'No disruptions or high-risk sources in your visible supply. Unmapped tiers can still hide both.'),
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

  const requestPreview = () => {
    clearTimeout(previewTimer);
    if (!draft.slots.length) {
      ui.preview = null;
      paintPreview();
      return;
    }
    const k = `${key}:${JSON.stringify(draft.slots)}`;
    ui.previewKey = k;
    previewBox.classList.add('loading');
    previewTimer = setTimeout(() => send({ type: 'preview', key: k, actions: draft.slots }), 250);
  };
  const paintPreview = () => {
    previewBox.classList.remove('loading');
    const p = ui.preview;
    if (!p || locked) {
      fill(previewBox, h('div', { class: 'muted small' }, locked ? 'Policies locked in.' : 'Add a policy to see its projected impact.'));
      return;
    }
    const maxAbs = Math.max(4, ...['prosperity', 'security', 'transparency', 'ethics'].flatMap((m) => [Math.abs(p.deltas[m]), Math.abs(p.later[m])]));
    const row = (m) => h('div', { class: 'pv-row' },
      h('span', { class: 'pv-l' }, h('i', { class: 'mdot', style: `background:${METRIC_COLORS[m]}` }), METRIC_LABELS[m]),
      h('span', { class: 'pv-bar' }, h('i', { class: 'pv-mid' }),
        h('span', { class: `pv-fill ${p.deltas[m] >= 0 ? 'pos' : 'neg'}`, style: barStyle(p.deltas[m], maxAbs) }),
        h('span', { class: 'pv-later', style: `left:${50 + (p.later[m] / maxAbs) * 50}%`, title: 'Next round' })),
      h('span', { class: `pv-v mono ${p.deltas[m] >= 0 ? 'pos' : 'neg'}` }, fmt(p.deltas[m])));
    const trust = Object.entries(p.trust ?? {});
    fill(previewBox,      h('div', { class: 'spread' }, h('b', {}, 'Projected impact'), h('span', { class: 'small muted' }, 'this round · ', h('i', { class: 'pv-later-key' }), ' next round')),
      ...['prosperity', 'security', 'transparency', 'ethics'].map(row),
      h('div', { class: 'spread pv-total' }, h('span', {}, 'Overall score'), h('b', { class: `mono ${p.deltas.score >= 0 ? 'pos' : 'neg'}` }, fmt(p.deltas.score))),
      trust.length ? h('div', { class: 'small' }, 'Trust: ', trust.map(([d, v]) => h('span', { class: `chip ${v >= 0 ? 'good' : 'bad'}` }, `${countryOf(d).short} ${fmt(v, 0)}`))) : null,
      ...(p.notes ?? []).map((n) => h('div', { class: 'small muted' }, n)),
      h('div', { class: 'small muted' }, 'Simulated by the host against the current world, other countries holding course. Operations assumed competent.'));
  };
  ui.repaintPreview = paintPreview;

  const redraw = () => fill(box, ...deskContent());
  const deskContent = () => {
    const slotEls = Array.from({ length: max }, (_, i) => {
      const a = slots[i];
      if (!a) return h('div', { class: 'slot empty' }, h('span', { class: 'slot-n' }, i + 1), 'Select a policy card');
      const def = actionDef(a.type);
      const op = locked?.ops?.find((x) => x.i === i);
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
          class: `pcard${chosen ? ' chosen' : ''}`, disabled: full && !chosen, 'data-group': def.group,
          onclick: () => {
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
    return [
      h('div', { class: 'desk-grid' },
        h('div', { class: 'stack' },
          h('div', { class: 'spread' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Cabinet agenda'), h('h2', {}, 'Your policies this round')), h('span', { class: 'small muted' }, `${max} per round`)),
          ...slotEls,
          locked
            ? h('div', { class: 'locked-box' },
                h('b', {}, pendingOp ? 'Operation pending' : `Locked in by ${locked.lockedBy}`),
                pendingOp
                  ? h('button', { class: 'primary', onclick: () => { ui.opOpen = false; maybeRunOp(); } }, 'Run operation')
                  : h('button', { class: 'link', onclick: () => { draft.slots = locked.actions.map((x) => ({ ...x })); send({ type: 'unsubmit' }); } }, 'Change'))
            : h('button', { class: 'primary', style: 'width:100%', disabled: draft.slots.length < max, onclick: () => send({ type: 'submit', actions: draft.slots }) },
                draft.slots.length < max ? `Choose ${max - draft.slots.length} more` : 'Enact these policies')),
        previewBox),
      hand,
    ];
  };
  redraw();
  paintPreview();
  if (draft.slots.length && !ui.preview && !locked) requestPreview();
  return box;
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
      h('span', { class: 'badge cat' }, icon('dice', 12), ` ${d.sims} futures`)),
    h('div', { class: 'delib-opts' }, d.options.map((o, i) => h('div', { class: `dopt${i === d.choice ? ' chosen' : ''}` },
      h('span', { class: 'dopt-text' }, o.text.join(' + ')),
      h('span', { class: 'dopt-track' }, h('span', { class: 'dopt-fill', style: `width:${Math.max(2, o.p * 100).toFixed(1)}%` })),
      h('span', { class: 'mono small' }, `${Math.round(o.p * 100)}%`),
      withTip(h('span', { class: `mono small ${o.eu >= 0 ? 'pos' : 'neg'}` }, fmt(o.eu)), () => [
        h('strong', {}, o.text.join(' + ')),
        h('div', {}, 'Average effect vs. holding course, across simulated futures:'),
        ...['prosperity', 'security', 'transparency', 'ethics'].map((m) => h('div', { class: 'tip-row' }, h('span', {}, METRIC_LABELS[m]), h('b', {}, fmt(o.d[m])))),
        h('div', { class: 'tip-muted' }, 'Payoff = persona-weighted effect plus the persona’s leanings.'),
      ])))),
    h('div', { class: 'small muted' }, 'Bars: chance of choosing each plan. Number: persona-weighted payoff.'));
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
  return h('div', { class: 'stack' },
    h('div', { class: 'panel resolve-head' },
      h('div', {}, h('div', { class: 'eyebrow' }, `Round ${state.round + 1} of ${state.totalRounds} · debrief`), h('h1', {}, e.title)),
      state.you?.isHost
        ? h('button', { class: 'accent', onclick: () => send({ type: 'next' }) }, last ? 'See final results →' : 'Next crisis →')
        : h('span', { class: 'muted small' }, 'Waiting for the host to continue…')),
    c ? h('div', { class: 'panel stack' }, h('h3', {}, `${countryOf(c).name}: how your scores moved`), kpiRow(c, r.before)) : null,
    h('div', { class: 'grid-2' },
      h('section', { class: 'stack' },
        h('div', { class: 'panel stack' }, h('h3', {}, 'What every country did'), feed),
        r.deliberations?.length ? h('div', { class: 'panel stack' },
          h('div', {}, h('div', { class: 'eyebrow' }, icon('dice', 14), ' Inside the virtual leaders’ heads'), h('h3', {}, 'Monte Carlo deliberations')),
          h('p', { class: 'small muted' }, 'Each virtual leader simulated its shortlisted plans across many futures (rivals’ likely moves, tit-for-tat retaliation, enforcement luck), then chose with odds rising with the payoff its persona expects.'),
          h('div', { class: 'delib-grid' }, r.deliberations.map(deliberationCard))) : null,
        ...profile,
        adj.length ? h('div', { class: 'panel stack' }, h('h3', {}, 'Fallout from the crisis'),
          h('ul', { class: 'fallout' }, adj.map((a) => h('li', { class: a.delta < 0 ? 'down' : 'up' },
            chip(countryOf(a.country)), ` ${a.reason}: ${METRIC_LABELS[a.metric]} ${fmt(a.delta)}`)))) : null,
        supplyPanel(r.statusBefore)),
      h('aside', { class: 'stack' },
        ops,
        h('div', { class: 'panel stack' }, h('h3', {}, 'Leadership rating so far'), ratingTable(true)))));
}

/** Provisional (or final) Leadership ratings, computed from the public history. */
function currentRatings() {
  if (state.final?.ratings) return state.final.ratings;
  return leadershipRatings({ history: state.world.history, spent: state.world.spent ?? {} }, {});
}

function ratingTable(compact) {
  const rows = currentRatings();
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.total)));
  return h('table', { class: 'standings' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Leader'), compact ? null : h('th', { class: 'num' }, 'Short'), compact ? null : h('th', { class: 'num' }, 'Long'), compact ? null : h('th', { class: 'num' }, 'Effic.'), compact ? null : h('th', { class: 'num' }, 'Agenda'), h('th', { class: 'num' }, 'Rating'))),
    h('tbody', {}, rows.map((x, k) => {
      const cc = countryOf(x.country);
      return h('tr', { class: x.country === myCountry() ? 'me' : '' },
        h('td', {}, h('span', { class: 'rank mono' }, k + 1), avatar(cc, cc.leader?.name, 'xs'), ` ${cc.short}`, cc.control === 'human' ? '' : h('span', { class: 'small muted' }, ' · virtual')),
        compact ? null : h('td', { class: 'num' }, fmt(x.short)),
        compact ? null : h('td', { class: 'num' }, fmt(x.long)),
        compact ? null : h('td', { class: 'num' }, fmt(x.efficiency)),
        compact ? null : h('td', { class: 'num' }, x.agenda ? `+${x.agenda}` : '–'),
        h('td', { class: 'num' }, h('span', { class: 'rt-bar' }, h('i', { style: `width:${Math.max(0, (x.total / max) * 100)}%;background:${cc.color}` })), h('b', {}, fmt(x.total))));
    })));
}

// ---------- final ----------
function renderFinal() {
  const f = state.final;
  const hist = state.world.history;
  const start = hist[0].metrics;
  const win = f.ratings[0];
  const wc = countryOf(win.country);
  const series = state.countries.map((c) => ({
    id: c.id, name: c.short, color: c.color, emphasis: c.control === 'human',
    values: hist.map((x) => Math.round((x.metrics[c.id].score - start[c.id].score) * 10) / 10),
  }));
  const c = myCountry();
  const comp = (label, v, w) => h('div', { class: 'comp' }, h('span', { class: 'muted small' }, `${label}${w ? ` · ${Math.round(w * 100)}%` : ''}`), h('b', { class: 'mono' }, fmt(v)));
  const o = f.outcome;

  return h('div', { class: 'stack' },
    h('section', { class: 'winner', style: `--cc:${wc.color}` },
      h('div', { class: 'winner-main' },
        avatar(wc, wc.leader?.name, 'xl'),
        h('div', {},
          h('div', { class: 'eyebrow' }, icon('trophy', 14), ' Leader of the game'),
          h('h1', {}, wc.leader?.name ?? wc.name),
          h('div', { class: 'muted' }, `${wc.name}${win.players.length ? ` · led by ${win.players.join(', ')}` : ' · virtual leader'}`),
          h('div', { class: 'comps' },
            comp('Short term', win.short, f.weights.short), comp('Long term', win.long, f.weights.long),
            comp('Efficiency', win.efficiency, f.weights.efficiency), comp('Agenda', win.agenda, 0),
            h('div', { class: 'comp total' }, h('span', { class: 'muted small' }, 'Leadership rating'), h('b', { class: 'mono' }, fmt(win.total)))))),
      h('div', { class: 'outcome' },
        h('div', { class: 'eyebrow' }, icon('globe', 14), ' How the world ended up'),
        h('h2', {}, o.title), h('p', {}, o.text),
        h('div', { class: 'outcome-stats small' },
          h('span', {}, `Avg transparency ${o.stats.transparency}`), h('span', {}, `Avg ethics ${o.stats.ethics}`),
          h('span', {}, `Avg security ${o.stats.security}`), h('span', {}, `Trade barriers ${o.stats.barriers}`)))),
    h('div', { class: 'grid-2' },
      h('section', { class: 'stack' },
        h('div', { class: 'panel stack' }, h('h3', {}, 'Leadership ratings'), ratingTable(false),
          h('p', { class: 'small muted' }, 'Short term: average change in Prosperity and Supply security across rounds. Long term: progress in Transparency, Ethics, Resilience and Prosperity as a share of the room each had to improve. Efficiency: overall improvement per unit of policy cost.')),
        h('div', { class: 'panel stack' },
          h('div', {}, h('div', { class: 'eyebrow' }, icon('matrix', 14), ' Game theory read-out'), h('h3', {}, 'How each leader played the repeated game')),
          h('div', { class: 'strat-grid' }, state.countries.map((cc) => {
            const sp = f.strategies[cc.id];
            const ag = f.agendas[cc.id];
            return h('div', { class: 'strat', style: `--cc:${cc.color}` },
              h('div', { class: 'row' }, avatar(cc, cc.leader?.name, 'xs'), h('b', {}, cc.short), h('span', { class: `badge ${sp.id === 'aggressor' ? 'warn' : sp.id === 'titfortat' ? '' : 'cat'}` }, sp.label)),
              h('div', { class: 'small' }, sp.text),
              h('div', { class: 'small muted mono' }, `${sp.firstStrikes} first strikes · ${sp.retaliations} retaliations · ${sp.friendly} cooperative moves`),
              ag ? h('div', { class: `small agenda-line ${ag.met ? 'met' : 'missed'}` }, icon(ag.met ? 'check' : 'target', 13), ` Agenda: ${ag.text}`) : null);
          }))),
        h('div', { class: 'panel' }, lineChart({ series, xLabels: hist.map((x) => (x.round ? `R${x.round}` : 'Start')), yLabel: 'Overall score change since the start, by round', zeroLine: true })),
        h('div', { class: 'panel stack' }, h('h3', {}, 'Final scores'), finalTable())),
      h('aside', { class: 'stack' },
        c ? h('div', { class: 'panel stack' }, h('h3', {}, `${countryOf(c).name} over the game`), kpiRow(c, start)) : null,
        state.you?.isHost
          ? h('button', { class: 'accent', style: 'width:100%', onclick: () => send({ type: 'lobby' }) }, 'Back to lobby (play again)')
          : h('p', { class: 'muted small' }, 'The host can start another game.'),
        h('button', { class: 'ghost', style: 'width:100%', onclick: leaveRoom }, isP2PHost() ? 'Close room' : 'Leave room'))));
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
