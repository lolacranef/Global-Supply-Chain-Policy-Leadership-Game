# Global Supply Chain Policy & Leadership Game

**Leadership Forecast Desk** is a multiplayer calibration game. You and your teammates are leadership analysts. Each round is a hypothetical crisis in trade, the economy, technology or the supply chain. Everyone forecasts the leader's first public move within 72 hours, picks a confidence level, and is scored on calibration. The leader's move is then drawn from profile-based odds. Each move shifts a set of world-state meters, and the new meter values change the odds in every round that follows.

> Hypothetical decision simulation built from open-source leadership profiles. Scenarios, probabilities and effects are illustrative analytic judgments, not predictions of real events.

## Play online

**https://lolacranef.github.io/Global-Supply-Chain-Policy-Leadership-Game/**

One person clicks **Create a room** and shares the 4-letter code or the invite link. Nothing needs to be installed.

On GitHub Pages the game runs **peer-to-peer**. The browser tab of the person who created the room runs the game, and other players connect to it directly over WebRTC. That has two consequences:

- **The host must keep their tab open** until the game ends. If it closes or refreshes, the game pauses. Reopening the page in the same browser restores the room, and everyone reconnects automatically. Players who lose their own connection also rejoin automatically.
- **The host's browser holds every forecast** before the reveal. That's fine for classes and teams, but a determined host could peek using developer tools. For competitive play, run the Node server.

The free public [PeerJS](https://peerjs.com) broker (0.peerjs.com) only introduces browsers to each other; game traffic doesn't pass through it. Some strict school or office networks block direct connections. PeerJS falls back to its public TURN relay, and you can add your own broker or TURN server in [public/config.js](public/config.js).

## Run your own server

Requires Node.js 20 or later.

```bash
npm install
npm start          # http://localhost:3000
```

1. Open the page, enter a name and click **Create a room**.
2. Share the 4-letter room code or the invite link (click the code in the top bar).
3. The host picks a leader profile and the settings, then starts the game.

To play across a local network, have teammates open `http://<your-computer's-IP>:3000`. To play over the internet, deploy it (see [Deploying](#deploying)).

The client detects which mode to use: if the Node server answers `/healthz`, it uses WebSockets to that server; otherwise it uses peer-to-peer. Add `?mode=p2p` or `?mode=server` to the URL to force one.

## How a round works

| Phase | What happens |
| --- | --- |
| **Forecast** | Everyone sees the scenario, the indicators and the current world state. Each player picks a move (A to D) and a confidence (40, 55, 70 or 85%), then locks it in. The roster shows who has locked in, but not what they picked. A forecast can be changed until the reveal. |
| **Reveal** | Starts when every connected player has locked in, when the timer runs out, or when the host clicks **Reveal now**. The server draws the leader's move from the profile odds. Everyone sees the outcome, the profile odds, the room's crowd forecast, the profile rationale, the meter changes and the round's points. |
| **Next** | The host advances. Meter changes carry forward into the next scenario's odds. |
| **Final** | Standings, grades, the path the game took (for example `ABAAACAAAC`), the ending world state and a round-by-round table. |

### Scoring

Your forecast puts your chosen confidence on the option you picked and splits the remainder evenly across the other three. Points per round are **100 × (1 − Brier / 2)**, where Brier is the multi-class Brier score against the drawn outcome.

| Confidence | Correct | Wrong |
| ---: | ---: | ---: |
| 40% | 76.0 | 56.0 |
| 55% | 86.5 | 46.5 |
| 70% | 94.0 | 34.0 |
| 85% | 98.5 | 18.5 |

A player who doesn't lock in before the reveal scores 0 for that round. Grades scale with game length: Senior analyst at 72% of the maximum (720 of 1,000 in a ten-round game), Analyst at 60%, otherwise Trainee.

### Benchmarks shown in the game

- **Profile baseline (bot):** always picks the profile's single most likely move at 40%. The Monte Carlo study shows this is the best fixed strategy, worth about 649 points over ten rounds on average.
- **Room crowd:** the average of every submitted probability vector, scored the same way. It shows whether the group is better calibrated than its members.

### Host settings

| Setting | Options |
| --- | --- |
| Leader profile | Any profile whose status is `ready`. Shells are listed as "Profile pending". |
| Rounds | 1 up to the number of scenarios in the profile |
| Timer per round | No timer (host reveals), 45, 60, 90, 120 or 180 seconds |
| Scenario order | Fixed (as designed, preserving the path dependence) or shuffled |
| Profile odds | Hidden until the reveal, or training mode (shown while forecasting) |

Players can join mid-game; they score from the round they join. If someone's connection drops, the round doesn't wait for them, and reopening the page puts them back in the room with their score. If the host disconnects, hosting passes to the next connected player.

## Leader profiles

| Leader | Status |
| --- | --- |
| Donald J. Trump, President of the United States | **Ready**: 10 scenarios, 5 meters |
| Xi Jinping, China | Shell |
| Ursula von der Leyen, European Commission | Shell |
| Mark Carney, Canada | Shell |
| Claudia Sheinbaum, Mexico | Shell |
| Narendra Modi, India | Shell |
| Sanae Takaichi, Japan | Shell |

Each shell has the leader's name, role and country, with empty `meters` and `scenarios` arrays and `status: 'shell'`. To fill one in, follow [shared/leaders/TEMPLATE.md](shared/leaders/TEMPLATE.md). The test suite validates any profile marked `ready`. To add a leader who isn't listed, copy a shell file and register it in [shared/leaders/index.js](shared/leaders/index.js).

The full design document for the Trump profile, including scenario tables and Monte Carlo results, is in [docs/Leadership_Forecast_Desk_Simulation.md](docs/Leadership_Forecast_Desk_Simulation.md).

## The model

Each option has a base weight and optional coefficients that link it to meters:

```
w' = max(0.02, w + Σ coef × (meter − 50) / 50 × w × 1.6)
```

The adjusted weights are normalized to sum to 100%. A meter at 50 leaves the base odds unchanged. Meters run from 0 to 100 and are clamped at both ends.

## Monte Carlo study

```bash
npm run sim                                    # Trump profile, 50,000 runs, Markdown output
npm run sim -- --leader trump --runs 100000 --seed 42
npm run sim -- --json > results.json
```

This reports risk probabilities, the ending world-state distribution, the simulated and static frequency of each outcome, the best fixed forecasting strategy, the behavior mix and the most common paths. It's the quickest way to check a new profile's weights.

## Tests

```bash
npm test
```

The tests check that the baseline odds match the design document, that scoring matches the documented strategy table, that every profile has a valid schema, and the room logic: host permissions, hidden picks, auto-reveal, disconnects, reconnection, meter carry-over, the message hub, and saving and restoring a room mid-round (which is how a P2P host survives a refresh).

## Project layout

```
server/index.js        Node server mode: static files + WebSocket endpoint (/ws)
shared/game.js         Room state machine: lobby → forecast → reveal → final
shared/hub.js          Routes protocol messages between connections and rooms
shared/engine.js       Odds, effects, scoring, grading (used by server, client and sim)
shared/leaders/        One file per leader profile, plus TEMPLATE.md
public/                Browser client (vanilla JS, no build step)
public/net.js          Transports: WebSocket (server mode), P2P host, P2P guest
public/config.js       PeerJS broker / TURN settings for P2P mode
public/vendor/         PeerJS 1.5.5 (MIT)
.github/workflows/     Tests, then deploys public/ + shared/ to GitHub Pages
sim/montecarlo.js      Monte Carlo CLI
test/                  node:test suites
docs/                  Design documents
```

Whichever side runs the hub is authoritative: the Node server, or the host's browser in P2P mode. Outcomes are drawn there, and other players' picks are never sent to a guest before the reveal. Both modes run the same `shared/game.js` and `shared/hub.js`.

## Deploying

**GitHub Pages (peer-to-peer):** every push to `main` runs the tests and publishes `public/` and `shared/` through [.github/workflows/pages.yml](.github/workflows/pages.yml). In Settings → Pages, the source must be set to **GitHub Actions**.

**A Node host (server mode)** gives you a referee that no player controls, and rooms that survive the host closing a tab:

- **Render:** New → Blueprint → select this repo. `render.yaml` is included. The free plan sleeps when idle, so the first visit can take about 30 seconds.
- **Railway, Fly.io or any VPS:** run `npm ci && npm start`. The app respects `PORT` and exposes a health check at `/healthz`.

In server mode, rooms are kept in memory. A restart ends any game in progress, and rooms with no connected players are removed after two hours.

## Limitations

- Base weights, modifiers and effects are judgments drawn from each profile's observed patterns, not values estimated from data.
- Scenarios happen in a set order (unless shuffled), and each produces exactly one first move.
- Meter effects are linear and deterministic for a given outcome.
- The model leaves out exogenous events, changes in personnel and the counterpart's own strategy.
