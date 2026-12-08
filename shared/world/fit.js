// Situational fit: the hidden half of every policy's payoff.
//
// The simulation gives each policy its mechanical effect. On top of that, how well a policy
// works depends on the situation it lands in: a stockpile is a lifesaver when supply is cut
// and wasted money when it isn't; new plants pay off early in the game and not at the end;
// a tariff on a partner who just offered peace earns a quick gain and a reputation cost.
//
// Players never see these numbers. They see the clues (`situation`) and must read them;
// after the reveal, every policy's reason is explained. Computer-run leaders judge the same
// clues with human-like error (see ai.js), so nobody plays with hidden information.
//
// Only facts shown to players are used, plus what rivals actually played this round.

import { CHAIN_IDS, COUNTRY_IDS, getChain, getCountry } from './data.js';

const short = (c) => getCountry(c)?.short ?? c;
const chainName = (k) => getChain(k)?.name ?? k;
const hostile = (a, c) => (a.type === 'tariff' || a.type === 'exportControl') && (a.target === c || a.target === 'ALL');
const friendly = (a, c) => (a.type === 'diplomacy' || a.type === 'liftTariffs') && a.target === c;

/** Chains the current crisis is about (from its hints). */
export function crisisChains(event) {
  const out = new Set();
  for (const v of Object.values(event?.hints ?? {})) {
    if (v && typeof v === 'object') for (const k of Object.keys(v)) if (CHAIN_IDS.includes(k)) out.add(k);
  }
  return out;
}

/** The visible facts a leader reads before choosing. Shown to players as clues. */
export function situation(w, c, event) {
  const s = w.s;
  const chains = Object.fromEntries(CHAIN_IDS.map((k) => {
    const pic = w.chainPicture(c, k);
    // Only foreign suppliers count: a ban never blocks a country's own plants, so a scandal in
    // your own region is not a supply risk to you, and no one is judged by where they sit.
    const foreign = w.allNodes().filter((n) => n.chain === k && n.owner !== c);
    const hits = foreign.filter((n) => s.revealed.includes(n.id) && w.availability(c, n).a > 0);
    const flagged = hits.length > 0;
    // How much of your imports at that stage the flagged suppliers provide: the same market for everyone.
    const flaggedShare = Math.max(0, ...hits.map((n) => {
      const stage = foreign.filter((x) => x.stage === n.stage).reduce((a, x) => a + w.capacity(x), 0);
      return stage ? w.capacity(n) / stage : 0;
    }));
    const mapped = pic.stages.reduce((a, x) => a + x.transparency, 0) / 3;
    return [k, {
      disrupted: pic.bottleneck < 0.85,
      stock: (s.stockpile[c][k] ?? 0) > 0,
      flagged,
      mapped,
      dependency: pic.concentration,
      flaggedShare,
      crisis: crisisChains(event).has(k),
    }];
  }));
  const mappedAll = CHAIN_IDS.reduce((a, k) => a + chains[k].mapped, 0) / CHAIN_IDS.length;
  return {
    chains,
    mappedAll,
    prosperity: s.prosperity[c],
    roundsLeft: s.roundsLeft ?? 3,
    trust: { ...s.trust[c] },
    hitBy: [...(s.hitBy?.[c] ?? [])],
    club: s.club.filter((m) => m !== c),
    inClub: s.club.includes(c),
    holdings: Object.entries(s.territories ?? {}).filter(([, h]) => h.holder === c).map(([id, h]) => ({ id, mode: h.mode })),
  };
}

/**
 * Hidden fit of one country's policies.
 * @param {object} sit     situation(w, c, event) taken before anyone moves
 * @param {object[]} own   the country's policies
 * @param {Record<string, object[]>} others  what everyone else played (empty = unknown)
 * @returns {{ type, why, d: Record<string, number>, good: boolean }[]}
 */
export function policyFit(sit, c, own, others = {}) {
  const out = [];
  const add = (a, d, why) => out.push({ type: a.type, chain: a.chain, target: a.target, why, d, good: Object.values(d).reduce((x, y) => x + y, 0) >= 0 });
  const seenPeace = new Set();
  const joiners = COUNTRY_IDS.filter((d) => d !== c && (others[d] ?? []).some((a) => a.type === 'joinClub'));
  for (const a of own) {
    const k = a.chain;
    const ch = k && sit.chains[k];
    const weakOp = a.op != null && a.op < 0.5;
    switch (a.type) {
      case 'stockpile':
        if (ch.stock) add(a, { prosperity: -4 }, `You already had a ${chainName(k)} stockpile, so this one mostly sat in warehouses.`);
        else if (ch.disrupted) add(a, { security: 9 }, `${chainName(k)} supply was disrupted and you had no buffer: the stockpile kept factories running.`);
        else if (ch.crisis) add(a, { security: 3 }, `A sensible hedge while ${chainName(k)} was under pressure, though supply never actually broke.`);
        else add(a, { prosperity: -3 }, `${chainName(k)} supply was flowing fine, so you paid storage for nothing.`);
        break;
      case 'invest':
        if (sit.roundsLeft <= 1) add(a, { prosperity: -6 }, 'Too late: new plants won’t open before the game ends.');
        else if (sit.prosperity < 50) add(a, { prosperity: -5 }, 'Money was tight. The subsidy deepened the squeeze.');
        else if (sit.roundsLeft >= 4 && sit.prosperity >= 55) add(a, { security: 6, prosperity: 2 }, `Early, well-funded investment in ${chainName(k)}: plenty of time for it to pay off.`);
        else add(a, { security: 2 }, `The new ${chainName(k)} plant helps, but slowly.`);
        break;
      case 'forcedLaborBan': {
        let d;
        let why;
        if (ch.flagged && ch.flaggedShare < 0.55) {
          d = { ethics: 9 };
          why = `The flagged ${chainName(k)} source was in your supply and you had alternatives: the ban removed abuse without shortages.`;
        } else if (ch.flagged) {
          d = { ethics: 4, prosperity: -6 };
          why = `The flagged source supplied ${Math.round(ch.flaggedShare * 100)}% of your ${chainName(k)} imports at that stage: the ban caused shortages.`;
        } else {
          d = { ethics: 1, prosperity: -2 };
          why = `Little of your ${chainName(k)} supply was flagged, so the ban was mostly symbolic.`;
        }
        if (weakOp && d.ethics > 0) {
          d.ethics = Math.round(d.ethics / 2);
          why += ' A weak customs check let banned goods leak through.';
        }
        add(a, d, why);
        break;
      }
      case 'audit': {
        let d;
        let why;
        if (ch.mapped < 0.5) {
          d = { transparency: 7 };
          why = `Your ${chainName(k)} chain was murky: the audit uncovered real unknowns.`;
        } else if (ch.mapped >= 0.8) {
          d = { prosperity: -3 };
          why = `${chainName(k)} was already mapped, so the audit learned little.`;
        } else {
          d = { transparency: 3 };
          why = `The audit filled in some gaps in ${chainName(k)}.`;
        }
        if (weakOp && d.transparency) {
          d.transparency = Math.round(d.transparency / 2);
          why += ' The ownership trace went cold partway.';
        }
        add(a, d, why);
        break;
      }
      case 'dueDiligence':
        if (sit.prosperity < 50) add(a, { prosperity: -4, transparency: 2 }, 'Compliance costs bit while your economy was weak.');
        else if (sit.mappedAll < 0.55) add(a, { transparency: 5, ethics: 3 }, 'Your supply chains were opaque: the law forced disclosure where it mattered.');
        else add(a, { transparency: 2 }, 'Your chains were already fairly well mapped, so the law added a little.');
        break;
      case 'tariff':
      case 'exportControl': {
        const targets = a.target === 'ALL' ? COUNTRY_IDS.filter((d) => d !== c && !(sit.inClub && sit.club.includes(d))) : [a.target];
        const t = targets.length === 1 ? targets[0] : null;
        const theirs = t ? (others[t] ?? []) : [];
        if (!t) add(a, { prosperity: 2, ethics: -3 }, 'Hoarding helped you at home, but allies saw you put yourself first.');
        else if (theirs.some((x) => hostile(x, c))) add(a, { prosperity: 4 }, `${short(t)} hit you too: standing firm meant you weren’t exploited.`);
        else if (theirs.some((x) => friendly(x, c))) add(a, { prosperity: 3, ethics: -3 }, `${short(t)} offered peace and you struck anyway: a short-term gain, a reputation cost.`);
        else if (sit.hitBy.includes(t)) add(a, { prosperity: 3 }, `${short(t)} hit you last round: retaliating restored deterrence.`);
        else if ((sit.trust[t] ?? 50) >= 60) add(a, { prosperity: -6 }, `${short(t)} trusted you. The attack wrecked a valuable relationship.`);
        else if (sit.prosperity < 50) add(a, { prosperity: -4 }, 'Your economy was too weak to absorb a trade war.');
        else add(a, { prosperity: 1 }, `Some leverage over ${short(t)}, at the cost of goodwill.`);
        break;
      }
      case 'diplomacy':
      case 'liftTariffs': {
        const t = a.target;
        if (seenPeace.has(t)) break;
        seenPeace.add(t);
        const theirs = others[t] ?? [];
        if (theirs.some((x) => friendly(x, c))) add(a, { prosperity: 6 }, `You and ${short(t)} both stepped back at the same time: trade recovered.`);
        else if (theirs.some((x) => hostile(x, c))) add(a, { prosperity: -5 }, `${short(t)} hit you while you reached out.`);
        else if ((sit.trust[t] ?? 50) < 45) add(a, { prosperity: 3 }, `A frosty relationship with ${short(t)} thawed.`);
        else add(a, { prosperity: 1 }, `Relations with ${short(t)} were already fine, so the gesture changed little.`);
        break;
      }
      case 'joinClub': {
        const partners = new Set([...sit.club, ...joiners]).size;
        if (partners >= 3) add(a, { security: 7 }, `${partners} partners shared supply through the club.`);
        else if (partners >= 1) add(a, { security: 3 }, `Only ${partners} partner${partners > 1 ? 's' : ''} to share with: a modest gain.`);
        else add(a, { prosperity: -3 }, 'Nobody else was in the club yet: dues with no one to share with.');
        break;
      }
      default:
        break;
    }
  }
  return out;
}

/** Total fit in score units (the overall score is the mean of four metrics). */
export const fitScore = (fits) => fits.reduce((a, f) => a + Object.values(f.d).reduce((x, y) => x + y, 0), 0) / 4;

/** Which response card (index) a set of policies is, or -1 for a custom plan. */
export function cardIndex(event, acts) {
  const opts = event?.dilemma?.options ?? [];
  return opts.findIndex((o) => o.actions.length === acts.length && o.actions.every((x) => acts.some((a) => a.type === x.type
    && (x.chain == null || a.chain === x.chain) && (x.stage == null || a.stage === x.stage))));
}
