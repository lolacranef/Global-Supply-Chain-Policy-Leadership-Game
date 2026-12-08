// Leader profile: Sanae Takaichi.
// Built from the public record (her time as economic-security minister, policy platform,
// Diet statements and decisions through 2025). Scenarios, probabilities and effects are
// illustrative analytic judgments, not predictions of real events. Schema: ./TEMPLATE.md.

export default {
  id: 'takaichi',
  name: 'Sanae Takaichi',
  callName: 'Takaichi', // how the briefing refers to them
  role: 'Prime Minister of Japan',
  country: 'Japan',
  status: 'ready',
  asOf: '2026-12-07',
  source: 'Open-source leadership profile compiled from the public record (economic-security ministry record, policy platform, Diet statements through 2025)',
  summary:
    'Economic-security hawk. Stockpiles and subsidizes strategic industries, binds Japan tightly to Washington, ' +
    'and stands firm against Beijing; fiscal stress is the only brake on her spending.',

  style: {
    headline: 'Never again 2010: stockpile, build and stand with the alliance.',
    portrait:
      'Takaichi became prime minister in October 2025 as heir to Shinzo Abe’s security-first conservatism. As economic-security minister ' +
      '(2022–24) she ran the law that designates critical goods, funds their stockpiles and screens foreign investment, so supply chains ' +
      'are her home ground. The 2010 Chinese rare-earth embargo is her reference point: Japan answered it by financing Lynas in Australia ' +
      'and stockpiling through JOGMEC, and she wants that reflex everywhere, in chips (Rapidus, TSMC Kumamoto), seabed rare earths near ' +
      'Minamitorishima, and allied clubs. She backs “responsible, proactive” fiscal spending and close ties with Washington, including the ' +
      '$550-billion investment package. She does not back down to Beijing: her November 2025 Diet remark that a Taiwan contingency could ' +
      'threaten Japan’s survival drew Chinese travel warnings and a seafood ban, and she did not retract it.',
    instincts: [
      { title: 'Stockpile first', text: 'Buffers every critical input the moment a chokepoint tightens, through state stockpiles.' },
      { title: 'Subsidize strategic industry', text: 'Pours public money into chips, magnets and batteries at home and in allied countries.' },
      { title: 'Alliance alignment', text: 'Coordinates export controls and investment with Washington and joins allied clubs early.' },
      { title: 'Firm toward Beijing', text: 'Does not retract or trade away security positions under Chinese pressure.' },
      { title: 'Diversify with partners', text: 'Co-invests with Australia, India and Europe so no single supplier has leverage.' },
    ],
    brakes: [
      'Yen and bond stress: a weak yen or a jump in yields limits how much she can spend.',
      'Business lobby: exporters with big China sales push back on controls.',
      'Coalition math: she needs partners in the Diet for big packages.',
    ],
    redLines: [
      'Retracting her statements on Taiwan under pressure.',
      'Depending on China for any critical mineral again.',
      'Breaking with the U.S. on export controls.',
    ],
    tells: [
      'New items added to the “specified critical materials” list.',
      'JOGMEC financing announcements and visits to Canberra or New Delhi.',
      'A supplementary budget for economic security.',
    ],
    vsPlayers:
      'Expect her to stockpile and build whenever you squeeze a chain, and to line up with the U.S. against China. She is a natural club partner ' +
      'for Canada, the EU and India. Pressure from Beijing makes her firmer; only market stress slows her down.',
    playAs:
      'Security is your strongest score and your deepest worry. Stockpile and invest at the stages where China dominates, join the club, and keep trust with the U.S. high. ' +
      'Watch the treasury: the real brake on this style is fiscal.',
  },

  meters: [
    { id: 'china', label: 'China pressure', start: 60, hotAbove: 70 },
    { id: 'alliance', label: 'U.S. alliance strain', start: 25, hotAbove: 50 },
    { id: 'fiscal', label: 'Yen & bond stress', start: 40, hotAbove: 60 },
    { id: 'gap', label: 'Economic-security gap', start: 55, hotAbove: 60 },
  ],

  scenarios: [
    {
      id: 'never-again-2010',
      title: 'Rare earths cut off again',
      category: 'Supply chain',
      setup: 'Beijing’s rare-earth licensing stalls magnet shipments to Japanese carmakers.',
      indicators: ['Echoes of the 2010 embargo', 'JOGMEC stockpiles'],
      options: [
        { text: 'Releases stockpiles and funds new separation capacity', pattern: 'Stockpile first', weight: 0.38, mods: { gap: 0.4, fiscal: -0.3 }, effects: { gap: -6, fiscal: 3 } },
        { text: 'Joins allied partners in a minerals club', pattern: 'Alliance alignment', weight: 0.28, mods: {}, effects: { gap: -3 } },
        { text: 'Accelerates seabed rare-earth mining at Minamitorishima', pattern: 'Subsidize strategic industry', weight: 0.24, mods: { fiscal: -0.3 }, effects: { fiscal: 2 } },
        { text: 'Quiet talks with Beijing', pattern: 'Pragmatic', weight: 0.1, mods: { china: -0.5, fiscal: 0.3 }, effects: { china: -4 } },
      ],
      rationale: 'After 2010 Japan cut its dependence on Chinese rare earths from about 90% to about 60% by financing Lynas and stockpiling. She wants to finish the job.',
    },
    {
      id: 'chip-lifeline',
      title: 'Taiwan’s fabs go dark',
      category: 'Supply chain',
      setup: 'An earthquake halts Taiwan’s fabs. Japanese automakers face chip shortages again.',
      indicators: ['TSMC Kumamoto', 'Rapidus pilot line'],
      options: [
        { text: 'More subsidies for Japanese fabs', pattern: 'Subsidize strategic industry', weight: 0.38, mods: { gap: 0.3, fiscal: -0.3 }, effects: { gap: -5, fiscal: 3 } },
        { text: 'Stockpiles and shares chips with allies', pattern: 'Stockpile first', weight: 0.32, mods: {}, effects: {} },
        { text: 'Tightens chip controls on China', pattern: 'Alliance alignment', weight: 0.16, mods: { china: 0.3 }, effects: { china: 5 } },
        { text: 'Waits for Taiwan to recover', pattern: 'Patience', weight: 0.14, mods: { fiscal: 0.4 }, effects: {} },
      ],
      rationale: 'Japan has committed trillions of yen to TSMC Kumamoto and Rapidus. A Taiwan shock strengthens her case for more.',
    },
    {
      id: 'gallium-response',
      title: 'Gallium restricted',
      category: 'Technology',
      setup: 'China restricts gallium and germanium exports. Japanese chip-materials firms need both.',
      indicators: ['Specified critical materials list', 'Allied refining projects'],
      options: [
        { text: 'Adds gallium to the state stockpile', pattern: 'Stockpile first', weight: 0.36, mods: {}, effects: { gap: -3 } },
        { text: 'Co-invests in refining with allies', pattern: 'Diversify with partners', weight: 0.3, mods: { fiscal: -0.2 }, effects: { gap: -4 } },
        { text: 'Protests through the WTO and keeps talking', pattern: 'Pragmatic', weight: 0.14, mods: { china: -0.3 }, effects: {} },
        { text: 'Aligns chip export controls with the U.S.', pattern: 'Alliance alignment', weight: 0.2, mods: { china: 0.3, alliance: 0.3 }, effects: { china: 5, alliance: -4 } },
      ],
      rationale: 'The 2022 Economic Security Promotion Act lets the state stockpile designated materials and fund supply diversification.',
    },
    {
      id: 'semiconductor-revival',
      title: 'The AI chip race',
      category: 'Technology',
      setup: 'AI chip demand explodes. Rapidus aims at 2-nanometer production.',
      indicators: ['Rapidus funding', 'U.S. controls on China'],
      options: [
        { text: 'Doubles chip subsidies for fabs and packaging', pattern: 'Subsidize strategic industry', weight: 0.38, mods: { fiscal: -0.4 }, effects: { fiscal: 4, gap: -6 } },
        { text: 'Aligns controls with Washington and courts U.S. investors', pattern: 'Alliance alignment', weight: 0.28, mods: { alliance: 0.3 }, effects: { alliance: -4, china: 4 } },
        { text: 'Pools capacity with allies in a club', pattern: 'Diversify with partners', weight: 0.2, mods: {}, effects: {} },
        { text: 'Holds spending because of market stress', pattern: 'Fiscal brake', weight: 0.14, mods: { fiscal: 0.6 }, effects: { fiscal: -3 } },
      ],
      rationale: 'She has argued for proactive spending on strategic technology. Only bond-market stress has limited such packages.',
    },
    {
      id: 'us-deal-test',
      title: 'U.S. tariffs struck down',
      category: 'Trade',
      setup: 'A U.S. court voids Washington’s tariffs. Japan’s $550-billion investment pledge was part of the deal.',
      indicators: ['Deal in limbo', 'Alliance politics'],
      options: [
        { text: 'Honors the deal and deepens alliance ties', pattern: 'Alliance alignment', weight: 0.46, mods: { alliance: 0.3 }, effects: { alliance: -6 } },
        { text: 'Quietly slows the investment pledge', pattern: 'Pragmatic', weight: 0.22, mods: { fiscal: 0.3 }, effects: { alliance: 4 } },
        { text: 'Deepens trade ties with Europe', pattern: 'Diversify with partners', weight: 0.2, mods: { alliance: 0.3 }, effects: {} },
        { text: 'Removes its own remaining tariffs on U.S. goods', pattern: 'Goodwill', weight: 0.12, mods: {}, effects: { alliance: -3 } },
      ],
      rationale: 'Her first summit with Trump in October 2025 reaffirmed the deal. Alliance ties come first.',
    },
    {
      id: 'sea-lanes',
      title: 'Sea lanes under threat',
      category: 'Logistics',
      setup: 'Attacks in the Red Sea and around Hormuz slow the tankers and container ships Japan relies on.',
      indicators: ['Energy imports at risk', 'Indo-Pacific partners'],
      options: [
        { text: 'Draws on stockpiles of batteries and chips', pattern: 'Stockpile first', weight: 0.38, mods: {}, effects: {} },
        { text: 'Coordinates with India on Indo-Pacific security', pattern: 'Diversify with partners', weight: 0.26, mods: {}, effects: {} },
        { text: 'Funds battery plants closer to home', pattern: 'Subsidize strategic industry', weight: 0.22, mods: { fiscal: -0.3 }, effects: { fiscal: 2 } },
        { text: 'No new policy', pattern: 'Patience', weight: 0.14, mods: { fiscal: 0.3 }, effects: {} },
      ],
      rationale: 'Japan holds over 200 days of oil reserves and is building a “free and open Indo-Pacific” network with India and Australia.',
    },
  ],

  riskEvents: [
    { label: 'China pressure above 80', test: { meter: 'china', when: 'any', above: 80 } },
    { label: 'Yen & bond stress ends above 65', test: { meter: 'fiscal', when: 'end', above: 65 } },
  ],
};
