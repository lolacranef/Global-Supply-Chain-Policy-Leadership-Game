// Leader profile: Ursula von der Leyen.
// Built from the public record (Commission strategies, speeches, trade-defence and due-diligence
// decisions and reporting through 2025). Scenarios, probabilities and effects are illustrative
// analytic judgments, not predictions of real events. Schema: ./TEMPLATE.md. Reference: ./trump.js

export default {
  id: 'von-der-leyen',
  name: 'Ursula von der Leyen',
  callName: 'von der Leyen', // how the briefing refers to them
  role: 'President of the European Commission',
  country: 'European Union',
  status: 'ready',
  asOf: '2026-12-07',
  source: 'Open-source leadership profile compiled from the public record (Commission strategies, trade-defence cases, due-diligence law, reporting through 2025)',
  summary:
    'Rule-maker who governs through law and process. “De-risk, don’t decouple” with China, avoids open trade war with Washington, ' +
    'and sets global standards on disclosure and forced labor, but trims them when competitiveness alarms ring.',

  style: {
    headline: 'Wins by writing the rules everyone else has to follow.',
    portrait:
      'Von der Leyen runs a Commission that cannot simply decree: 27 governments must come along, so every move is built as ' +
      'a legal instrument with a procedure, a timeline and a review clause. Her signature is “de-risking, not decoupling” (March 2023): ' +
      'keep trading with China but cut the dependencies that could be used as weapons, through the Critical Raw Materials Act, ' +
      'joint purchasing and anti-subsidy cases such as the 2024 EV duties. Toward Washington she prefers a bad deal to a trade war: ' +
      'the July 2025 Turnberry deal accepted a 15% U.S. tariff to avoid escalation. Her standards (the due-diligence directive, the Forced ' +
      'Labour Regulation, battery passports) project European rules worldwide, yet the 2025 Omnibus showed she will water them down when ' +
      'industry and member states warn about competitiveness.',
    instincts: [
      { title: 'Regulate first', text: 'Answers a supply-chain scandal with a disclosure law, audits or a ban, written to apply to anyone who sells in Europe.' },
      { title: 'De-risk, don’t decouple', text: 'Diversifies away from China with stockpiles, partnerships and domestic capacity, but keeps the trade relationship open.' },
      { title: 'Trade defence by the book', text: 'Uses anti-subsidy and anti-dumping cases with long procedures rather than snap tariffs. Retaliation against allies is a last resort.' },
      { title: 'Coalitions and clubs', text: 'Joins and builds minerals partnerships, co-funds with Japan, Canada and India, and pools purchases among member states.' },
      { title: 'Competitiveness brake', text: 'When growth stalls she delays or simplifies her own rules (“stop the clock”) and shifts money toward industrial policy.' },
    ],
    brakes: [
      'Competitiveness alarm: Draghi-report pressure makes her soften compliance costs and favor investment.',
      'Member-state splits: Germany’s carmakers, France’s farmers and Hungary’s vetoes cap how far she can go.',
      'U.S. security dependence: she rarely escalates against Washington while Ukraine depends on U.S. support.',
    ],
    redLines: [
      'Accepting goods made with forced labor on the single market.',
      'Giving up the EU’s right to regulate digital platforms.',
      'Seizing territory: force contradicts the legal order the EU sells.',
    ],
    tells: [
      'A formal investigation or public consultation opens weeks before any measure.',
      'A speech to the Parliament names a “strategy” or an “act”.',
      'Industry associations and Berlin or Paris warn about costs: expect delays.',
    ],
    vsPlayers:
      'She is predictable and slow. Exporters who can’t show clean supply chains will lose access to Europe over time. ' +
      'She will rarely retaliate quickly against tariffs, but will build a legal case and a coalition. Offering her a partnership is usually cheaper than a fight.',
    playAs:
      'Your edge is Transparency and Ethics. Disclosure laws and audits compound every round, and clubs magnify them. ' +
      'Watch Prosperity: compliance costs add up, and that is exactly when the real Commission hits the brake.',
  },

  meters: [
    { id: 'competitiveness', label: 'Competitiveness alarm', start: 45, hotAbove: 60 },
    { id: 'division', label: 'Member-state division', start: 40, hotAbove: 60 },
    { id: 'dependency', label: 'China dependency alarm', start: 55, hotAbove: 60 },
    { id: 'atlantic', label: 'Transatlantic strain', start: 38, hotAbove: 55 },
  ],

  scenarios: [
    {
      id: 'omnibus',
      title: 'Enforce or simplify?',
      category: 'Transparency',
      setup: 'Investors demand supply-chain disclosure, while industry lobbies to delay the due-diligence directive as too costly.',
      indicators: ['Investor pressure', 'Industry warns about costs'],
      options: [
        { text: 'Enforces the directive in full and funds audits', pattern: 'Regulate first', weight: 0.3, mods: { competitiveness: -0.4 }, effects: { competitiveness: 5 } },
        { text: 'Simplifies it for smaller firms but keeps the core', pattern: 'Compromise', weight: 0.34, mods: { division: 0.2 }, effects: { competitiveness: 2, division: -3 } },
        { text: '“Stops the clock” and delays application', pattern: 'Competitiveness brake', weight: 0.2, mods: { competitiveness: 0.6 }, effects: { competitiveness: -5 } },
        { text: 'Targets audits at the riskiest chains only', pattern: 'Targeted', weight: 0.16, mods: {}, effects: {} },
      ],
      rationale: 'The February 2025 Omnibus delayed and narrowed the due-diligence directive rather than repealing it: the rule survived, smaller.',
    },
    {
      id: 'forced-labour-regulation',
      title: 'Forced labor in solar panels',
      category: 'Ethics',
      setup: 'Research ties Xinjiang polysilicon to forced labor. The Forced Labour Regulation is on the books but not yet fully in force.',
      indicators: ['Public scandal', 'Solar targets depend on cheap panels'],
      options: [
        { text: 'Moves early on a ban and traces the solar chain', pattern: 'Regulate first', weight: 0.36, mods: { dependency: 0.2, competitiveness: -0.3 }, effects: { dependency: -4 } },
        { text: 'Issues guidance and funds audits ahead of the ban', pattern: 'Process', weight: 0.3, mods: {}, effects: {} },
        { text: 'Requires disclosure of solar supply chains', pattern: 'Transparency', weight: 0.22, mods: {}, effects: {} },
        { text: 'Waits for the regulation to apply in 2027', pattern: 'Competitiveness brake', weight: 0.12, mods: { competitiveness: 0.5 }, effects: { competitiveness: -2 } },
      ],
      rationale: 'The Forced Labour Regulation (2024) bans such goods from 2027. She tends to act inside the legal timeline, with guidance and audits first.',
    },
    {
      id: 'rare-earth-squeeze',
      title: 'Magnets held hostage',
      category: 'Supply chain',
      setup: 'Beijing’s rare-earth licensing stalls deliveries to European carmakers and defense suppliers.',
      indicators: ['Carmakers warn of stoppages', 'Critical Raw Materials Act in force'],
      options: [
        { text: 'Joint purchasing with partners and new strategic projects', pattern: 'De-risk', weight: 0.36, mods: { dependency: 0.4 }, effects: { dependency: -6 } },
        { text: 'Builds an EU stockpile of magnets', pattern: 'Buffer', weight: 0.24, mods: {}, effects: { dependency: -3 } },
        { text: 'Negotiates “general licences” with Beijing', pattern: 'Dialogue', weight: 0.28, mods: { competitiveness: 0.3 }, effects: { dependency: 2 } },
        { text: 'Readies the Anti-Coercion Instrument against China', pattern: 'Trade defence', weight: 0.12, mods: { dependency: 0.3, division: -0.4 }, effects: { division: 6 } },
      ],
      rationale: 'In 2025 the Commission answered China’s rare-earth rules with RESourceEU and joint stockpiling while negotiating licences. Its coercion instrument has never been used.',
    },
    {
      id: 'magnet-rescue',
      title: 'Europe’s last magnet makers',
      category: 'Supply chain',
      setup: 'European magnet plants warn they may close, undercut by Chinese prices.',
      indicators: ['Strategic industry at risk', 'State-aid rules'],
      options: [
        { text: 'Approves state aid for magnet plants', pattern: 'Industrial policy', weight: 0.3, mods: { competitiveness: 0.3 }, effects: {} },
        { text: 'Co-funds separation with allied partners', pattern: 'Coalitions', weight: 0.3, mods: {}, effects: { dependency: -3 } },
        { text: 'Opens an anti-dumping case on Chinese magnets', pattern: 'Trade defence', weight: 0.26, mods: { dependency: 0.3 }, effects: { dependency: -2 } },
        { text: 'Lets the market consolidate', pattern: 'Market', weight: 0.14, mods: { division: 0.3 }, effects: { dependency: 4 } },
      ],
      rationale: 'The Chips Act, the Net-Zero Industry Act and the EV duties show the mix: state aid plus trade defence, rarely a hands-off answer.',
    },
    {
      id: 'us-tariff-reset',
      title: 'U.S. tariffs struck down',
      category: 'Trade',
      setup: 'A U.S. court voids Washington’s tariffs. Brussels must decide what to do with its own countermeasures and the 2025 deal.',
      indicators: ['Deal in limbo', 'Countermeasures suspended'],
      options: [
        { text: 'Locks in the deal and drops its countermeasures', pattern: 'Avoid escalation', weight: 0.4, mods: { atlantic: -0.3 }, effects: { atlantic: -6 } },
        { text: 'Keeps countermeasures ready and waits', pattern: 'Process', weight: 0.3, mods: { atlantic: 0.3 }, effects: {} },
        { text: 'Speeds up deals with India and Mercosur', pattern: 'Diversify', weight: 0.22, mods: { atlantic: 0.4 }, effects: { atlantic: 2 } },
        { text: 'Triggers countermeasures against U.S. goods', pattern: 'Trade defence', weight: 0.08, mods: { atlantic: 0.5, division: -0.3 }, effects: { atlantic: 12, division: 5 } },
      ],
      rationale: 'She accepted a 15% tariff at Turnberry rather than retaliate, while accelerating trade deals with other partners.',
    },
    {
      id: 'chips-act-two',
      title: 'The AI chip race',
      category: 'Technology',
      setup: 'AI chip demand explodes. Europe has the tools (ASML) but few leading-edge fabs.',
      indicators: ['Compute shortage', 'Dutch and U.S. export controls'],
      options: [
        { text: 'A second Chips Act for fabs', pattern: 'Industrial policy', weight: 0.36, mods: { competitiveness: 0.3 }, effects: { competitiveness: -3 } },
        { text: 'Aligns chip export controls with Washington', pattern: 'Transatlantic', weight: 0.2, mods: { atlantic: -0.3 }, effects: { atlantic: -4 } },
        { text: 'Pools capacity with Japan through a partnership', pattern: 'Coalitions', weight: 0.28, mods: {}, effects: {} },
        { text: 'Buys U.S. chips and builds AI gigafactories', pattern: 'Pragmatic', weight: 0.16, mods: { competitiveness: 0.3 }, effects: { atlantic: -2 } },
      ],
      rationale: 'The 2023 Chips Act, AI gigafactories and partnerships with Japan show the pattern: subsidize at home, partner abroad.',
    },
  ],

  riskEvents: [
    { label: 'Competitiveness alarm above 70 (standards get delayed)', test: { meter: 'competitiveness', when: 'any', above: 70 } },
    { label: 'Transatlantic strain ends above 60', test: { meter: 'atlantic', when: 'end', above: 60 } },
  ],
};
