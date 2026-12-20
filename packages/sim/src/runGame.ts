import {
  createGame,
  govFamily,
  grievanceMood,
  hashInts,
  majorityReligion,
  restlessnessMood,
  solidarityMood,
  stance,
  stepTurn,
  techCount,
  victoryTracks,
  routePath,
  capitalOf,
  unitDomain,
  isAir,
  type DeepPartial,
  type Balance,
  type GameState,
} from "@epoch/engine";

export interface GameSpec {
  seed: number;
  numCivs: number;
  turns: number;
  mapSize: string;
  /** Player index that refuses all trade, or -1 for the baseline arm. */
  refuser: number;
  arm: "baseline" | "refuser";
  pair: number;
  /** false: no victory can end the game (only the score at the turn limit). */
  victories?: boolean;
  balance?: DeepPartial<Balance>;
}

export interface PlayerResult {
  id: number;
  civ: string;
  outlook: number;
  alive: boolean;
  score: number;
  techs: number;
  pop: number;
  cities: number;
  rank: number;
  scoreShare: number;
  cumScience: number;
  cumTradeScience: number;
  cumTradeGoldNet: number;
  cumDiffusion: number;
  cumGdp: number;
  partnersAvg: number;
  migrantsIn: number;
  migrantsOut: number;
  posture: number;
  warsDeclared: number;
  citiesCaptured: number;
  citiesLost: number;
  unitsKilled: number;
  unitsLost: number;
  stance: string;
  family: string;
  foundedReligion: boolean;
  avgMood: number;
  /** AI victory focus at the end. */
  focus: string;
  /** Victory meter progress at the end, by kind (0..1). */
  progress: Record<string, number>;
}

/** Milestone 5 metrics for one game. */
export interface PoliticsResult {
  religionsFounded: number;
  /** End of game: share of cities following any religion, and of the most-followed religion. */
  followerShare: number;
  topReligionShare: number;
  loyaltyFlips: number;
  /** Average share of cities preferring a foreign government family. */
  mismatchShare: number;
  ideologicalWars: number;
  betrayals: number;
  avgAlliances: number;
  messengerSpreads: number;
  preacherSpreads: number;
  avgGrievanceMood: number;
  avgSolidarityMood: number;
  avgRestlessMood: number;
  /** Government family counts at the end. */
  families: Record<string, number>;
}

export interface WarRecord {
  aggressor: number;
  defender: number;
  start: number;
  end: number;
  /** Cities each side lost during the war. */
  aggressorCitiesLost: number;
  defenderCitiesLost: number;
  aggressorUnitsLost: number;
  defenderUnitsLost: number;
}

export interface Checkpoint {
  turn: number;
  score: number[];
  techs: number[];
  science: number[];
  pop: number[];
  gdp: number[];
  alive: boolean[];
}

export interface SplitTotals {
  /** Per agreement per turn, the side with more base science is "strong". */
  strongSci: number;
  strongGold: number;
  strongDiff: number;
  weakSci: number;
  weakGold: number;
  weakDiff: number;
  /** Per turn, the top-science civ ("leader") and the bottom-science civ ("laggard"), all their routes. */
  leaderSci: number;
  leaderGold: number;
  leaderDiff: number;
  laggardSci: number;
  laggardGold: number;
  laggardDiff: number;
  leaderBaseSci: number;
  laggardBaseSci: number;
}

/** Milestone 7: navies and air power over one game. */
export interface NavalResult {
  raidTurns: number;
  privateerRaidTurns: number;
  blockadeTurns: number;
  strikes: number;
  intercepts: number;
  wingsLost: number;
  /** Share of trade agreement-turns that ran by sea, and that were raided or cut. */
  seaRouteShare: number;
  raidedRouteShare: number;
  peakShips: number;
  peakWings: number;
  /** Average share of sea regions someone controls. */
  controlledShare: number;
  /** Cities that changed hands (conquest, cession or loyalty), and those taken by a civ whose capital is on another landmass. */
  overseasConquests: number;
  conquests: number;
}

export interface GameResult {
  spec: Omit<GameSpec, "balance">;
  players: PlayerResult[];
  checkpoints: Checkpoint[];
  split: SplitTotals;
  flips: number;
  wars: WarRecord[];
  crossBorderMigrants: number;
  goodsCityShare: number;
  avgGoodsPerCitizen: number;
  avgAmenity: number;
  politics: PoliticsResult;
  naval: NavalResult;
  /** How the game ended: a victory kind or "score", the winner, and the turn. */
  victory: { kind: string; player: number; turn: number } | null;
  turnsPlayed: number;
  ms: number;
}

export function makeSpecs(pairs: number, turns: number, minCivs: number, maxCivs: number, baseSeed: number): GameSpec[] {
  const specs: GameSpec[] = [];
  for (let k = 0; k < pairs; k++) {
    const seed = hashInts(baseSeed, k) % 1_000_000_007;
    const numCivs = minCivs + (k % (maxCivs - minCivs + 1));
    const mapSize = numCivs <= 5 ? "small" : "standard";
    const refuser = hashInts(seed, 3) % numCivs;
    specs.push({ seed, numCivs, turns, mapSize, refuser: -1, arm: "baseline", pair: k });
    specs.push({ seed, numCivs, turns, mapSize, refuser, arm: "refuser", pair: k });
  }
  return specs;
}

export function runGame(spec: GameSpec): GameResult {
  const t0 = Date.now();
  const g: GameState = createGame({ seed: spec.seed, numPlayers: spec.numCivs, mapSize: spec.mapSize, maxTurns: spec.turns, victories: spec.victories === false ? [] : undefined, balance: spec.balance });
  if (spec.refuser >= 0) g.players[spec.refuser].ai.refuseTrade = true;
  const n = spec.numCivs;
  const cum = g.players.map(() => ({ sci: 0, tsci: 0, tgold: 0, diff: 0, gdp: 0, partners: 0, migIn: 0, migOut: 0 }));
  const split: SplitTotals = {
    strongSci: 0, strongGold: 0, strongDiff: 0, weakSci: 0, weakGold: 0, weakDiff: 0,
    leaderSci: 0, leaderGold: 0, leaderDiff: 0, laggardSci: 0, laggardGold: 0, laggardDiff: 0,
    leaderBaseSci: 0, laggardBaseSci: 0,
  };
  const checkpoints: Checkpoint[] = [];
  let flips = 0;
  const wars: WarRecord[] = [];
  const open = new Map<string, WarRecord>();
  let cross = 0;
  let goodsCityTurns = 0;
  let cityTurns = 0;
  let gpcSum = 0;
  let amenSum = 0;
  let samples = 0;
  const moodSum = g.players.map(() => 0);
  const pol = { mismatch: 0, mismatchN: 0, allianceTurns: 0, ideological: 0, betrayals: 0, msg: 0, pre: 0, griev: 0, soli: 0, rest: 0, moodN: 0, loyaltyFlips: 0 };
  const seenWars = new Set<string>();

  let played = 0;
  const nav = { routeTurns: 0, seaRouteTurns: 0, raidedTurns: 0, peakShips: 0, peakWings: 0, ctl: 0, ctlN: 0, overseas: 0, conquests: 0 };
  const cityOwner = new Map(g.cities.map((c) => [c.id, c.owner]));
  for (let t = 0; t < spec.turns && !g.winner; t++) {
    stepTurn(g);
    played++;
    // Naval and air (milestone 7).
    for (const tr of g.trade) {
      nav.routeTurns++;
      if (routePath(g, tr).kind === "sea") nav.seaRouteTurns++;
      if ((tr.raided && tr.raided.turn === g.turn - 1) || (tr.cutUntil !== undefined && tr.cutUntil >= g.turn - 1)) nav.raidedTurns++;
    }
    let shipsNow = 0;
    let wingsNow = 0;
    for (const u of g.units) {
      if (u.army && unitDomain(u.type) === "sea") shipsNow += u.army.members.length;
      else if (isAir(u.type)) wingsNow++;
    }
    nav.peakShips = Math.max(nav.peakShips, shipsNow);
    nav.peakWings = Math.max(nav.peakWings, wingsNow);
    if (g.seaControl.length) {
      nav.ctl += g.seaControl.filter((c) => c >= 0).length / g.seaControl.length;
      nav.ctlN++;
    }
    for (const c of g.cities) {
      const before = cityOwner.get(c.id);
      if (before !== undefined && before !== c.owner) {
        const cap = capitalOf(g, c.owner);
        nav.conquests++;
        if (cap && g.map.tiles[cap.tile].area !== g.map.tiles[c.tile].area) nav.overseas++;
      }
      cityOwner.set(c.id, c.owner);
    }
    const base = g.players.map((p) => p.stats.yields.science - p.stats.tradeScience);
    const netGold = new Array(n).fill(0);
    for (const tr of g.trade) {
      if (!tr.last) continue;
      netGold[tr.a] += tr.last.gold[0];
      netGold[tr.b] += tr.last.gold[1];
      const strongIsA = base[tr.a] >= base[tr.b];
      const s = strongIsA ? 0 : 1;
      const w = 1 - s;
      const sid = strongIsA ? tr.a : tr.b;
      const wid = strongIsA ? tr.b : tr.a;
      split.strongSci += tr.last.science[s];
      split.strongGold += tr.last.gold[s];
      split.weakSci += tr.last.science[w];
      split.weakGold += tr.last.gold[w];
      split.weakDiff += g.players[wid].stats.diffusionFrom[sid] ?? 0;
      split.strongDiff += g.players[sid].stats.diffusionFrom[wid] ?? 0;
    }
    const alive = g.players.filter((p) => p.alive && p.stats.cities > 0);
    if (alive.length >= 2) {
      const byBase = [...alive].sort((a, b) => base[b.id] - base[a.id]);
      const L = byBase[0];
      const Z = byBase[byBase.length - 1];
      split.leaderSci += L.stats.tradeScience;
      split.leaderGold += netGold[L.id];
      split.leaderDiff += L.stats.diffusionSaved;
      split.leaderBaseSci += base[L.id];
      split.laggardSci += Z.stats.tradeScience;
      split.laggardGold += netGold[Z.id];
      split.laggardDiff += Z.stats.diffusionSaved;
      split.laggardBaseSci += base[Z.id];
    }
    for (const p of g.players) {
      const c = cum[p.id];
      c.sci += p.stats.yields.science;
      c.tsci += p.stats.tradeScience;
      c.tgold += netGold[p.id];
      c.diff += p.stats.diffusionSaved;
      c.gdp += p.stats.gdp;
      c.partners += g.trade.filter((x) => x.a === p.id || x.b === p.id).length;
      c.migIn += p.stats.migrantsIn;
      c.migOut += p.stats.migrantsOut;
      if (p.alive && p.stats.cities > 0) {
        gpcSum += p.stats.goodsPerCitizen;
        amenSum += p.stats.avgAmenityBalance;
        samples++;
      }
    }
    pol.allianceTurns += g.alliances.length;
    for (const w of g.wars) {
      const k = `${w.a}-${w.b}-${w.since}`;
      if (!seenWars.has(k)) {
        seenWars.add(k);
        if (w.ideological) pol.ideological++;
      }
    }
    for (const p of g.players) {
      if (!p.alive) continue;
      moodSum[p.id] += p.mood;
      pol.griev += grievanceMood(g, p);
      pol.soli += solidarityMood(g, p);
      pol.rest += restlessnessMood(g, p);
      pol.moodN++;
    }
    for (const c of g.cities) {
      pol.mismatchN++;
      if (c.preferred && c.preferred !== govFamily(g.players[c.owner])) pol.mismatch++;
      cityTurns++;
      if (c.queue.length === 0) goodsCityTurns++;
    }
    const seen = new Set<string>();
    for (const w of g.wars) {
      const key = `${w.a}-${w.b}-${w.since}`;
      seen.add(key);
      const ag = w.aggressor === w.a ? 0 : 1;
      open.set(key, {
        aggressor: w.aggressor,
        defender: ag === 0 ? w.b : w.a,
        start: w.since,
        end: g.turn,
        aggressorCitiesLost: w.citiesLost[ag],
        defenderCitiesLost: w.citiesLost[1 - ag],
        aggressorUnitsLost: w.unitsLost[ag],
        defenderUnitsLost: w.unitsLost[1 - ag],
      });
    }
    for (const [k, r] of open) {
      if (seen.has(k)) continue;
      wars.push(r);
      open.delete(k);
    }
    for (const e of g.events) {
      if (e.turn !== g.turn - 1) continue;
      if (e.kind === "flip" && e.text.includes("joined")) {
        flips++;
        if (e.text.includes("(loyalty)")) pol.loyaltyFlips++;
      }
      if (e.kind === "alliance" && e.text.startsWith("Your armies are uneasy")) pol.betrayals++;
      if (e.kind === "influence" && e.text.includes("messenger is promoting")) pol.msg++;
      if (e.kind === "religion" && e.text.includes("preacher is converting")) pol.pre++;
      if (e.kind === "emigration") cross++;
    }
    if ((t + 1) % 10 === 0) {
      checkpoints.push({
        turn: t + 1,
        score: g.players.map((p) => p.stats.score),
        techs: g.players.map((p) => techCount(p)),
        science: g.players.map((p) => Math.round(p.stats.yields.science * 10) / 10),
        pop: g.players.map((p) => p.stats.totalPop),
        gdp: g.players.map((p) => Math.round(p.stats.gdp * 10) / 10),
        alive: g.players.map((p) => p.alive),
      });
    }
  }

  for (const r of open.values()) wars.push(r);
  const totalScore = g.players.reduce((s, p) => s + p.stats.score, 0) || 1;
  const ranked = [...g.players].sort((a, b) => b.stats.score - a.stats.score);
  const players: PlayerResult[] = g.players.map((p) => ({
    id: p.id,
    civ: p.civId,
    outlook: Math.round(p.ideology.outlook * 100) / 100,
    alive: p.alive,
    score: p.stats.score,
    techs: techCount(p),
    pop: p.stats.totalPop,
    cities: p.stats.cities,
    rank: ranked.indexOf(p) + 1,
    scoreShare: p.stats.score / totalScore,
    cumScience: cum[p.id].sci,
    cumTradeScience: cum[p.id].tsci,
    cumTradeGoldNet: cum[p.id].tgold,
    cumDiffusion: cum[p.id].diff,
    cumGdp: cum[p.id].gdp,
    partnersAvg: cum[p.id].partners / played,
    migrantsIn: cum[p.id].migIn,
    migrantsOut: cum[p.id].migOut,
    posture: Math.round(p.ideology.posture * 100) / 100,
    warsDeclared: p.stats.warsDeclared,
    citiesCaptured: p.stats.citiesCaptured,
    citiesLost: p.stats.citiesLost,
    unitsKilled: p.stats.unitsKilled,
    unitsLost: p.stats.unitsLost,
    stance: stance(p.ideology),
    family: govFamily(p),
    foundedReligion: !!p.religion,
    avgMood: moodSum[p.id] / played,
    focus: p.ai.focus,
    progress: Object.fromEntries(victoryTracks(g, p.id).map((t) => [t.kind, Math.round(t.progress * 1000) / 1000])),
  }));
  const relCount = new Map<string, number>();
  let following = 0;
  for (const c of g.cities) {
    const r = majorityReligion(g, c);
    if (!r) continue;
    following++;
    relCount.set(r, (relCount.get(r) ?? 0) + 1);
  }
  const families: Record<string, number> = {};
  for (const p of g.players) if (p.alive) families[govFamily(p)] = (families[govFamily(p)] ?? 0) + 1;
  const nc = g.cities.length || 1;
  const politics: PoliticsResult = {
    religionsFounded: g.religions.length,
    followerShare: following / nc,
    topReligionShare: Math.max(0, ...relCount.values()) / nc,
    loyaltyFlips: pol.loyaltyFlips,
    mismatchShare: pol.mismatchN ? pol.mismatch / pol.mismatchN : 0,
    ideologicalWars: pol.ideological,
    betrayals: pol.betrayals,
    avgAlliances: pol.allianceTurns / played,
    messengerSpreads: pol.msg,
    preacherSpreads: pol.pre,
    avgGrievanceMood: pol.moodN ? pol.griev / pol.moodN : 0,
    avgSolidarityMood: pol.moodN ? pol.soli / pol.moodN : 0,
    avgRestlessMood: pol.moodN ? pol.rest / pol.moodN : 0,
    families,
  };
  const { balance: _b, ...specOut } = spec;
  return {
    spec: specOut,
    players,
    checkpoints,
    split,
    flips,
    wars,
    crossBorderMigrants: cross,
    goodsCityShare: cityTurns ? goodsCityTurns / cityTurns : 0,
    avgGoodsPerCitizen: samples ? gpcSum / samples : 0,
    avgAmenity: samples ? amenSum / samples : 0,
    politics,
    naval: {
      raidTurns: g.players.reduce((s, p) => s + p.navalLog.raidsMade, 0),
      privateerRaidTurns: g.players.reduce((s, p) => s + p.navalLog.privateerRaids, 0),
      blockadeTurns: g.players.reduce((s, p) => s + p.navalLog.blockadeTurns, 0),
      strikes: g.players.reduce((s, p) => s + p.navalLog.strikes, 0),
      intercepts: g.players.reduce((s, p) => s + p.navalLog.intercepts, 0),
      wingsLost: g.players.reduce((s, p) => s + p.navalLog.wingsLost, 0),
      seaRouteShare: nav.routeTurns ? nav.seaRouteTurns / nav.routeTurns : 0,
      raidedRouteShare: nav.routeTurns ? nav.raidedTurns / nav.routeTurns : 0,
      peakShips: nav.peakShips,
      peakWings: nav.peakWings,
      controlledShare: nav.ctlN ? nav.ctl / nav.ctlN : 0,
      overseasConquests: nav.overseas,
      conquests: nav.conquests,
    },
    victory: g.winner ? { kind: g.winner.kind, player: g.winner.player, turn: g.winner.turn } : null,
    turnsPlayed: played,
    ms: Date.now() - t0,
  };
}
