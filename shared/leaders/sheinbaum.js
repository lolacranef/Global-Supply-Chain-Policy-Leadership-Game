// Leader profile: Claudia Sheinbaum.
// Built from the public record (daily press conferences, Plan México, tariff and security
// decisions, reporting through 2025). Scenarios, probabilities and effects are illustrative
// analytic judgments, not predictions of real events. Schema: ./TEMPLATE.md. Reference: ./trump.js

export default {
  id: 'sheinbaum',
  name: 'Claudia Sheinbaum',
  callName: 'Sheinbaum', // how the briefing refers to them
  role: 'President of Mexico',
  country: 'Mexico',
  status: 'ready',
  asOf: '2026-12-07',
  source: 'Open-source leadership profile compiled from the public record (press conferences, Plan México, tariff and security decisions, reporting through 2025)',
  summary:
    '“Cool head” negotiator. Never retaliates first against Washington, buys time with security and trade concessions, ' +
    'aligns tariffs on Asian imports with U.S. demands, and builds Mexico as the nearshoring hub under state-led Plan México.',

  style: {
    headline: 'Keeps a cool head and lets Washington cool down first.',
    portrait:
      'A climate scientist by training and Mexico City’s former mayor, Sheinbaum governs on data and patience. Faced with U.S. tariff threats ' +
      'in 2025 she announced countermeasures, never imposed them, and won repeated delays by delivering what Washington wanted on fentanyl, ' +
      'migration and cartel extraditions. She speaks to the nation every morning, defending sovereignty in words while conceding quietly ' +
      'in substance. Her economic plan, Plan México, uses state banks, industrial parks and local content to capture nearshoring, and in 2025 ' +
      'she proposed tariffs of up to 50% on imports from countries without a trade deal (China above all), lining Mexico up for the USMCA ' +
      'review. Resource nationalism runs deep: lithium is state-owned, and energy stays with Pemex and CFE.',
    instincts: [
      { title: 'Never retaliate first', text: 'Answers U.S. tariffs with talks, concessions and patience, keeping a countermeasure list in the drawer.' },
      { title: 'Nearshoring hub', text: 'Pitches Mexico as North America’s factory: industrial parks, chip packaging, battery and solar plants.' },
      { title: 'Align against Asian imports', text: 'Raises tariffs on Chinese goods to show Washington that Mexico is not a backdoor.' },
      { title: 'Resource sovereignty', text: 'Keeps lithium and energy in state hands. Invests through state firms rather than inviting foreign control.' },
      { title: 'Social policy first', text: 'Protects the basic food basket and wages. Shields consumers from price shocks with price agreements.' },
    ],
    brakes: [
      'USMCA review: as the deadline nears, she concedes more and escalates less.',
      'Growth slump: she slows the China tariffs if prices rise or investment stalls.',
      'Sovereignty: any talk of U.S. troops in Mexico hardens her position at once.',
    ],
    redLines: [
      'Foreign military action on Mexican soil.',
      'Privatizing lithium or reversing the energy reform.',
      'Seizing territory abroad: contradicts Mexico’s non-intervention doctrine (the Estrada doctrine).',
    ],
    tells: [
      'She announces a “Plan B” at the morning press conference but gives no date.',
      'Extraditions or troop deployments to the border just before a tariff deadline.',
      'Talk of a “phone call with President Trump” that “went very well.”',
    ],
    vsPlayers:
      'Tariff her and she will absorb it, negotiate and wait; she won’t start a trade war. She will side with the U.S. against China on imports, ' +
      'but she wants factories, not just promises. Offering investment or lifting tariffs wins her fastest.',
    playAs:
      'Your edge is location. Keep trust with the U.S. high, invest in the last stages of each chain (packaging, cells, modules), and avoid fights. ' +
      'Tariffs on China please Washington but raise your own costs, so time them.',
  },

  meters: [
    { id: 'usmca', label: 'USMCA review pressure', start: 45, hotAbove: 60 },
    { id: 'growth', label: 'Growth pressure', start: 40, hotAbove: 60 },
    { id: 'sovereignty', label: 'Sovereignty sensitivity', start: 40, hotAbove: 60 },
    { id: 'chinaTies', label: 'China trade ties', start: 50 },
  ],

  scenarios: [
    {
      id: 'usmca-window',
      title: 'U.S. tariffs struck down',
      category: 'Trade',
      setup: 'A U.S. court voids Washington’s tariffs. The USMCA review is months away.',
      indicators: ['Breathing room', 'Review deadline approaching'],
      options: [
        { text: 'Sends a delegation and offers good-faith concessions', pattern: 'Cool head', weight: 0.4, mods: { usmca: 0.4 }, effects: { usmca: -8 } },
        { text: 'Keeps the tariffs on Asian imports to show alignment', pattern: 'Align against Asian imports', weight: 0.28, mods: { usmca: 0.3, chinaTies: -0.3 }, effects: { usmca: -4, chinaTies: -6 } },
        { text: 'Waits and says nothing new', pattern: 'Patience', weight: 0.24, mods: {}, effects: {} },
        { text: 'Publishes a countermeasure list in case tariffs return', pattern: 'Sovereignty', weight: 0.08, mods: { sovereignty: 0.5 }, effects: { usmca: 6 } },
      ],
      rationale: 'In 2025 she never retaliated. Each threat was met with talks, security concessions and patience.',
    },
    {
      id: 'canasta-basica',
      title: 'Prices spike',
      category: 'Economy',
      setup: 'Inflation spikes. Tortilla and fuel prices dominate the morning press conference.',
      indicators: ['Food prices rising', 'Approval high but sensitive'],
      options: [
        { text: 'Price agreement with producers, no trade change', pattern: 'Social policy first', weight: 0.38, mods: {}, effects: { growth: 2 } },
        { text: 'Cuts tariffs on U.S. food imports', pattern: 'Cool head', weight: 0.22, mods: { growth: 0.3, usmca: 0.3 }, effects: { usmca: -4 } },
        { text: 'Plan México plant subsidies to create jobs', pattern: 'Nearshoring hub', weight: 0.26, mods: { growth: 0.4 }, effects: { growth: -3 } },
        { text: 'Asks Washington for a joint relief plan', pattern: 'Partnership', weight: 0.14, mods: { usmca: 0.3 }, effects: { usmca: -3 } },
      ],
      rationale: 'The October 2024 anti-inflation package (PACIC) and a voluntary gasoline price cap are her template: deals with producers, not trade moves.',
    },
    {
      id: 'nearshoring-moment',
      title: 'Ships are detouring',
      category: 'Supply chain',
      setup: 'Red Sea attacks slow Asian shipments. U.S. buyers look for suppliers closer to home.',
      indicators: ['Nearshoring demand', 'Plan México incentives'],
      options: [
        { text: 'Pitches Mexico as the nearshore hub and funds plants', pattern: 'Nearshoring hub', weight: 0.42, mods: { growth: 0.3 }, effects: { growth: -4 } },
        { text: 'Locks in a supply partnership with Washington', pattern: 'Cool head', weight: 0.26, mods: { usmca: 0.3 }, effects: { usmca: -4 } },
        { text: 'Stockpiles chips for Mexican assembly plants', pattern: 'Buffer', weight: 0.18, mods: {}, effects: {} },
        { text: 'Waits for routes to recover', pattern: 'Patience', weight: 0.14, mods: {}, effects: {} },
      ],
      rationale: 'Plan México (January 2025) aims to replace Asian imports with Mexican production in the North American chain.',
    },
    {
      id: 'litio-para-mexico',
      title: 'Lithium crunch',
      category: 'Supply chain',
      setup: 'Atacama lithium halts. Mexico’s own lithium, nationalized in 2022, is barely developed.',
      indicators: ['Lithium price spike', 'State lithium company'],
      options: [
        { text: 'State lithium company starts extraction', pattern: 'Resource sovereignty', weight: 0.38, mods: { sovereignty: 0.3 }, effects: {} },
        { text: 'Joins an allied minerals club', pattern: 'Partnership', weight: 0.2, mods: { usmca: 0.3 }, effects: { usmca: -2 } },
        { text: 'Requires community consultation and disclosure', pattern: 'Social policy first', weight: 0.24, mods: {}, effects: {} },
        { text: 'Leaves it for later', pattern: 'Patience', weight: 0.18, mods: { growth: -0.2 }, effects: {} },
      ],
      rationale: 'She has kept lithium in state hands (LitioMx) and stresses consultation with communities.',
    },
    {
      id: 'chip-corridor',
      title: 'A Mexican chip corridor?',
      category: 'Technology',
      setup: 'The AI chip race is on. Jalisco hosts design centers and packaging plants.',
      indicators: ['U.S. CHIPS funding for partners', 'Local design ambitions'],
      options: [
        { text: 'Funds packaging and test plants', pattern: 'Nearshoring hub', weight: 0.38, mods: {}, effects: {} },
        { text: 'Aligns with U.S. chip security rules', pattern: 'Cool head', weight: 0.28, mods: { usmca: 0.3 }, effects: { usmca: -3 } },
        { text: 'Joins an allied chip and minerals partnership', pattern: 'Partnership', weight: 0.18, mods: {}, effects: {} },
        { text: 'No new policy', pattern: 'Patience', weight: 0.16, mods: {}, effects: {} },
      ],
      rationale: 'Plan México lists semiconductors as a priority and the government launched a national chip-design project (Kutsari) in 2025.',
    },
    {
      id: 'solar-imports',
      title: 'Forced labor in solar',
      category: 'Ethics',
      setup: 'Xinjiang polysilicon is traced into panels sold in Mexico. Washington is watching transshipment.',
      indicators: ['Transshipment scrutiny', 'Solar plans in Sonora'],
      options: [
        { text: 'Tariffs on Asian solar imports', pattern: 'Align against Asian imports', weight: 0.32, mods: { usmca: 0.4, chinaTies: -0.3 }, effects: { usmca: -4, chinaTies: -5 } },
        { text: 'Builds state solar module capacity', pattern: 'Resource sovereignty', weight: 0.32, mods: {}, effects: {} },
        { text: 'Bans the flagged polysilicon', pattern: 'Rules-based', weight: 0.18, mods: { usmca: 0.2 }, effects: { usmca: -2 } },
        { text: 'No new policy', pattern: 'Patience', weight: 0.18, mods: { chinaTies: 0.3 }, effects: {} },
      ],
      rationale: 'Her 2025 tariff plan on non-FTA imports and the state solar park at Puerto Peñasco show both instincts.',
    },
  ],

  riskEvents: [
    { label: 'USMCA review pressure above 70', test: { meter: 'usmca', when: 'any', above: 70 } },
    { label: 'Growth pressure ends above 65', test: { meter: 'growth', when: 'end', above: 65 } },
  ],
};
