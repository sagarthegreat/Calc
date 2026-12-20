# Milestone 6: victories results

**Bottom line:** all five victories happen in AI play, and 76% of games end before the turn limit (mean length 287 turns of 360). The economic victory is the most common (31%), followed by score at the limit (24%), science (20%) and culture (19%). Religious wins are rare (5%) and domination is rarer still (1%). The AI usually wins the victory it chose: 89% of winners were steering toward the one they won. Rivals see a threat coming and respond to it. Runner-up meters stand at 50–58% for culture, religion and the economy when a game ends, so most wins are races rather than walkovers.

Data: 500 AI-vs-AI games (250 seed pairs × 2 arms), 4–8 civs, up to 360 turns, all victories on, `data/balance.json` as committed. Full tables: `results/m6-victory/summary.md`. Reproduce with `pnpm sim -- --pairs 250 --turns 360 --out results/m6-victory`.

## Victories

| Victory | Share of games | Mean turn won | Runner-up progress at the end |
| --- | --- | --- | --- |
| Economic (market dominance) | 31% | 202 | 58% |
| Score at the turn limit | 24% | 360 | n/a |
| Science (space race) | 20% | 344 | 29% |
| Culture (tourism) | 19% | 300 | 56% |
| Religious | 5% | 176 | 51% |
| Domination | 1% | 209 | 12% |

- **Each victory has its own pace.** Religious wins come early (turn 176), economic wins in the middle game (turn 202), and culture (300) and science (344) late. That gives each era a different threat to watch.
- **Focus matters.** AI focus choices were economic 32%, culture 27%, religious 20%, science 18% and domination 3%. 89% of winners won the victory they were steering toward.
- **The score leader does not always win.** The civ with the top score won 62% of decided games. A focused civ beats a broad one about a third of the time.
- **Science is a late, lonely race.** The runner-up has finished only 29% of the space projects when someone lands. Science wins depend on the tech leader, whose lead grows in 82% of games.

## Things to watch

- **Domination is rare (1%), but conquest is not.** Runaway conquerors (40%+ of all cities) appear in 14% of games, yet only 1% end in domination. The rule needs half the rival original capitals plus your own. Rivals band together against a conqueror and capitals have strong walls, so a runaway usually wins by economy or score instead. Milestone 7 (navies and air power) makes overseas capitals reachable, so this is left as is and checked again after milestone 7.
- **The economic victory leans strong.** Merchant AIs reach market dominance around turn 200, before the late victories mature. The minimum-export floor (8 per turn) and the 75% threshold were already raised during tuning, and the AI embargoes a near-dominant exporter. If it stays the top outcome after milestone 7, the next step is to raise `victory.economic.minExportPerTurn`.
- **The trade-refusal comparison is now muddied by game length.** Refusing trade "paid off" in 51.6% of pairs, up from 38.8% in milestone 5. The cumulative-science gap (+111%) is not real growth. Games now end at different turns in the two arms, so totals are compared over different lengths. A refuser also drops out of the market that drives economic wins, which can hand a rival's economic victory to someone else. The share-based refusal measure is only meaningful when victories are off: run `--victories off` to compare with earlier milestones.

## War compared with milestone 5

| Measure | Milestone 5 | Milestone 6 |
| --- | --- | --- |
| Wars per game | 4.6 | 5.4 |
| Cities conquered per game | 7.2 | 8.1 |
| Civs eliminated per game | 0.65 | 0.71 |
| Games with a runaway conqueror | 10% | 14% |
| Turns played | 250 | 287 (up to 360) |

The extra wars come mostly from the longer games and from deliberate threat wars against a civ near victory. Per turn played, the war rate is about the same (1.8 vs 1.9 wars per 100 turns).

## Economy and pacing

- Leader's lead: the score ratio grows slowly, from 1.20 at turn 100 to 1.29 at turn 300. The leader at turn 100 still leads at the end in 43% of games. Diffusion is still 62% of the weak side's trade gain, and the strong-to-weak gain ratio stays below 1 (0.82), as in milestones 2 and 5.
- Techs: 15 at turn 100, 23 at turn 200, 38 at the end. That is enough for the space race to finish in about a fifth of games.
- About 4.8 seconds per 360-turn game on one core.
