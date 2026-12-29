# Economy simulation results: default balance

40 AI-vs-AI games (20 seed pairs: a baseline game and the same seed with one civ refusing all trade).

## 1. Does the leader's lead grow or shrink?

Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).

| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |
| --- | --- | --- | --- | --- | --- |
| 50 | 1.19 | 1.32 | 0.18 | 1.38 | 0.4 |
| 100 | 1.21 | 1.40 | 0.28 | 1.40 | 1.2 |
| 150 | 1.21 | 1.40 | 0.29 | 1.34 | 1.5 |
| 200 | 1.23 | 1.36 | 0.27 | 1.37 | 1.6 |
| 250 | 1.28 | 1.40 | 0.27 | 1.40 | 2.2 |
| 300 | 1.25 | 1.46 | 0.31 | 1.40 | 2.5 |

- Lead grew between turn 100 and the end in **0.0%** of games.
- The turn-100 leader was still leading at the end in **0.0%** of games.

## 2. How often does refusing trade pay off?

Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.

- Refusal paid off (score share) in **45.0%** of 20 pairs; it gave more techs in 40.0%.
- Its own absolute score went up in only 55.0% of pairs (mean change 10.3); every other civ's score changed by 40.1 on average, because each lost a trade partner.
- The refuser's cumulative science changed by 19.1% on average.
- Mean change in score share: -1.53 points; techs: -1.5; rank: -0.30 (positive = better).

| Civs in game | Pairs | Refusal paid off |
| --- | --- | --- |
| 4 | 4 | 50.0% |
| 5 | 4 | 50.0% |
| 6 | 4 | 50.0% |
| 7 | 4 | 25.0% |
| 8 | 4 | 50.0% |

## 3. Leader vs laggard: trade science and gold against diffusion

Per agreement per turn, the side with more base science is "strong". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).

| Side | Trade science | Net trade gold | Diffusion saved | Total |
| --- | --- | --- | --- | --- |
| Strong | 321211 | 332501 | 113455 | 767167 |
| Weak | 270535 | 48104 | 532496 | 851135 |

- Strong-side gain / weak-side gain: **0.90**. Diffusion is 62.6% of the weak side's gain.
- Science leader each turn: trade science = 16.9% of its own science, net trade gold 123218, diffusion 5.1%.
- Science laggard each turn: trade science = 19.8% of its own science, net trade gold -23502, diffusion 45.5%.

## 4. War (milestone 4)

- warsPerGame: 4.80
- gamesWithWar: 0.95
- meanWarTurns: 22.54
- aggressorTookCityShare: 0.30
- aggressorLostCityShare: 0.06
- citiesConqueredPerGame: 6.25
- unitsLostPerGame: 45.60
- eliminationsPerGame: 0.80
- topCityShareFinal: 0.29
- runawayShare: 0.20
- conquerorMeanRank: 2.65
- conquerorScoreShare: 0.22
- peacefulMeanRank: 4.09
- peacefulScoreShare: 0.15
- offensiveWarsShare: 0.72

## 5. Politics and religion (milestone 5)

- religionsFoundedPerGame: 3.60
- citiesFollowingAReligion: 0.99
- topReligionCityShare: 0.50
- loyaltyFlipsPerGame: 1.30
- citiesPreferringForeignGov: 0.02
- betrayalsPerGame: 0.00
- alliancesActiveAvg: 3.57
- messengerSpreadsPerGame: 203.90
- preacherSpreadsPerGame: 403.30
- grievanceMoodAvg: -3.40
- religionFounderMeanRank: 3.44
- nonFounderMeanRank: 4.00
- stanceConquerorShare: 0.05
- stanceConquerorMeanRank: 2.17
- stanceCrusaderShare: 0.41
- stanceCrusaderMeanRank: 3.63
- stanceHermitShare: 0.17
- stanceHermitMeanRank: 3.71
- stanceMissionaryShare: 0.37
- stanceMissionaryMeanRank: 3.89
- family_republican_share: 0.60
- family_autocratic_share: 0.18
- family_collectivist_share: 0.14
- family_theocratic_share: 0.08

## 6. Victories (milestone 6)

- decidedBeforeLimitShare: 1.00
- meanTurnsPlayed: 304.85
- share_science: 0.35
- meanTurn_science: 346.86
- share_culture: 0.35
- meanTurn_culture: 298.00
- share_religious: 0.15
- meanTurn_religious: 242.00
- share_domination: 0.00
- meanTurn_domination: 0.00
- share_economic: 0.15
- meanTurn_economic: 285.67
- share_score: 0.00
- runnerUpProgress_science: 0.32
- runnerUpProgress_culture: 0.62
- runnerUpProgress_religious: 0.55
- runnerUpProgress_domination: 0.12
- runnerUpProgress_economic: 0.79
- winnerFocusMatchShare: 0.95
- winnerTopScoreShare: 0.65
- focus_science_share: 0.20
- focus_culture_share: 0.18
- focus_religious_share: 0.20
- focus_domination_share: 0.02
- focus_economic_share: 0.39
- refuserWinShare: 0.10
- sameCivBaselineWinShare: 0.35

## 7. Navies and air power (milestone 7)

- seaRouteShare: 0.07
- raidedRouteShare: 0.05
- raidTurnsPerGame: 133.90
- privateerRaidTurnsPerGame: 6.65
- blockadeTurnsPerGame: 15.05
- peakShipsPerGame: 4.65
- peakWingsPerGame: 11.10
- gamesWithAirWings: 0.60
- strikesPerGame: 30.95
- interceptsPerGame: 3.15
- wingsLostPerGame: 0.00
- controlledRegionShare: 0.04
- citiesChangedHandsPerGame: 7.55
- overseasShareOfCityChanges: 0.05

## Pacing and health

- techsAt100: 15.66
- techsAt200: 29.53
- techsFinal: 41.79
- avgPopFinal: 92.28
- avgCitiesFinal: 10.14
- flipsPerGame: 7.55
- crossBorderMigrantsPerGame: 113.10
- goodsCityShare: 0.26
- avgGoodsPerCitizen: 0.29
- avgAmenityBalance: 0.73
- avgPartners: 3.09
- eliminationsPerGame: 0.80
- medianMsPerGame: 7030.00
