# Economy simulation results: milestone 4 combat

500 AI-vs-AI games (250 seed pairs: a baseline game and the same seed with one civ refusing all trade).

## 1. Does the leader's lead grow or shrink?

Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).

| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |
| --- | --- | --- | --- | --- | --- |
| 50 | 1.19 | 1.31 | 0.19 | 1.39 | 0.4 |
| 100 | 1.20 | 1.37 | 0.26 | 1.36 | 1.3 |
| 150 | 1.20 | 1.39 | 0.27 | 1.33 | 1.3 |
| 200 | 1.20 | 1.34 | 0.24 | 1.34 | 1.7 |
| 250 | 1.23 | 1.34 | 0.23 | 1.35 | 1.9 |

- Lead grew between turn 100 and the end in **59.6%** of games.
- The turn-100 leader was still leading at the end in **52.8%** of games.

## 2. How often does refusing trade pay off?

Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.

- Refusal paid off (score share) in **32.8%** of 250 pairs; it gave more techs in 5.6%.
- Its own absolute score went up in only 25.2% of pairs (mean change -18.1); every other civ's score changed by 0.3 on average, because each lost a trade partner.
- The refuser's cumulative science changed by -10.7% on average.
- Mean change in score share: -1.38 points; techs: -4.3; rank: -0.40 (positive = better).

| Civs in game | Pairs | Refusal paid off |
| --- | --- | --- |
| 4 | 50 | 36.0% |
| 5 | 50 | 30.0% |
| 6 | 50 | 34.0% |
| 7 | 50 | 38.0% |
| 8 | 50 | 26.0% |

## 3. Leader vs laggard: trade science and gold against diffusion

Per agreement per turn, the side with more base science is "strong". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).

| Side | Trade science | Net trade gold | Diffusion saved | Total |
| --- | --- | --- | --- | --- |
| Strong | 2477019 | 1050158 | 862383 | 4389560 |
| Weak | 2102142 | -38224 | 4031360 | 6095279 |

- Strong-side gain / weak-side gain: **0.72**. Diffusion is 66.1% of the weak side's gain.
- Science leader each turn: trade science = 19.8% of its own science, net trade gold 503560, diffusion 5.8%.
- Science laggard each turn: trade science = 22.9% of its own science, net trade gold -77031, diffusion 46.0%.

## 4. War (milestone 4)

- warsPerGame: 3.20
- gamesWithWar: 0.84
- meanWarTurns: 27.00
- aggressorTookCityShare: 0.43
- aggressorLostCityShare: 0.17
- citiesConqueredPerGame: 5.60
- unitsLostPerGame: 31.31
- eliminationsPerGame: 0.54
- topCityShareFinal: 0.26
- runawayShare: 0.07
- conquerorMeanRank: 2.46
- conquerorScoreShare: 0.21
- peacefulMeanRank: 3.90
- peacefulScoreShare: 0.16
- offensiveWarsShare: 0.79

## Pacing and health

- techsAt100: 15.26
- techsAt200: 28.63
- techsFinal: 35.61
- avgPopFinal: 80.56
- avgCitiesFinal: 9.63
- flipsPerGame: 5.91
- crossBorderMigrantsPerGame: 33.00
- goodsCityShare: 0.20
- avgGoodsPerCitizen: 0.17
- avgAmenityBalance: 0.89
- avgPartners: 3.27
- eliminationsPerGame: 0.54
- medianMsPerGame: 1975.50
