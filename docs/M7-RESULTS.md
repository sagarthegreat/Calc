# Milestone 7: naval and air results

**Bottom line:** navies and air power work in AI play without upsetting the balance from earlier milestones. Raids are the main naval effect: 6% of all trade-agreement turns are cut by a raid, a privateer or an air strike. The leader's lead grows less often than before (69% of games, down from 82%), because raids and blockades fall hardest on the civs with the most trade. Overseas conquest now happens but is still rare (4% of cities that change hands). Domination wins went from 1% to 2%. The AI fields thin navies (about 5 ships worldwide at the peak), so sea control is contested in only a few regions. For human players that leaves an open lane, and it is the next AI tuning target.

Data: 500 AI-vs-AI games (250 seed pairs × 2 arms), 4–8 civs, up to 360 turns, all victories on, `data/balance.json` as committed. Full tables: `results/m7-naval/summary.md`. Reproduce with `pnpm sim -- --pairs 250 --turns 360 --out results/m7-naval`.

## Navies and air power

| Measure | Per game (mean) |
| --- | --- |
| Trade-agreement turns that travel by sea | 9% |
| Trade-agreement turns raided or cut | 6% |
| Raided agreement-turns (all causes) | 189 |
| …of which by privateers, without war | 43 |
| Blockaded city-turns | 17 |
| Ships afloat worldwide at the peak | 5.4 |
| Air wings worldwide at the peak | 10.3 (games with any wings: 48%) |
| Air strikes | 35 |
| Interceptions | 3.4 |
| Wings lost | 0.06 |
| Sea regions under someone's control (average turn) | 4% |
| Cities that changed hands | 8.6, of which overseas 4% |

- **Raids are where navies matter.** Most raids are land raids: armies at war standing on the land band of a route. Privateers add 43 raided turns a game without any war. Every raid closes the route for that turn (no goods, gold, science or diffusion), so a raid hurts the stronger trader most.
- **Blockades are short.** A blockade needs a civ at war to control every sea region a port touches. With small navies that happens 17 city-turns a game, mostly during overseas wars.
- **Air power arrives late.** Wings need Flight, so they appear in only 48% of games, and in those games about 10 wings fly at once. Strikes average 35 a game. Interceptions are rare (3.4), because the AI keeps half its wings as fighters and strikes only when the expected loss is low. Wings are almost never lost: strikes into a defended sky are avoided, not fought.
- **Overseas wars are possible but uncommon.** The AI only starts an overseas war with 80% of the target's fleet power and scores those targets lower, so 4% of conquests cross the sea.

## Compared with milestone 6

| Measure | Milestone 6 | Milestone 7 |
| --- | --- | --- |
| Leader's lead grew (turn 100 to end) | 82.0% | 69.1% |
| Turn-100 leader still leading | 42.6% | 36.4% |
| Refusing trade paid off (score share) | 51.6% | 55.2% |
| Strong-side / weak-side trade gain | 0.82 | 0.76 |
| Wars per game | 5.35 | 5.54 |
| Mean war length (turns) | 25.6 | 21.6 |
| Cities conquered per game | 8.1 | 7.6 |
| Eliminations per game | 0.71 | 0.77 |
| Runaway conqueror games | 14% | 12% |
| Decided before the turn limit | 76% | 78% |
| Economic / score / science / culture / religious / domination wins | 31 / 24 / 20 / 19 / 5 / 1% | 34 / 22 / 19 / 20 / 4 / 2% |

- **Catch-up got a little stronger.** Raids cut the leader's trade science and gold, so the lead grows in fewer games and the turn-100 leader holds on less often. Diffusion still carries the laggards (60% of the weak side's gain from trade).
- **Refusing trade pays off slightly more often** (55% against 52%). A civ that refuses trade has no routes to be raided. This measure is still muddied by game length (see milestone 6), so it is not tuned.
- **Wars are shorter.** Blockades and strikes add weariness, so wars end about 4 turns sooner.

## Things to watch

- **AI navies are thin.** About 5 ships afloat worldwide at the peak, and only 4% of sea regions controlled on an average turn. The rules work (they are tested and the AI uses them), but an AI that builds 0.25 ships per coastal city in peace leaves the sea open. Raising `ai.naval.shipsPerCoastalCity` would make naval play visible against the AI, at a production cost elsewhere. It is left alone until multiplayer, where humans set the naval pace.
- **The economic victory is still the most common outcome (34%).** Milestone 6 named the next step if this held after milestone 7: raise the export floor. A sweep on 100 seeds (`packages/sim/sweeps/econ.json`) gave economic wins of 36% at the current floor (8 per turn), 28% at 10 and 26% at 12. At 12 more games ran to the turn limit. **The floor is now 10 per turn**, which evens out economic, science, culture and score (28 / 22 / 24 / 24%). The 500-game tables above were run before this change.
- **Performance is fine.** A 360-turn game takes a median 5.3 s, 11% more than milestone 6 (4.8 s), after caching route paths and city distances.
