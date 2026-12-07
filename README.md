# Global Supply Chain Policy & Leadership Game

A multiplayer strategy game about supply chains, transparency and ethical sourcing. Each player (or team) governs a country: the U.S., China, the EU, Canada, Mexico, India or Japan. Every round a crisis hits one of four supply chains: EV batteries, rare-earth magnets, semiconductors or solar panels. Countries set policy at the same time, and the effects ripple across an animated world map.

> Hypothetical simulation. Facility shares, risk levels, events and leader behavior are illustrative judgments built from public reporting and open-source leadership profiles. They are not predictions or findings about real companies.

## Play online

**https://lolacranef.github.io/Global-Supply-Chain-Policy-Leadership-Game/**

One person clicks **Create a room** and shares the 4-letter code or the invite link. Each player picks a country; several players can share one country as a team. The computer runs every country nobody picks.

## How it plays

Each round:

1. **A crisis breaks.** An event card and a news ticker appear. Crises include child labor found in cobalt mines, rare-earth export licensing, shipping chokepoints, a typhoon over chip packaging plants, and new disclosure rules.
2. **You study your supply chains.** The map shows where each stage of the chain sits (mine → processing → components) and how goods flow to you. Each flow is marked flowing, disrupted or blocked. The supplier-tier diagram shows each supplier's share, which suppliers carry a high labor-rights risk, and how much of your chain you **can't see yet**.
3. **You enact two policies** in secret, choosing from:
   - **Trade:** tariffs, export controls.
   - **Ethics:** forced-labor import bans, supply-chain due-diligence laws, supplier audits.
   - **Resilience:** reshoring or friend-shoring investment, stockpiles.
   - **Alliances:** the critical-minerals club, diplomacy.
4. **The round resolves.** Every country's moves play out in a feed. Fallout is listed, the map highlights what changed, and the score dashboards update.

### Scoring

Each country has four scores from 0 to 100:

| Score | What drives it |
| --- | --- |
| **Prosperity** | Export market share, import costs (tariffs hurt the importer), supply shortages, policy costs |
| **Supply security** | Whether the supply gets through, and how much depends on one foreign country. Stockpiles help. |
| **Transparency** | How many supplier tiers you have mapped |
| **Ethics** | Forced- and child-labor exposure in what actually flows to you, including suppliers you can't see |

The overall score is the average of the four. Countries start in different places, so the winner is whoever **improves their score the most**.

The key mechanic: **a forced-labor ban only blocks suppliers you can see.** You map deeper tiers with a due-diligence law (one more tier each round), supplier audits (one chain, all tiers at once), the minerals club (members share what they've mapped), or public revelations in the news. The ban itself costs you supply, so resilience matters too.

## Leaders

| Country | Leader | Profile |
| --- | --- | --- |
| United States | Donald J. Trump | **Ready**: when the computer runs the U.S., linked crises draw its move from the profile odds, and the results screen shows them |
| China | Xi Jinping | Shell |
| European Union | Ursula von der Leyen | Shell |
| Canada | Mark Carney | Shell |
| Mexico | Claudia Sheinbaum | Shell |
| India | Narendra Modi | Shell |
| Japan | Sanae Takaichi | Shell |

Countries with a shell profile use a generic computer strategy. To fill in a shell and wire it into the game, follow [shared/leaders/TEMPLATE.md](shared/leaders/TEMPLATE.md). The original forecasting design for the Trump profile is in [docs/Leadership_Forecast_Desk_Simulation.md](docs/Leadership_Forecast_Desk_Simulation.md).

## Multiplayer on GitHub Pages (peer-to-peer)

On GitHub Pages the game runs **peer-to-peer**. The browser tab of the person who created the room runs the game, and other players connect to it directly over WebRTC.

- **The host must keep their tab open** until the game ends. If the host refreshes, reopening the page in the same browser restores the room, and everyone reconnects automatically.
- **The host's browser holds every country's choices** before the round resolves. That's fine for classes and teams. For competitive play, run the Node server.

The free public [PeerJS](https://peerjs.com) broker only introduces browsers to each other. Some strict school or office networks block direct connections; you can set your own broker or TURN server in [public/config.js](public/config.js).

## Run your own server

Requires Node.js 20 or later.

```bash
npm install
npm start          # http://localhost:3000
```

The client detects the mode itself. If the Node server answers `/healthz`, the client uses WebSockets; otherwise it uses peer-to-peer. Add `?mode=p2p` or `?mode=server` to the URL to force one.

### Host settings

| Setting | Options |
| --- | --- |
| Length | 1 to 10 rounds (default 8) |
| Time to decide | No timer (host resolves), 1, 1.5, 2, 3 or 5 minutes |
| Crisis order | Fixed or shuffled |

A round resolves when every human country has locked in, when the timer runs out, or when the host clicks **Resolve the round now**. A human country that hasn't decided does nothing that round.

## Development

```bash
npm test                 # node:test suites (sim rules, room logic, hub, map projection, profiles)
npm run sim:world        # all-computer balance check: 1,000 games, average score change per country
npm run sim              # Monte Carlo study of the Trump profile's odds
npm run build:map        # regenerate public/viz/map-data.js from Natural Earth (dev dependencies)
```

```
server/index.js        Node server mode: static files + WebSocket endpoint (/ws)
shared/world/          The simulation: countries, facilities, actions, events, computer players
shared/game.js         Room: lobby → decide → resolve → final
shared/hub.js          Routes protocol messages between connections and rooms
shared/engine.js       Profile odds (used for leader-driven computer moves)
shared/leaders/        One file per leader profile, plus TEMPLATE.md
public/                Browser client (vanilla JS, no build step)
public/viz/            Map, tier diagram, charts and event art (SVG)
public/net.js          Transports: WebSocket, P2P host, P2P guest
tools/build-map.js     Builds the projected world map
sim/                   Balance and Monte Carlo CLIs
test/                  Tests
```

The side that runs the hub is authoritative: the Node server, or the host's browser in P2P mode. Both modes run the same `shared/` code. A country's choices are never sent to other players before the round resolves.

## Deploying

- **GitHub Pages:** every push to `main` runs the tests and publishes `public/` and `shared/` through [.github/workflows/pages.yml](.github/workflows/pages.yml).
- **A Node host** (Render via the included `render.yaml`, Railway, Fly.io or any VPS) runs `npm ci && npm start`. The server respects `PORT` and has a health check at `/healthz`. Rooms are kept in memory.

## Limitations

- Supplier shares and risk levels are simplified, illustrative values, not audited data.
- The economy is a deliberately small model built for gameplay. Its effects are directional, not forecasts.
- Only the U.S. leader profile is filled in; the other countries use a generic computer strategy.
