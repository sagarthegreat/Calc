# Economy simulation results: milestone 6: victories

500 AI-vs-AI games (250 seed pairs: a baseline game and the same seed with one civ refusing all trade).

## 1. Does the leader's lead grow or shrink?

Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).

| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |
| --- | --- | --- | --- | --- | --- |
| 50 | 1.20 | 1.34 | 0.20 | 1.38 | 0.5 |
| 100 | 1.20 | 1.46 | 0.29 | 1.38 | 1.5 |
| 150 | 1.22 | 1.46 | 0.31 | 1.38 | 1.7 |
| 200 | 1.23 | 1.44 | 0.30 | 1.40 | 2.3 |
| 250 | 1.26 | 1.42 | 0.29 | 1.42 | 2.6 |
| 300 | 1.29 | 1.48 | 0.31 | 1.44 | 2.6 |

- Lead grew between turn 100 and the end in **82.0%** of games.
- The turn-100 leader was still leading at the end in **42.6%** of games.

## 2. How often does refusing trade pay off?

Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.

- Refusal paid off (score share) in **51.6%** of 250 pairs; it gave more techs in 37.6%.
- Its own absolute score went up in only 62.0% of pairs (mean change 43.3); every other civ's score changed by 29.4 on average, because each lost a trade partner.
- The refuser's cumulative science changed by 110.7% on average.
- Mean change in score share: 0.15 points; techs: 0.8; rank: 0.03 (positive = better).

| Civs in game | Pairs | Refusal paid off |
| --- | --- | --- |
| 4 | 50 | 56.0% |
| 5 | 50 | 60.0% |
| 6 | 50 | 48.0% |
| 7 | 50 | 54.0% |
| 8 | 50 | 40.0% |

## 3. Leader vs laggard: trade science and gold against diffusion

Per agreement per turn, the side with more base science is "strong". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).

| Side | Trade science | Net trade gold | Diffusion saved | Total |
| --- | --- | --- | --- | --- |
| Strong | 3913889 | 3033057 | 1213904 | 8160850 |
| Weak | 3173986 | 567854 | 6154196 | 9896036 |

- Strong-side gain / weak-side gain: **0.82**. Diffusion is 62.2% of the weak side's gain.
- Science leader each turn: trade science = 18.4% of its own science, net trade gold 1289495, diffusion 4.0%.
- Science laggard each turn: trade science = 22.7% of its own science, net trade gold -51219, diffusion 46.0%.

## 4. War (milestone 4)

- warsPerGame: 5.35
- gamesWithWar: 0.88
- meanWarTurns: 25.57
- aggressorTookCityShare: 0.38
- aggressorLostCityShare: 0.14
- citiesConqueredPerGame: 8.08
- unitsLostPerGame: 55.24
- eliminationsPerGame: 0.71
- topCityShareFinal: 0.28
- runawayShare: 0.14
- conquerorMeanRank: 2.60
- conquerorScoreShare: 0.20
- peacefulMeanRank: 3.92
- peacefulScoreShare: 0.16
- offensiveWarsShare: 0.77

## 5. Politics and religion (milestone 5)

- religionsFoundedPerGame: 3.56
- citiesFollowingAReligion: 0.97
- topReligionCityShare: 0.48
- loyaltyFlipsPerGame: 0.87
- citiesPreferringForeignGov: 0.02
- ideologicalWarsPerGame: 2.09
- betrayalsPerGame: 0.00
- alliancesActiveAvg: 1.70
- messengerSpreadsPerGame: 242.26
- preacherSpreadsPerGame: 275.79
- grievanceMoodAvg: -2.98
- solidarityMoodAvg: -0.11
- restlessMoodAvg: -0.79
- religionFounderMeanRank: 3.26
- nonFounderMeanRank: 4.26
- stanceConquerorShare: 0.08
- stanceConquerorMeanRank: 3.70
- stanceCrusaderShare: 0.39
- stanceCrusaderMeanRank: 3.79
- stanceHermitShare: 0.23
- stanceHermitMeanRank: 3.57
- stanceMissionaryShare: 0.30
- stanceMissionaryMeanRank: 3.57
- family_collectivist_share: 0.19
- family_theocratic_share: 0.25
- family_republican_share: 0.36
- family_autocratic_share: 0.20

## 6. Victories (milestone 6)

- decidedBeforeLimitShare: 0.76
- meanTurnsPlayed: 286.76
- share_science: 0.20
- meanTurn_science: 343.92
- share_culture: 0.19
- meanTurn_culture: 299.98
- share_religious: 0.05
- meanTurn_religious: 175.92
- share_domination: 0.01
- meanTurn_domination: 209.00
- share_economic: 0.31
- meanTurn_economic: 202.09
- share_score: 0.24
- runnerUpProgress_science: 0.29
- runnerUpProgress_culture: 0.56
- runnerUpProgress_religious: 0.51
- runnerUpProgress_domination: 0.12
- runnerUpProgress_economic: 0.58
- winnerFocusMatchShare: 0.89
- winnerTopScoreShare: 0.62
- focus_science_share: 0.18
- focus_culture_share: 0.27
- focus_religious_share: 0.20
- focus_domination_share: 0.03
- focus_economic_share: 0.32
- refuserWinShare: 0.20
- sameCivBaselineWinShare: 0.17

## Pacing and health

- techsAt100: 15.39
- techsAt200: 23.05
- techsFinal: 38.44
- avgPopFinal: 81.84
- avgCitiesFinal: 10.02
- flipsPerGame: 8.95
- crossBorderMigrantsPerGame: 80.99
- goodsCityShare: 0.25
- avgGoodsPerCitizen: 0.25
- avgAmenityBalance: 0.80
- avgPartners: 3.13
- eliminationsPerGame: 0.71
- medianMsPerGame: 4777.50
