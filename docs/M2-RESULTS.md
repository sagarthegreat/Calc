# Milestone 2: economy simulation results

> These runs predate combat (milestone 4). With wars on, see `results/m4-war/summary.md` for the same tables.

**Bottom line:** with the current numbers the economy is stable. Science leads shrink over the late game, trade is worth it for both sides, and refusing trade always costs science. Refusing still breaks even on overall score about 40% of the time, though, because it shields a civ's citizens from comparing their goods with better foreign goods. If "no safe isolation" is a hard pillar, the goods-comparison weight is the knob to turn (see "Decisions for you" below).

Data: 500 AI-vs-AI games (250 seed pairs × 2 arms), 4–8 civs, 250 turns, `data/balance.json` as committed (rerun after milestone 3's river change to map generation; the sweep table below is from the earlier run). The full tables are in `results/m2-economy/summary.md`. Per-player and per-checkpoint CSVs are beside it, and the 8-variant sweep (30 pairs each) is in `sweep.json`. To reproduce: `pnpm sim -- --pairs 250` and `pnpm --filter @epoch/sim exec tsx src/sweep.ts --variants sweeps/m2-report.json --pairs 30`.

## 1. Does the leader's lead grow or shrink?

| Turn | Science, top / mean | Science spread (CV) | Score, top / mean | Tech gap (top − mean) |
| --- | --- | --- | --- | --- |
| 50 | 1.29 | 0.19 | 1.19 | 0.4 |
| 100 | 1.34 | 0.23 | 1.17 | 1.3 |
| 150 | 1.34 | 0.24 | 1.15 | 1.4 |
| 200 | 1.26 | 0.18 | 1.17 | 1.5 |
| 250 | 1.25 | 0.18 | 1.20 | 1.5 |

- **The science lead shrinks after turn 150.** The spread of science output falls from 0.24 to 0.18 as diffusion lets laggards catch up. The tech gap stays at about 1.5 techs: no runaway.
- **The score lead is roughly flat** (1.15–1.20). It ticks up at the end in 62% of games, driven by population and cumulative domestic goods rather than science.
- **Leadership changes hands:** the turn-100 leader still leads at the end in only 51% of games.

## 2. How often does refusing trade pay off?

Each pair plays the same seed twice: once normally, once with one civ refusing every agreement.

- **Science: never.** The refuser ends with fewer techs in every pair (−4.7 techs, −22% cumulative science on average).
- **Overall score: 42% of pairs**, by score share. The refuser's own absolute score rises in 40% of pairs (mean −4.5).
- **Why it isn't worse:** an isolated civ's citizens compare goods only with their own, so its goods feel better and its cities stay happier and larger. In the sweep, removing the comparison (weight 0) cut the payoff to 23%; full comparison (weight 1) raised it to 47%.
- Refusal also hurts everyone else slightly (−0.9 score each), because each rival loses a partner.

## 3. Leader vs laggard: trade science and gold against diffusion

| Per agreement | Trade science | Net trade gold | Diffusion saved | Total gain |
| --- | --- | --- | --- | --- |
| Stronger side | 3.49M | 2.07M | 1.28M | 6.85M |
| Weaker side | 3.05M | 0.33M | 5.74M | 9.12M |

- **Both sides gain, and the weaker side gains more** (strong / weak = 0.75). The laggard's gain is 63% diffusion.
- **The leader gets nearly all the gold** (better goods sell for more) and slightly more raw science per route.
- For the top-science civ each turn, trade science is about 22% of its own science. For the bottom civ, trade science is 26% and diffusion saves another 51%.

## Sweep: how the main knobs move these answers (30 pairs each)

| Variant | Science spread at end | Refusal pays off (score) | Strong / weak gain | Laggard diffusion | Leader trade science |
| --- | --- | --- | --- | --- | --- |
| **Default** (route 0.05, diffusion 8%/25%) | 0.16 | 43% | 0.73 | 50% | 22% |
| Low trade (0.03, 4%/12%) | 0.17 | 47% | 1.04 | 20% | 13% |
| Leader-favoring (0.08, 5%/15%) | 0.16 | 37% | 0.95 | 30% | 36% |
| Laggard-favoring (0.03, 15%/45%) | 0.18 | 40% | 0.58 | 93% | 14% |
| No goods comparison | 0.15 | **23%** | 0.72 | 50% | 22% |
| Full goods comparison | 0.17 | 47% | 0.75 | 49% | 22% |

Science spread ends at 0.15–0.18 in every variant, so no tested setting produces a snowball. The knobs mostly change **who gains from a route** and **how attractive isolation is**.

## Health checks

- Pacing: about 16 techs by turn 100 and 38 of 46 by turn 250, so the tree finishes around turn 290–300, as in the default ruleset.
- Cities grow to about 10 population on average (empires average 9 cities and 87 population at turn 250). Amenity balance averages +1.1.
- About 30% of city-turns go to civilian goods; goods per citizen average 0.31, under the 0.8 knee, so the AI leaves room for more goods.
- Migration: about 47 cross-border migrants per game. Loyalty flips are rare (0.09 per game) because AI cities seldom fall to 1 population. That is expected without war, and worth re-checking in milestone 4.
- Speed: about 1.2 s per 250-turn game; 500 games take about 2.5 minutes on 4 cores.

## Decisions for you

The defaults are reasonable and I kept building on them. Three choices are yours, each a one-line change in `data/balance.json`:

1. **How unsafe should isolation be?** If refusing trade should rarely pay, lower `goods.comparisonWeight` from 0.6 toward 0.2–0.3. That cuts the "shielded from comparison" bonus, which is the main reason hermits break even.
2. **Leader vs laggard split.** The default favors laggards (0.75). For more even routes, move toward "leader-favoring" (`trade.routeScienceRate` 0.08, diffusion 5% / 15%).
3. **Score weights.** Score rewards population and domestic goods heavily, and that also helps hermits. The real victory meters (milestone 6) will replace score as the yardstick.
