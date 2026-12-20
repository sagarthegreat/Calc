# Economy simulation results: milestone 2 default balance

500 AI-vs-AI games (250 seed pairs: a baseline game and the same seed with one civ refusing all trade).

## 1. Does the leader's lead grow or shrink?

Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).

| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |
| --- | --- | --- | --- | --- | --- |
| 50 | 1.19 | 1.29 | 0.19 | 1.38 | 0.4 |
| 100 | 1.17 | 1.34 | 0.23 | 1.31 | 1.3 |
| 150 | 1.15 | 1.34 | 0.24 | 1.26 | 1.4 |
| 200 | 1.17 | 1.26 | 0.18 | 1.27 | 1.5 |
| 250 | 1.20 | 1.25 | 0.18 | 1.27 | 1.5 |

- Lead grew between turn 100 and the end in **62.4%** of games.
- The turn-100 leader was still leading at the end in **51.2%** of games.

## 2. How often does refusing trade pay off?

Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.

- Refusal paid off (score share) in **42.4%** of 250 pairs; it gave more techs in 0.0%.
- Its own absolute score went up in only 39.6% of pairs (mean change -4.5); every other civ's score changed by -0.9 on average, because each lost a trade partner.
- The refuser's cumulative science changed by -22.2% on average.
- Mean change in score share: -0.22 points; techs: -4.7; rank: -0.11 (positive = better).

| Civs in game | Pairs | Refusal paid off |
| --- | --- | --- |
| 4 | 50 | 38.0% |
| 5 | 50 | 54.0% |
| 6 | 50 | 40.0% |
| 7 | 50 | 48.0% |
| 8 | 50 | 32.0% |

## 3. Leader vs laggard: trade science and gold against diffusion

Per agreement per turn, the side with more base science is "strong". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).

| Side | Trade science | Net trade gold | Diffusion saved | Total |
| --- | --- | --- | --- | --- |
| Strong | 3489882 | 2073459 | 1282973 | 6846315 |
| Weak | 3045096 | 332184 | 5738512 | 9115792 |

- Strong-side gain / weak-side gain: **0.75**. Diffusion is 63.0% of the weak side's gain.
- Science leader each turn: trade science = 22.6% of its own science, net trade gold 877118, diffusion 7.4%.
- Science laggard each turn: trade science = 26.1% of its own science, net trade gold 1654, diffusion 50.9%.

## Pacing and health

- techsAt100: 15.83
- techsAt200: 31.67
- techsFinal: 37.80
- avgPopFinal: 87.42
- avgCitiesFinal: 8.76
- flipsPerGame: 0.09
- crossBorderMigrantsPerGame: 46.96
- goodsCityShare: 0.30
- avgGoodsPerCitizen: 0.32
- avgAmenityBalance: 1.12
- avgPartners: 3.72
- eliminationsPerGame: 0.00
- medianMsPerGame: 1270.50
