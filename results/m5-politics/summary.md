# Economy simulation results: milestone 5: politics and religion

500 AI-vs-AI games (250 seed pairs: a baseline game and the same seed with one civ refusing all trade).

## 1. Does the leader's lead grow or shrink?

Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).

| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |
| --- | --- | --- | --- | --- | --- |
| 50 | 1.19 | 1.29 | 0.18 | 1.38 | 0.4 |
| 100 | 1.22 | 1.47 | 0.30 | 1.40 | 1.5 |
| 150 | 1.23 | 1.46 | 0.31 | 1.39 | 1.7 |
| 200 | 1.24 | 1.39 | 0.27 | 1.39 | 2.1 |
| 250 | 1.27 | 1.39 | 0.27 | 1.40 | 2.3 |

- Lead grew between turn 100 and the end in **64.0%** of games.
- The turn-100 leader was still leading at the end in **55.2%** of games.

## 2. How often does refusing trade pay off?

Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.

- Refusal paid off (score share) in **38.8%** of 250 pairs; it gave more techs in 7.2%.
- Its own absolute score went up in only 32.4% of pairs (mean change -18.7); every other civ's score changed by -6.1 on average, because each lost a trade partner.
- The refuser's cumulative science changed by -13.9% on average.
- Mean change in score share: -0.84 points; techs: -4.6; rank: -0.23 (positive = better).

| Civs in game | Pairs | Refusal paid off |
| --- | --- | --- |
| 4 | 50 | 44.0% |
| 5 | 50 | 34.0% |
| 6 | 50 | 44.0% |
| 7 | 50 | 28.0% |
| 8 | 50 | 44.0% |

## 3. Leader vs laggard: trade science and gold against diffusion

Per agreement per turn, the side with more base science is "strong". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).

| Side | Trade science | Net trade gold | Diffusion saved | Total |
| --- | --- | --- | --- | --- |
| Strong | 2657469 | 1676631 | 896344 | 5230445 |
| Weak | 2176905 | -145476 | 4451781 | 6483210 |

- Strong-side gain / weak-side gain: **0.81**. Diffusion is 68.7% of the weak side's gain.
- Science leader each turn: trade science = 19.1% of its own science, net trade gold 896309, diffusion 5.1%.
- Science laggard each turn: trade science = 22.0% of its own science, net trade gold -123997, diffusion 46.1%.

## 4. War (milestone 4)

- warsPerGame: 4.58
- gamesWithWar: 0.88
- meanWarTurns: 24.77
- aggressorTookCityShare: 0.40
- aggressorLostCityShare: 0.17
- citiesConqueredPerGame: 7.16
- unitsLostPerGame: 42.64
- eliminationsPerGame: 0.65
- topCityShareFinal: 0.27
- runawayShare: 0.10
- conquerorMeanRank: 2.65
- conquerorScoreShare: 0.21
- peacefulMeanRank: 3.86
- peacefulScoreShare: 0.16
- offensiveWarsShare: 0.80

## 5. Politics and religion (milestone 5)

- religionsFoundedPerGame: 3.57
- citiesFollowingAReligion: 0.97
- topReligionCityShare: 0.45
- loyaltyFlipsPerGame: 0.82
- citiesPreferringForeignGov: 0.02
- ideologicalWarsPerGame: 1.73
- betrayalsPerGame: 0.00
- alliancesActiveAvg: 1.48
- messengerSpreadsPerGame: 196.02
- preacherSpreadsPerGame: 99.23
- grievanceMoodAvg: -3.21
- solidarityMoodAvg: -0.13
- restlessMoodAvg: -0.75
- religionFounderMeanRank: 3.16
- nonFounderMeanRank: 4.41
- stanceConquerorShare: 0.08
- stanceConquerorMeanRank: 3.59
- stanceCrusaderShare: 0.40
- stanceCrusaderMeanRank: 3.76
- stanceHermitShare: 0.22
- stanceHermitMeanRank: 3.68
- stanceMissionaryShare: 0.30
- stanceMissionaryMeanRank: 3.56
- family_collectivist_share: 0.19
- family_theocratic_share: 0.25
- family_republican_share: 0.35
- family_autocratic_share: 0.21

## Pacing and health

- techsAt100: 15.06
- techsAt200: 29.25
- techsFinal: 36.69
- avgPopFinal: 83.73
- avgCitiesFinal: 9.89
- flipsPerGame: 7.99
- crossBorderMigrantsPerGame: 38.10
- goodsCityShare: 0.21
- avgGoodsPerCitizen: 0.21
- avgAmenityBalance: 0.79
- avgPartners: 3.17
- eliminationsPerGame: 0.65
- medianMsPerGame: 3016.50
