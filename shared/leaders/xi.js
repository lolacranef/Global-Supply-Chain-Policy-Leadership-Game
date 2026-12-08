// Leader profile: Xi Jinping.
// Built from the public record (speeches, Party documents, trade and export-control decisions
// and reporting through 2025). Scenarios, probabilities and effects are illustrative analytic
// judgments, not predictions of real events. Schema: ./TEMPLATE.md. Reference: ./trump.js

export default {
  id: 'xi',
  name: 'Xi Jinping',
  callName: 'Xi', // how the briefing refers to them
  role: 'General Secretary of the CCP and President of the PRC',
  country: 'China',
  status: 'ready',
  asOf: '2026-12-07',
  source: 'Open-source leadership profile compiled from the public record (Party documents, export-control decisions, trade reporting through 2025)',
  summary:
    'Patient, security-first strategist. Treats supply-chain chokepoints as instruments of state power, ' +
    'answers pressure with calibrated, legalistic counter-moves, and trades truces only when growth needs one.',

  style: {
    headline: 'Plays the long game with the chokepoints he already owns.',
    portrait:
      'Xi frames economics as a branch of national security. The doctrine is “self-reliance in science and technology” ' +
      'and “dual circulation”: keep the world dependent on China while making China independent of the world. ' +
      'He rarely makes the first loud move. Instead he builds legal tools in advance (the Export Control Law, the ' +
      'Unreliable Entity List, the Anti-Foreign Sanctions Law) and reaches for them when pressed, in measured steps ' +
      'that signal he can go further. Gallium and germanium licensing in 2023, the ban to the U.S. in late 2024, and the ' +
      'sweeping rare-earth rules of October 2025 followed exactly that ladder. When growth wobbles or a summit is ' +
      'useful, he pauses a control rather than repealing it, so the leverage stays on the shelf.',
    instincts: [
      { title: 'Chokepoint leverage', text: 'If China refines it, China can license it. Export controls on magnets, gallium and battery inputs are the first tool, aimed at whoever pressed hardest.' },
      { title: 'Proportionate retaliation', text: 'Answers tariffs and chip controls with a targeted counter-measure of similar size, never a blowout. The aim is to deter, not to rupture.' },
      { title: 'State-led self-reliance', text: 'Pours money into fabs, separation plants and stockpiles whenever a foreign chokepoint bites. Every outside squeeze becomes a reason to build.' },
      { title: 'Pauses, never repeals', text: 'Offers truces by suspending measures for a fixed term. The instrument stays in force and can return the next morning.' },
      { title: 'Rejects outside scrutiny', text: 'Treats forced-labor bans, audits and disclosure rules as foreign interference. Will not adopt them at home and counter-sanctions those who push them.' },
    ],
    brakes: [
      'Weak growth: when the economy needs export markets, he trades a pause in controls for tariff relief.',
      'A summit on the calendar: rarely escalates in the weeks before a leaders’ meeting.',
      'Europe drifting toward Washington: softens toward Brussels to split the West.',
    ],
    redLines: [
      'Taiwan, and any foreign leader who links it to military action.',
      'Accepting foreign labor-rights findings about Xinjiang.',
      'Joining a Western-led minerals club.',
    ],
    tells: [
      'New licensing paperwork or “consultations” with industry come before formal controls.',
      'State media start naming a specific foreign company or country.',
      'Purchase commitments (soybeans, aircraft) appear when he wants a truce.',
    ],
    vsPlayers:
      'Expect a measured counter-punch, not a fight. Hitting China with tariffs or chip controls invites a precise reply on the stage you depend on most. ' +
      'Stockpiles and club membership blunt his leverage, and a well-timed diplomatic offer during a growth slump often buys a pause.',
    playAs:
      'Your strength is that others need your refining. Use controls sparingly: each use erodes trust and pushes rivals to build their own. ' +
      'Invest at the stages where you are still dependent (leading-edge chips) and accept that ethics and transparency scores will lag.',
  },

  meters: [
    { id: 'pressure', label: 'Western tech pressure', start: 58, hotAbove: 65 },
    { id: 'growth', label: 'Growth anxiety', start: 45, hotAbove: 60 },
    { id: 'gap', label: 'Self-reliance gap (chips)', start: 55, hotAbove: 60 },
    { id: 'truce', label: 'U.S. truce stability', start: 35 },
  ],

  scenarios: [
    {
      id: 'licence-squeeze',
      title: 'Turn licensing into a weapon?',
      category: 'Supply chain',
      setup: 'Rare-earth licences are moving slowly and Western defense suppliers are short of magnets. Hawks in Beijing want the licensing formalized into controls on the U.S.',
      indicators: ['Licensing already in place', 'Tariffs pending against China'],
      options: [
        { text: 'Formal export controls on magnets to the United States', pattern: 'Chokepoint leverage', weight: 0.34, mods: { pressure: 0.5, truce: -0.4 }, effects: { truce: -12, pressure: 6 } },
        { text: 'Keeps licences slow and selective with no new announcement', pattern: 'Calibrated ambiguity', weight: 0.32, mods: {}, effects: { truce: -3 } },
        { text: 'Offers to speed up licences in exchange for tariff relief', pattern: 'Truce trade', weight: 0.2, mods: { growth: 0.6, truce: 0.3 }, effects: { truce: 10, growth: -4 } },
        { text: 'Extends controls to every country outside its partners', pattern: 'Escalation', weight: 0.14, mods: { pressure: 0.4, growth: -0.4 }, effects: { truce: -15, pressure: 10 } },
      ],
      rationale: 'The October 2025 rare-earth package followed years of licensing. Beijing climbs the ladder one rung at a time and suspends a rung when a deal is worth more.',
    },
    {
      id: 'gallium-ban',
      title: 'Gallium and germanium',
      category: 'Technology',
      setup: 'Gallium licences are already squeezing Western chipmakers. Washington threatens new chip controls in response.',
      indicators: ['China refines nearly all gallium', 'Chip controls threatened'],
      options: [
        { text: 'Bans gallium exports to the U.S. outright', pattern: 'Chokepoint leverage', weight: 0.34, mods: { pressure: 0.5 }, effects: { truce: -10, pressure: 5 } },
        { text: 'Keeps selective licensing and lets shortages speak', pattern: 'Calibrated ambiguity', weight: 0.28, mods: {}, effects: {} },
        { text: 'Doubles state funding for domestic fabs', pattern: 'State-led self-reliance', weight: 0.26, mods: { gap: 0.5 }, effects: { gap: -8 } },
        { text: 'Offers licences in return for easing chip controls', pattern: 'Truce trade', weight: 0.12, mods: { growth: 0.5, truce: 0.3 }, effects: { truce: 8 } },
      ],
      rationale: 'The December 2024 ban on gallium and germanium to the U.S. answered new chip controls within days: proportionate and on the input the other side lacks.',
    },
    {
      id: 'chip-blockade',
      title: 'Locked out of AI chips',
      category: 'Technology',
      setup: 'The U.S. and its allies widen controls on advanced chips and tools. Chinese AI labs face a compute shortage.',
      indicators: ['Compute shortage', 'Big Fund reserves available'],
      options: [
        { text: 'A new round of state chip funding for fabs and packaging', pattern: 'State-led self-reliance', weight: 0.42, mods: { gap: 0.5 }, effects: { gap: -10 } },
        { text: 'Counter-controls on chip materials to the U.S.', pattern: 'Proportionate retaliation', weight: 0.24, mods: { pressure: 0.4 }, effects: { truce: -8 } },
        { text: 'An antitrust probe and tariffs against a U.S. chip firm', pattern: 'Legal counter-measure', weight: 0.18, mods: { pressure: 0.3, truce: -0.3 }, effects: { truce: -6 } },
        { text: 'Buys downgraded chips and keeps talking', pattern: 'Truce trade', weight: 0.16, mods: { growth: 0.4, truce: 0.4 }, effects: { truce: 6, gap: 4 } },
      ],
      rationale: 'Each U.S. control round since 2022 has been met first by more state investment, and second by a targeted legal reply (Micron in 2023, Nvidia antitrust in 2024).',
    },
    {
      id: 'xinjiang-allegations',
      title: 'Xinjiang solar findings',
      category: 'Ethics',
      setup: 'New research ties Xinjiang polysilicon to forced labor, and Western customs agencies start detaining panels.',
      indicators: ['Reputational attack', 'Export market at stake'],
      options: [
        { text: 'Denies the findings and sanctions the researchers’ backers', pattern: 'Counter-sanction', weight: 0.36, mods: { pressure: 0.3 }, effects: { truce: -5, pressure: 4 } },
        { text: 'Floods markets with cheaper modules from new plants', pattern: 'Scale over scrutiny', weight: 0.3, mods: { growth: 0.4 }, effects: { growth: -3 } },
        { text: 'Rejects the claims and changes nothing', pattern: 'Stonewall', weight: 0.28, mods: {}, effects: {} },
        { text: 'Allows limited third-party audits', pattern: 'Accommodation', weight: 0.06, mods: { growth: 0.3 }, effects: { truce: 3 } },
      ],
      rationale: 'Beijing has never accepted the Xinjiang findings. Its replies have been denial, counter-sanctions on researchers and firms, and more capacity.',
    },
    {
      id: 'quake-opening',
      title: 'Taiwan’s fabs go dark',
      category: 'Supply chain',
      setup: 'An earthquake halts Taiwan’s leading-edge fabs. The world is short of chips, China included.',
      indicators: ['Global chip shortage', 'Taiwan in the headlines'],
      options: [
        { text: 'Offers “compatriot” aid and keeps policy unchanged', pattern: 'United front', weight: 0.34, mods: {}, effects: {} },
        { text: 'Draws down chip stockpiles to protect industry', pattern: 'Buffer', weight: 0.28, mods: { gap: 0.4 }, effects: {} },
        { text: 'Accelerates domestic fab construction', pattern: 'State-led self-reliance', weight: 0.26, mods: { gap: 0.4 }, effects: { gap: -6 } },
        { text: 'Holds military drills while the island is distracted', pattern: 'Pressure signalling', weight: 0.12, mods: { pressure: 0.4 }, effects: { truce: -8, pressure: 6 } },
      ],
      rationale: 'Beijing pairs offers of help to Taiwan with steady pressure. A chip shock is read first as proof that China needs its own leading-edge capacity.',
    },
    {
      id: 'price-shock',
      title: 'Global inflation, slowing exports',
      category: 'Economy',
      setup: 'Inflation abroad is cutting demand for Chinese goods, and new tariffs are pending in several markets.',
      indicators: ['Export demand falling', 'Deflation at home'],
      options: [
        { text: 'Cuts tariffs to woo Europe and split the West', pattern: 'Wedge diplomacy', weight: 0.3, mods: { growth: 0.5 }, effects: { truce: 3, growth: -4 } },
        { text: 'Stimulus into battery and EV capacity', pattern: 'State-led self-reliance', weight: 0.3, mods: { growth: 0.3 }, effects: { growth: -3 } },
        { text: 'Holds course and waits for the West to blink', pattern: 'Strategic patience', weight: 0.24, mods: {}, effects: {} },
        { text: 'Matches any new tariff with its own', pattern: 'Proportionate retaliation', weight: 0.16, mods: { pressure: 0.5, truce: -0.3 }, effects: { truce: -8 } },
      ],
      rationale: 'Under growth pressure Beijing courts Europe (visa waivers, eased probes) while still answering U.S. tariffs tit for tat.',
    },
  ],

  riskEvents: [
    { label: 'U.S. truce collapses (stability under 20 at the end)', test: { meter: 'truce', when: 'end', below: 20 } },
    { label: 'Growth anxiety spikes above 70', test: { meter: 'growth', when: 'any', above: 70 } },
  ],
};
