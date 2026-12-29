# Epoch: a full-history hex 4X prototype

A playable prototype of a hex-based 4X strategy game where **population multiplies every yield, happiness decides where people live, and isolation is never safe**. The design is in [`docs/SPEC.md`](docs/SPEC.md); build decisions and every filled-in open question are in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Play it (PC or Mac)

```bash
pnpm install
pnpm dev        # opens the game at http://localhost:5173
pnpm build      # writes apps/client/dist/index.html: one self-contained file you can double-click
```

You need Node 20+ and pnpm. The built `index.html` runs in any modern browser on Windows or macOS with no server.

## Play online

```bash
pnpm build      # once: the server hands this page to players
pnpm serve      # game server on port 8787; rooms are saved in ./saves and survive restarts
```

Open `http://localhost:8787`, set up the game and press **Host online game**. The lobby shows a five-letter code. Friends on your network open the address the server prints (for example `http://192.168.1.20:8787`) and press **Join game** with the code. Over the internet, forward the port or put the server behind any HTTPS host; the game's **Server** box takes `host:port`, `http(s)://…` or `ws(s)://…`. Everyone plays each turn at the same time. The round ends when all players have ended their turn or the optional turn timer runs out. A player who drops out can rejoin from the start screen at any time, or join again with the game code and the same name; **Leave the game** hands their civ to the AI.

### Deploying to Render

The repository has a Render Blueprint (`render.yaml`): one web service that serves the game page and the multiplayer connection at the same address.

1. In the Render dashboard: **New → Blueprint**, connect this GitHub repository, and confirm. Render deploys the repository's default branch.
2. Render asks for **HOST_PASSWORD**. Anyone with the address and a game code can join; only people with this password can host new games.
3. The Blueprint uses the **Starter** plan with a 1 GB disk at `/var/data`, so games survive restarts and redeploys. To use the free plan, set `plan: free` and delete the `disk` block and `DATA_DIR`. The free service sleeps when idle and starts empty after every restart, so games in progress are lost.
4. Open `https://<service-name>.onrender.com`, enter the password, press **Host online game**, and send friends the address and code.

Every push to the default branch redeploys. Render stops the old server with a shutdown signal; the server saves every game first, and players' pages reconnect on their own (or **Join game** with the same code and name). Settings: `HOST_PASSWORD`, `DATA_DIR`, `MAX_ROOMS` (default 100), `ROOM_TTL_DAYS` (games nobody touches for this long are deleted; default 30). `/health` reports status for Render's health check.

Locally, `pnpm build && pnpm build:server && pnpm start` runs the same production bundle as Render.

### Playing with a friend somewhere else

Only the host needs the code; the friend only needs a browser.

1. Host: install [Node.js](https://nodejs.org) 20 or newer, then `npm install -g pnpm`, clone this repository, and run `pnpm install`, `pnpm build`, `pnpm serve`.
2. Make the server reachable. The simplest way is a free Cloudflare quick tunnel (no account): install `cloudflared` and run `cloudflared tunnel --url http://localhost:8787`. It prints an `https://….trycloudflare.com` address. Alternatives: [Tailscale](https://tailscale.com) on both computers, or forwarding port 8787 on the host's router.
3. Both open that address. The host presses **Host online game** (pick a 4- or 8-minute timer, or none, since late turns take longer), the friend enters the code and presses **Join game**.
4. Stopping for the night: games are saved on the host's computer. Next time run `pnpm serve` (and the tunnel, which gives a new address), open it, and both **Join game** with the same code and the same names to take your seats back.

**Controls.** Tap or click a unit, then tap a tile to preview the path and tap it again to move. With an army selected, tap an enemy within range to see the attack preview (both sides' strength with every modifier, expected damage, whether the city falls), then tap again or press Attack. Declare war, offer peace and propose alliances in **Rivals**. **Politics** holds your ideology, philosophy, government, policy cards and religion; buy messengers (influence) and preachers (faith) from a city screen, then pick a target city and they walk there and spread on their own. **Victory** shows every civ's progress toward the five victories (science, culture, religious, domination, economic), with one line per rival or step for your own, and warns you when a rival passes 70%. Choose which victories are on when you start a game. Drag to pan; wheel, pinch or the +/− buttons zoom. **Units** cycles units that still have moves. Several human seats in one game play hotseat.

## Layout

| Path | What it is |
| --- | --- |
| `packages/engine` | Pure, deterministic rules engine (TypeScript, no DOM). Every action is a `Command`; all randomness comes from a seeded RNG stored in the state; the state is plain JSON (save, load, replay). |
| `packages/sim` | Headless batch runner: AI-vs-AI games across worker threads, writing CSV and a Markdown summary. |
| `packages/server` | Online game server: one authoritative engine per room, simultaneous turns, turn timer, reconnects, saved rooms, op log for replays. Node + `ws`. |
| `apps/client` | Vite + PixiJS hex renderer with an HTML/CSS interface. No game rules in the client. |
| `data/balance.json` | Every tunable number. |
| `results/` | Simulation outputs (milestone 2 report in `results/m2-economy`). |

## Commands

```bash
pnpm test                      # engine and server tests (Vitest)
pnpm serve -- --port 9000 --data ./my-saves   # online server on another port and folder
pnpm typecheck                 # strict TypeScript across all packages
pnpm sim -- --pairs 250 --turns 360   # 500 games: 250 seeds × (baseline, one civ refusing trade)
pnpm sim -- --pairs 250 --victories off   # same, with no victory ending games early
pnpm --filter @epoch/sim exec tsx src/sweep.ts --variants sweeps/m2-report.json --pairs 30
```

## Milestones

1. ✅ Engine skeleton: hex grid, seeded map generation, cities, yields, turn loop, save and load.
2. ✅ Economy simulation: population, superlinear amenities, civilian goods, trade agreements, goods comparison, diffusion, migration, loyalty. Results in [`docs/M2-RESULTS.md`](docs/M2-RESULTS.md).
3. ✅ Playable single player: map rendering, city screen, production, research, trade and economy panels with previews, basic AI, hotseat.
4. ✅ Combat: armies, generals, morale, war weariness, terrain, visibility, flanking, encirclement, conquest. Results in [`results/m4-war/summary.md`](results/m4-war/summary.md).
5. ✅ Politics and religion: philosophy and ideology, government families and tiers, switching, policy cards, religion, messengers and preachers, influence counters, grievances, solidarity, restlessness, alliances. Results in [`docs/M5-RESULTS.md`](docs/M5-RESULTS.md).
6. ✅ Victories: science (space race), culture (tourism), religious, domination (original capitals) and economic (market dominance), each with a progress meter against every rival; 12 world wonders; AI victory focus and counterplay. Results in [`docs/M6-RESULTS.md`](docs/M6-RESULTS.md).
7. ✅ Naval and air: sea regions with fleet control, embarkation, blockades, routed trade agreements, raiders, privateers and escorts, air wings on cities and carriers with strikes, interception and fighter scouting. Results in [`docs/M7-RESULTS.md`](docs/M7-RESULTS.md).
8. ✅ Online multiplayer: a server-authoritative engine with simultaneous turns, lobby and game codes, civ picks, turn timer, chat, reconnects and saved rooms, seat handover to the AI, and an ordered op log that replays the game exactly.

After milestone 8, a first playtest added tooltips everywhere and an in-game Guide, yield icons on the map, a settling lens with site previews and reasons a site is refused, Civ-style combat strength numbers, tech and civic trees with goals, and clearer trade capacity. See the "first playtest fixes" section of [`docs/DECISIONS.md`](docs/DECISIONS.md).

Politics now works like religion: every city spreads its government family to cities nearby, messengers convert citizens, and a city leaning to a foreign government loses loyalty. Civilian goods are a city-center project, and they build market presence in every rival like tourism; citizens abroad who lean to your government make that presence grow faster. See the last section of [`docs/DECISIONS.md`](docs/DECISIONS.md).
