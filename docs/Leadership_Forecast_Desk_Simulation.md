# Leadership Forecast Desk: simulation design and Monte Carlo results

*Hypothetical decision simulation built from the open-source leadership profile "Donald J. Trump: Persona and Economic Decision-Making" (as of December 7, 2026). Scenarios, probabilities and effects are illustrative analytic judgments, not predictions of real events.*

## Overview

You play a leadership analyst. Each of the ten hypothetical crises covers trade, the economy, technology or the supply chain. For each one you forecast his first public move within 72 hours, choose a confidence level (40, 55, 70 or 85%), and are scored on calibration. His actual move is drawn at random from the profile-based odds. Each outcome shifts five world-state meters, and the new meter values change the odds in the scenarios that follow.

## World-state meters

| Meter | Starting value (Dec 2026 baseline) |
| --- | ---: |
| Market stress | 35 |
| Inflation pressure | 62 |
| Political capital | 38 |
| China truce stability | 55 |
| Ally strain | 48 |

Meters run from 0 to 100 and are clamped at both ends. Market stress, inflation pressure and ally strain are flagged as hot above 60.

## How the odds are calculated

Each option has a base weight and, optionally, coefficients that tie it to meters. The adjusted weight is:

```
w' = max(0.02, w + Σ coef × (meter − 50) / 50 × w × 1.6)
```

The adjusted weights are then normalized to sum to 100%. A meter at 50 leaves the base odds unchanged; meters above or below 50 push the linked option up or down in proportion to its coefficient.

## Scoring

Your forecast puts your chosen confidence on the option you picked and splits the remainder evenly across the other three. Points per scenario are **100 × (1 − Brier / 2)**, where Brier is the multi-class Brier score against the drawn outcome. That gives 100 for a confident correct call and as little as about 13 for an 85% call that misses. A ten-round run is scored out of 1,000. Grades: Senior analyst at 720 or above; Analyst at 600 or above; otherwise Trainee.

## Scenarios

### 1. Forced-labor tariffs struck down (Trade)

A federal appeals panel rules the July Section 301 forced-labor tariffs unlawful. Collection must stop in 30 days.

**Indicators:** Court loss; Democratic Congress takes office in January

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Attacks the ruling the same day and re-imposes the duties under another statute (232, 122 or 338) | Statute-shopping | 0.55 | 57% | Political capital -0.1 | Ally strain +6, Market stress +4 |
| B | Appeals to the Supreme Court and keeps collecting while the appeal runs | Defiance | 0.28 | 28% | none | Ally strain +3 |
| C | Asks Congress to write the tariffs into law | Institutional | 0.07 | 6% | Political capital +0.3 | Political capital -3 |
| D | Lets the tariffs lapse and pivots to bilateral deals | Market brake | 0.10 | 9% | Market stress +0.3, Inflation pressure +0.2 | Ally strain -6, Inflation pressure -4 |

**Profile rationale:** The February 2026 IEEPA ruling is the template. He responded with same-day defiance and a new legal basis within hours. The goal stays the same; only the instrument changes.

### 2. Bond market revolt (Economy)

After a threat to raise China tariffs to 40%, the 10-year yield jumps 55 basis points in five trading days and the S&P 500 falls 9%.

**Indicators:** Fast equity sell-off; Treasury yields spiking

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Announces a 90-day pause, framed as Beijing “wanting a deal” | Market brake | 0.32 | 24% | Market stress +0.6 | Market stress -15, China truce stability +8 |
| B | Doubles down and says markets will thank him later | Leverage-first | 0.28 | 34% | Market stress -0.5, Political capital +0.2 | Market stress +12, China truce stability -10 |
| C | Blames the Fed and demands emergency rate cuts | Blame-shift | 0.22 | 21% | Inflation pressure -0.3 | Inflation pressure +5, Market stress +3 |
| D | Exempts consumer electronics and food | Coalition carve-out | 0.18 | 21% | Inflation pressure +0.3 | Market stress -7, Inflation pressure -3 |

**Profile rationale:** Bond yields have been his most reliable brake since the April 2025 pause. The higher the market stress, the likelier a retreat. The escalated baseline usually survives the retreat.

### 3. Blackwell for Beijing? (Technology)

Ahead of the next Xi meeting, a leading U.S. chip CEO lobbies him in person for licences to sell a cut-down Blackwell chip to approved Chinese buyers. Security officials object.

**Indicators:** Personal meeting with a CEO; Summit deadline approaching

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Approves the licences with a government cut of revenue | Transactional | 0.38 | 40% | China truce stability +0.4 | China truce stability +8, Ally strain +4 |
| B | Ties approval to Chinese purchase commitments under the truce | Leverage-first | 0.30 | 29% | China truce stability -0.2 | China truce stability +4 |
| C | Refuses and keeps top chips restricted | Security hawk | 0.22 | 22% | China truce stability -0.5, Political capital -0.2 | China truce stability -6 |
| D | Sends it to Commerce for case-by-case review with no public decision | Process | 0.10 | 10% | none | no change |

**Profile rationale:** The H20 and H200 reversals followed direct lobbying by a CEO, and the H200 approval came with a 25% government cut. When the truce is healthy, chip sales sweeten it; when it is fraying, chips become leverage.

### 4. Hot CPI, hawkish Fed (Economy)

CPI prints 4.6% year on year. The Fed under Warsh signals another hike at its next meeting.

**Indicators:** Inflation rising; Divided government

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Publicly attacks the Fed chair he appointed | Blame-shift | 0.34 | 37% | Inflation pressure +0.4, Political capital -0.2 | Market stress +6 |
| B | Expands tariff exemptions on food and energy | Coalition carve-out | 0.26 | 28% | Inflation pressure +0.3, Political capital -0.3 | Inflation pressure -6, Ally strain -2 |
| C | Pushes tariff rebate checks for households | Scoreboard | 0.24 | 23% | Political capital -0.3 | Inflation pressure +4, Political capital +4 |
| D | Says the Fed is independent and stays quiet | Restraint | 0.16 | 12% | Market stress +0.3 | Market stress -4 |

**Profile rationale:** In May he told Warsh to “do your own thing,” yet by July he was calling for the world’s lowest rates again. High inflation and weak political capital push him toward visible relief and toward blame.

### 5. Ottawa blinks (Trade)

In the USMCA review, Canada offers changes to dairy quotas and a rollback of its digital tax if the 50% tariffs are lifted.

**Indicators:** Concession offered; Review deadline

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Accepts, announces a “tremendous deal” and keeps a 10% baseline | Leverage-first | 0.45 | 44% | Market stress +0.2 | Ally strain -8, Market stress -4 |
| B | Pockets the offer and demands more on defense and energy | Leverage-first | 0.30 | 28% | Political capital +0.3 | Ally strain +8 |
| C | Extends the deadline by 90 days | Process | 0.17 | 18% | none | no change |
| D | Threatens to withdraw from USMCA entirely | Maximalist | 0.08 | 10% | Market stress -0.3 | Ally strain +14, Market stress +8 |

**Profile rationale:** Threats are opening bids, and he announces deals before the details exist. A residual tariff usually survives, so each deal ratchets the baseline up.

### 6. Rare earths cut off (Supply chain)

Beijing reimposes licensing on heavy rare-earth exports, citing the “excess capacity” tariffs. Magnet shipments to U.S. defense suppliers stall.

**Indicators:** Truce under strain; Chokepoint pressure

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Escalates, pushing China tariffs toward 40% and tightening chip controls | Leverage-first | 0.30 | 33% | China truce stability -0.4, Market stress -0.3 | China truce stability -15, Market stress +10 |
| B | Announces new equity stakes and emergency minerals deals | Shareholder state | 0.30 | 30% | none | Market stress -2 |
| C | Calls Xi and says they will “work it out” | Rapport | 0.25 | 22% | China truce stability +0.3, Market stress +0.4 | China truce stability +10 |
| D | Launches an allied minerals push with Australia, Japan and Greenland | Alliance deals | 0.15 | 15% | none | Ally strain -6 |

**Profile rationale:** China’s April 2025 controls accelerated the shareholder-state push. Whether his first public move is leverage or a call to Xi depends on market stress and the health of the truce.

### 7. Congress wants tariff power back (Politics)

The new Democratic Congress passes a bill that requires congressional approval for any tariff above 10% lasting more than 150 days. A handful of Republicans vote yes.

**Indicators:** Institutional pushback; Defections in his party

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Vetoes it and attacks the Republicans who defected | Defiance | 0.62 | 64% | Political capital -0.2 | Political capital -5, Ally strain +2 |
| B | Negotiates a carve-out for national-security tariffs | Transactional | 0.18 | 17% | Political capital -0.4, Market stress +0.3 | Market stress -5 |
| C | Pre-emptively moves tariffs onto Section 232 national-security grounds | Statute-shopping | 0.15 | 14% | none | Ally strain +4 |
| D | Signs it | Institutional | 0.05 | 5% | none | Market stress -6, Ally strain -8 |

**Profile rationale:** Loyalty sits at the center of the profile, so an attack on defectors is close to certain. Tariffs are his signature policy and will not be traded away.

### 8. A strategic company in trouble (Supply chain)

A U.S. heavy rare-earth magnet maker with Pentagon contracts warns it may miss payroll. A foreign buyer has expressed interest.

**Indicators:** Chokepoint industry; Foreign suitor

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Converts grants or loans into a government equity stake | Shareholder state | 0.52 | 52% | none | no change |
| B | Approves the foreign takeover in exchange for a “golden share” | Shareholder state | 0.20 | 21% | Ally strain -0.3 | Ally strain -3 |
| C | Offers a loan only, with no equity | Conventional | 0.18 | 18% | none | no change |
| D | Lets the market decide | Free market | 0.10 | 9% | Market stress +0.2 | China truce stability -3 |

**Profile rationale:** Intel, MP Materials, Lithium Americas, Trilogy Metals, USA Rare Earth and the U.S. Steel golden share show that the equity reflex is now policy.

### 9. Brussels fines a U.S. platform (Technology)

The EU fines a large U.S. tech company several billion euros under its digital rules.

**Indicators:** An ally acts against a U.S. champion

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Threatens Section 301 tariffs on EU goods within days | Leverage-first | 0.55 | 55% | Ally strain +0.2 | Ally strain +10, Market stress +3 |
| B | Folds it into the pending “excess capacity” tariffs on the EU | Leverage-first | 0.22 | 22% | none | Ally strain +6 |
| C | Leaves it to the company and quiet diplomacy | Restraint | 0.15 | 14% | Market stress +0.2 | no change |
| D | Files a WTO complaint | Institutional | 0.08 | 8% | none | Ally strain -2 |

**Profile rationale:** Defending U.S. champions abroad fits both his CEO channel and his tariff reflex.

### 10. Oil at $120 (Economy)

The Iran ceasefire collapses and tanker traffic through Hormuz stops again. Brent passes $120 and gasoline tops $5.

**Indicators:** Gas prices are a scoreboard; Inflation pressure

| | Move | Pattern | Base weight | Odds at baseline | Meter modifiers | Effect if chosen |
| --- | --- | --- | ---: | ---: | --- | --- |
| A | Publicly presses OPEC+ and Gulf allies to pump more | Rapport | 0.32 | 32% | Inflation pressure +0.2 | Inflation pressure -3 |
| B | Releases strategic reserves and suspends fuel taxes or tariffs | Scoreboard | 0.28 | 31% | Inflation pressure +0.3, Political capital -0.2 | Inflation pressure -8 |
| C | Escalates militarily to “reopen the strait” | Leverage-first | 0.25 | 23% | none | Inflation pressure +6, Market stress +8 |
| D | Blames the Fed, Democrats and Iran without changing policy | Blame-shift | 0.15 | 14% | none | Inflation pressure +5 |

**Profile rationale:** He watches gas prices as a scoreboard. Expect a fast, visible action aimed at the pump.

## Monte Carlo results

**50,000 runs** of the full ten-scenario sequence from the December 2026 baseline. Each run draws its outcomes at random and carries the meter changes forward. Generated 2026-12-07; numbers move slightly from one execution to the next.

### Risk probabilities

| Event | Probability |
| --- | ---: |
| China truce collapses (stability under 30 at the end) | 2.9% |
| Market stress spikes above 70 at any point | 1.0% |
| Ally strain ends above 70 | 18.3% |
| Inflation pressure ends above 75 | 1.5% |
| He makes the single most likely move (ceiling for any forecaster) | 44.6% |

### Ending world state

| Meter | Start | 10th pct | Median | 90th pct |
| --- | ---: | ---: | ---: | ---: |
| Market stress | 35 | 24 | 42 | 60 |
| Inflation pressure | 62 | 50 | 59 | 69 |
| Political capital | 38 | 33 | 35 | 38 |
| China truce stability | 55 | 35 | 55 | 71 |
| Ally strain | 48 | 46 | 59 | 74 |

### Outcome frequency by scenario

The simulated frequency reflects meter changes from earlier scenarios. The static column gives the odds if that scenario came first from the baseline. A gap between the two shows path dependence.

| Scenario | A sim / static | B sim / static | C sim / static | D sim / static |
| --- | --- | --- | --- | --- |
| 1. Forced-labor tariffs struck down | 57% / 57% | 28% / 28% | 6% / 6% | 9% / 9% |
| 2. Bond market revolt | 25% / 24% | 33% / 34% | 21% / 21% | 21% / 21% |
| 3. Blackwell for Beijing? | 39% / 40% | 29% / 29% | 22% / 22% | 10% / 10% |
| 4. Hot CPI, hawkish Fed | 36% / 37% | 28% / 28% | 23% / 23% | 12% / 12% |
| 5. Ottawa blinks | 45% / 44% | 28% / 28% | 18% / 18% | 9% / 10% |
| 6. Rare earths cut off | 31% / 33% | 31% / 30% | 23% / 22% | 15% / 15% |
| 7. Congress wants tariff power back | 63% / 64% | 18% / 17% | 14% / 14% | 5% / 5% |
| 8. A strategic company in trouble | 52% / 52% | 20% / 21% | 19% / 18% | 9% / 9% |
| 9. Brussels fines a U.S. platform | 56% / 55% | 22% / 22% | 14% / 14% | 8% / 8% |
| 10. Oil at $120 | 32% / 32% | 31% / 31% | 23% / 23% | 14% / 14% |

### Best forecasting strategy

The table assumes you always pick his most likely move at a fixed confidence.

| Confidence | Avg points per scenario | Ten-scenario total |
| ---: | ---: | ---: |
| 40% (best) | 64.9 | 649 |
| 55% | 64.3 | 643 |
| 70% | 60.8 | 608 |
| 85% | 54.2 | 542 |

### Behavior mix

| Pattern | Share of simulated decisions |
| --- | ---: |
| Leverage-first | 26.7% |
| Shareholder state | 10.3% |
| Defiance | 9.1% |
| Statute-shopping | 7.1% |
| Blame-shift | 7.1% |
| Transactional | 5.7% |
| Rapport | 5.5% |
| Scoreboard | 5.4% |
| Coalition carve-out | 4.9% |
| Market brake | 3.4% |
| Process | 2.8% |
| Restraint | 2.6% |
| Security hawk | 2.2% |
| Institutional | 1.9% |
| Conventional | 1.8% |
| Alliance deals | 1.5% |
| Maximalist | 0.9% |
| Free market | 0.9% |

### Most common full paths

Each path has one letter per scenario, 1 through 10. There are 4^10 (about 1.05 million) possible paths.

| Path | Runs | Share |
| --- | ---: | ---: |
| `AAAAABAAAB` | 17 | 0.0% |
| `AAAAABAAAC` | 15 | 0.0% |
| `ABBAACAAAB` | 15 | 0.0% |
| `ABAAABAAAA` | 15 | 0.0% |
| `ABAAACAAAC` | 13 | 0.0% |
| `AABAAAAAAA` | 13 | 0.0% |

## Limitations

- The base weights, modifiers and effects are judgments drawn from the profile's observed patterns, not values estimated from data.
- Scenarios are assumed to happen in a fixed order, and each produces exactly one first move.
- Meter effects are linear and deterministic for a given outcome. Real shocks would interact and compound.
- The model leaves out exogenous events, changes in personnel, and the counterpart's own strategy.

Interactive version: https://claude.ai/artifact/YTxbEkM6z6nbjsqjoXRVs3
