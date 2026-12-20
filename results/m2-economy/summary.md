# Economy simulation results: milestone 2 default balance

500 AI-vs-AI games (250 seed pairs: a baseline game and the same seed with one civ refusing all trade).

## 1. Does the leader's lead grow or shrink?

Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).

| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |
| --- | --- | --- | --- | --- | --- |
| 50 | 1.19 | 1.30 | 0.19 | 1.38 | 0.4 |
| 100 | 1.17 | 1.35 | 0.23 | 1.31 | 1.3 |
| 150 | 1.15 | 1.35 | 0.23 | 1.26 | 1.4 |
| 200 | 1.16 | 1.25 | 0.17 | 1.26 | 1.5 |
| 250 | 1.20 | 1.26 | 0.17 | 1.27 | 1.5 |

- Lead grew between turn 100 and the end in **60.8%** of games.
- The turn-100 leader was still leading at the end in **56.4%** of games.

## 2. How often does refusing trade pay off?

Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.

- Refusal paid off (score share) in **43.2%** of 250 pairs; it gave more techs in 0.0%.
- Its own absolute score went up in only 41.2% of pairs (mean change -3.9); every other civ's score changed by -0.3 on average, because each lost a trade partner.
- The refuser's cumulative science changed by -22.5% on average.
- Mean change in score share: -0.22 points; techs: -4.9; rank: -0.10 (positive = better).

| Civs in game | Pairs | Refusal paid off |
| --- | --- | --- |
| 4 | 50 | 50.0% |
| 5 | 50 | 40.0% |
| 6 | 50 | 40.0% |
| 7 | 50 | 40.0% |
| 8 | 50 | 46.0% |

## 3. Leader vs laggard: trade science and gold against diffusion

Per agreement per turn, the side with more base science is "strong". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).

| Side | Trade science | Net trade gold | Diffusion saved | Total |
| --- | --- | --- | --- | --- |
| Strong | 3489466 | 2112323 | 1310538 | 6912327 |
| Weak | 3057271 | 294809 | 5782270 | 9134350 |

- Strong-side gain / weak-side gain: **0.76**. Diffusion is 63.3% of the weak side's gain.
- Science leader each turn: trade science = 22.5% of its own science, net trade gold 925189, diffusion 7.2%.
- Science laggard each turn: trade science = 25.8% of its own science, net trade gold -24037, diffusion 50.3%.

## Pacing and health

- techsAt100: 15.98
- techsAt200: 31.76
- techsFinal: 37.87
- avgPopFinal: 87.40
- avgCitiesFinal: 8.79
- flipsPerGame: 0.08
- crossBorderMigrantsPerGame: 49.25
- goodsCityShare: 0.30
- avgGoodsPerCitizen: 0.31
- avgAmenityBalance: 1.07
- avgPartners: 3.73
- eliminationsPerGame: 0.00
- medianMsPerGame: 1333.00
