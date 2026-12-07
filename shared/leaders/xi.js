// Leader profile SHELL: Xi Jinping.
// Not playable yet. Fill in every TODO, then set status to 'ready'.
// Schema and authoring notes: shared/leaders/TEMPLATE.md. Reference implementation: ./trump.js

export default {
  id: 'xi',
  name: 'Xi Jinping',
  role: 'General Secretary of the CCP and President of the PRC',
  country: 'China',
  status: 'shell', // change to 'ready' once meters and scenarios are filled in
  asOf: '', // TODO: profile date, e.g. '2026-12-07'
  source: '', // TODO: the open-source leadership profile this is built from
  summary: '', // TODO: one or two sentences on the decision-making style

  // TODO: 3–6 world-state meters (0–100). hotAbove is optional.
  // e.g. { id: 'growth', label: 'Growth pressure', start: 50, hotAbove: 60 }
  meters: [],

  // TODO: scenarios, each with exactly four options (A–D). See TEMPLATE.md.
  scenarios: [],

  // Optional: events the Monte Carlo CLI reports on.
  riskEvents: [],
};
