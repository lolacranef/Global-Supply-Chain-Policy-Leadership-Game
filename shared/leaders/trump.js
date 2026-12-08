// Leader profile: Donald J. Trump.
// Built from the open-source leadership profile "Donald J. Trump: Persona and
// Economic Decision-Making" (as of December 7, 2026). Scenarios, probabilities
// and effects are illustrative analytic judgments, not predictions of real events.
// Full design notes: docs/Leadership_Forecast_Desk_Simulation.md

export default {
  id: 'trump',
  name: 'Donald J. Trump',
  callName: 'Trump', // how the briefing refers to them
  role: 'President of the United States',
  country: 'United States',
  status: 'ready',
  asOf: '2026-12-07',
  source: 'Donald J. Trump: Persona and Economic Decision-Making (open-source leadership profile)',
  summary:
    'Leverage-first deal-maker. Threats are opening bids, bond yields are the most reliable brake, ' +
    'loyalty is central, and the equity-stake reflex is now policy.',

  style: {
    headline: 'Opens with a threat, closes with a deal, keeps the tariff.',
    portrait:
      'Trump treats trade as a series of negotiations he can win with leverage. The opening move is a maximal threat (a tariff, a deadline, ' +
      'a public attack) meant to set the terms. A “tremendous deal” follows, usually announced before the details exist, and a residual tariff ' +
      'survives each round, so the baseline ratchets up. He works through personal relationships: CEOs who lobby him in person, leaders he ' +
      'calls “friends”, loyalty tests for his own party. The state as shareholder is now a reflex: equity stakes in Intel, MP Materials and ' +
      'others. His most reliable brake is the bond market. When yields spike and stocks fall, he pauses, as in April 2025, but rarely retreats all the way.',
    instincts: [
      { title: 'Leverage first', text: 'Tariffs and export controls are opening bids aimed at whoever he wants something from, allies included.' },
      { title: 'Shareholder state', text: 'Answers a struggling strategic company with a government equity stake or a “golden share”.' },
      { title: 'Transactional rapport', text: 'A call with Xi or a meeting with a chip CEO can flip a policy overnight, usually for a revenue cut or a purchase pledge.' },
      { title: 'Statute shopping', text: 'When a court blocks one legal basis for tariffs, he re-imposes them under another within hours.' },
      { title: 'The scoreboard', text: 'Gas prices, stocks and headline deals are how he keeps score. Visible wins matter more than disclosure rules.' },
    ],
    brakes: [
      'Bond yields and stock sell-offs: the most reliable reason he pauses.',
      'Inflation at the pump and the grocery store, especially before elections.',
      'Personal appeals from leaders and CEOs he likes.',
    ],
    redLines: [
      'Giving Congress back control of tariffs.',
      'Disclosure and due-diligence mandates on U.S. business.',
      'Being seen to lose a negotiation.',
    ],
    tells: [
      'A Truth Social post with a specific percentage and a date.',
      'A CEO visit to the Oval Office just before a decision on chips.',
      'A “90-day pause” as markets fall.',
    ],
    vsPlayers:
      'Expect tariffs early, especially if you run a trade surplus with the U.S. or sit on a chokepoint he wants. Concessions win a deal but rarely a full rollback. ' +
      'Market stress is your friend: when it runs hot, he de-escalates.',
    playAs:
      'Your weight is the U.S. market. Tariffs bring leverage and revenue but feed inflation and invite retaliation. ' +
      'Invest in domestic capacity at the chokepoints and watch market stress: that is when the real Trump pauses.',
  },

  meters: [
    { id: 'market', label: 'Market stress', start: 35, hotAbove: 60 },
    { id: 'inflation', label: 'Inflation pressure', start: 62, hotAbove: 60 },
    { id: 'capital', label: 'Political capital', start: 38 },
    { id: 'truce', label: 'China truce stability', start: 55 },
    { id: 'ally', label: 'Ally strain', start: 48, hotAbove: 60 },
  ],

  scenarios: [
    {
      id: 'forced-labor-tariffs',
      title: 'Forced-labor tariffs struck down',
      category: 'Trade',
      setup:
        'A federal appeals panel rules the July Section 301 forced-labor tariffs unlawful. Collection must stop in 30 days.',
      indicators: ['Court loss', 'Democratic Congress takes office in January'],
      options: [
        { text: 'Attacks the ruling the same day and re-imposes the duties under another statute (232, 122 or 338)', pattern: 'Statute-shopping', weight: 0.55, mods: { capital: -0.1 }, effects: { ally: 6, market: 4 } },
        { text: 'Appeals to the Supreme Court and keeps collecting while the appeal runs', pattern: 'Defiance', weight: 0.28, mods: {}, effects: { ally: 3 } },
        { text: 'Asks Congress to write the tariffs into law', pattern: 'Institutional', weight: 0.07, mods: { capital: 0.3 }, effects: { capital: -3 } },
        { text: 'Lets the tariffs lapse and pivots to bilateral deals', pattern: 'Market brake', weight: 0.1, mods: { market: 0.3, inflation: 0.2 }, effects: { ally: -6, inflation: -4 } },
      ],
      rationale:
        'The February 2026 IEEPA ruling is the template. He responded with same-day defiance and a new legal basis within hours. The goal stays the same; only the instrument changes.',
    },
    {
      id: 'bond-market-revolt',
      title: 'Bond market revolt',
      category: 'Economy',
      setup:
        'After a threat to raise China tariffs to 40%, the 10-year yield jumps 55 basis points in five trading days and the S&P 500 falls 9%.',
      indicators: ['Fast equity sell-off', 'Treasury yields spiking'],
      options: [
        { text: 'Announces a 90-day pause, framed as Beijing “wanting a deal”', pattern: 'Market brake', weight: 0.32, mods: { market: 0.6 }, effects: { market: -15, truce: 8 } },
        { text: 'Doubles down and says markets will thank him later', pattern: 'Leverage-first', weight: 0.28, mods: { market: -0.5, capital: 0.2 }, effects: { market: 12, truce: -10 } },
        { text: 'Blames the Fed and demands emergency rate cuts', pattern: 'Blame-shift', weight: 0.22, mods: { inflation: -0.3 }, effects: { inflation: 5, market: 3 } },
        { text: 'Exempts consumer electronics and food', pattern: 'Coalition carve-out', weight: 0.18, mods: { inflation: 0.3 }, effects: { market: -7, inflation: -3 } },
      ],
      rationale:
        'Bond yields have been his most reliable brake since the April 2025 pause. The higher the market stress, the likelier a retreat. The escalated baseline usually survives the retreat.',
    },
    {
      id: 'blackwell-for-beijing',
      title: 'Blackwell for Beijing?',
      category: 'Technology',
      setup:
        'Ahead of the next Xi meeting, a leading U.S. chip CEO lobbies him in person for licences to sell a cut-down Blackwell chip to approved Chinese buyers. Security officials object.',
      indicators: ['Personal meeting with a CEO', 'Summit deadline approaching'],
      options: [
        { text: 'Approves the licences with a government cut of revenue', pattern: 'Transactional', weight: 0.38, mods: { truce: 0.4 }, effects: { truce: 8, ally: 4 } },
        { text: 'Ties approval to Chinese purchase commitments under the truce', pattern: 'Leverage-first', weight: 0.3, mods: { truce: -0.2 }, effects: { truce: 4 } },
        { text: 'Refuses and keeps top chips restricted', pattern: 'Security hawk', weight: 0.22, mods: { truce: -0.5, capital: -0.2 }, effects: { truce: -6 } },
        { text: 'Sends it to Commerce for case-by-case review with no public decision', pattern: 'Process', weight: 0.1, mods: {}, effects: {} },
      ],
      rationale:
        'The H20 and H200 reversals followed direct lobbying by a CEO, and the H200 approval came with a 25% government cut. When the truce is healthy, chip sales sweeten it; when it is fraying, chips become leverage.',
    },
    {
      id: 'hot-cpi',
      title: 'Hot CPI, hawkish Fed',
      category: 'Economy',
      setup: 'CPI prints 4.6% year on year. The Fed under Warsh signals another hike at its next meeting.',
      indicators: ['Inflation rising', 'Divided government'],
      options: [
        { text: 'Publicly attacks the Fed chair he appointed', pattern: 'Blame-shift', weight: 0.34, mods: { inflation: 0.4, capital: -0.2 }, effects: { market: 6 } },
        { text: 'Expands tariff exemptions on food and energy', pattern: 'Coalition carve-out', weight: 0.26, mods: { inflation: 0.3, capital: -0.3 }, effects: { inflation: -6, ally: -2 } },
        { text: 'Pushes tariff rebate checks for households', pattern: 'Scoreboard', weight: 0.24, mods: { capital: -0.3 }, effects: { inflation: 4, capital: 4 } },
        { text: 'Says the Fed is independent and stays quiet', pattern: 'Restraint', weight: 0.16, mods: { market: 0.3 }, effects: { market: -4 } },
      ],
      rationale:
        'In May he told Warsh to “do your own thing,” yet by July he was calling for the world’s lowest rates again. High inflation and weak political capital push him toward visible relief and toward blame.',
    },
    {
      id: 'ottawa-blinks',
      title: 'Ottawa blinks',
      category: 'Trade',
      setup:
        'In the USMCA review, Canada offers changes to dairy quotas and a rollback of its digital tax if the 50% tariffs are lifted.',
      indicators: ['Concession offered', 'Review deadline'],
      options: [
        { text: 'Accepts, announces a “tremendous deal” and keeps a 10% baseline', pattern: 'Leverage-first', weight: 0.45, mods: { market: 0.2 }, effects: { ally: -8, market: -4 } },
        { text: 'Pockets the offer and demands more on defense and energy', pattern: 'Leverage-first', weight: 0.3, mods: { capital: 0.3 }, effects: { ally: 8 } },
        { text: 'Extends the deadline by 90 days', pattern: 'Process', weight: 0.17, mods: {}, effects: {} },
        { text: 'Threatens to withdraw from USMCA entirely', pattern: 'Maximalist', weight: 0.08, mods: { market: -0.3 }, effects: { ally: 14, market: 8 } },
      ],
      rationale:
        'Threats are opening bids, and he announces deals before the details exist. A residual tariff usually survives, so each deal ratchets the baseline up.',
    },
    {
      id: 'rare-earths-cut-off',
      title: 'Rare earths cut off',
      category: 'Supply chain',
      setup:
        'Beijing reimposes licensing on heavy rare-earth exports, citing the “excess capacity” tariffs. Magnet shipments to U.S. defense suppliers stall.',
      indicators: ['Truce under strain', 'Chokepoint pressure'],
      options: [
        { text: 'Escalates, pushing China tariffs toward 40% and tightening chip controls', pattern: 'Leverage-first', weight: 0.3, mods: { truce: -0.4, market: -0.3 }, effects: { truce: -15, market: 10 } },
        { text: 'Announces new equity stakes and emergency minerals deals', pattern: 'Shareholder state', weight: 0.3, mods: {}, effects: { market: -2 } },
        { text: 'Calls Xi and says they will “work it out”', pattern: 'Rapport', weight: 0.25, mods: { truce: 0.3, market: 0.4 }, effects: { truce: 10 } },
        { text: 'Launches an allied minerals push with Australia, Japan and Greenland', pattern: 'Alliance deals', weight: 0.15, mods: {}, effects: { ally: -6 } },
      ],
      rationale:
        'China’s April 2025 controls accelerated the shareholder-state push. Whether his first public move is leverage or a call to Xi depends on market stress and the health of the truce.',
    },
    {
      id: 'congress-tariff-power',
      title: 'Congress wants tariff power back',
      category: 'Politics',
      setup:
        'The new Democratic Congress passes a bill that requires congressional approval for any tariff above 10% lasting more than 150 days. A handful of Republicans vote yes.',
      indicators: ['Institutional pushback', 'Defections in his party'],
      options: [
        { text: 'Vetoes it and attacks the Republicans who defected', pattern: 'Defiance', weight: 0.62, mods: { capital: -0.2 }, effects: { capital: -5, ally: 2 } },
        { text: 'Negotiates a carve-out for national-security tariffs', pattern: 'Transactional', weight: 0.18, mods: { capital: -0.4, market: 0.3 }, effects: { market: -5 } },
        { text: 'Pre-emptively moves tariffs onto Section 232 national-security grounds', pattern: 'Statute-shopping', weight: 0.15, mods: {}, effects: { ally: 4 } },
        { text: 'Signs it', pattern: 'Institutional', weight: 0.05, mods: {}, effects: { market: -6, ally: -8 } },
      ],
      rationale:
        'Loyalty sits at the center of the profile, so an attack on defectors is close to certain. Tariffs are his signature policy and will not be traded away.',
    },
    {
      id: 'strategic-company',
      title: 'A strategic company in trouble',
      category: 'Supply chain',
      setup:
        'A U.S. heavy rare-earth magnet maker with Pentagon contracts warns it may miss payroll. A foreign buyer has expressed interest.',
      indicators: ['Chokepoint industry', 'Foreign suitor'],
      options: [
        { text: 'Converts grants or loans into a government equity stake', pattern: 'Shareholder state', weight: 0.52, mods: {}, effects: {} },
        { text: 'Approves the foreign takeover in exchange for a “golden share”', pattern: 'Shareholder state', weight: 0.2, mods: { ally: -0.3 }, effects: { ally: -3 } },
        { text: 'Offers a loan only, with no equity', pattern: 'Conventional', weight: 0.18, mods: {}, effects: {} },
        { text: 'Lets the market decide', pattern: 'Free market', weight: 0.1, mods: { market: 0.2 }, effects: { truce: -3 } },
      ],
      rationale:
        'Intel, MP Materials, Lithium Americas, Trilogy Metals, USA Rare Earth and the U.S. Steel golden share show that the equity reflex is now policy.',
    },
    {
      id: 'brussels-fine',
      title: 'Brussels fines a U.S. platform',
      category: 'Technology',
      setup: 'The EU fines a large U.S. tech company several billion euros under its digital rules.',
      indicators: ['An ally acts against a U.S. champion'],
      options: [
        { text: 'Threatens Section 301 tariffs on EU goods within days', pattern: 'Leverage-first', weight: 0.55, mods: { ally: 0.2 }, effects: { ally: 10, market: 3 } },
        { text: 'Folds it into the pending “excess capacity” tariffs on the EU', pattern: 'Leverage-first', weight: 0.22, mods: {}, effects: { ally: 6 } },
        { text: 'Leaves it to the company and quiet diplomacy', pattern: 'Restraint', weight: 0.15, mods: { market: 0.2 }, effects: {} },
        { text: 'Files a WTO complaint', pattern: 'Institutional', weight: 0.08, mods: {}, effects: { ally: -2 } },
      ],
      rationale: 'Defending U.S. champions abroad fits both his CEO channel and his tariff reflex.',
    },
    {
      id: 'oil-120',
      title: 'Oil at $120',
      category: 'Economy',
      setup:
        'The Iran ceasefire collapses and tanker traffic through Hormuz stops again. Brent passes $120 and gasoline tops $5.',
      indicators: ['Gas prices are a scoreboard', 'Inflation pressure'],
      options: [
        { text: 'Publicly presses OPEC+ and Gulf allies to pump more', pattern: 'Rapport', weight: 0.32, mods: { inflation: 0.2 }, effects: { inflation: -3 } },
        { text: 'Releases strategic reserves and suspends fuel taxes or tariffs', pattern: 'Scoreboard', weight: 0.28, mods: { inflation: 0.3, capital: -0.2 }, effects: { inflation: -8 } },
        { text: 'Escalates militarily to “reopen the strait”', pattern: 'Leverage-first', weight: 0.25, mods: {}, effects: { inflation: 6, market: 8 } },
        { text: 'Blames the Fed, Democrats and Iran without changing policy', pattern: 'Blame-shift', weight: 0.15, mods: {}, effects: { inflation: 5 } },
      ],
      rationale: 'He watches gas prices as a scoreboard. Expect a fast, visible action aimed at the pump.',
    },
  ],

  // Risk events reported by the Monte Carlo CLI (sim/montecarlo.js).
  riskEvents: [
    { label: 'China truce collapses (stability under 30 at the end)', test: { meter: 'truce', when: 'end', below: 30 } },
    { label: 'Market stress spikes above 70 at any point', test: { meter: 'market', when: 'any', above: 70 } },
    { label: 'Ally strain ends above 70', test: { meter: 'ally', when: 'end', above: 70 } },
    { label: 'Inflation pressure ends above 75', test: { meter: 'inflation', when: 'end', above: 75 } },
  ],
};
