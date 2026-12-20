# Epoch: a full-history hex 4X prototype

A playable prototype of a hex-based 4X strategy game where **population multiplies every yield, happiness decides where people live, and isolation is never safe**. The design is in [`docs/SPEC.md`](docs/SPEC.md); build decisions and every filled-in open question are in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Play it (PC or Mac)

```bash
pnpm install
pnpm dev        # opens the game at http://localhost:5173
pnpm build      # writes apps/client/dist/index.html: one self-contained file you can double-click
```

You need Node 20+ and pnpm. The built `index.html` runs in any modern browser on Windows or macOS with no server.

**Controls.** Tap or click a unit, then tap a tile to preview the path and tap it again to move. With an army selected, tap an enemy within range to see the attack preview (both sides' strength with every modifier, expected damage, whether the city falls), then tap again or press Attack. Declare war, offer peace and propose alliances in **Rivals**. **Politics** holds your ideology, philosophy, government, policy cards and religion; buy messengers (influence) and preachers (faith) from a city screen, then pick a target city and they walk there and spread on their own. **Victory** shows every civ's progress toward the five victories (science, culture, religious, domination, economic), with one line per rival or step for your own, and warns you when a rival passes 70%. Choose which victories are on when you start a game. Drag to pan; wheel, pinch or the +/− buttons zoom. **Units** cycles units that still have moves. Several human seats in one game play hotseat.

## Layout

| Path | What it is |
| --- | --- |
| `packages/engine` | Pure, deterministic rules engine (TypeScript, no DOM). Every action is a `Command`; all randomness comes from a seeded RNG stored in the state; the state is plain JSON (save, load, replay). |
| `packages/sim` | Headless batch runner: AI-vs-AI games across worker threads, writing CSV and a Markdown summary. |
| `apps/client` | Vite + PixiJS hex renderer with an HTML/CSS interface. No game rules in the client. |
| `data/balance.json` | Every tunable number. |
| `results/` | Simulation outputs (milestone 2 report in `results/m2-economy`). |

## Commands

```bash
pnpm test                      # engine unit tests (Vitest)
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
8. Online multiplayer.
