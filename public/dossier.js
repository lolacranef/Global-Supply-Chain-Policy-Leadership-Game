// Leader dossier: a briefing on a country and its leader's simulated persona.
// Country facts are computed from the starting world; persona facts come from the
// leader profile (shared/leaders) and the virtual-leader settings (shared/world/ai.js).

import { h } from './dom.js';
import { icon } from './viz/icons.js';
import { World, METRIC_LABELS } from './shared/world/sim.js';
import { COUNTRIES, CHAINS, NODES, RISK_HIGH, AI_BIAS, getCountry, ownerName } from './shared/world/data.js';
import { getLeader } from './shared/leaders/index.js';
import { adjustedOdds, isPlayable } from './shared/engine.js';
import { PROFILE_RESPONSES } from './shared/world/ai.js';
import { strongestLever } from './shared/world/strategy.js';

const ACTION_LABEL = {
  tariff: 'Tariffs', liftTariffs: 'Lifting tariffs', exportControl: 'Export controls', liftControls: 'Lifting controls',
  forcedLaborBan: 'Forced-labor bans', liftBan: 'Repealing bans', dueDiligence: 'Disclosure laws', repealLaw: 'Repealing laws',
  audit: 'Supplier audits', invest: 'Domestic capacity', stockpile: 'Stockpiles', joinClub: 'Minerals club', club: 'Minerals club',
  diplomacy: 'Diplomacy', retaliate: 'Retaliation',
};
const pct = (x) => `${Math.round(x * 100)}%`;
let baseWorld = null;

export const initials = (name) => name.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).slice(0, 2).join('');

/** Monogram avatar for a leader (no likenesses of real people). */
export function avatar(country, leaderName, size = 'md') {
  return h('span', { class: `avatar ${size}`, style: `--cc:${country.color}`, 'aria-hidden': 'true' }, initials(leaderName || country.name));
}

function countryFacts(cid) {
  baseWorld ??= new World();
  const w = baseWorld;
  const strengths = [];
  const deps = [];
  const risks = [];
  for (const ch of CHAINS) {
    for (let st = 0; st < 3; st++) {
      const share = NODES.filter((n) => n.chain === ch.id && n.stage === st && n.owner === cid).reduce((a, n) => a + n.share, 0);
      if (share >= 0.25) strengths.push({ share, text: `${pct(share)} of global ${ch.stages[st].toLowerCase()} (${ch.name})` });
    }
    const pic = w.chainPicture(cid, ch.id);
    // Largest single foreign supplier at the most concentrated stage.
    const st = pic.stages.reduce((b, x, i, arr) => (x.concentration > arr[b].concentration ? i : b), 0);
    if (pic.stages[st].concentration >= 0.3) {
      const by = {};
      for (const n of NODES) if (n.chain === ch.id && n.stage === st && n.owner !== cid) by[n.owner] = (by[n.owner] ?? 0) + n.share;
      const [who] = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
      deps.push({ share: pic.stages[st].concentration, text: `${ownerName(who)} supplies ${pct(pic.stages[st].concentration)} of your ${ch.stages[st].toLowerCase()} (${ch.name})` });
    }
    const highRisk = NODES.filter((n) => n.chain === ch.id && n.owner !== cid && n.risk >= RISK_HIGH).reduce((a, n) => a + n.share, 0) / 3;
    if (highRisk >= 0.08) risks.push({ share: highRisk, text: `${pct(highRisk)} of ${ch.name} supply, across all tiers, carries high labor-rights risk` });
  }
  const trust = Object.entries(w.s.trust[cid]).sort((a, b) => b[1] - a[1]);
  const levers = COUNTRIES.filter((c) => c.id !== cid).map((c) => ({ c, lever: strongestLever(w, cid, c.id) }))
    .filter((x) => x.lever.action.type === 'exportControl');
  const uniq = [...new Map(levers.map((x) => [x.lever.text, x])).values()];
  return {
    metrics: w.metrics(cid),
    strengths: strengths.sort((a, b) => b.share - a.share).slice(0, 4),
    deps: deps.sort((a, b) => b.share - a.share).slice(0, 4),
    risks: risks.sort((a, b) => b.share - a.share).slice(0, 3),
    ally: trust[0], rival: trust[trust.length - 1],
    levers: uniq.map((x) => x.lever.text),
  };
}

function behaviorMix(leader) {
  const meters = Object.fromEntries(leader.meters.map((m) => [m.id, m.start]));
  const mix = {};
  for (const sc of leader.scenarios) {
    adjustedOdds(sc, meters).forEach((p, i) => {
      const pat = sc.options[i].pattern;
      mix[pat] = (mix[pat] ?? 0) + p / leader.scenarios.length;
    });
  }
  return Object.entries(mix).sort((a, b) => b[1] - a[1]);
}

const bar = (label, v, max = 1, cls = '', asPct = max === 1) => h('div', { class: `dbar ${cls}` },
  h('span', { class: 'dbar-l' }, label),
  h('span', { class: 'dbar-track' }, h('span', { class: 'dbar-fill', style: `width:${Math.max(2, (v / max) * 100).toFixed(1)}%` })),
  h('span', { class: 'dbar-v mono' }, typeof v === 'number' && asPct ? pct(v) : String(v)));

const list = (items, empty) => (items.length ? h('ul', { class: 'dlist' }, items.map((x) => h('li', {}, x.text ?? x))) : h('p', { class: 'muted small' }, empty));

/**
 * @param {string} cid
 * @param {{ pressures?: object, agenda?: object|null, live?: object }} ctx
 */
export function dossier(cid, ctx = {}) {
  const country = getCountry(cid);
  const leader = getLeader(country.leaderId);
  const ready = leader && isPlayable(leader);
  const resp = ready ? PROFILE_RESPONSES[leader.id] : null;
  const persona = resp?.persona;
  const f = countryFacts(cid);
  const m = ctx.live ?? f.metrics;

  const personaSection = ready
    ? [
        h('p', { class: 'd-summary' }, leader.summary),
        h('div', { class: 'muted small' }, `Source: ${leader.source}${leader.asOf ? ` · as of ${leader.asOf}` : ''}`),
        h('h4', {}, 'Decision patterns', h('span', { class: 'muted small' }, ' · share of first moves across the profile’s scenarios')),
        h('div', { class: 'dbars' }, behaviorMix(leader).slice(0, 6).map(([p, v]) => bar(p, v, 0.35, '', true))),
        persona ? h('h4', {}, 'How the virtual leader decides') : null,
        persona ? h('p', { class: 'small' }, 'It plays by your rules: each round it reads the same clues you see (disruptions, stockpiles, trust, the club, the treasury, the rounds left), weighs them with the priorities below, and picks one of the same response cards. It can misjudge, can’t see forecasts or anyone’s moves, and its operations succeed unevenly, like a person’s.') : null,
        persona ? h('div', { class: 'dbars' }, Object.entries(persona.weights).map(([k, v]) => bar(METRIC_LABELS[k], v, 2, 'w'))) : null,
        persona ? h('div', { class: 'leanings' },
          h('div', {}, h('b', {}, 'Favors '), Object.entries(persona.affinity).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k]) => h('span', { class: 'chip good' }, ACTION_LABEL[k] ?? k))),
          h('div', {}, h('b', {}, 'Resists '), Object.entries(persona.affinity).filter(([, v]) => v < 0).map(([k]) => h('span', { class: 'chip bad' }, ACTION_LABEL[k] ?? k)))) : null,
        persona?.brake ? h('p', { class: 'small muted' }, `Brake: ${persona.brake}`) : null,
        ctx.pressures?.[cid] ? h('h4', {}, 'Live pressures') : null,
        ctx.pressures?.[cid] ? h('div', { class: 'dbars' }, ctx.pressures[cid].map((p) => bar(p.label, p.value, 100, p.hot ? 'hot' : 'gauge'))) : null,
      ]
    : [
        h('div', { class: 'pending-box' }, icon('person', 18),
          h('div', {}, h('b', {}, 'Leader profile pending'),
            h('p', { class: 'small' }, `${leader?.name ?? 'This leader'}’s decision-making profile hasn’t been written yet, so the game doesn’t simulate their personal style. When computer-run, ${country.short} uses a generic national-interest strategy: equal weight on all four scores and the light country tendencies below.`))),
        h('h4', {}, 'Country tendencies'),
        h('div', { class: 'leanings' },
          h('div', {}, h('b', {}, 'Leans toward '), Object.entries(AI_BIAS[cid] ?? {}).filter(([, v]) => v > 0).map(([k]) => h('span', { class: 'chip good' }, ACTION_LABEL[k] ?? k))),
          h('div', {}, h('b', {}, 'Leans away from '), Object.entries(AI_BIAS[cid] ?? {}).filter(([, v]) => v < 0).map(([k]) => h('span', { class: 'chip bad' }, ACTION_LABEL[k] ?? k)))),
      ];

  const st = ready ? leader.style : null;
  const short = leader?.callName ?? leader?.name ?? country.short;
  const styleSection = st
    ? h('section', { class: 'd-style' },
        h('h3', {}, `How ${short} plays`),
        h('p', { class: 'd-headline' }, st.headline),
        h('p', { class: 'd-portrait' }, st.portrait),
        h('div', { class: 'd-instincts' }, st.instincts.map((x, i) => h('div', { class: 'd-instinct' }, h('span', { class: 'd-num mono' }, String(i + 1).padStart(2, '0')), h('b', {}, x.title), h('p', { class: 'small' }, x.text)))),
        h('div', { class: 'd-cols' },
          h('div', {}, h('h4', {}, 'What makes them back off'), list(st.brakes, '')),
          h('div', {}, h('h4', {}, 'Red lines'), list(st.redLines, '')),
          h('div', {}, h('h4', {}, 'Tells: signs of the next move'), list(st.tells, ''))),
        h('div', { class: 'd-cols two' },
          h('div', { class: 'd-advice' }, h('h4', {}, 'Across the table from them'), h('p', { class: 'small' }, st.vsPlayers)),
          h('div', { class: 'd-advice' }, h('h4', {}, 'If you take this seat'), h('p', { class: 'small' }, st.playAs))),
        h('p', { class: 'muted small' }, 'When no one claims this seat, the virtual leader plays in this style: on the crises its profile covers it draws a move from the decision patterns above; otherwise it picks one of the same cards you see, weighted by these priorities.'))
    : null;

  return h('article', { class: 'dossier', style: `--cc:${country.color}` },
    h('header', { class: 'd-head' },
      avatar(country, leader?.name, 'lg'),
      h('div', {},
        h('div', { class: 'eyebrow' }, icon('intel', 14), ' Leader briefing'),
        h('h2', {}, leader?.name ?? country.name),
        h('div', { class: 'muted' }, `${leader?.role ?? ''}${leader?.role ? ' · ' : ''}${country.name}`)),
      h('span', { class: `badge ${ready ? '' : 'pending'}` }, ready ? 'Persona: profile-driven' : 'Persona: generic')),
    ctx.agenda ? h('div', { class: 'agenda-box' }, icon('target', 18),
      h('div', {}, h('div', { class: 'eyebrow' }, 'Your secret national agenda'), h('b', {}, ctx.agenda.text),
        h('div', { class: 'small muted' }, `Worth a +6 bonus to your Leadership rating. ${ctx.agenda.met ? 'On track right now.' : 'Not met yet.'}`))) : null,
    h('div', { class: 'd-grid' },
      h('section', {},
        h('h3', {}, 'Country position'),
        h('div', { class: 'd-metrics' }, ['prosperity', 'security', 'transparency', 'ethics'].map((k) => h('div', { class: 'dm' }, h('span', {}, METRIC_LABELS[k]), h('b', { class: 'mono' }, m[k].toFixed(1))))),
        h('h4', {}, 'Strengths'), list(f.strengths, 'No dominant position in any supply chain.'),
        h('h4', {}, 'Dependencies'), list(f.deps, 'No heavy dependence on a single supplier.'),
        h('h4', {}, 'Labor-rights exposure'), list(f.risks, 'Low exposure.'),
        h('h4', {}, 'Strategic levers'), list(f.levers.map((t) => `${t} (you dominate a stage others depend on)`), 'No export-control leverage: your escalation tool is tariffs.'),
        h('h4', {}, 'Relations'),
        h('p', { class: 'small' }, `Closest partner: ${getCountry(f.ally[0]).name} (trust ${f.ally[1]}). Most strained: ${getCountry(f.rival[0]).name} (trust ${f.rival[1]}).`)),
      h('section', {}, h('h3', {}, 'Leader persona'), personaSection)),
    styleSection);
}

/** Show a dossier in a modal. */
export function openDossier(cid, ctx) {
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  const overlay = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', onclick: (e) => e.target === overlay && close() },
    h('div', { class: 'modal-panel' },
      h('button', { class: 'modal-close ghost', onclick: close, 'aria-label': 'Close briefing' }, '×'),
      dossier(cid, ctx)));
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
}
