# Economy simulation results: milestone 7: naval and air

500 AI-vs-AI games (250 seed pairs: a baseline game and the same seed with one civ refusing all trade).

## 1. Does the leader's lead grow or shrink?

Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).

| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |
| --- | --- | --- | --- | --- | --- |
| 50 | 1.20 | 1.34 | 0.20 | 1.38 | 0.5 |
| 100 | 1.20 | 1.46 | 0.29 | 1.37 | 1.5 |
| 150 | 1.21 | 1.45 | 0.30 | 1.37 | 1.8 |
| 200 | 1.23 | 1.44 | 0.30 | 1.38 | 2.4 |
| 250 | 1.26 | 1.42 | 0.29 | 1.40 | 2.6 |
| 300 | 1.27 | 1.48 | 0.31 | 1.41 | 2.6 |

- Lead grew between turn 100 and the end in **69.1%** of games.
- The turn-100 leader was still leading at the end in **36.4%** of games.

## 2. How often does refusing trade pay off?

Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.

- Refusal paid off (score share) in **55.2%** of 250 pairs; it gave more techs in 39.6%.
- Its own absolute score went up in only 64.0% of pairs (mean change 39.1); every other civ's score changed by 31.9 on average, because each lost a trade partner.
- The refuser's cumulative science changed by 129.8% on average.
- Mean change in score share: 0.26 points; techs: 1.0; rank: 0.03 (positive = better).

| Civs in game | Pairs | Refusal paid off |
| --- | --- | --- |
| 4 | 50 | 60.0% |
| 5 | 50 | 48.0% |
| 6 | 50 | 58.0% |
| 7 | 50 | 56.0% |
| 8 | 50 | 54.0% |

## 3. Leader vs laggard: trade science and gold against diffusion

Per agreement per turn, the side with more base science is "strong". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).

| Side | Trade science | Net trade gold | Diffusion saved | Total |
| --- | --- | --- | --- | --- |
| Strong | 3612466 | 2454097 | 1173302 | 7239865 |
| Weak | 2962219 | 832346 | 5742943 | 9537509 |

- Strong-side gain / weak-side gain: **0.76**. Diffusion is 60.2% of the weak side's gain.
- Science leader each turn: trade science = 17.7% of its own science, net trade gold 991127, diffusion 4.0%.
- Science laggard each turn: trade science = 20.7% of its own science, net trade gold 31863, diffusion 42.2%.

## 4. War (milestone 4)

- warsPerGame: 5.54
- gamesWithWar: 0.87
- meanWarTurns: 21.56
- aggressorTookCityShare: 0.35
- aggressorLostCityShare: 0.11
- citiesConqueredPerGame: 7.63
- unitsLostPerGame: 51.09
- eliminationsPerGame: 0.77
- topCityShareFinal: 0.28
- runawayShare: 0.12
- conquerorMeanRank: 2.46
- conquerorScoreShare: 0.21
- peacefulMeanRank: 3.97
- peacefulScoreShare: 0.16
- offensiveWarsShare: 0.78

## 5. Politics and religion (milestone 5)

- religionsFoundedPerGame: 3.57
- citiesFollowingAReligion: 0.97
- topReligionCityShare: 0.47
- loyaltyFlipsPerGame: 0.94
- citiesPreferringForeignGov: 0.02
- ideologicalWarsPerGame: 2.33
- betrayalsPerGame: 0.00
- alliancesActiveAvg: 1.69
- messengerSpreadsPerGame: 247.83
- preacherSpreadsPerGame: 299.44
- grievanceMoodAvg: -3.27
- solidarityMoodAvg: -0.11
- restlessMoodAvg: -0.78
- religionFounderMeanRank: 3.31
- nonFounderMeanRank: 4.19
- stanceConquerorShare: 0.08
- stanceConquerorMeanRank: 3.46
- stanceCrusaderShare: 0.39
- stanceCrusaderMeanRank: 3.72
- stanceHermitShare: 0.23
- stanceHermitMeanRank: 3.63
- stanceMissionaryShare: 0.30
- stanceMissionaryMeanRank: 3.69
- family_collectivist_share: 0.19
- family_theocratic_share: 0.25
- family_republican_share: 0.35
- family_autocratic_share: 0.20

## 6. Victories (milestone 6)

- decidedBeforeLimitShare: 0.78
- meanTurnsPlayed: 281.55
- share_science: 0.19
- meanTurn_science: 343.08
- share_culture: 0.20
- meanTurn_culture: 301.96
- share_religious: 0.04
- meanTurn_religious: 148.33
- share_domination: 0.02
- meanTurn_domination: 238.25
- share_economic: 0.34
- meanTurn_economic: 200.42
- share_score: 0.22
- runnerUpProgress_science: 0.29
- runnerUpProgress_culture: 0.53
- runnerUpProgress_religious: 0.53
- runnerUpProgress_domination: 0.12
- runnerUpProgress_economic: 0.54
- winnerFocusMatchShare: 0.91
- winnerTopScoreShare: 0.54
- focus_science_share: 0.19
- focus_culture_share: 0.25
- focus_religious_share: 0.22
- focus_domination_share: 0.03
- focus_economic_share: 0.32
- refuserWinShare: 0.18
- sameCivBaselineWinShare: 0.17

## 7. Navies and air power (milestone 7)

- seaRouteShare: 0.09
- raidedRouteShare: 0.06
- raidTurnsPerGame: 189.28
- privateerRaidTurnsPerGame: 43.42
- blockadeTurnsPerGame: 17.00
- peakShipsPerGame: 5.38
- peakWingsPerGame: 10.30
- gamesWithAirWings: 0.48
- strikesPerGame: 35.48
- interceptsPerGame: 3.36
- wingsLostPerGame: 0.06
- controlledRegionShare: 0.04
- citiesChangedHandsPerGame: 8.57
- overseasShareOfCityChanges: 0.04

## Pacing and health

- techsAt100: 15.33
- techsAt200: 22.82
- techsFinal: 37.97
- avgPopFinal: 81.70
- avgCitiesFinal: 10.08
- flipsPerGame: 8.57
- crossBorderMigrantsPerGame: 76.07
- goodsCityShare: 0.24
- avgGoodsPerCitizen: 0.23
- avgAmenityBalance: 0.76
- avgPartners: 3.14
- eliminationsPerGame: 0.77
- medianMsPerGame: 5321.00
