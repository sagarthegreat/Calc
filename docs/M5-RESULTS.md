# Milestone 5: politics and religion results

**Bottom line:** politics and religion work as designed. Most civs found a philosophy and pick a side, 3–4 religions take hold in a typical game, alliances form inside government families, and messengers and preachers carry influence across borders. Founding a religion pays: founders finish at mean rank 3.2, against 4.4 for civs that never found one. The cost is more war. Grievances, restlessness and ideological rivalry give the AI more reasons to fight, so wars per game rose from 3.2 to 4.6 and runaway conquerors from 7% to 10% of games. The domination victory in milestone 6 ends most of those runaway games, so the war pressure is left as is for now and is checked again then.

Data: 500 AI-vs-AI games (250 seed pairs × 2 arms), 4–8 civs, 250 turns, `data/balance.json` as committed. Full tables: `results/m5-politics/summary.md`. Reproduce with `pnpm sim -- --pairs 250 --out results/m5-politics`.

## Politics and religion

| Measure | Value |
| --- | --- |
| Religions founded per game | 3.6 |
| Cities following a religion at the end | 97% |
| Largest religion's share of all cities | 45% |
| Founder vs non-founder mean rank | 3.2 vs 4.4 |
| Active alliances (average) | 1.5 |
| Betrayals per game | 0.0 |
| Ideological wars per game | 1.7 (of 4.6) |
| Messenger / preacher spreads per game | 196 / 99 |
| Loyalty flips per game | 0.8 |
| Cities preferring a foreign government | 2% |
| Average mood from grievances / solidarity / restlessness | −3.2 / −0.1 / −0.8 |

- **No religion runs away yet.** The largest religion holds 45% of cities. That leaves room for a religious victory, but it does not come by default.
- **Every stance is viable.** Crusader 40% of civs (mean rank 3.8), missionary 30% (3.6), hermit 22% (3.7), conqueror 8% (3.6). No stance dominates the ranking.
- **The four government families all see play:** republican 35%, theocratic 25%, autocratic 21%, collectivist 19%.
- **The AI never betrays an ally.** It will not declare war on an ally, so betrayal only happens when a human chooses it. That matches the "no binding deals" design: alliances hold because breaking one costs 20 morale and a grievance, not because a rule forbids it.
- **Cities rarely want a foreign government (2%),** since home influence and happiness usually win. Messengers mainly shift the civic discount and the few contested border cities. Loyalty flips stay rare (0.8 per game), because loyalty is only at risk once a city falls to 1 population.

## War compared with milestone 4

| Measure | Milestone 4 | Milestone 5 |
| --- | --- | --- |
| Wars per game | 3.2 | 4.6 |
| Games with at least one war | 84% | 88% |
| Mean war length | 27 turns | 25 turns |
| Cities conquered per game | 5.6 | 7.2 |
| Civs eliminated per game | 0.54 | 0.65 |
| Games with a runaway conqueror (40%+ of cities) | 7% | 10% |
| Wars started by offensive civs | 79% | 80% |

The 40-game check during tuning showed 3.7 wars per game. The full run shows more, because grievances build slowly and matter most in long games. Offensive civs still start four wars in five, as the ideology design intends.

## Economy compared with milestone 4

| Measure | Milestone 4 | Milestone 5 |
| --- | --- | --- |
| Refusing trade pays off (score share) | 33% | 39% |
| Lead grew between turn 100 and the end | 64% | 64% |
| Techs at the end (of 46) | 35.6 | 36.7 |
| Cities making civilian goods | 20% | 21% |
| Diffusion share of the laggard's trade gain | 69% | 69% |

- **Refusing trade pays a little more often (39%, up from 33%).** Turning down a deal now costs a grievance, and an embargo costs more, so a civ that never trades also never builds those grievances. Its own score still falls in two pairs out of three.
- Diffusion still carries the laggards, and the leader-versus-laggard split is unchanged from milestone 4.
