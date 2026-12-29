/**
 * Economy rules from the spec: population as multiplier, superlinear amenity demand,
 * civilian goods (quality, pooled, diminishing returns), the goods market over trade
 * agreements, trade science, migration and loyalty.
 */
import { wearinessMood } from "./combat";
import { BUILDINGS, DISTRICTS } from "./content/buildings";
import { hasAbility } from "./content/civs";
import { GOVERNMENTS } from "./content/governments";
import { govFamily, isAllied, policyLoyalty, politicalMood, politicsAmenities, prefersOwnGovernment, type MoodLine } from "./politics";
import { religionCityAmenities, religionCityYields } from "./religion";
import { RESOURCES } from "./content/terrain";
import { distance } from "./hex";
import { openPartners, routeOpen } from "./naval";
import {
  amenityDemand,
  cityTiles,
  districtAdjacency,
  governmentBonus,
  housing,
  migrationRange,
  moodBand,
  playerEra,
  radius,
  techCount,
  tileYields,
  tradePartners,
  makingGoods,
} from "./rules";
import { addYields, emptyYields, YIELD_TYPES, type City, type GameState, type Player, type Yields } from "./types";

export interface PlayerCtx {
  pid: number;
  techs: number;
  era: number;
  /** Improved luxury types this player owns. */
  luxuries: string[];
  monopolies: string[];
  quality: number;
  moodAmenities: number;
  inTransition: boolean;
}

/** Which players own an improved copy of each luxury type. */
export function luxuryOwnership(state: GameState): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  for (const t of state.map.tiles) {
    if (!t.resource || t.owner < 0 || t.pillaged) continue;
    const def = RESOURCES[t.resource];
    if (def.cls !== "luxury" || t.improvement !== def.improvement) continue;
    if (!out.has(def.id)) out.set(def.id, new Set());
    out.get(def.id)!.add(t.owner);
  }
  return out;
}

export function goodsQuality(state: GameState, p: Player, luxuries: number, monopolies: number): number {
  const g = state.balance.goods;
  const perTech = g.qualityPerTech * (hasAbility(p.civId, "sakoku") ? 1.5 : 1);
  const base = g.qualityBase + perTech * techCount(p) + g.qualityPerEra * playerEra(p);
  let monoExtra = g.monopolyQualityMultiplier - 1;
  if (hasAbility(p.civId, "monopolyDouble")) monoExtra *= 2;
  return base * (1 + g.qualityPerImprovedLuxury * (luxuries + monoExtra * monopolies));
}

export function buildPlayerCtxs(state: GameState): PlayerCtx[] {
  const own = luxuryOwnership(state);
  return state.players.map((p) => {
    const luxuries: string[] = [];
    const monopolies: string[] = [];
    for (const [id, owners] of own) {
      if (owners.has(p.id)) {
        luxuries.push(id);
        if (owners.size === 1) monopolies.push(id);
      }
    }
    return {
      pid: p.id,
      techs: techCount(p),
      era: playerEra(p),
      luxuries,
      monopolies,
      quality: goodsQuality(state, p, luxuries.length, monopolies.length),
      moodAmenities: moodBand(state, p.mood).cityAmenities,
      inTransition: p.governmentTransition > 0,
    };
  });
}

export interface CityBase {
  yields: Yields;
  goods: number;
  housing: number;
  /** Amenities from buildings, districts, palace and national mood (luxuries and goods come later). */
  amenityBase: number;
  worked: number[];
}

/** Yields of a city before the goods market and luxury distribution. Pure. */
export function computeCityBase(state: GameState, city: City, ctx: PlayerCtx): CityBase {
  const b = state.balance;
  const p = state.players[city.owner];
  const base = emptyYields();
  const center = tileYields(state, city.tile, p);
  center.food = Math.max(center.food, b.city.centerMinFood);
  center.production = Math.max(center.production, b.city.centerMinProduction);
  addYields(base, center);
  const hous = housing(state, city);

  // Citizens work the best tiles automatically (no tile micromanagement).
  const foodWeight = city.pop < hous ? 1.4 : 0.8;
  const candidates = cityTiles(state, city)
    .filter((i) => i !== city.tile && !state.map.tiles[i].district && !state.map.tiles[i].mountain)
    .map((i) => {
      const y = tileYields(state, i, p);
      return { i, y, s: y.food * foodWeight + y.production + y.gold * 0.5 + y.science * 0.8 + y.culture * 0.8 + y.faith * 0.4 };
    })
    .sort((x, z) => z.s - x.s || x.i - z.i);
  const worked: number[] = [];
  for (let k = 0; k < candidates.length && k < city.pop; k++) {
    addYields(base, candidates[k].y);
    worked.push(candidates[k].i);
  }

  if (city.buildings.includes("palace")) addYields(base, b.city.palaceYields);
  const percent = emptyYields();
  let amenityBase = ctx.moodAmenities;
  for (const id of city.buildings) {
    const def = BUILDINGS[id];
    if (!def) continue;
    if (def.yields) addYields(base, def.yields);
    if (def.percent) addYields(percent, def.percent);
    amenityBase += def.amenities ?? 0;
  }
  for (const [id, tile] of Object.entries(city.districts)) {
    const def = DISTRICTS[id];
    if (!def) continue;
    if (def.yieldType) base[def.yieldType] += b.districts.baseYield + districtAdjacency(state, tile, def);
    amenityBase += def.amenities ?? 0;
  }
  addYields(base, b.city.perCitizenYields, city.pop);
  addYields(base, religionCityYields(state, city));
  amenityBase += religionCityAmenities(state, city) + politicsAmenities(state, city);
  if (city.blockadedBy >= 0) amenityBase -= b.naval.blockadeAmenities;

  // Population is the multiplier: each citizen adds a percentage to every yield.
  const popMult = 1 + b.city.popYieldBonusPerCitizen * city.pop;
  const yields = emptyYields();
  for (const k of YIELD_TYPES) {
    const gov = k === "food" ? 0 : governmentBonus(p, k as "science");
    yields[k] = base[k] * popMult * (1 + percent[k] + gov);
  }
  if (ctx.inTransition) {
    yields.production = 0;
    yields.science = 0;
    yields.culture = 0;
  }

  // Civilian goods: a city running the goods project turns its production into goods.
  let goods = 0;
  if (makingGoods(city)) {
    goods = (yields.production * b.goods.productionToGoods * (1 + governmentBonus(p, "goods"))) / Math.pow(ctx.quality, b.goods.unitCostExponent);
  }
  return { yields, goods, housing: hous, amenityBase, worked };
}

export interface MarketResult {
  /** qty sold from i into j: sold[i][j] */
  sold: number[][];
  homeQty: number[];
  importQty: number[];
  consumedQuality: number[];
  referenceQuality: number[];
  goodsPerCitizen: number[];
  goodsAmenityPerCitizen: number[];
  goldEarned: number[];
  goldOwed: number[];
  tradeScience: number[];
  gdp: number[];
}

export function exportPrice(state: GameState, seller: Player, qSeller: number, qBuyer: number, allied: boolean): number {
  const g = state.balance.goods;
  const gap = Math.max(g.priceGapMin, Math.min(g.priceGapMax, Math.pow(qSeller / Math.max(0.01, qBuyer), g.priceGapExponent)));
  let price = g.baseExportPrice * gap * qSeller;
  if (allied) price *= 1 + g.allyPriceBonus;
  if (hasAbility(seller.civId, "goodsGold")) price *= 1.25;
  return price;
}

export function referenceQuality(state: GameState, pid: number, qualities: number[]): number {
  const own = qualities[pid];
  let best = own;
  for (const q of openPartners(state, pid)) best = Math.max(best, qualities[q]);
  return own + state.balance.goods.comparisonWeight * (best - own);
}

/** Happiness per citizen from goods: full value at first, diminishing past a knee that rises with relative quality. */
export function goodsHappiness(state: GameState, perCitizen: number, relQuality: number): number {
  const k = state.balance.goods.kneeBase * relQuality;
  if (k <= 0 || perCitizen <= 0) return 0;
  return relQuality * k * Math.log(1 + perCitizen / k);
}

/** Science each partner gets from one agreement: scaled by the other's output, weighted toward the stronger side. */
export function routeScience(state: GameState, self: Player, selfSci: number, otherSci: number): number {
  const t = state.balance.trade;
  const w = t.routeScienceSelfWeight;
  let s = t.routeScienceRate * Math.pow(Math.max(0, selfSci), w) * Math.pow(Math.max(0, otherSci), 1 - w);
  if (hasAbility(self.civId, "silkScholars")) s *= 1.25;
  return s;
}

/** `exportable`: goods that may leave the country (blockaded ports keep theirs home); defaults to the whole pool. */
export function runMarket(state: GameState, ctxs: PlayerCtx[], pool: number[], pops: number[], science: number[], exportable = pool): MarketResult {
  const n = state.players.length;
  const g = state.balance.goods;
  const q = ctxs.map((c) => c.quality);
  const sold = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const partners = state.players.map((p) => openPartners(state, p.id));
  // Offers: each seller splits its export share evenly across partners.
  const offers = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    if (!partners[i].length) continue;
    const offered = Math.min(pool[i], exportable[i]) * state.players[i].exportShare;
    for (const j of partners[i]) offers[i][j] = offered / partners[i].length;
  }
  // Buyers absorb up to a cap per citizen; excess offers are scaled down and return home unsold.
  for (let j = 0; j < n; j++) {
    let total = 0;
    for (let i = 0; i < n; i++) total += offers[i][j];
    const cap = g.importCapPerCitizen * pops[j];
    const scale = total > cap && total > 0 ? cap / total : 1;
    for (let i = 0; i < n; i++) sold[i][j] = offers[i][j] * scale;
  }
  const res: MarketResult = {
    sold,
    homeQty: new Array(n).fill(0),
    importQty: new Array(n).fill(0),
    consumedQuality: new Array(n).fill(0),
    referenceQuality: new Array(n).fill(0),
    goodsPerCitizen: new Array(n).fill(0),
    goodsAmenityPerCitizen: new Array(n).fill(0),
    goldEarned: new Array(n).fill(0),
    goldOwed: new Array(n).fill(0),
    tradeScience: new Array(n).fill(0),
    gdp: new Array(n).fill(0),
  };
  for (let i = 0; i < n; i++) {
    let exported = 0;
    for (let j = 0; j < n; j++) {
      if (sold[i][j] <= 0) continue;
      exported += sold[i][j];
      const earned = sold[i][j] * exportPrice(state, state.players[i], q[i], q[j], isAllied(state, i, j));
      res.goldEarned[i] += earned;
      res.goldOwed[j] += earned * g.buyerPaysFraction;
    }
    res.homeQty[i] = pool[i] - exported;
    res.gdp[i] = pool[i] * q[i];
  }
  for (let j = 0; j < n; j++) {
    let qty = res.homeQty[j];
    let val = res.homeQty[j] * q[j];
    for (let i = 0; i < n; i++) {
      qty += sold[i][j];
      val += sold[i][j] * q[i];
      res.importQty[j] += sold[i][j];
    }
    res.consumedQuality[j] = qty > 0 ? val / qty : q[j];
    res.referenceQuality[j] = referenceQuality(state, j, q);
    const perCit = pops[j] > 0 ? qty / pops[j] : 0;
    res.goodsPerCitizen[j] = perCit;
    const rel = res.consumedQuality[j] / res.referenceQuality[j];
    res.goodsAmenityPerCitizen[j] = goodsHappiness(state, perCit, rel) * g.amenityPerHappiness;
    for (const k of partners[j]) res.tradeScience[j] += routeScience(state, state.players[j], science[j], science[k]);
  }
  // Per-agreement flows for previews and metrics.
  for (const t of state.trade) {
    const { a, b } = t;
    if (!routeOpen(state, t)) {
      t.last = { science: [0, 0], gold: [0, 0], goods: [0, 0] };
      continue;
    }
    const allied = isAllied(state, a, b);
    const goldA = sold[a][b] * exportPrice(state, state.players[a], q[a], q[b], allied);
    const goldB = sold[b][a] * exportPrice(state, state.players[b], q[b], q[a], allied);
    t.last = {
      science: [routeScience(state, state.players[a], science[a], science[b]), routeScience(state, state.players[b], science[b], science[a])],
      gold: [goldA - goldB * g.buyerPaysFraction, goldB - goldA * g.buyerPaysFraction],
      goods: [sold[a][b], sold[b][a]],
    };
  }
  return res;
}

/** Hand out luxury amenities: each improved luxury type serves up to N cities, neediest first. */
export function distributeLuxuries(state: GameState, cities: City[], balances: number[], luxuryTypes: number): number[] {
  const a = state.balance.amenity;
  const got = new Array(cities.length).fill(0);
  let points = luxuryTypes * a.luxuryCitiesPerType;
  while (points > 0) {
    let best = -1;
    for (let k = 0; k < cities.length; k++) {
      if (got[k] >= luxuryTypes) continue;
      if (best < 0 || balances[k] + got[k] * a.luxuryAmenityPerCity < balances[best] + got[best] * a.luxuryAmenityPerCity) best = k;
    }
    if (best < 0) break;
    got[best]++;
    points--;
  }
  return got.map((x) => x * a.luxuryAmenityPerCity);
}

/**
 * Cultural pull: culture per citizen relative to the world average, so pull rewards a culture-rich
 * civ rather than a merely large one. Extroverted civs pull harder.
 */
export function culturalPull(state: GameState, p: Player): number {
  const m = state.balance.migration;
  let worldCulture = 0;
  let worldPop = 0;
  for (const q of state.players) {
    if (!q.alive) continue;
    worldCulture += q.stats.yields.culture;
    worldPop += q.stats.totalPop;
  }
  if (worldPop <= 0 || worldCulture <= 0 || p.stats.totalPop <= 0) return 0;
  const rel = p.stats.yields.culture / p.stats.totalPop / (worldCulture / worldPop) - 1;
  return Math.max(-m.culturalPullCap, Math.min(m.culturalPullCap, rel)) * (1 + m.outlookPullBonus * p.ideology.outlook);
}

export function attraction(state: GameState, city: City, amenityBalance: number, p: Player, goodsAmenityPerCitizen: number): number {
  const m = state.balance.migration;
  return (
    m.weightAmenities * (amenityBalance / Math.max(1, city.pop)) +
    m.weightCulture * culturalPull(state, p) +
    m.weightGoods * goodsAmenityPerCitizen
  );
}

export function canMigrateBetween(state: GameState, from: Player, to: Player): boolean {
  if (from.id === to.id) return true;
  if (from.atWarWith.includes(to.id)) return false;
  if (!state.balance.migration.crossBorderNeedsOpenBorders) return true;
  return from.openBordersTo.includes(to.id) && to.openBordersTo.includes(from.id);
}

/** One step of migration. Returns moves made as [fromCityId, toCityId]. */
export function processMigration(state: GameState): [number, number][] {
  const m = state.balance.migration;
  const moves: [number, number][] = [];
  const cities = state.cities;
  for (const c of cities) {
    if (c.pop < 2) {
      c.migrationPoints = 0;
      continue;
    }
    const owner = state.players[c.owner];
    const range = migrationRange(state, owner);
    let best: City | null = null;
    let bestW = 0;
    for (const d of cities) {
      if (d === c) continue;
      const dist = distance(state.map, c.tile, d.tile);
      if (dist > range) continue;
      const dOwner = state.players[d.owner];
      if (!canMigrateBetween(state, owner, dOwner)) continue;
      const gap = d.last.attraction - c.last.attraction - m.minAttractionGap;
      if (gap <= 0) continue;
      let w = gap * (1 - dist / (range + 1));
      if (dOwner.id !== owner.id) {
        w *= 1 - m.insularEmigrationResist * Math.max(0, -owner.ideology.outlook);
        if (hasAbility(owner.civId, "sakoku")) w *= 0.5;
      }
      if (w > bestW) {
        bestW = w;
        best = d;
      }
    }
    if (!best) {
      c.migrationPoints *= 0.8;
      continue;
    }
    c.migrationPoints += m.rate * bestW;
    if (c.migrationPoints >= m.threshold) {
      c.migrationPoints = 0;
      c.pop -= 1;
      best.pop += 1;
      moves.push([c.id, best.id]);
    }
  }
  return moves;
}

/** Loyalty pressure each player exerts on a tile: population times amenities, weakened by distance. */
export function loyaltyPressure(state: GameState, tile: number): Map<number, number> {
  const l = state.balance.loyalty;
  const out = new Map<number, number>();
  for (const c of state.cities) {
    const d = distance(state.map, c.tile, tile);
    if (d > l.range) continue;
    const happy = Math.max(l.minHappinessFactor, 1 + c.last.amenityBalance);
    const pr = c.pop * happy * (1 - d / (l.range + 1));
    out.set(c.owner, (out.get(c.owner) ?? 0) + pr);
  }
  return out;
}

/**
 * Loyalty step. Cities that prefer their owner's government family gain loyalty; others lose it.
 * Only 1-population cities are open to foreign pressure and can flip; bigger cities never fall below a floor.
 * Returns flips as [cityId, newOwner].
 */
export function processLoyalty(state: GameState): [number, number][] {
  const l = state.balance.loyalty;
  const pol = state.balance.politics;
  const flips: [number, number][] = [];
  for (const c of state.cities) {
    const owner = state.players[c.owner];
    const prefers = !c.preferred || prefersOwnGovernment(state, c);
    const pref = (prefers ? 0 : -l.governmentPreferenceEffect) + policyLoyalty(owner) - (c.blockadedBy >= 0 ? state.balance.naval.blockadeLoyalty : 0);
    if (c.pop > 1) {
      const delta = (prefers ? l.recoverPerTurn : 0) + pref;
      c.loyalty = Math.max(pol.loyaltyFloorAbovePop1, Math.min(l.max, c.loyalty + delta));
      continue;
    }
    const pressure = loyaltyPressure(state, c.tile);
    const own = pressure.get(c.owner) ?? 0;
    let foreignMax = 0;
    let foreignId = -1;
    let resist = 1 - l.insularResist * Math.max(0, -owner.ideology.outlook);
    if (hasAbility(owner.civId, "mountainRealm") && state.map.tiles[c.tile].hills) resist *= 1 - l.incaHillResist;
    for (const [pid, v] of pressure) {
      if (pid === c.owner) continue;
      let eff = v * resist;
      // Citizens who prefer a rival's government family listen harder to that rival.
      if (!prefers && govFamily(state.players[pid]) === c.preferred) eff *= 1 + pol.preferencePressureBonus;
      if (eff > foreignMax) {
        foreignMax = eff;
        foreignId = pid;
      }
    }
    const total = own + foreignMax;
    const delta = (total > 0 ? (l.maxChangePerTurn * (own - foreignMax)) / total : 0) + pref;
    c.loyalty = Math.max(0, Math.min(l.max, c.loyalty + delta));
    if (c.loyalty <= 0 && foreignId >= 0) flips.push([c.id, foreignId]);
  }
  return flips;
}

/** Every part of national mood, for the total and its tooltip. */
export function moodBreakdown(state: GameState, p: Player): MoodLine[] {
  const gov = GOVERNMENTS[p.government];
  const out: MoodLine[] = [{ label: "Base", amount: state.balance.mood.base }];
  if (gov?.mood) out.push({ label: gov.name, amount: gov.mood });
  if (p.gold < 0) out.push({ label: "In debt", amount: state.balance.mood.debtPenalty });
  const w = wearinessMood(state, p);
  if (w) out.push({ label: "War weariness", amount: w });
  for (const e of p.moodEffects) out.push({ label: e.reason, amount: e.amount });
  out.push(...politicalMood(state, p));
  return out;
}

export function nationalMood(state: GameState, p: Player): number {
  return moodBreakdown(state, p).reduce((s, x) => s + x.amount, 0);
}

export function nearbyTiles(state: GameState, center: number, r: number): number[] {
  return radius(state.map, center, r);
}
