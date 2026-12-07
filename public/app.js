import { h, hideTip } from './dom.js';
import { detectMode, ServerTransport, HostTransport, GuestTransport } from './net.js';
import { World, METRIC_LABELS } from './shared/world/sim.js';
import { COUNTRIES, REGIONS, CHAINS, RISK_HIGH } from './shared/world/data.js';
import { renderMap, mapLegend } from './viz/map.js';
import { renderTiers } from './viz/tiers.js';
import { statTile, lineChart, oddsBars } from './viz/charts.js';
import { eventArt } from './viz/art.js';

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
const ui = { chain: 'battery', viewAs: 'US', homeChain: 0 };
let homeTimer = null;

const countryOf = (id) => state.countries.find((c) => c.id === id);
const chainMeta = (id) => state.static.chains.find((c) => c.id === id);
const myCountry = () => state.you?.country ?? null;
const viewFor = () => (myCountry() ? state.view : state.spectatorViews?.[ui.viewAs] ?? state.view);
const ink = (color) => (color === '#f2a600' ? '#0b0b0b' : '#ffffff');

function render() {
  renderTopbar();
  renderTicker();
  clearInterval(homeTimer);
  hideTip();
  $app.replaceChildren();
  if (!state) return $app.append(renderHome());
  $app.append(h('div', { class: 'banner-warn', id: 'room-conn-banner', hidden: connected, style: 'margin-bottom:1rem' }, connText || 'Reconnecting…'));
  const view = { lobby: renderLobby, decide: renderDecide, resolve: renderResolve, final: renderFinal }[state.phase];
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
  const me = state && myCountry() ? countryOf(myCountry()) : null;
  $topRight.replaceChildren(...[
    me ? h('span', { class: 'you-chip', style: `background:${me.color};color:${ink(me.color)}` }, me.name) : null,
    state ? h('button', { class: 'room-chip', title: 'Copy invite link', onclick: copyInvite }, state.code) : null,
    mode === 'p2p' ? h('span', { class: 'small', title: 'Peer-to-peer: the host’s browser runs the room' }, 'P2P') : null,
    h('span', { class: `conn-dot${connected ? '' : ' off'}`, title: connected ? 'Connected' : connText || 'Not connected' }),
  ].filter(Boolean));
}

function renderTicker() {
  const $t = document.getElementById('ticker');
  if (!state || state.phase === 'lobby') {
    $t.hidden = true;
    return;
  }
  const items = [];
  if (state.event) items.push({ tag: 'BREAKING', text: `${state.event.icon} ${state.event.title}` });
  const reports = state.reports ?? [];
  const last = state.phase === 'decide' ? reports[reports.length - 1] : state.report;
  for (const hl of last?.headlines ?? []) items.push({ country: hl.country, text: hl.text });
  for (const pm of state.report?.profileMoves ?? []) items.push({ tag: pm.leader.toUpperCase(), text: pm.text });
  if (!items.length) {
    $t.hidden = true;
    return;
  }
  const row = () => items.map((it) => {
    const c = it.country && countryOf(it.country);
    return h('span', { class: 'tick' },
      it.tag ? h('b', { class: 'tick-tag' }, it.tag) : h('b', { class: 'tick-country', style: `background:${c.color};color:${ink(c.color)}` }, c.short),
      it.text);
  });
  const duration = Math.max(25, items.length * 6);
  $t.replaceChildren(h('div', { class: 'ticker-track', style: `animation-duration:${duration}s` }, row(), row()));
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

  // Live demo map of today's world, cycling through the four chains.
  const demo = new World();
  const demoView = demo.view('US', true);
  const mapBox = h('div', { class: 'hero-map' });
  const caption = h('div', { class: 'hero-caption' });
  const drawDemo = () => {
    const chain = CHAINS[ui.homeChain % CHAINS.length];
    mapBox.replaceChildren(renderMap({ view: { ...demoView, country: null }, chain: chain.id, countries: COUNTRIES, regions: REGIONS, chainMeta: chain, riskHigh: RISK_HIGH, compact: true }));
    caption.replaceChildren(h('b', {}, `${chain.icon} ${chain.name}`), ` · ${chain.stages.join(' → ')}`);
  };
  drawDemo();
  homeTimer = setInterval(() => {
    ui.homeChain++;
    drawDemo();
  }, 5000);

  return h('div', { class: 'stack' },
    h('section', { class: 'hero' },
      h('div', { class: 'stack' },
        h('h1', {}, 'Lead a country through a supply-chain crisis.'),
        h('p', { class: 'lead' },
          'Each player governs a country: the U.S., China, the EU, Canada, Mexico, India or Japan. Every round a crisis hits the world’s battery, magnet, chip and solar supply chains. ',
          'You set policy (tariffs, export controls, forced-labor bans, disclosure laws, audits, reshoring, alliances) and watch the effects ripple across the map.'),
        h('div', { class: 'pillars' },
          pillar('💰', 'Prosperity', 'Exports, prices and the cost of your policies'),
          pillar('🛡️', 'Supply security', 'Enough supply, not too dependent on one rival'),
          pillar('🔎', 'Transparency', 'How much of your supply chain you can see'),
          pillar('⚖️', 'Ethics', 'Forced and child labor in what actually flows in')),
      ),
      h('div', { class: 'panel stack join-panel' },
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
    ),
    h('section', { class: 'panel map-panel' },
      h('div', { class: 'spread' }, h('h3', {}, 'Today’s supply chains'), caption),
      mapBox,
      mapLegend()),
  );
}

const pillar = (icon, title, text) => h('div', { class: 'pillar' }, h('span', { class: 'pillar-icon' }, icon), h('b', {}, title), h('span', {}, text));

// ---------- lobby ----------
function controlLabel(c) {
  if (c.players.length) return `Played by ${c.players.map((p) => p.name).join(', ')}`;
  if (c.leader?.ready) return `Computer, driven by the ${c.leader.name} profile`;
  return 'Computer, generic strategy (leader profile pending)';
}

function renderLobby() {
  const isHost = state.you?.isHost;
  const s0 = state.settings;
  const set = (patch) => send({ type: 'settings', patch });
  const mine = myCountry();

  const cards = h('div', { class: 'country-grid' },
    state.countries.map((c) => h('div', { class: `country-card${c.id === mine ? ' mine' : ''}`, style: `--cc:${c.color}` },
      h('div', { class: 'cc-top' },
        h('span', { class: 'cc-dot' }),
        h('div', {}, h('div', { class: 'cc-name' }, c.name), h('div', { class: 'cc-leader' }, c.leader ? `${c.leader.name}` : '')),
        c.leader?.ready ? h('span', { class: 'badge' }, 'Profile ready') : h('span', { class: 'badge pending' }, 'Profile pending')),
      h('div', { class: 'cc-control' }, controlLabel(c)),
      c.id === mine
        ? h('button', { class: 'ghost', onclick: () => send({ type: 'claim', country: null }) }, 'Leave this country')
        : h('button', { class: c.players.length ? '' : 'primary', onclick: () => send({ type: 'claim', country: c.id }) }, c.players.length ? `Join ${c.short}'s team` : `Play as ${c.short}`),
    )));

  const roundsSel = h('select', { disabled: !isHost, onchange: (e) => set({ rounds: Number(e.target.value) }) },
    Array.from({ length: state.maxRounds }, (_, i) => i + 1).map((n) => h('option', { value: n, selected: n === s0.rounds }, `${n} rounds`)));
  const timerSel = h('select', { disabled: !isHost, onchange: (e) => set({ timerSec: Number(e.target.value) }) },
    state.timerChoices.map((t) => h('option', { value: t, selected: t === s0.timerSec }, t ? `${t / 60 >= 1 && t % 60 === 0 ? `${t / 60} min` : `${t} seconds`}` : 'No timer (host resolves)')));
  const orderSel = h('select', { disabled: !isHost, onchange: (e) => set({ order: e.target.value }) },
    h('option', { value: 'fixed', selected: s0.order === 'fixed' }, 'Fixed order'),
    h('option', { value: 'shuffle', selected: s0.order === 'shuffle' }, 'Shuffled'));

  return h('div', { class: 'grid-2' },
    h('section', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('div', { class: 'spread' },
          h('div', {}, h('h3', {}, 'Room code'), h('div', { class: 'room-code' }, state.code)),
          h('button', { onclick: copyInvite }, 'Copy invite link')),
        h('p', { class: 'muted small' }, 'Teammates join with this code or the invite link. Several players can share a country as a team. Countries nobody picks are run by the computer.'),
        isP2PHost()
          ? h('p', { class: 'banner-warn' }, 'You’re hosting from this browser tab. Keep it open until the game ends. If it closes or refreshes, the game pauses and picks up again when you reopen the page.')
          : null,
      ),
      h('div', { class: 'panel stack' },
        h('div', { class: 'spread' }, h('h2', {}, 'Choose your country'),
          mine ? null : h('span', { class: 'muted small' }, 'You’re spectating until you pick one.')),
        cards),
    ),
    h('aside', { class: 'stack' },
      h('div', { class: 'panel stack' },
        h('h3', {}, `Players (${state.players.length})`),
        h('ul', { class: 'players' }, state.players.map((p) => {
          const c = p.country && countryOf(p.country);
          return h('li', { class: `${p.id === state.you?.id ? 'me' : ''} ${p.connected ? '' : 'offline'}` },
            h('span', { class: 'pname' }, h('span', { class: 'n' }, p.name), p.isHost ? h('span', { class: 'badge host' }, 'Host') : null),
            c ? h('span', { class: 'mini-chip', style: `background:${c.color};color:${ink(c.color)}` }, c.short) : h('span', { class: 'small muted' }, 'spectator'));
        })),
        isHost
          ? h('button', { class: 'accent', style: 'width:100%', onclick: () => send({ type: 'start' }) }, 'Start the game')
          : h('p', { class: 'muted small' }, 'Waiting for the host to start…'),
        h('button', { class: 'ghost', style: 'width:100%', onclick: leaveRoom }, isP2PHost() ? 'Close room' : 'Leave room'),
      ),
      h('div', { class: 'panel stack' },
        h('h3', {}, 'Game settings'),
        h('label', { class: 'field' }, 'Length', roundsSel),
        h('label', { class: 'field' }, 'Time to decide each round', timerSel),
        h('label', { class: 'field' }, 'Crisis order', orderSel),
        isHost ? null : h('p', { class: 'muted small' }, 'Only the host can change settings.')),
      h('div', { class: 'panel stack small' },
        h('h3', {}, 'How to win'),
        h('p', {}, 'Your score is the average of Prosperity, Supply security, Transparency and Ethics. Countries start in different places, so the winner is whoever improves their score the most.'),
        h('p', { class: 'muted' }, 'A forced-labor ban only blocks suppliers you can see. Map your supply chain first.')),
    ),
  );
}

// ---------- shared game pieces ----------
function eventCard(compact = false) {
  const e = state.event;
  if (!e) return null;
  return h('article', { class: `event-card${compact ? ' compact' : ''}`, key: e.id },
    eventArt(e.art, e.icon),
    h('div', { class: 'event-body' },
      h('div', { class: 'row' }, h('span', { class: 'badge cat' }, e.category), h('span', { class: 'small muted' }, `Round ${state.round + 1} of ${state.totalRounds}`)),
      h('h2', { class: 'event-title' }, e.title),
      compact ? null : h('p', {}, e.text),
      compact ? null : h('ul', { class: 'event-bullets' }, e.bullets.map((b) => h('li', {}, b)))));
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
      series: hist.map((x) => x[m]), color, hint: HINTS[m],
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
      }, h('span', { class: 'ct-icon' }, ch.icon), h('span', {}, ch.name), h('span', { class: `ct-sec ${sec < 45 ? 'bad' : sec < 65 ? 'mid' : 'ok'}` }, `${Math.round(sec)}`));
    }));
}

function supplyPanel(statusBefore) {
  const box = h('div', { class: 'supply-box' });
  const draw = () => {
    const v = viewFor();
    const ch = chainMeta(ui.chain);
    const info = v.chains[ui.chain];
    const tabs = chainTabs(draw);
    const spectatorPicker = myCountry() ? null : h('label', { class: 'field inline' }, 'View as',
      h('select', { onchange: (e) => { ui.viewAs = e.target.value; draw(); } },
        state.countries.map((c) => h('option', { value: c.id, selected: c.id === ui.viewAs }, c.name))));
    box.replaceChildren(
      h('div', { class: 'spread' }, tabs, spectatorPicker),
      h('div', { class: 'supply-facts' },
        fact('Security', `${Math.round(info.security)}`),
        fact('Bottleneck supply', `${Math.round(info.bottleneck * 100)}%`),
        fact('Top foreign dependence', `${Math.round(info.concentration * 100)}%`),
        fact('Tiers mapped', ['Tier 1 only', 'Down to tier 2', 'Down to the mine'][info.depth]),
        info.stockpile ? fact('Stockpile', `${info.stockpile} rounds left`) : null),
      h('div', { class: 'map-wrap' }, renderMap({ view: v, chain: ui.chain, countries: state.countries, regions: state.static.regions, chainMeta: ch, riskHigh: state.static.riskHigh, statusBefore })),
      mapLegend(),
      h('h3', { class: 'tier-title' }, `Supplier tiers · ${ch.name}`),
      renderTiers({ view: v, chain: ui.chain, countries: state.countries, chainMeta: ch, tierLabels: state.static.tierLabels, riskHigh: state.static.riskHigh }),
    );
  };
  draw();
  return h('section', { class: 'panel stack' }, box);
}
const fact = (k, v) => h('div', { class: 'fact' }, h('span', {}, k), h('b', {}, v));

function countryStatusList() {
  return h('ul', { class: 'status-list' }, state.countries.map((c) => {
    const isMine = c.id === myCountry();
    const label = c.control === 'human' ? (isMine ? 'Your team' : c.players.map((p) => p.name).join(', ')) : c.leader?.ready ? `Computer · ${c.leader.name} profile` : 'Computer · generic';
    return h('li', { class: isMine ? 'me' : '' },
      h('span', { class: 'cc-dot', style: `--cc:${c.color}` }),
      h('span', { class: 'sl-name' }, h('b', {}, c.short), h('span', { class: 'small muted' }, label)),
      state.phase === 'decide'
        ? c.control === 'human'
          ? h('span', { class: `lock ${c.locked ? 'done' : ''}` }, c.locked ? '✓ Ready' : '… Deciding')
          : h('span', { class: 'lock ai' }, 'Auto')
        : h('span', { class: 'mono' }, state.world.metrics[c.id].score.toFixed(1)));
  }));
}

function policiesInForce(c) {
  const w = state.world;
  const items = [];
  for (const [d, t] of Object.entries(w.tariffs[c] ?? {})) items.push(`🧱 ${t}% tariff on ${countryOf(d).short}`);
  for (const x of w.controls[c] ?? []) items.push(`⛔ ${chainMeta(x.chain).name} export controls → ${x.target === 'ALL' ? 'non-club' : countryOf(x.target).short}`);
  for (const k of w.bans[c] ?? []) items.push(`🚫 Forced-labor ban: ${k === 'all' ? 'all chains' : chainMeta(k).name}`);
  if (w.laws[c]) items.push('📜 Due-diligence law in force');
  if (w.club.includes(c)) items.push(`🌐 Minerals club (${w.club.map((m) => countryOf(m).short).join(', ')})`);
  for (const [k, n] of Object.entries(w.stockpile[c] ?? {})) items.push(`📦 ${chainMeta(k).name} stockpile (${n})`);
  for (const [d, t] of Object.entries(w.tariffs)) if (t[c]) items.push(`⚠ ${countryOf(d).short} charges you ${t[c]}%`);
  for (const [d, list] of Object.entries(w.controls)) for (const x of list) if (x.target === c || (x.target === 'ALL' && !(w.club.includes(c) && w.club.includes(d)))) items.push(`⚠ ${countryOf(d).short} controls ${chainMeta(x.chain).name} exports to you`);
  return items.length ? h('ul', { class: 'in-force' }, items.map((t) => h('li', {}, t))) : h('p', { class: 'muted small' }, 'No policies in force yet.');
}

// ---------- decide ----------
function renderDecide() {
  const c = myCountry();
  const timer = state.deadline ? h('div', { class: 'timer', id: 'timer' }, '') : null;
  queueMicrotask(tickTimer);
  const top = h('div', { class: 'decide-top' },
    eventCard(),
    h('div', { class: 'panel stack' },
      h('div', { class: 'spread' }, h('h3', {}, c ? `${countryOf(c).name} today` : 'World leaders'), timer),
      c ? kpiRow(c, null) : countryStatusList(),
      c ? h('details', { class: 'in-force-box' }, h('summary', {}, 'Policies in force'), policiesInForce(c)) : null));

  return h('div', { class: 'stack' },
    top,
    h('div', { class: 'grid-2' },
      supplyPanel(null),
      h('aside', { class: 'stack' },
        c ? policyDesk(c) : h('div', { class: 'panel' }, h('p', {}, 'You’re spectating. Pick a country in the lobby next game, or follow along here.')),
        h('div', { class: 'panel stack' }, h('h3', {}, 'Countries'), countryStatusList()),
        state.you?.isHost ? h('button', { class: 'ghost', style: 'width:100%', onclick: () => send({ type: 'resolve' }) }, 'Resolve the round now (host)') : null)));
}

function defaultParams(def, c) {
  const a = { type: def.id };
  const others = state.countries.filter((x) => x.id !== c);
  const lowest = [...others].sort((x, y) => (state.world.trust[c][x.id] ?? 50) - (state.world.trust[c][y.id] ?? 50))[0];
  for (const p of def.params) {
    if (p === 'target') a.target = lowest.id;
    if (p === 'targetOrAll') a.target = lowest.id;
    if (p === 'chain' || p === 'chainOrAll') a.chain = ui.chain;
    if (p === 'stage') a.stage = 0;
  }
  return a;
}

function paramControls(a, c, onChange) {
  const def = state.static.actions.find((x) => x.id === a.type);
  const sel = (label, value, options, key, num = false) => h('label', { class: 'field inline' }, label,
    h('select', { onchange: (e) => { a[key] = num ? Number(e.target.value) : e.target.value; onChange(); } },
      options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))));
  const others = state.countries.filter((x) => x.id !== c).map((x) => [x.id, x.name]);
  const chains = state.static.chains.map((x) => [x.id, `${x.icon} ${x.name}`]);
  return def.params.map((p) => {
    if (p === 'target') return sel('Country', a.target, others, 'target');
    if (p === 'targetOrAll') return sel('Against', a.target, [...others, ['ALL', 'Everyone outside the club']], 'target');
    if (p === 'chain') return sel('Chain', a.chain, chains, 'chain');
    if (p === 'chainOrAll') return sel('Chain', a.chain, [...chains, ['all', 'All chains']], 'chain');
    if (p === 'stage') return sel('Stage', a.stage, chainMeta(a.chain).stages.map((t, i) => [i, t]), 'stage', true);
    return null;
  });
}

function policyDesk(c) {
  const key = `${state.code}:${state.round}:${c}`;
  if (draft.key !== key) draft = { key, slots: [] };
  const locked = state.myDecision;
  const slots = locked ? locked.actions : draft.slots;
  const max = state.actionsPerRound;
  const box = h('div', { class: 'panel stack policy-desk' });

  const redraw = () => box.replaceChildren(...deskContent());
  const deskContent = () => {
    const slotEls = Array.from({ length: max }, (_, i) => {
      const a = slots[i];
      if (!a) return h('div', { class: 'slot empty' }, h('span', { class: 'slot-n' }, i + 1), 'Pick a policy below');
      const def = state.static.actions.find((x) => x.id === a.type);
      return h('div', { class: 'slot' },
        h('div', { class: 'spread' },
          h('span', { class: 'slot-title' }, h('span', { class: 'slot-n' }, i + 1), `${def.icon} ${def.label}`),
          locked ? null : h('button', { class: 'link', onclick: () => { draft.slots.splice(i, 1); redraw(); } }, 'Remove')),
        locked ? null : h('div', { class: 'slot-params' }, paramControls(a, c, redraw)),
        def.cost ? h('div', { class: 'small muted' }, `Cost: −${def.cost} Prosperity`) : null);
    });
    const groups = [...new Set(state.static.actions.map((x) => x.group))];
    const menu = locked ? null : h('div', { class: 'action-menu' }, groups.map((g) => h('div', { class: 'action-group' },
      h('div', { class: 'ag-title' }, g),
      state.static.actions.filter((x) => x.group === g).map((def) => {
        const chosen = draft.slots.filter((x) => x.type === def.id).length;
        const full = draft.slots.length >= max;
        const btn = h('button', {
          class: `action-card${chosen ? ' chosen' : ''}`, disabled: full && !chosen,
          onclick: () => {
            if (draft.slots.length >= max) return;
            draft.slots.push(defaultParams(def, c));
            redraw();
          },
        }, h('span', { class: 'ac-icon' }, def.icon), h('span', { class: 'ac-text' }, h('b', {}, def.label), h('span', {}, def.blurb)),
        def.cost ? h('span', { class: 'ac-cost' }, `−${def.cost}`) : null);
        return btn;
      }))));
    return [
      h('div', { class: 'spread' }, h('h2', {}, 'Your policies'), h('span', { class: 'small muted' }, `${max} per round`)),
      ...slotEls,
      locked
        ? h('div', { class: 'locked-box' }, h('b', {}, `✓ Locked in by ${locked.lockedBy}`), h('button', { class: 'link', onclick: () => { draft.slots = locked.actions.map((x) => ({ ...x })); send({ type: 'unsubmit' }); } }, 'Change'))
        : h('button', { class: 'primary', style: 'width:100%', disabled: draft.slots.length < max, onclick: () => send({ type: 'submit', actions: draft.slots }) },
            draft.slots.length < max ? `Choose ${max - draft.slots.length} more` : 'Enact these policies'),
      menu,
    ];
  };
  redraw();
  return box;
}

function tickTimer() {
  const el = document.getElementById('timer');
  if (!el || !state?.deadline) return;
  const left = Math.max(0, Math.ceil((state.deadline - (Date.now() + clockOffset)) / 1000));
  el.textContent = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  el.classList.toggle('low', left <= 15);
}
setInterval(tickTimer, 250);

// ---------- resolve ----------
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
    feed.append(h('li', { class: `feed-item${cc.id === c ? ' me' : ''}`, style: `animation-delay:${0.15 * i++}s;--cc:${cc.color}` },
      h('div', { class: 'feed-head' }, h('span', { class: 'cc-dot' }), h('b', {}, cc.name),
        h('span', { class: 'small muted' }, ctrl === 'human' ? 'players' : ctrl === 'idle' ? 'did not decide in time' : 'computer')),
      items.length ? h('ul', {}, items.map((hl) => h('li', {}, hl.text, hl.note ? h('span', { class: 'small muted' }, ` (${hl.note})`) : null))) : h('div', { class: 'small muted' }, 'No new policy.')));
  }

  const profile = r.profileMoves.map((pm) => h('div', { class: 'panel profile-move' },
    h('div', { class: 'small muted' }, `Computer-run, drawn from the ${pm.leader} leadership profile`),
    h('h3', { class: 'pm-title' }, `${pm.leader}: “${pm.text}”`),
    h('div', { class: 'row' }, h('span', { class: 'badge cat' }, pm.pattern), h('span', { class: 'small muted' }, `Profile scenario: ${pm.scenario}`)),
    oddsBars(pm.odds, pm.choice),
    h('div', { class: 'small muted' }, pm.options.map((o, k) => `${'ABCD'[k]}: ${o.text}`).join(' · '))));

  const adj = r.adjustments.filter((a) => !a.reason.endsWith('(cost)'));
  const table = standingsTable(r.before);

  return h('div', { class: 'stack' },
    h('div', { class: 'panel resolve-head' },
      h('div', {}, h('div', { class: 'small muted' }, `Round ${state.round + 1} of ${state.totalRounds} · results`), h('h1', {}, `${e.icon} ${e.title}`)),
      state.you?.isHost
        ? h('button', { class: 'accent', onclick: () => send({ type: 'next' }) }, last ? 'See final results →' : 'Next crisis →')
        : h('span', { class: 'muted small' }, 'Waiting for the host to continue…')),
    c ? h('div', { class: 'panel stack' }, h('h3', {}, `${countryOf(c).name}: how your scores moved`), kpiRow(c, r.before)) : null,
    h('div', { class: 'grid-2' },
      h('section', { class: 'stack' },
        ...profile,
        h('div', { class: 'panel stack' }, h('h3', {}, 'What every country did'), feed),
        adj.length ? h('div', { class: 'panel stack' }, h('h3', {}, 'Fallout from the crisis'),
          h('ul', { class: 'fallout' }, adj.map((a) => h('li', { class: a.delta < 0 ? 'down' : 'up' },
            h('span', { class: 'mini-chip', style: `background:${countryOf(a.country).color};color:${ink(countryOf(a.country).color)}` }, countryOf(a.country).short),
            ` ${a.reason}: ${METRIC_LABELS[a.metric]} ${a.delta > 0 ? '+' : ''}${a.delta}`)))) : null,
        supplyPanel(r.statusBefore)),
      h('aside', { class: 'stack' }, h('div', { class: 'panel stack' }, h('h3', {}, 'Standings'), table))));
}

function standingsTable(before) {
  const start = state.world.history[0].metrics;
  const now = state.world.metrics;
  const rows = state.countries.map((c) => ({
    c, score: now[c.id].score, total: now[c.id].score - start[c.id].score, round: before ? now[c.id].score - before[c.id].score : 0,
  })).sort((a, b) => b.total - a.total);
  const fmt = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
  return h('table', { class: 'standings' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Country'), h('th', { class: 'num' }, 'Score'), before ? h('th', { class: 'num' }, 'Round') : null, h('th', { class: 'num' }, 'Since start'))),
    h('tbody', {}, rows.map((x) => h('tr', { class: x.c.id === myCountry() ? 'me' : '' },
      h('td', {}, h('span', { class: 'cc-dot', style: `--cc:${x.c.color}` }), ` ${x.c.short}`, x.c.control === 'human' ? '' : h('span', { class: 'small muted' }, ' · cpu')),
      h('td', { class: 'num' }, x.score.toFixed(1)),
      before ? h('td', { class: `num ${x.round > 0 ? 'pos' : x.round < 0 ? 'neg' : ''}` }, fmt(x.round)) : null,
      h('td', { class: `num ${x.total > 0 ? 'pos' : x.total < 0 ? 'neg' : ''}` }, fmt(x.total))))));
}

// ---------- final ----------
function renderFinal() {
  const st = state.final.standings;
  const hist = state.world.history;
  const start = hist[0].metrics;
  const series = state.countries.map((c) => ({
    id: c.id, name: c.short, color: c.color, emphasis: c.control === 'human' || st.find((x) => x.country === c.id)?.human,
    values: hist.map((x) => Math.round((x.metrics[c.id].score - start[c.id].score) * 10) / 10),
  }));
  const awards = ['prosperity', 'security', 'transparency', 'ethics'].map((m) => {
    const best = [...state.countries].sort((a, b) => (state.world.metrics[b.id][m] - start[b.id][m]) - (state.world.metrics[a.id][m] - start[a.id][m]))[0];
    const gain = state.world.metrics[best.id][m] - start[best.id][m];
    return h('div', { class: 'award', style: `--cc:${best.color}` },
      h('div', { class: 'small muted' }, `Best change in ${METRIC_LABELS[m]}`),
      h('b', {}, best.name), h('span', { class: 'mono' }, `${gain > 0 ? '+' : ''}${gain.toFixed(1)}`));
  });
  const top = st.slice(0, 3);
  const c = myCountry();

  return h('div', { class: 'stack' },
    h('div', { class: 'panel stack' },
      h('h3', {}, 'Final results'),
      h('h1', {}, `${countryOf(st[0].country).name} improved the most`),
      h('div', { class: 'podium' }, top.map((x, i) => {
        const cc = countryOf(x.country);
        return h('div', { class: `spot${i === 0 ? ' first' : ''}`, style: `--cc:${cc.color}` },
          h('div', { class: 'rank' }, ['1st', '2nd', '3rd'][i]),
          h('div', { class: 'nm' }, cc.name),
          h('div', { class: 'sc' }, `${x.change > 0 ? '+' : ''}${x.change.toFixed(1)}`),
          h('div', { class: 'small muted' }, x.players.length ? x.players.join(', ') : 'computer'));
      })),
      h('div', { class: 'awards' }, awards)),
    h('div', { class: 'grid-2' },
      h('section', { class: 'stack' },
        h('div', { class: 'panel' }, lineChart({ series, xLabels: hist.map((x) => (x.round ? `R${x.round}` : 'Start')), yLabel: 'Score change since the start, by round', zeroLine: true })),
        h('div', { class: 'panel stack' }, h('h3', {}, 'Final scores'), finalTable()),
        supplyPanel(null)),
      h('aside', { class: 'stack' },
        c ? h('div', { class: 'panel stack' }, h('h3', {}, `${countryOf(c).name} over the game`), kpiRow(c, start)) : null,
        h('div', { class: 'panel stack' }, h('h3', {}, 'Standings'), standingsTable(null)),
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
