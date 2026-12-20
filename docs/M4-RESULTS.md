# Milestone 4: combat results

**Bottom line:** with combat on, AI civs go to war about 3 times per 250-turn game, and 84% of games see at least one war. A war lasts about 27 turns. The aggressor takes at least one city in 43% of wars and loses one in 17%. Runaway conquest is rare: a single civ holds 40%+ of all cities at the end in 7% of games, and about one civ in two games is eliminated. War has not broken the economy findings from milestone 2. If anything it strengthens the "no safe isolation" pillar.

Data: 500 AI-vs-AI games (250 seed pairs × 2 arms), 4–8 civs, 250 turns, `data/balance.json` as committed. Full tables: `results/m4-war/summary.md`. Reproduce with `pnpm sim -- --pairs 250 --out results/m4-war`.

## War

| Measure | Value |
| --- | --- |
| Wars per game | 3.2 |
| Games with at least one war | 84% |
| Mean war length | 27 turns |
| Wars where the aggressor took a city / lost a city | 43% / 17% |
| Cities conquered per game | 5.6 |
| Army units lost per game | 31 |
| Civs eliminated per game | 0.54 |
| Largest civ's share of all cities at the end | 26% (40%+ in 7% of games) |
| Wars started by offensive civs (posture > 0) | 79% |

- **Conquest pays, but not overwhelmingly.** Civs that captured 2+ cities finish at mean rank 2.5 (21% of the score); civs that never declared war finish at mean rank 3.9 (16%). Some of that gap is selection: the AI only attacks rivals it outguns 1.6:1.
- **Offensive civs start most wars**, as the ideology design intends.
- "Flips per game" in the summary (5.9) now counts conquests too, since every change of owner goes through the same path.

## What changed in the economy

| Measure | Milestone 2 (no war) | Milestone 4 |
| --- | --- | --- |
| Refusing trade pays off (score share) | 42% | 33% |
| Refuser's own score rises | 40% | 25% |
| Science spread (CV) at turn 250 | 0.18 | 0.23 |
| Techs at the end (of 46) | 37.8 | 35.6 |
| Cities making civilian goods | 30% | 20% |

- **Isolation got less safe.** A civ that refuses all trade now gains in only a third of pairs, down from 42%.
- **Production moved from goods to armies.** The share of cities making civilian goods fell from 30% to 20%, as the spec says wartime should.
- **Leads hold a little longer.** Science spread stays higher in the late game, since conquerors keep the cities they take.
