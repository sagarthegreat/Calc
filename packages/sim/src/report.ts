import type { GameResult } from "./runGame";

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const f = (x: number, d = 2) => x.toFixed(d);

export interface Summary {
  games: number;
  lead: { turn: number; scoreRatio: number; techGap: number; techRatio: number; sciRatio: number; popRatio: number; sciCv: number }[];
  leadGrewShare: number;
  leaderPersistence: number;
  refusal: { pairs: number; paysOffShare: number; paysOffTechShare: number; paysOffAbsShare: number; meanAbsScoreDelta: number; othersScoreDelta: number; meanShareDelta: number; meanTechDelta: number; meanRankDelta: number; meanSciDelta: number; byCivs: Record<number, { n: number; paysOff: number }> };
  split: Record<string, number>;
  war: Record<string, number>;
  politics: Record<string, number>;
  victory: Record<string, number>;
  naval: Record<string, number>;
  pacing: Record<string, number>;
}

function leadAt(r: GameResult, turn: number) {
  const cp = r.checkpoints.find((c) => c.turn === turn);
  if (!cp) return null;
  const idx = cp.alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
  const scores = idx.map((i) => cp.score[i]);
  const techs = idx.map((i) => cp.techs[i]);
  const top = Math.max(...scores);
  const sci = idx.map((i) => cp.science[i]);
  const pop = idx.map((i) => cp.pop[i]);
  const ms = mean(sci);
  const sd = Math.sqrt(mean(sci.map((x) => (x - ms) ** 2)));
  return {
    sciRatio: Math.max(...sci) / Math.max(0.1, ms),
    popRatio: Math.max(...pop) / Math.max(1, mean(pop)),
    sciCv: ms > 0 ? sd / ms : 0,
    scoreRatio: top / Math.max(1, mean(scores)),
    techGap: Math.max(...techs) - mean(techs),
    techRatio: Math.max(...techs) / Math.max(1, mean(techs)),
    leader: idx[scores.indexOf(top)],
  };
}

export function summarize(results: GameResult[]): Summary {
  const base = results.filter((r) => r.spec.arm === "baseline");
  const turns = base[0]?.spec.turns ?? 250;
  const marks = [50, 100, 150, 200, 250, 300].filter((t) => t <= turns);
  const lead = marks.map((t) => {
    const xs = base.map((r) => leadAt(r, t)).filter((x): x is NonNullable<typeof x> => !!x);
    return {
      turn: t,
      scoreRatio: mean(xs.map((x) => x.scoreRatio)),
      techGap: mean(xs.map((x) => x.techGap)),
      techRatio: mean(xs.map((x) => x.techRatio)),
      sciRatio: mean(xs.map((x) => x.sciRatio)),
      popRatio: mean(xs.map((x) => x.popRatio)),
      sciCv: mean(xs.map((x) => x.sciCv)),
    };
  });
  const mid = Math.min(100, turns);
  let grew = 0;
  let persist = 0;
  let counted = 0;
  for (const r of base) {
    const a = leadAt(r, mid);
    const z = leadAt(r, turns);
    if (!a || !z) continue;
    counted++;
    if (z.scoreRatio > a.scoreRatio) grew++;
    if (z.leader === a.leader) persist++;
  }

  // Refusal pairs.
  const byPair = new Map<number, { b?: GameResult; r?: GameResult }>();
  for (const r of results) {
    const e = byPair.get(r.spec.pair) ?? {};
    if (r.spec.arm === "baseline") e.b = r;
    else e.r = r;
    byPair.set(r.spec.pair, e);
  }
  const deltas: { share: number; techs: number; rank: number; civs: number; sci: number; abs: number; others: number }[] = [];
  for (const { b, r } of byPair.values()) {
    if (!b || !r) continue;
    const k = r.spec.refuser;
    deltas.push({
      share: r.players[k].scoreShare - b.players[k].scoreShare,
      techs: r.players[k].techs - b.players[k].techs,
      rank: b.players[k].rank - r.players[k].rank,
      civs: r.spec.numCivs,
      sci: b.players[k].cumScience > 0 ? r.players[k].cumScience / b.players[k].cumScience - 1 : 0,
      abs: r.players[k].score - b.players[k].score,
      others: mean(r.players.filter((p) => p.id !== k).map((p) => p.score - b.players[p.id].score)),
    });
  }
  const byCivs: Record<number, { n: number; paysOff: number }> = {};
  for (const d of deltas) {
    byCivs[d.civs] ??= { n: 0, paysOff: 0 };
    byCivs[d.civs].n++;
    if (d.share > 0) byCivs[d.civs].paysOff++;
  }

  const sp = { strongSci: 0, strongGold: 0, strongDiff: 0, weakSci: 0, weakGold: 0, weakDiff: 0, leaderSci: 0, leaderGold: 0, leaderDiff: 0, laggardSci: 0, laggardGold: 0, laggardDiff: 0, leaderBaseSci: 0, laggardBaseSci: 0 };
  for (const r of base) for (const k of Object.keys(sp) as (keyof typeof sp)[]) sp[k] += r.split[k];
  const strongTotal = sp.strongSci + sp.strongGold + sp.strongDiff;
  const weakTotal = sp.weakSci + sp.weakGold + sp.weakDiff;

  const finalTechs = base.map((r) => mean(r.players.filter((p) => p.alive).map((p) => p.techs)));
  const at = (t: number) => mean(base.map((r) => mean(r.checkpoints.find((c) => c.turn === t)?.techs ?? [0])));
  return {
    games: results.length,
    lead,
    leadGrewShare: counted ? grew / counted : 0,
    leaderPersistence: counted ? persist / counted : 0,
    refusal: {
      pairs: deltas.length,
      paysOffShare: deltas.length ? deltas.filter((d) => d.share > 0).length / deltas.length : 0,
      paysOffTechShare: deltas.length ? deltas.filter((d) => d.techs > 0).length / deltas.length : 0,
      paysOffAbsShare: deltas.length ? deltas.filter((d) => d.abs > 0).length / deltas.length : 0,
      meanAbsScoreDelta: mean(deltas.map((d) => d.abs)),
      othersScoreDelta: mean(deltas.map((d) => d.others)),
      meanSciDelta: mean(deltas.map((d) => d.sci)),
      meanShareDelta: mean(deltas.map((d) => d.share)),
      meanTechDelta: mean(deltas.map((d) => d.techs)),
      meanRankDelta: mean(deltas.map((d) => d.rank)),
      byCivs,
    },
    split: {
      ...sp,
      strongTotal,
      weakTotal,
      strongToWeak: weakTotal ? strongTotal / weakTotal : 0,
      weakDiffShare: weakTotal ? sp.weakDiff / weakTotal : 0,
    },
    war: warSummary(base),
    politics: politicsSummary(base),
    victory: victorySummary(results),
    naval: navalSummary(base),
    pacing: {
      techsAt100: at(100),
      techsAt200: at(Math.min(200, turns)),
      techsFinal: mean(finalTechs),
      avgPopFinal: mean(base.map((r) => mean(r.players.filter((p) => p.alive).map((p) => p.pop)))),
      avgCitiesFinal: mean(base.map((r) => mean(r.players.filter((p) => p.alive).map((p) => p.cities)))),
      flipsPerGame: mean(base.map((r) => r.flips)),
      crossBorderMigrantsPerGame: mean(base.map((r) => r.crossBorderMigrants)),
      goodsCityShare: mean(base.map((r) => r.goodsCityShare)),
      avgGoodsPerCitizen: mean(base.map((r) => r.avgGoodsPerCitizen)),
      avgAmenityBalance: mean(base.map((r) => r.avgAmenity)),
      avgPartners: mean(base.map((r) => mean(r.players.map((p) => p.partnersAvg)))),
      eliminationsPerGame: mean(base.map((r) => r.players.filter((p) => !p.alive).length)),
      medianMsPerGame: median(results.map((r) => r.ms)),
    },
  };
}

const KINDS = ["science", "culture", "religious", "domination", "economic", "score"];

/** Milestone 6: how games end. Baseline arm for shares; both arms for the refuser comparison. */
function victorySummary(results: GameResult[]) {
  const base = results.filter((r) => r.spec.arm === "baseline");
  const ended = base.filter((r) => r.victory);
  const out: Record<string, number> = {
    decidedBeforeLimitShare: ended.filter((r) => r.victory!.kind !== "score").length / Math.max(1, base.length),
    meanTurnsPlayed: mean(base.map((r) => r.turnsPlayed)),
  };
  for (const k of KINDS) {
    const ks = ended.filter((r) => r.victory!.kind === k);
    out[`share_${k}`] = ks.length / Math.max(1, base.length);
    if (k !== "score") out[`meanTurn_${k}`] = ks.length ? mean(ks.map((r) => r.victory!.turn)) : 0;
  }
  // How close did the best non-winner get, by kind (end of game)?
  for (const k of KINDS.filter((x) => x !== "score")) {
    out[`runnerUpProgress_${k}`] = mean(base.map((r) => Math.max(0, ...r.players.filter((p) => p.id !== r.victory?.player && p.alive).map((p) => p.progress[k] ?? 0))));
  }
  // Did winners win the way they were aiming?
  const decided = ended.filter((r) => r.victory!.kind !== "score");
  out.winnerFocusMatchShare = decided.length ? decided.filter((r) => r.players[r.victory!.player].focus === r.victory!.kind).length / decided.length : 0;
  out.winnerTopScoreShare = decided.length ? decided.filter((r) => r.players[r.victory!.player].rank === 1).length / decided.length : 0;
  const players = base.flatMap((r) => r.players.filter((p) => p.alive));
  for (const k of KINDS.filter((x) => x !== "score")) out[`focus_${k}_share`] = players.filter((p) => p.focus === k).length / Math.max(1, players.length);
  // Refusing trade: does the refuser win more or less often than the same civ in the baseline game?
  const pairs = new Map<number, { b?: GameResult; r?: GameResult }>();
  for (const r of results) pairs.set(r.spec.pair, { ...pairs.get(r.spec.pair), [r.spec.arm === "baseline" ? "b" : "r"]: r });
  let refWins = 0;
  let baseWins = 0;
  let n = 0;
  for (const { b, r } of pairs.values()) {
    if (!b || !r) continue;
    n++;
    if (r.victory?.player === r.spec.refuser) refWins++;
    if (b.victory?.player === r.spec.refuser) baseWins++;
  }
  out.refuserWinShare = n ? refWins / n : 0;
  out.sameCivBaselineWinShare = n ? baseWins / n : 0;
  return out;
}

/** Milestone 7: navies and air power (baseline arm). */
function navalSummary(base: GameResult[]) {
  const N = base.map((r) => r.naval).filter(Boolean);
  const conquests = N.reduce((s, x) => s + x.conquests, 0);
  return {
    seaRouteShare: mean(N.map((x) => x.seaRouteShare)),
    raidedRouteShare: mean(N.map((x) => x.raidedRouteShare)),
    raidTurnsPerGame: mean(N.map((x) => x.raidTurns)),
    privateerRaidTurnsPerGame: mean(N.map((x) => x.privateerRaidTurns)),
    blockadeTurnsPerGame: mean(N.map((x) => x.blockadeTurns)),
    peakShipsPerGame: mean(N.map((x) => x.peakShips)),
    peakWingsPerGame: mean(N.map((x) => x.peakWings)),
    gamesWithAirWings: N.filter((x) => x.peakWings > 0).length / Math.max(1, N.length),
    strikesPerGame: mean(N.map((x) => x.strikes)),
    interceptsPerGame: mean(N.map((x) => x.intercepts)),
    wingsLostPerGame: mean(N.map((x) => x.wingsLost)),
    controlledRegionShare: mean(N.map((x) => x.controlledShare)),
    citiesChangedHandsPerGame: mean(N.map((x) => x.conquests)),
    overseasShareOfCityChanges: conquests ? N.reduce((s, x) => s + x.overseasConquests, 0) / conquests : 0,
  };
}

function politicsSummary(base: GameResult[]) {
  const P = base.map((r) => r.politics).filter(Boolean);
  const players = base.flatMap((r) => r.players);
  const byStance = (st: string) => players.filter((p) => p.stance === st);
  const fam: Record<string, number> = {};
  for (const x of P) for (const [k, v] of Object.entries(x.families)) fam[k] = (fam[k] ?? 0) + v;
  const famTotal = Object.values(fam).reduce((a, b) => a + b, 0) || 1;
  const out: Record<string, number> = {
    religionsFoundedPerGame: mean(P.map((x) => x.religionsFounded)),
    citiesFollowingAReligion: mean(P.map((x) => x.followerShare)),
    topReligionCityShare: mean(P.map((x) => x.topReligionShare)),
    loyaltyFlipsPerGame: mean(P.map((x) => x.loyaltyFlips)),
    citiesPreferringForeignGov: mean(P.map((x) => x.mismatchShare)),
    ideologicalWarsPerGame: mean(P.map((x) => x.ideologicalWars)),
    betrayalsPerGame: mean(P.map((x) => x.betrayals)),
    alliancesActiveAvg: mean(P.map((x) => x.avgAlliances)),
    messengerSpreadsPerGame: mean(P.map((x) => x.messengerSpreads)),
    preacherSpreadsPerGame: mean(P.map((x) => x.preacherSpreads)),
    grievanceMoodAvg: mean(P.map((x) => x.avgGrievanceMood)),
    solidarityMoodAvg: mean(P.map((x) => x.avgSolidarityMood)),
    restlessMoodAvg: mean(P.map((x) => x.avgRestlessMood)),
    religionFounderMeanRank: mean(players.filter((p) => p.foundedReligion).map((p) => p.rank)),
    nonFounderMeanRank: mean(players.filter((p) => !p.foundedReligion).map((p) => p.rank)),
  };
  for (const st of ["Conqueror", "Crusader", "Hermit", "Missionary"]) {
    const g = byStance(st);
    out[`stance${st}Share`] = g.length / Math.max(1, players.length);
    out[`stance${st}MeanRank`] = mean(g.map((p) => p.rank));
  }
  for (const [k, v] of Object.entries(fam)) out[`family_${k}_share`] = v / famTotal;
  return out;
}

function warSummary(base: GameResult[]) {
  const wars = base.flatMap((r) => r.wars);
  const finished = wars.filter((w) => w.end > w.start);
  const conquerors = base.flatMap((r) => r.players.filter((p) => p.citiesCaptured >= 2));
  const peaceful = base.flatMap((r) => r.players.filter((p) => p.warsDeclared === 0));
  const topCityShare = base.map((r) => {
    const total = r.players.reduce((s, p) => s + p.cities, 0) || 1;
    return Math.max(...r.players.map((p) => p.cities)) / total;
  });
  return {
    warsPerGame: wars.length / Math.max(1, base.length),
    gamesWithWar: base.filter((r) => r.wars.length > 0).length / Math.max(1, base.length),
    meanWarTurns: mean(finished.map((w) => w.end - w.start)),
    aggressorTookCityShare: wars.length ? wars.filter((w) => w.defenderCitiesLost > 0).length / wars.length : 0,
    aggressorLostCityShare: wars.length ? wars.filter((w) => w.aggressorCitiesLost > 0).length / wars.length : 0,
    citiesConqueredPerGame: mean(base.map((r) => r.players.reduce((s, p) => s + p.citiesCaptured, 0))),
    unitsLostPerGame: mean(base.map((r) => r.players.reduce((s, p) => s + p.unitsLost, 0))),
    eliminationsPerGame: mean(base.map((r) => r.players.filter((p) => !p.alive).length)),
    topCityShareFinal: mean(topCityShare),
    runawayShare: topCityShare.filter((x) => x >= 0.4).length / Math.max(1, base.length),
    conquerorMeanRank: mean(conquerors.map((p) => p.rank)),
    conquerorScoreShare: mean(conquerors.map((p) => p.scoreShare)),
    peacefulMeanRank: mean(peaceful.map((p) => p.rank)),
    peacefulScoreShare: mean(peaceful.map((p) => p.scoreShare)),
    offensiveWarsShare: wars.length ? wars.filter((w) => (base.find((r) => r.wars.includes(w))!.players[w.aggressor].posture ?? 0) > 0).length / wars.length : 0,
  };
}

export function renderSummary(s: Summary, label: string): string {
  const L: string[] = [];
  L.push(`# Economy simulation results: ${label}`, "");
  L.push(`${s.games} AI-vs-AI games (${s.refusal.pairs} seed pairs: a baseline game and the same seed with one civ refusing all trade).`, "");
  L.push("## 1. Does the leader's lead grow or shrink?", "");
  L.push("Baseline games only, surviving civs. Ratios are top / mean. Science CV = spread of science output (std / mean).", "");
  L.push("| Turn | Score ratio | Science ratio | Science CV | Pop ratio | Tech gap (top - mean) |", "| --- | --- | --- | --- | --- | --- |");
  for (const r of s.lead) L.push(`| ${r.turn} | ${f(r.scoreRatio)} | ${f(r.sciRatio)} | ${f(r.sciCv)} | ${f(r.popRatio)} | ${f(r.techGap, 1)} |`);
  L.push("");
  L.push(`- Lead grew between turn 100 and the end in **${pct(s.leadGrewShare)}** of games.`);
  L.push(`- The turn-100 leader was still leading at the end in **${pct(s.leaderPersistence)}** of games.`, "");
  L.push("## 2. How often does refusing trade pay off?", "");
  L.push(`Same seed, same civ, once trading normally and once refusing every agreement. "Pays off" = higher final score share when refusing.`, "");
  L.push(`- Refusal paid off (score share) in **${pct(s.refusal.paysOffShare)}** of ${s.refusal.pairs} pairs; it gave more techs in ${pct(s.refusal.paysOffTechShare)}.`);
  L.push(`- Its own absolute score went up in only ${pct(s.refusal.paysOffAbsShare)} of pairs (mean change ${f(s.refusal.meanAbsScoreDelta, 1)}); every other civ's score changed by ${f(s.refusal.othersScoreDelta, 1)} on average, because each lost a trade partner.`);
  L.push(`- The refuser's cumulative science changed by ${pct(s.refusal.meanSciDelta)} on average.`);
  L.push(`- Mean change in score share: ${f(s.refusal.meanShareDelta * 100, 2)} points; techs: ${f(s.refusal.meanTechDelta, 1)}; rank: ${f(s.refusal.meanRankDelta, 2)} (positive = better).`, "");
  L.push("| Civs in game | Pairs | Refusal paid off |", "| --- | --- | --- |");
  for (const [k, v] of Object.entries(s.refusal.byCivs)) L.push(`| ${k} | ${v.n} | ${pct(v.paysOff / v.n)} |`);
  L.push("");
  const sp = s.split;
  L.push("## 3. Leader vs laggard: trade science and gold against diffusion", "");
  L.push("Per agreement per turn, the side with more base science is \"strong\". Totals over all baseline games (science-equivalent units; diffusion = research cost saved).", "");
  L.push("| Side | Trade science | Net trade gold | Diffusion saved | Total |", "| --- | --- | --- | --- | --- |");
  L.push(`| Strong | ${f(sp.strongSci, 0)} | ${f(sp.strongGold, 0)} | ${f(sp.strongDiff, 0)} | ${f(sp.strongTotal, 0)} |`);
  L.push(`| Weak | ${f(sp.weakSci, 0)} | ${f(sp.weakGold, 0)} | ${f(sp.weakDiff, 0)} | ${f(sp.weakTotal, 0)} |`);
  L.push("");
  L.push(`- Strong-side gain / weak-side gain: **${f(sp.strongToWeak)}**. Diffusion is ${pct(sp.weakDiffShare)} of the weak side's gain.`);
  const lb = sp.leaderBaseSci || 1;
  const zb = sp.laggardBaseSci || 1;
  L.push(`- Science leader each turn: trade science = ${pct(sp.leaderSci / lb)} of its own science, net trade gold ${f(sp.leaderGold, 0)}, diffusion ${pct(sp.leaderDiff / lb)}.`);
  L.push(`- Science laggard each turn: trade science = ${pct(sp.laggardSci / zb)} of its own science, net trade gold ${f(sp.laggardGold, 0)}, diffusion ${pct(sp.laggardDiff / zb)}.`, "");
  L.push("## 4. War (milestone 4)", "");
  for (const [k, v] of Object.entries(s.war)) L.push(`- ${k}: ${f(v, 2)}`);
  L.push("");
  L.push("## 5. Politics and religion (milestone 5)", "");
  for (const [k, v] of Object.entries(s.politics)) L.push(`- ${k}: ${f(v, 2)}`);
  L.push("");
  L.push("## 6. Victories (milestone 6)", "");
  for (const [k, v] of Object.entries(s.victory)) L.push(`- ${k}: ${f(v, 2)}`);
  L.push("");
  L.push("## 7. Navies and air power (milestone 7)", "");
  for (const [k, v] of Object.entries(s.naval)) L.push(`- ${k}: ${f(v, 2)}`);
  L.push("");
  L.push("## Pacing and health", "");
  for (const [k, v] of Object.entries(s.pacing)) L.push(`- ${k}: ${f(v, 2)}`);
  L.push("");
  return L.join("\n");
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(4)) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n") + "\n";
}
