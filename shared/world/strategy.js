// Game theory in the game.
//
// 1. Payoff matrices: for a player and their main rival, the host simulates the four
//    combinations of Escalate (raise tariffs) and Cooperate (diplomatic outreach) two
//    rounds ahead, then reads off best responses, pure-strategy Nash equilibria, the
//    joint-best outcome and the type of game (Prisoner's Dilemma, dominant strategy…).
// 2. Strategy profiles: at the end, each country's play is classified from its moves
//    (first strikes, retaliation, cooperation), in the language of repeated games.

import { COUNTRY_IDS, CHAIN_IDS, getCountry, getChain } from './data.js';

/**
 * A country's strongest lever against a target: export controls on the chain where it
 * supplies the largest share of the target's needs (if that share is meaningful),
 * otherwise tariffs.
 */
export function strongestLever(w, actor, target) {
  let best = null;
  for (const chain of CHAIN_IDS) {
    for (let st = 0; st < 3; st++) {
      let mine = 0;
      for (const n of w.allNodes()) {
        if (n.chain !== chain || n.stage !== st || n.owner !== actor) continue;
        mine += w.capacity(n) * w.availability(target, n).a;
      }
      if (mine >= 0.3 && (!best || mine > best.share)) best = { chain, share: mine };
    }
  }
  if (best && !w.s.controls[actor].some((x) => x.chain === best.chain && x.target === target)) {
    return { action: { type: 'exportControl', chain: best.chain, target }, text: `Export controls on ${getChain(best.chain).name}` };
  }
  return { action: { type: 'tariff', target }, text: 'Raise tariffs' };
}

export const STRATS = [
  { id: 'escalate', label: 'Escalate' },
  { id: 'cooperate', label: 'Cooperate' },
];
const coop = (target) => ({ action: { type: 'diplomacy', target }, text: 'Diplomatic outreach' });

const r1 = (v) => Math.round(v * 10) / 10;

/** The rival a country has the most at stake with: lowest mutual trust, ties to the bigger trader. */
export function mainRival(w, c) {
  return COUNTRY_IDS.filter((d) => d !== c).sort((a, b) => (w.s.trust[c][a] - w.s.trust[c][b]) || (a === 'CN' ? -1 : b === 'CN' ? 1 : 0))[0];
}

/**
 * @returns {{ rival, cells: {you, them}[][], nash: [i,j][], best: [i,j], kind, advice, dominant: {you, them} }}
 * cells[i][j]: you play STRATS[i], the rival plays STRATS[j]; values are overall score change.
 */
export function payoffMatrix(w, c, event, rival = mainRival(w, c)) {
  const base = w.metrics(c).score;
  const baseR = w.metrics(rival).score;
  const moves = { you: [strongestLever(w, c, rival), coop(rival)], them: [strongestLever(w, rival, c), coop(c)] };
  const cells = [0, 1].map((i) => [0, 1].map((j) => {
    const sim = w.clone();
    sim.resolveRound({ [c]: [moves.you[i].action], [rival]: [moves.them[j].action] }, event);
    sim.startRound(null);
    sim.resolveRound({}, null);
    return { you: r1(sim.metrics(c).score - base), them: r1(sim.metrics(rival).score - baseR) };
  }));
  const youBest = (j) => (cells[0][j].you >= cells[1][j].you ? 0 : 1);
  const themBest = (i) => (cells[i][0].them >= cells[i][1].them ? 0 : 1);
  const nash = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) if (youBest(j) === i && themBest(i) === j) nash.push([i, j]);
  let best = [0, 0];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const v = cells[i][j].you + cells[i][j].them;
    if (v > cells[best[0]][best[1]].you + cells[best[0]][best[1]].them) best = [i, j];
  }
  const dominant = {
    you: youBest(0) === youBest(1) ? STRATS[youBest(0)].id : null,
    them: themBest(0) === themBest(1) ? STRATS[themBest(0)].id : null,
  };
  const name = getCountry(rival).short;
  let kind;
  let advice;
  const ee = cells[0][0];
  const cc = cells[1][1];
  if (nash.some(([i, j]) => i === 0 && j === 0) && cc.you > ee.you && cc.them > ee.them) {
    kind = "Prisoner's Dilemma";
    advice = `Each side gains by escalating whatever the other does, yet mutual escalation leaves both worse off than mutual cooperation. In a repeated game, trust and credible retaliation (tit-for-tat) are what sustain cooperation with ${name}.`;
  } else if (dominant.you && dominant.them) {
    kind = 'Dominant strategies';
    advice = `${dominant.you === 'cooperate' ? 'Cooperating' : 'Escalating'} is your best move whatever ${name} does, and ${name}'s best move is to ${dominant.them}.`;
  } else if (nash.length === 2) {
    kind = 'Coordination game';
    advice = `Two stable outcomes: what pays depends on what you expect ${name} to do. Signaling intent (diplomacy) helps you land on the better one.`;
  } else if (!nash.length) {
    kind = 'No stable outcome';
    advice = `No pure-strategy equilibrium: each side wants to do the opposite of the other. Unpredictability has value here.`;
  } else {
    kind = 'Asymmetric standoff';
    advice = `The equilibrium is you ${STRATS[nash[0][0]].label.toLowerCase()}, ${name} ${STRATS[nash[0][1]].label.toLowerCase()}s.`;
  }
  return { rival, cells, nash, best, kind, advice, dominant, moves: { you: moves.you.map((m) => m.text), them: moves.them.map((m) => m.text) } };
}

const HOSTILE = new Set(['tariff', 'exportControl']);
const FRIENDLY = new Set(['liftTariffs', 'liftControls', 'diplomacy', 'joinClub']);
const targetsOf = (a, c) => (a.target === 'ALL' ? COUNTRY_IDS.filter((d) => d !== c) : a.target ? [a.target] : []);

/**
 * Classify every country's play over the game.
 * @param {{ actions: Record<string, object[]> }[]} rounds  actions per round, in order
 */
export function strategyProfiles(rounds) {
  const out = {};
  for (const c of COUNTRY_IDS) {
    let firstStrikes = 0;
    let retaliations = 0;
    let friendly = 0;
    let forgiven = 0;
    rounds.forEach((r, k) => {
      const prev = rounds[k - 1]?.actions ?? {};
      const hitMe = new Set(Object.entries(prev).filter(([d, list]) => d !== c && list.some((a) => HOSTILE.has(a.type) && targetsOf(a, d).includes(c))).map(([d]) => d));
      for (const a of r.actions[c] ?? []) {
        if (HOSTILE.has(a.type)) {
          if (targetsOf(a, c).some((d) => hitMe.has(d))) retaliations++;
          else firstStrikes++;
        } else if (FRIENDLY.has(a.type)) {
          friendly++;
          if (a.target && hitMe.has(a.target)) forgiven++;
        }
      }
    });
    const hostile = firstStrikes + retaliations;
    let id;
    let label;
    let text;
    if (!hostile) {
      [id, label, text] = ['cooperator', 'Unconditional cooperator', 'Never escalated. Builds trust, but can be exploited by first-strikers.'];
    } else if (firstStrikes === 0) {
      [id, label, text] = ['titfortat', 'Tit-for-tat', 'Only escalated in response to being hit. Axelrod’s classic winner in repeated games: nice, retaliatory, forgiving.'];
    } else if (firstStrikes >= 2 && firstStrikes >= friendly) {
      [id, label, text] = ['aggressor', 'First-striker', 'Escalated first and often. Wins short-term leverage, invites retaliation spirals.'];
    } else {
      [id, label, text] = ['opportunist', 'Opportunist', 'Mixed cooperation with occasional unprovoked escalation, testing what rivals will tolerate.'];
    }
    out[c] = { id, label, text, firstStrikes, retaliations, friendly, forgiven };
  }
  return out;
}
