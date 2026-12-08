// Leader profile: Mark Carney.
// Built from the public record (campaign and government statements, tariff decisions, G7 2025
// presidency, budget and major-projects policy, reporting through 2025). Scenarios, probabilities
// and effects are illustrative analytic judgments, not predictions of real events.
// Schema: ./TEMPLATE.md. Reference: ./trump.js

export default {
  id: 'carney',
  name: 'Mark Carney',
  callName: 'Carney', // how the briefing refers to them
  role: 'Prime Minister of Canada',
  country: 'Canada',
  status: 'ready',
  asOf: '2026-12-07',
  source: 'Open-source leadership profile compiled from the public record (government statements, tariff decisions, G7 2025 presidency, reporting through 2025)',
  summary:
    'Central-banker crisis manager. Answers U.S. pressure with calibrated, reversible counter-tariffs, then trades them away for talks; ' +
    'his long game is diversifying trade and turning Canada’s minerals into allied leverage.',

  style: {
    headline: 'Elbows up, then back to the table: a risk manager in a trade war.',
    portrait:
      'Carney ran the Bank of Canada through 2008 and the Bank of England through Brexit, and he governs like it: stress-test the downside, ' +
      'act early, keep options reversible. He won in April 2025 on “elbows up” against U.S. tariffs, imposed matching counter-tariffs, ' +
      'then removed most of them that September and dropped the digital services tax to restart talks. The constant is diversification: ' +
      'deals with Europe and Asia, “nation-building” projects such as ports, pipelines and mines fast-tracked through a Major Projects Office, and ' +
      'a G7 Critical Minerals Action Plan that casts Canada as the allies’ reliable supplier. He reasons from data and markets, uses ' +
      'measured language, and avoids moves that can’t be undone.',
    instincts: [
      { title: 'Calibrated retaliation', text: 'Matches tariffs dollar for dollar on targeted goods, then uses them as chips to trade for negotiations.' },
      { title: 'Diversify away from the U.S.', text: 'Every U.S. shock becomes a reason to court Europe, Japan and India, and to build ports and corridors that reach them.' },
      { title: 'Minerals as allied leverage', text: 'Joins and leads minerals clubs and invests in mines and processing so allies buy Canadian, not Chinese.' },
      { title: 'Build big things', text: 'Fast-tracks domestic capacity (mines, refining, energy) as the answer to dependency.' },
      { title: 'Market discipline', text: 'Reads inflation and recession risk first. When households hurt, he drops counter-tariffs rather than prolong the pain.' },
    ],
    brakes: [
      'Recession risk: rising prices and job losses lead him to cut counter-tariffs quickly.',
      'Fiscal limits: big projects stop where the deficit becomes a market story.',
      'Provincial politics: Ontario, Alberta and Quebec pull in different directions.',
    ],
    redLines: [
      'Sovereignty: talk of annexation ends any concession talk.',
      'Supply management (dairy) is protected in law.',
      'Seizing territory by force: incompatible with his multilateral brand.',
    ],
    tells: [
      'A tariff remission list or pause announced on a Friday: he is clearing the way for talks.',
      'Trips to Brussels, Tokyo or New Delhi right after a U.S. threat.',
      'A “major project” designation for a mine or a port.',
    ],
    vsPlayers:
      'He hits back once, proportionately, and then looks for the exit. A tariff on Canada earns a measured reply and a pivot to your rivals. ' +
      'He is the easiest partner for a minerals club and an honest broker in a crisis.',
    playAs:
      'Your cards are minerals, allies and credibility. Join the club early, invest in mines and refining, and keep trust high with Europe and Japan. ' +
      'Don’t let a trade war with the U.S. run: your Prosperity depends on that market.',
  },

  meters: [
    { id: 'us', label: 'U.S. pressure', start: 40, hotAbove: 60 },
    { id: 'recession', label: 'Recession risk', start: 40, hotAbove: 60 },
    { id: 'diversify', label: 'Diversification push', start: 45 },
    { id: 'minerals', label: 'Critical-minerals ambition', start: 55 },
  ],

  scenarios: [
    {
      id: 'ottawa-reset',
      title: 'U.S. tariffs struck down',
      category: 'Trade',
      setup: 'A U.S. court voids Washington’s tariffs. Ottawa still has counter-tariffs on some U.S. goods.',
      indicators: ['Window to reset', 'USMCA review pending'],
      options: [
        { text: 'Drops its counter-tariffs and returns to the table', pattern: 'Back to the table', weight: 0.42, mods: { recession: 0.4, us: -0.2 }, effects: { us: -8, recession: -4 } },
        { text: 'Keeps steel and aluminum counter-tariffs as leverage', pattern: 'Calibrated retaliation', weight: 0.24, mods: { us: 0.3 }, effects: {} },
        { text: 'Doubles down on trade with Europe and Japan', pattern: 'Diversify', weight: 0.24, mods: { diversify: 0.5 }, effects: { diversify: 6 } },
        { text: 'Readies new counter-tariffs in case the U.S. rebuilds', pattern: 'Elbows up', weight: 0.1, mods: { us: 0.5, recession: -0.3 }, effects: { us: 6 } },
      ],
      rationale: 'In September 2025 he removed most counter-tariffs to restart talks, keeping only steel, aluminum and autos measures.',
    },
    {
      id: 'minerals-superpower',
      title: 'China squeezes rare earths',
      category: 'Supply chain',
      setup: 'Beijing’s rare-earth licensing stalls deliveries. Allies look for a reliable non-Chinese supplier.',
      indicators: ['G7 critical-minerals plan', 'Canadian deposits waiting for permits'],
      options: [
        { text: 'Leads an allied minerals club and co-funds separation', pattern: 'Minerals as allied leverage', weight: 0.38, mods: { minerals: 0.4 }, effects: { minerals: 6 } },
        { text: 'Fast-tracks a rare-earth mine as a “major project”', pattern: 'Build big things', weight: 0.3, mods: { minerals: 0.3 }, effects: { minerals: 4 } },
        { text: 'Stockpiles with a price floor for producers', pattern: 'Buffer', weight: 0.2, mods: { recession: 0.2 }, effects: {} },
        { text: 'Aligns tariffs on China with Washington', pattern: 'Fortress North America', weight: 0.12, mods: { us: 0.3 }, effects: { us: -4 } },
      ],
      rationale: 'The 2025 G7 Critical Minerals Action Plan, launched under Canada’s presidency, and the Major Projects Office show the playbook: allies and fast permits.',
    },
    {
      id: 'cobalt-sourcing',
      title: 'Child labor in the cobalt chain',
      category: 'Ethics',
      setup: 'Cobalt mined by children feeds the battery chain that Canadian plants rely on.',
      indicators: ['Forced-labor reporting law', 'Battery plants under construction'],
      options: [
        { text: 'Works with allies on traceable sourcing and audits', pattern: 'Coalitions', weight: 0.34, mods: {}, effects: {} },
        { text: 'Fast-tracks Canadian nickel and cobalt mines', pattern: 'Build big things', weight: 0.3, mods: { minerals: 0.3 }, effects: { minerals: 3 } },
        { text: 'Bans the flagged cobalt at the border', pattern: 'Rules-based', weight: 0.24, mods: { recession: -0.3 }, effects: { recession: 2 } },
        { text: 'Relies on company reporting under existing law', pattern: 'Light touch', weight: 0.12, mods: { recession: 0.3 }, effects: {} },
      ],
      rationale: 'Canada already bans forced-labor imports and requires supply-chain reports (Bill S-211). His instinct is to pair rules with supply from trusted partners.',
    },
    {
      id: 'affordability',
      title: 'Prices are biting',
      category: 'Economy',
      setup: 'Inflation spikes. Canadians blame the trade war for grocery and car prices.',
      indicators: ['Inflation above target', 'Consumer anger'],
      options: [
        { text: 'Removes counter-tariffs on consumer goods', pattern: 'Market discipline', weight: 0.4, mods: { recession: 0.5 }, effects: { recession: -5, us: -3 } },
        { text: 'Targeted relief and no change to trade policy', pattern: 'Fiscal tool', weight: 0.26, mods: {}, effects: {} },
        { text: '“Buy Canadian, build Canadian” plant subsidies', pattern: 'Build big things', weight: 0.22, mods: { diversify: 0.3 }, effects: { diversify: 3 } },
        { text: 'Reopens talks with China on canola and EVs', pattern: 'Diversify', weight: 0.12, mods: { us: 0.4, diversify: 0.3 }, effects: { us: 6 } },
      ],
      rationale: 'He treats inflation as a central banker would: remove the self-inflicted part first.',
    },
    {
      id: 'sovereign-compute',
      title: 'Sovereign AI compute',
      category: 'Technology',
      setup: 'AI chips are scarce and Canada has research talent but few data centers of its own.',
      indicators: ['Compute shortage', 'Budget room limited'],
      options: [
        { text: 'Funds sovereign compute and chip packaging', pattern: 'Build big things', weight: 0.34, mods: {}, effects: {} },
        { text: 'Partners with allies on shared compute', pattern: 'Coalitions', weight: 0.34, mods: { us: -0.2 }, effects: {} },
        { text: 'Matches U.S. chip export controls on China', pattern: 'Alignment', weight: 0.18, mods: { us: 0.3 }, effects: { us: -4 } },
        { text: 'Stays out and buys chips on the market', pattern: 'Light touch', weight: 0.14, mods: { recession: 0.3 }, effects: {} },
      ],
      rationale: 'The 2024–25 sovereign compute strategy and his preference for allied partnerships point toward building with partners.',
    },
    {
      id: 'lithium-crunch',
      title: 'Lithium stalls in Chile',
      category: 'Supply chain',
      setup: 'Atacama lithium halts over Indigenous water rights. Canadian battery plants need feedstock.',
      indicators: ['Lithium price spike', 'Domestic deposits in Quebec and Ontario'],
      options: [
        { text: 'Invests in Canadian lithium refining', pattern: 'Build big things', weight: 0.36, mods: { minerals: 0.3 }, effects: { minerals: 4 } },
        { text: 'Stockpiles through club offtake deals', pattern: 'Coalitions', weight: 0.28, mods: {}, effects: {} },
        { text: 'Requires Indigenous consultation and disclosure', pattern: 'Rules-based', weight: 0.24, mods: {}, effects: {} },
        { text: 'Waits for prices to settle', pattern: 'Market discipline', weight: 0.12, mods: { recession: 0.3 }, effects: {} },
      ],
      rationale: 'Canada’s pitch is responsible supply, and Indigenous partnership is now a condition of major-project approvals.',
    },
  ],

  riskEvents: [
    { label: 'U.S. pressure above 70 at any point', test: { meter: 'us', when: 'any', above: 70 } },
    { label: 'Recession risk ends above 65', test: { meter: 'recession', when: 'end', above: 65 } },
  ],
};
