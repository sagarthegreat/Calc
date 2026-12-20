# Epoch: a full-history hex 4X prototype

A playable prototype of a hex-based 4X strategy game where **population multiplies every yield, happiness decides where people live, and isolation is never safe**. The design is in [`docs/SPEC.md`](docs/SPEC.md); build decisions and every filled-in open question are in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Play it (PC or Mac)

```bash
pnpm install
pnpm dev        # opens the game at http://localhost:5173
pnpm build      # writes apps/client/dist/index.html: one self-contained file you can double-click
```

You need Node 20+ and pnpm. The built `index.html` runs in any modern browser on Windows or macOS with no server.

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
pnpm sim -- --pairs 250        # 500 games: 250 seeds × (baseline, one civ refusing trade)
pnpm --filter @epoch/sim exec tsx src/sweep.ts --variants sweeps/m2-report.json --pairs 30
```

## Milestones

1. ✅ Engine skeleton: hex grid, seeded map generation, cities, yields, turn loop, save and load.
2. ✅ Economy simulation: population, superlinear amenities, civilian goods, trade agreements, goods comparison, diffusion, migration, loyalty. Results in [`docs/M2-RESULTS.md`](docs/M2-RESULTS.md).
3. (in progress) Playable single player: map rendering, city screen, production, research, trade and economy panels with previews, basic AI, hotseat.
4. Combat: armies, generals, morale, war weariness, terrain, visibility, flanking, encirclement, conquest.
5. Politics and religion.
6. Victories with progress meters.
7. Naval and air.
8. Online multiplayer.
