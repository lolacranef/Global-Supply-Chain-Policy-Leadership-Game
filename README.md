# Heads of Supply

*The global supply-chain policy & leadership game.* Play it at https://lolacranef.github.io/Global-Supply-Chain-Policy-Leadership-Game/

A multiplayer strategy game about supply-chain disruption and ethical sourcing. Each player (or team) governs a country: the U.S., China, the EU, Canada, Mexico, India or Japan. Every round a crisis hits one of four supply chains: EV batteries, rare-earth magnets, semiconductors or solar panels. Countries set policy at the same time, and the effects ripple across an animated world map.

> Hypothetical simulation. Facility shares, risk levels, events and leader behavior are illustrative judgments built from public reporting and open-source leadership profiles. They are not predictions or findings about real companies.

## Play online

**https://lolacranef.github.io/Global-Supply-Chain-Policy-Leadership-Game/**

One person clicks **Create a room** and shares the 4-letter code or the invite link. Each player picks a country; several players can share one country as a team. The computer runs every country nobody picks.

## How it plays

The game walks you through each round one screen at a time. A mission bar along the top shows the crisis, your four scores, your rank and the timer. A bar at the bottom always holds the next step (and the **Lock it in** button), so there is little scrolling. Each round goes:

- **Briefing → Supply chain → Make the call → Face-off**, then
- **Your result → The table → Leaderboard**.

Every step stays clickable if you want to jump around.

**A live narrator explains as you go.** Each step opens with one big line of text and a graphic (a glowing icon, a huge number with an arrow, effect bars or a leader portrait). It types itself in and steps through two or three short points, such as the crisis, your worst weak spot and your move. On the decision step it reacts live: hover a card and it lists the clues that matter for it. Longer text (game-theory notes, the virtual leaders' reasoning, background reading on the home page) is tucked behind "more" toggles.

**No card is the right answer.** The game never forecasts a card's score. How well each response works depends on the situation, read from clues on screen: is that supply disrupted, do you already have a stockpile, is a flagged source in your supply, how many rounds are left, can you afford new plants, how much do you trust your rival, and what did your rivals play this round. A situation strip under the crisis card shows them, and **All clues** opens the full list. Each card also carries a hidden weight that cancels its built-in edge, so across many games every response wins some of the time (`npm run balance`). After the reveal, **Why it played out** shows what every card would have scored against the moves rivals really made, and why.

**Territories.** Each crisis also deals a territory card: a maritime chokepoint (Bab-el-Mandeb, Malacca, the Taiwan Strait, Panama, Hormuz) or a mineral region (Congo's copper-cobalt belt, Greenland, Kachin, the Lithium Triangle, Sulawesi nickel). Take it **by deal** (cheaper, smaller bonus) or **by force** (bigger bonus, an ethics hit, sharper political risk, and the only way to take one someone else holds). Only one country holds each territory. The card shows its bonus each round you hold it, its real-world weather and political risks (such as Houthi attacks on Red Sea shipping, the 2023 Panama Canal drought or Indonesia's nickel export ban), and whether it goes against a real-world ally's interests. An objecting ally pushes back every round you hold it, and the card does not say how much that costs, so a grab can lose more than it gains. A territory move is your whole turn.

**Equal chances for players, personas for bots.** Every seat is judged only on its rank within its own hand, so a player who picks a random response card averages exactly 0 points a round in every country, and evenly matched players have the same chance to win whichever countries they lead (`npm run sim:world -- --players even`). Computer-run countries choose from the same cards (territory included), score their operations unevenly like people, and pick by their head of state's persona: its priorities, its leanings toward kinds of move and its profile scenarios. Because some personas happen to suit the crisis deck better than others, each leader mixes in-character turns (at least 40% of rounds) with plain reads of the cards or an occasional unpredictable card, in proportions calibrated so every seat wins about equally often (`node tools/fair-mix.js`). In 400 all-computer games every seat won 13–16% of the time, against an even 14.3%.

**You are the leader.** Your codename leads your country's cabinet, and the game keeps you at the center:

- **Leader deck:** a holographic portrait, your codename, your current doctrine, score rings, rank and your secret mandate.
- **Doctrine:** a leadership identity built only from your own moves this game, such as *The Fortress Builder*, *The Supply-Chain Crusader* or *The Coalition Architect*. It is drawn as a five-axis radar (Hawk, Conscience, Sunlight, Fortress, Bloc), and every dilemma response shows which way it would push you. Doctrines are computed for human players only, never for the real leaders the virtual seats represent.
- **Signing:** locking in signs and stamps an executive order in your name.
- **Face-off:** a VS screen against your main rival, with the payoff matrix and exactly what the round is still waiting for (your operation, another cabinet, or the host).
- **The table:** every leader's moves flip over around a round table; click a seat for details.
- **Podium and confetti:** the top three stand on a podium, and confetti fires when you climb, win a medal or take the lead.
- **Home page:** shows all seven seats with dossiers.

**Reloading the page** brings you back to your game with a choice: resume where you left off or, for the host, restart from round 1 with the same players and countries. The host can also restart at any time from the top bar, and the room's creator stays host after a reload.

Each round:

1. **A crisis breaks.** An intelligence briefing opens on a 3D globe that turns and zooms to the crisis site, and a news ticker starts. There are 15 crises. In the default order the eight rounds are all disruptions and sourcing scandals:

   | # | Crisis | Kind |
   | --- | --- | --- |
   | 1 | Child labor found in cobalt mines (Katanga, DR Congo) | Ethical sourcing |
   | 2 | Beijing tightens rare-earth licensing | Disruption |
   | 3 | Red Sea and Hormuz shipping disrupted | Logistics |
   | 4 | Solar polysilicon tied to forced labor (Xinjiang) | Ethical sourcing |
   | 5 | Earthquake halts Taiwan’s chip fabs | Disruption |
   | 6 | Debt bondage at chip test plants (Penang) | Ethical sourcing |
   | 7 | China restricts gallium and germanium exports | Disruption |
   | 8 | Conflict rare earths from Myanmar (Kachin) | Ethical sourcing |

   Longer or shuffled games also draw a Southeast Asian typhoon, a water dispute over Atacama lithium, investor disclosure demands, failing Western magnet makers, the AI chip race, a court ruling on U.S. tariffs and an inflation spike.

   During the round, a **Disruption watch** on your scorecard lists what is broken or risky in your own supply. That covers disrupted or blocked suppliers, high-risk sources you still import from, leaking bans and unmapped tiers. Click a line to see that chain on the map.
2. **You study your supply chains.** The 3D globe, flat map and supplier-tier views show where each stage of the chain sits (mine → processing → components) and how goods flow to you. Each flow is marked flowing, disrupted or blocked. The supplier-tier diagram shows each supplier's share, which suppliers carry a high labor-rights risk, and how much of your chain you **can't see yet**.
3. **You make the call.** Each crisis comes with a **dilemma**: three ready-made responses (for example "Cut it off", "Clean it up" or "Secure supply"), each with a live projection of how it moves your four scores. The best projected response is marked. Pick one, or build your own plan. 
   Either way you **enact two policies** in secret, choosing from:
   - **Trade:** tariffs, export controls.
   - **Ethics:** forced-labor import bans, supply-chain due-diligence laws, supplier audits.
   - **Resilience:** reshoring or friend-shoring investment, stockpiles.
   - **Alliances:** the critical-minerals club, diplomacy.
   Each card shows a **projected impact** before you commit: the host simulates the world with and without your draft, this round and next.
4. **You run the enforcement.** Each operation draws one of several puzzles, and you see them all before any repeats:
   - A forced-labor ban is enforced at the border by a **customs document check** (flag falsified fields across two to four declarations; some are clean), **container risk targeting** (open the few containers whose risk indicators point to banned cargo), or a **lab origin test** (match samples to their true origin by isotope and trace-element fingerprints).
   - Due-diligence laws and audits map the chain by a **beneficial-ownership trace** (3 to 5 layers, each a different concealment technique: nominees, dual-class shares, golden shares, contractual control, trusts, family blocs, split stakes), a **mass-balance trace** (follow a lot upstream by material, timing and plant yield), or a **front-company network** (spot a flagged producer's fronts by shared directors, phones and addresses).

   How well you do sets how much banned goods leak through, or how deep the chain gets mapped.
5. **The round resolves.** A debrief screen plays, then your **standing**: your rank out of seven, how far it moved, and the gap to the leader. Five **round medals** go to whoever did best on overall score, Ethics, Supply security and Transparency, and to whoever was hardest hit. Every country's moves play out in a feed. The results also show how each virtual leader deliberated, the fallout, your operation results and the running Leadership rating with rank movement arrows.

### Game theory

Each round the **strategic analysis** panel sets your country against your main rival as a 2×2 game: escalate (each side's strongest lever, export controls where it dominates a stage you depend on, tariffs otherwise) or cooperate (diplomacy). Each cell is simulated two rounds ahead. The panel marks the Nash equilibrium and the best joint outcome, and names the game: Prisoner's Dilemma, coordination game, dominant strategy and so on. The economy is built so these dilemmas are real. Tariffs raise revenue but hurt the target's exports, and controlling a bottleneck earns pricing rent.

At the end of the game, each leader's moves are classified as a repeated-game strategy: tit-for-tat, unconditional cooperator, first-striker or opportunist.

### Virtual leaders

Countries nobody picks are run by **virtual leaders** that plan by Monte Carlo simulation. Each shortlists six plans and plays each one forward two rounds across six simulated futures, including rivals' likely moves, tit-for-tat retaliation and enforcement luck. It scores the futures with its persona and picks with odds that rise with the payoff. The results screen shows each leader's deliberation. Each uses the persona from its leader profile. Click **Briefing** on any country for a dossier covering its strengths, dependencies, labor-rights exposure, levers, relations, and the leader's persona or profile status.

### Scoring

Each country has four scores from 0 to 100:

| Score | What drives it |
| --- | --- |
| **Prosperity** | Export market share, import costs (tariffs hurt the importer), supply shortages, policy costs |
| **Supply security** | Whether the supply gets through, and how much depends on one foreign country. Stockpiles help. |
| **Transparency** | How many supplier tiers you have mapped |
| **Ethics** | Forced- and child-labor exposure in what actually flows to you, including suppliers you can't see |

The overall score is the average of the four.

### Winning: the Leadership rating

Only moves score. Each round, your move is replayed against every other move in your hand (the three response cards, plus the territory move if you made one; untaken territory moves aren't ranked, since how good a grab is varies a lot by country), given what everyone else actually did, and ranked: the best move earns **+3**, the worst **−3**, the rest evenly between. The Leadership rating is the sum of your rounds. Seats level on rating share the place; there's no tie-break.

Real-world implications decide *which* card is best: the crisis, your supply chains, who holds which territory. They never score on their own, so a crisis in your region, a weak starting position or a volatile economy can't cost you (or win you) the game. Country scores, the score race and the world outcome are shown as context only.

Each country also draws a **secret agenda**, such as "finish with the highest Ethics". It's a strategic goal to steer by, not scored.

The final screen also names the **world outcome**, for example Traceable Trade, Fortress Blocs, Trade-War Spiral, Race to the Bottom or Managed Interdependence.

The key mechanic: **a forced-labor ban only blocks suppliers you can see.** You map deeper tiers with a due-diligence law (one more tier each round), supplier audits (one chain, all tiers at once), the minerals club (members share what they've mapped), or public revelations in the news. The ban itself costs you supply, so resilience matters too.

## Leaders

Every seat has a full leader profile in [shared/leaders/](shared/leaders/). Each one has the leader's playing style (a portrait, five instincts, what makes them back off, red lines, tells, and advice for playing against them or in their seat), pressure gauges read from the live game, and four-option scenarios tied to six or more crises. When nobody claims a seat, its virtual leader plays in that style. On a linked crisis it draws its move from the profile's odds at the current pressures. Otherwise it picks one of the same cards you see, weighted by the leader's priorities, and it can misjudge just as a player can. Open **Briefing** on any country to read the profile.

| Country | Leader | Signature style |
| --- | --- | --- |
| United States | Donald J. Trump | Leverage first; bond yields are the brake |
| China | Xi Jinping | Calibrated chokepoint leverage; pauses controls but never repeals them |
| European Union | Ursula von der Leyen | Regulate first; de-risk rather than decouple; competitiveness brake |
| Canada | Mark Carney | Calibrated retaliation, then back to talks; minerals as allied leverage |
| Mexico | Claudia Sheinbaum | Cool head, never retaliates first; nearshoring hub |
| India | Narendra Modi | Strategic autonomy; Make in India; patience over retaliation |
| Japan | Sanae Takaichi | Economic-security hawk: stockpile, subsidize, align with the U.S. |

Profiles are built from the public record through 2025. Their scenarios and odds are illustrative analytic judgments, not predictions. Avatars are monograms, not likenesses. Schema notes are in [shared/leaders/TEMPLATE.md](shared/leaders/TEMPLATE.md). The original forecasting design for the Trump profile is in [docs/Leadership_Forecast_Desk_Simulation.md](docs/Leadership_Forecast_Desk_Simulation.md).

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
| Length | 1 to 15 rounds (default 8) |
| Time to decide | No timer (host resolves), 1, 1.5, 2, 3 or 5 minutes |
| Crisis order | Fixed or shuffled |

A round resolves when every human country has locked in, when the timer runs out, or when the host clicks **Resolve the round now**. A human country that hasn't decided does nothing that round.

## Development

```bash
npm test                 # node:test suites (sim rules, room logic, hub, map projection, profiles)
npm run sim:world        # all-computer balance check: ratings, wins, agendas, world outcomes, policy mix
                         #   options: --games 60 --rounds 8 --sims 6 --seed 1
npm run sim              # Monte Carlo study of the Trump profile's odds
npm run build:map        # regenerate public/viz/map-data.js from Natural Earth (dev dependencies)
npm run balance          # how often each response card is the best play; --write recalibrates the hidden card weights
```

```
server/index.js        Node server mode: static files + WebSocket endpoint (/ws)
shared/world/          The simulation: countries, facilities, actions, events, virtual leaders (ai.js),
                       game theory (strategy.js), scoring, agendas, enforcement operations,
                       situational payoffs (fit.js), hidden card weights (card-weights.js),
                       territories (territory.js)
shared/game.js         Room: lobby → decide → resolve → final
shared/hub.js          Routes protocol messages between connections and rooms
shared/engine.js       Profile odds (used for leader-driven computer moves)
shared/leaders/        One file per leader profile, plus TEMPLATE.md
public/                Browser client (vanilla JS, no build step)
public/viz/            Map, tier diagram, charts, intel maps and icons (SVG)
public/ops/            Enforcement puzzles: customs documents, container targeting, lab origin test,
                       ownership trace, mass-balance trace, front-company network (index.js rotates them)
public/dossier.js      Leader briefings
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
- Operation scores are reported by each player's browser, so a determined player could fake them. Use the Node server and trusted players for competitive play.
- In P2P mode the host's browser runs the Monte Carlo simulations, about one second per round.
- All companies, vessels and owners in the operations are fictional.

## Design and credits

The front end uses a dark cyber-intelligence style: a slowly drifting, grainy gradient background (cyan, violet, magenta and deep blue), glass panels, Unbounded for titles and big numbers, Space Grotesk for text and JetBrains Mono for data readouts (all from Google Fonts). The favicon is a gradient globe with a supply route (`public/favicon.svg`, plus PNG versions). Moving parts include:

- a rotating 3D dot globe (canvas, no libraries) with supply routes, cargo pulses and pillars sized by global share;
- briefing transitions when you enter a room, reach the results and reach the final assessment;
- cards that tilt in 3D under the pointer.

Motion is turned off for players who set reduced motion in their system.

Photographs (currently not shown in the interface; kept in the repo with their credits):

- `public/img/port-miami.jpg`: Aerial photograph of the Port of Miami container port, by James R. Tourtellotte, U.S. Customs and Border Protection. Public domain. [Source](https://commons.wikimedia.org/wiki/File:Aerial_photograph_of_the_Port_of_Miami_Container_Port.jpg)
- `public/img/container-ship.jpg`: Container ship Passat Spring at Lyttelton, New Zealand, by Bernard Spragg. CC0. [Source](https://commons.wikimedia.org/wiki/File:PASSAT_SPRING_Container_Ship_(18671362921).jpg)

