// Leader profile: Narendra Modi.
// Built from the public record (Atmanirbhar Bharat and PLI schemes, Semiconductor Mission, trade
// and diplomatic decisions, reporting through 2025). Scenarios, probabilities and effects are
// illustrative analytic judgments, not predictions of real events. Schema: ./TEMPLATE.md.

export default {
  id: 'modi',
  name: 'Narendra Modi',
  callName: 'Modi', // how the briefing refers to them
  role: 'Prime Minister of India',
  country: 'India',
  status: 'ready',
  asOf: '2026-12-07',
  source: 'Open-source leadership profile compiled from the public record (Atmanirbhar Bharat, PLI schemes, India Semiconductor Mission, trade and diplomatic decisions through 2025)',
  summary:
    'Strategic-autonomy builder. Courts every bloc and joins none fully, answers pressure with patience rather than retaliation, ' +
    'and turns every supply shock into a subsidy for “Make in India.”',

  style: {
    headline: 'Friends with everyone, dependent on no one, building at home.',
    portrait:
      'Modi’s doctrine is strategic autonomy: India sits in the Quad with Washington, Tokyo and Canberra, in the SCO and BRICS with Beijing ' +
      'and Moscow, and buys discounted Russian oil, all at once. When the U.S. doubled tariffs on India to 50% in August 2025 he did not ' +
      'retaliate. He cut domestic taxes, kept talking and showed up in Tianjin beside Xi and Putin. At home the answer to every dependency ' +
      'is Atmanirbhar Bharat (self-reliant India): production-linked incentives for phones, solar and batteries, a ₹76,000-crore ' +
      'semiconductor mission, a National Critical Mineral Mission and a rare-earth magnet scheme. He is wary of China after the 2020 ' +
      'border clashes (app bans, FDI screening) but pragmatic about thawing ties when it helps. Decisions are centralized and announced big.',
    instincts: [
      { title: 'Make in India', text: 'Answers any shortage with subsidies for domestic factories: chips, magnets, solar, batteries.' },
      { title: 'Multi-alignment', text: 'Talks to all sides at once, joins partnerships that add options, and avoids ones that bind.' },
      { title: 'Patience over retaliation', text: 'Rarely answers tariffs with tariffs. Negotiates, waits and finds other buyers.' },
      { title: 'Protective trade walls', text: 'Uses import duties and approved-supplier lists to shelter infant industries, especially against China.' },
      { title: 'Sovereign standards', text: 'Resists outside rules on labor audits and disclosure as foreign interference in Indian business.' },
    ],
    brakes: [
      'Farmers and small business: no trade deal that opens dairy or agriculture.',
      'Inflation: fuel and food prices drive quick tax cuts and export bans.',
      'China tension: limits how far any thaw can go.',
    ],
    redLines: [
      'Opening agriculture and dairy to imports.',
      'Being told whom to buy oil from.',
      'Chinese investment in sensitive sectors.',
    ],
    tells: [
      'A new PLI scheme or “mission” announced with a large rupee figure.',
      'High-profile visits to both Washington and Beijing within weeks of each other.',
      'Import-duty changes slipped into the budget.',
    ],
    vsPlayers:
      'He won’t join your trade war, nor be pushed into one. Tariffs on India earn patience and a pivot, not retaliation. ' +
      'He is a natural club member when it adds supply, and he builds capacity relentlessly, so expect India to compete with you on every stage.',
    playAs:
      'Invest early and often: your Prosperity and Security grow with each plant. Keep trust high with both the U.S. and Japan, and use diplomacy, not tariffs. ' +
      'Your Transparency and Ethics start low, and the real Modi would leave them there; decide whether you will.',
  },

  meters: [
    { id: 'autonomy', label: 'Pressure on autonomy', start: 35, hotAbove: 60 },
    { id: 'growth', label: 'Growth & jobs pressure', start: 40, hotAbove: 60 },
    { id: 'china', label: 'China tension', start: 65, hotAbove: 70 },
    { id: 'make', label: 'Make in India gap', start: 60, hotAbove: 65 },
  ],

  scenarios: [
    {
      id: 'semicon-mission',
      title: 'The AI chip race',
      category: 'Technology',
      setup: 'AI chip demand explodes. India’s first fabs and packaging plants are under construction.',
      indicators: ['Semiconductor Mission', 'U.S.–India tech initiative'],
      options: [
        { text: 'Doubles fab and packaging incentives', pattern: 'Make in India', weight: 0.42, mods: { make: 0.4 }, effects: { make: -8 } },
        { text: 'Joins an allied chip partnership with the U.S. and Japan', pattern: 'Multi-alignment', weight: 0.26, mods: { autonomy: -0.3 }, effects: {} },
        { text: 'Courts chip investors from every side', pattern: 'Multi-alignment', weight: 0.2, mods: {}, effects: {} },
        { text: 'Waits for the first fabs to come online', pattern: 'Patience', weight: 0.12, mods: { growth: -0.2 }, effects: {} },
      ],
      rationale: 'The India Semiconductor Mission (2021) and its 2025 expansion fund fabs and packaging plants with up to half the project cost.',
    },
    {
      id: 'magnet-scheme',
      title: 'China squeezes rare earths',
      category: 'Supply chain',
      setup: 'Beijing’s rare-earth licences stall magnet deliveries to Indian EV and electronics makers.',
      indicators: ['EV makers warn of shortages', 'India has rare-earth reserves'],
      options: [
        { text: 'A magnet-manufacturing incentive scheme', pattern: 'Make in India', weight: 0.4, mods: { make: 0.4 }, effects: { make: -6 } },
        { text: 'Joins the Quad critical-minerals initiative', pattern: 'Multi-alignment', weight: 0.24, mods: { china: 0.3 }, effects: {} },
        { text: 'Quietly asks Beijing to speed up licences', pattern: 'Pragmatic thaw', weight: 0.2, mods: { china: -0.4, growth: 0.3 }, effects: { china: -4 } },
        { text: 'Stockpiles magnets for priority industries', pattern: 'Buffer', weight: 0.16, mods: {}, effects: {} },
      ],
      rationale: 'In November 2025 India approved a rare-earth magnet incentive scheme after China’s controls hit its automakers.',
    },
    {
      id: 'gallium-gap',
      title: 'Gallium cut off',
      category: 'Technology',
      setup: 'China restricts gallium and germanium. India’s planned fabs need both.',
      indicators: ['National Critical Mineral Mission', 'Fabs under construction'],
      options: [
        { text: 'Funds domestic gallium and germanium refining', pattern: 'Make in India', weight: 0.36, mods: { make: 0.3 }, effects: { make: -4 } },
        { text: 'Joins a minerals club and stockpiles', pattern: 'Multi-alignment', weight: 0.3, mods: {}, effects: {} },
        { text: 'Negotiates with Beijing for supply', pattern: 'Pragmatic thaw', weight: 0.18, mods: { china: -0.4 }, effects: { china: -3 } },
        { text: 'Raises duties on Chinese electronics', pattern: 'Protective trade walls', weight: 0.16, mods: { china: 0.4 }, effects: { china: 5 } },
      ],
      rationale: 'The 2025 National Critical Mineral Mission funds domestic processing and overseas assets for exactly this kind of shock.',
    },
    {
      id: 'red-sea-navy',
      title: 'Ships under fire',
      category: 'Logistics',
      setup: 'Attacks in the Red Sea force ships around Africa. Indian exports to Europe slow.',
      indicators: ['Indian Navy deployed', 'IMEC corridor plans'],
      options: [
        { text: 'Deploys the navy and stockpiles inputs', pattern: 'Security provider', weight: 0.34, mods: {}, effects: {} },
        { text: 'Invests in ports and the IMEC corridor', pattern: 'Make in India', weight: 0.26, mods: {}, effects: {} },
        { text: 'Quiet diplomacy with Gulf states and Iran', pattern: 'Multi-alignment', weight: 0.26, mods: {}, effects: {} },
        { text: 'Coordinates escorts with the U.S.', pattern: 'Partnership', weight: 0.14, mods: { autonomy: -0.4 }, effects: { autonomy: 2 } },
      ],
      rationale: 'In 2024 India deployed over ten warships to the Arabian Sea on its own, outside the U.S.-led coalition.',
    },
    {
      id: 'oil-and-prices',
      title: 'Prices spike',
      category: 'Economy',
      setup: 'Global inflation hits fuel and food. Washington presses India to stop buying Russian oil.',
      indicators: ['U.S. pressure on oil', 'State elections ahead'],
      options: [
        { text: 'Keeps buying discounted oil and cuts domestic taxes', pattern: 'Patience over retaliation', weight: 0.4, mods: { autonomy: 0.3 }, effects: { autonomy: 4 } },
        { text: 'Offers the U.S. tariff cuts on selected goods', pattern: 'Multi-alignment', weight: 0.24, mods: { autonomy: 0.3, growth: 0.3 }, effects: { autonomy: -4 } },
        { text: 'Protects farmers with new import duties', pattern: 'Protective trade walls', weight: 0.2, mods: { growth: 0.2 }, effects: { autonomy: 3 } },
        { text: 'Stockpiles energy and battery inputs', pattern: 'Buffer', weight: 0.16, mods: {}, effects: {} },
      ],
      rationale: 'After the August 2025 U.S. tariffs he cut GST rates and kept buying Russian oil, while trade talks continued.',
    },
    {
      id: 'solar-almm',
      title: 'Forced labor in solar',
      category: 'Ethics',
      setup: 'Xinjiang polysilicon is traced into panels worldwide, including some sold in India.',
      indicators: ['Approved-manufacturer list', 'Solar PLI scheme'],
      options: [
        { text: 'Duties on Chinese solar plus domestic polysilicon', pattern: 'Protective trade walls', weight: 0.38, mods: { china: 0.3 }, effects: { china: 4, make: -4 } },
        { text: 'More solar PLI funding only', pattern: 'Make in India', weight: 0.3, mods: { make: 0.3 }, effects: { make: -3 } },
        { text: 'No change: cheap panels serve climate targets', pattern: 'Pragmatic', weight: 0.26, mods: { growth: 0.3 }, effects: {} },
        { text: 'Bans the flagged polysilicon', pattern: 'Rules-based', weight: 0.06, mods: {}, effects: {} },
      ],
      rationale: 'India’s answer to Chinese solar has been customs duties, an approved-manufacturer list and PLI subsidies, framed as self-reliance rather than labor rights.',
    },
  ],

  riskEvents: [
    { label: 'Pressure on autonomy above 70', test: { meter: 'autonomy', when: 'any', above: 70 } },
    { label: 'Make in India gap still above 55 at the end', test: { meter: 'make', when: 'end', above: 55 } },
  ],
};
