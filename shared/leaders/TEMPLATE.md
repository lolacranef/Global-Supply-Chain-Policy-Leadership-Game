# Filling in a leader shell

Each leader is one ES module in this folder that exports a profile object. `trump.js` is the finished reference. The other files are shells: the lobby lists them as "Profile pending" and they can't be selected until `status` is `'ready'` and both `meters` and `scenarios` have entries.

## Steps

1. Open the shell, for example `xi.js`.
2. Fill in `asOf`, `source` and `summary`.
3. Define 3 to 6 meters.
4. Write the scenarios (ten matches the default game length, but any number works).
5. Set `status: 'ready'`.
6. Run `npm test`. The schema test checks every ready leader.
7. Run `npm run sim -- --leader <id>` to see the Monte Carlo odds, path dependence and best-strategy score. Adjust weights until the results match your analytic judgment.

## Meter

```js
{ id: 'truce', label: 'China truce stability', start: 55, hotAbove: 60 }
```

| Field | Meaning |
| --- | --- |
| `id` | Short key used in `mods` and `effects`. |
| `label` | Shown to players. |
| `start` | Baseline value, 0 to 100. |
| `hotAbove` | Optional. Above this value the meter is flagged as hot in the UI. |

## Scenario

```js
{
  id: 'rare-earths-cut-off',
  title: 'Rare earths cut off',
  category: 'Supply chain',          // Trade | Economy | Technology | Supply chain | Politics | ...
  setup: 'What just happened, in one or two sentences.',
  indicators: ['Truce under strain', 'Chokepoint pressure'],
  options: [                          // exactly four, shown as A to D
    {
      text: 'The first public move within 72 hours',
      pattern: 'Leverage-first',      // behavior label, used in the Monte Carlo behavior mix
      weight: 0.30,                   // base weight; weights don't need to sum to 1
      mods: { truce: -0.4 },          // meter coefficients that shift this option's odds
      effects: { truce: -15 },        // meter changes if this move is drawn
    },
    // ...three more
  ],
  rationale: 'Why the profile points this way. Shown to players after the reveal.',
}
```

## How `mods` work

```
w' = max(0.02, w + Σ coef × (meter − 50) / 50 × w × 1.6)
```

The adjusted weights are then normalized. A meter at 50 has no effect. With a coefficient of +0.5 and the meter at 100, the option's weight rises by 80%. With the meter at 0, it falls by 80%.

## Risk events (optional)

```js
riskEvents: [
  { label: 'Truce collapses', test: { meter: 'truce', when: 'end', below: 30 } },
  { label: 'Market stress spikes above 70', test: { meter: 'market', when: 'any', above: 70 } },
]
```

`when: 'end'` checks the final value. `when: 'any'` checks after every scenario.

## Wiring a profile into the policy game

The game itself is a supply-chain policy game, not a forecasting quiz. A filled-in profile drives how the computer plays that leader's country whenever no human claims it. Leaders without a wired profile use the generic strategy. That takes three steps, all in `shared/world/`:

1. **Map world state to your meters.** In [ai.js](../world/ai.js), add an entry to `PROFILE_RESPONSES` keyed by the leader id. Its `meters(w)` function returns a 0–100 value for each meter id, derived from the world. Use `w.allMetrics()`, `w.s.trust`, `w.importTariff(c)` and similar; the `trump` entry is the reference.
2. **Turn each option into policy actions.** In the same entry, `scenarios['<scenario-id>']` is an array of four action lists, one per option A to D. For example: `[{ type: 'tariff', target: 'US' }]`, or `[]` for "no policy change". The action types are listed in [actions.js](../world/actions.js), and at most two actions are used.
3. **Link events to your scenarios.** In [events.js](../world/events.js), add a field named after the leader id to any event the scenario fits, for example `xi: 'rare-earths-licensing'`.

When a linked event comes up, the leader's move is drawn from your profile odds using the live meters. The move is shown to every player on the results screen, with the odds. Unlinked events fall back to the generic strategy.
