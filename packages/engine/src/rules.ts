/**
 * Static rule helpers shared by the turn processor, commands, AI and UI previews.
 * Everything here is a pure function of state.
 */
import { generalCount, maxGenerals } from "./combat";
import { BUILDINGS, DISTRICTS, type DistrictDef } from "./content/buildings";
import { CIV_BY_ID, hasAbility } from "./content/civs";
import { GOVERNMENTS } from "./content/governments";
import { POLICY_BY_ID } from "./content/politics";
import { GOODS_PROJECT, PROJECT_BY_ID, PROJECTS, isGoodsProject } from "./content/projects";
import { CIVIC_BY_ID, CIVICS, TECH_BY_ID, TECHS, TRADE_CAPACITY_CIVICS, TRADE_CAPACITY_TECHS, type ResearchDef } from "./content/research";
import { FEATURES, HILLS_YIELD, IMPROVEMENTS, RESOURCES, TERRAIN } from "./content/terrain";
import { UNITS } from "./content/units";
import { distance, neighbors, tilesInRadius, type GridDims } from "./hex";
import { isLand } from "./mapgen";
import { openPartners } from "./naval";
import { addYields, emptyYields, type City, type GameState, type ImprovementId, type Player, type ResearchState, type Tile, type Yields } from "./types";

const radiusCache = new Map<string, number[]>();
export function radius(d: GridDims, center: number, r: number): number[] {
  const key = `${d.width},${d.height},${d.wrapX},${center},${r}`;
  let v = radiusCache.get(key);
  if (!v) {
    v = tilesInRadius(d, center, r);
    radiusCache.set(key, v);
  }
  return v;
}

export function player(state: GameState, id: number): Player {
  return state.players[id];
}

export function cityById(state: GameState, id: number): City | undefined {
  return state.cities.find((c) => c.id === id);
}

export function citiesOf(state: GameState, pid: number): City[] {
  return state.cities.filter((c) => c.owner === pid);
}

export function cityAt(state: GameState, tile: number): City | undefined {
  return state.cities.find((c) => c.tile === tile);
}

// ---------- Research ----------

export function techCount(p: Player): number {
  return Object.keys(p.tech.known).length;
}
export function civicCount(p: Player): number {
  return Object.keys(p.civics.known).length;
}

export function researchBaseCost(state: GameState, def: ResearchDef, kind: "tech" | "civic"): number {
  const r = state.balance.research;
  return kind === "tech"
    ? Math.round(r.techCostBase * Math.pow(def.column, r.techCostExponent))
    : Math.round(r.civicCostBase * Math.pow(def.column, r.civicCostExponent));
}

export function tradePartners(state: GameState, pid: number): number[] {
  const out: number[] = [];
  for (const t of state.trade) {
    if (t.a === pid) out.push(t.b);
    else if (t.b === pid) out.push(t.a);
  }
  return out;
}

export function hasTradeAgreement(state: GameState, a: number, b: number): boolean {
  return state.trade.some((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
}

/** Diffusion discount (0..max) on a tech or civic: one step per trade partner that already knows it. */
export function diffusionDiscount(state: GameState, pid: number, id: string, kind: "tech" | "civic"): number {
  const tr = state.balance.trade;
  const p = state.players[pid];
  let d = 0;
  for (const q of openPartners(state, pid)) {
    const partner = state.players[q];
    const knows = kind === "tech" ? partner.tech.known[id] : partner.civics.known[id];
    if (!knows) continue;
    d += kind === "tech" ? tr.techDiffusionPerPartner : tr.civicDiffusionPerPartner;
    if (hasAbility(partner.civId, "silkScholars")) d += 0.05;
  }
  if (kind === "civic") d *= 1 + tr.civicDiffusionOutlookBonus * p.ideology.outlook;
  const max = kind === "tech" ? tr.techDiffusionMax : tr.civicDiffusionMax;
  return Math.max(0, Math.min(max, d));
}

/** Trade partners that know a tech or civic (the sources of a diffusion discount). */
export function diffusionSources(state: GameState, pid: number, id: string, kind: "tech" | "civic"): number[] {
  return openPartners(state, pid).filter((q) => {
    const partner = state.players[q];
    return kind === "tech" ? partner.tech.known[id] : partner.civics.known[id];
  });
}

export function researchCost(state: GameState, pid: number, id: string, kind: "tech" | "civic"): number {
  const def = kind === "tech" ? TECH_BY_ID[id] : CIVIC_BY_ID[id];
  const base = researchBaseCost(state, def, kind);
  let d = diffusionDiscount(state, pid, id, kind);
  if (kind === "civic") {
    const m = messengerDiscount(state, state.players[pid], id);
    if (m > 0) d = Math.min(Math.max(d, state.balance.politics.civicDiscountMax), d + m);
  }
  return Math.max(1, Math.round(base * (1 - d)));
}

/**
 * Messengers from a civ with a higher-tier government make the civic that unlocks that tier cheaper
 * (the target must have seen that tier promoted in its cities).
 */
export function messengerDiscount(state: GameState, p: Player, civicId: string): number {
  for (const g of Object.values(GOVERNMENTS)) {
    if (g.civic !== civicId || g.tier <= 1) continue;
    if ((p.tierSeen?.[g.family] ?? 0) >= g.tier) return state.balance.politics.civicDiscountFromMessengers;
  }
  return 0;
}

export function availableResearch(p: Player, kind: "tech" | "civic"): ResearchDef[] {
  const list = kind === "tech" ? TECHS : CIVICS;
  const known = kind === "tech" ? p.tech.known : p.civics.known;
  return list.filter((d) => !known[d.id] && d.prereqs.every((x) => known[x]));
}

export function playerEra(p: Player): number {
  let era = 0;
  for (const id of Object.keys(p.tech.known)) era = Math.max(era, TECH_BY_ID[id].era);
  for (const id of Object.keys(p.civics.known)) era = Math.max(era, CIVIC_BY_ID[id].era);
  return era;
}

export function knows(p: Player, req: { tech?: string; civic?: string }): boolean {
  return (!req.tech || !!p.tech.known[req.tech]) && (!req.civic || !!p.civics.known[req.civic]);
}

// ---------- Tiles ----------

export function resourceVisible(p: Player | undefined, resId: string): boolean {
  const def = RESOURCES[resId];
  return !def.revealTech || !p || !!p.tech.known[def.revealTech];
}

export function tileYields(state: GameState, i: number, p?: Player): Yields {
  const t = state.map.tiles[i];
  const y = emptyYields();
  if (t.mountain) return y;
  addYields(y, TERRAIN[t.terrain].yields);
  if (t.hills) addYields(y, HILLS_YIELD);
  if (t.feature) addYields(y, FEATURES[t.feature].yields);
  if (t.resource && resourceVisible(p, t.resource)) addYields(y, RESOURCES[t.resource].yields);
  if (t.improvement && t.improvement !== "district" && !t.pillaged) addYields(y, IMPROVEMENTS[t.improvement].baseYields);
  return y;
}

export function moveCost(t: Tile): number {
  if (t.mountain || !isLand(t)) return Infinity;
  let c = TERRAIN[t.terrain].moveCost;
  if (t.hills) c = Math.max(c, 2);
  if (t.feature) c = Math.max(c, FEATURES[t.feature].moveCost);
  return c;
}

/** The improvement a builder would place on this tile, or null. */
export function bestImprovementFor(state: GameState, i: number, p: Player): ImprovementId | null {
  const t = state.map.tiles[i];
  if (!isLand(t) && !(t.resource && RESOURCES[t.resource].improvement === "fishery")) return null;
  if (t.mountain || t.district || (t.improvement && !t.pillaged)) return null;
  if (t.resource && resourceVisible(p, t.resource)) {
    const imp = RESOURCES[t.resource].improvement;
    const def = IMPROVEMENTS[imp];
    if (!def.tech || p.tech.known[def.tech]) return imp;
    return null;
  }
  if (!isLand(t)) return null;
  for (const imp of ["farm", "mine"] as ImprovementId[]) {
    const def = IMPROVEMENTS[imp];
    if (def.standalone(t) && (!def.tech || p.tech.known[def.tech])) return imp;
  }
  return null;
}

export function isFreshWater(state: GameState, i: number): boolean {
  const d = state.map;
  if (d.tiles[i].river) return true;
  return neighbors(d, i).some((v) => d.tiles[v].terrain === "lake" || d.tiles[v].feature === "oasis" || d.tiles[v].mountain);
}

export function isCoastal(state: GameState, i: number): boolean {
  const d = state.map;
  return neighbors(d, i).some((v) => d.tiles[v].terrain === "coast" || d.tiles[v].terrain === "ocean");
}

// ---------- Cities ----------

export function growthNeeded(state: GameState, pop: number): number {
  const c = state.balance.city;
  return Math.round(c.growthBase + c.growthLinear * (pop - 1) + Math.pow(pop - 1, c.growthExponent));
}

export function amenityDemand(state: GameState, city: City): number {
  const a = state.balance.amenity;
  let exp = a.demandExponent;
  const owner = state.players[city.owner];
  if (owner && owner.capitalCityId === city.id && hasAbility(owner.civId, "capitalDemand")) exp -= a.capitalDemandExponentReduction;
  const free = Math.pow(a.freeDemandPopulation, exp);
  return Math.max(0, a.demandBase * (Math.pow(city.pop, exp) - free));
}

export function districtCap(state: GameState, city: City): number {
  const c = state.balance.city;
  return c.districtCapBase + Math.floor((city.pop - 1) / c.districtCapPerPop);
}

export function districtCost(state: GameState, p: Player): number {
  const d = state.balance.districts;
  return Math.round(d.baseCost * (1 + d.costPerEra * playerEra(p)));
}

export function buildCost(state: GameState, p: Player, item: { kind: string; id: string }): number {
  if (item.kind === "unit") return UNITS[item.id].cost;
  if (item.kind === "building") return BUILDINGS[item.id].cost;
  if (isGoodsProject(item)) return Infinity;
  if (item.kind === "project") return (state.balance.victory.science.projectCosts as Record<string, number>)[item.id] ?? 1000;
  return districtCost(state, p);
}

export function cityTiles(state: GameState, city: City): number[] {
  return radius(state.map, city.tile, state.balance.city.workRadius).filter((i) => state.map.tiles[i].cityId === city.id);
}

/** Candidate tile for a district (best adjacency), or -1. */
export function districtSite(state: GameState, city: City, def: DistrictDef): number {
  let best = -1;
  let bestScore = -Infinity;
  for (const i of cityTiles(state, city)) {
    if (i === city.tile) continue;
    const t = state.map.tiles[i];
    if (t.district || t.mountain) continue;
    if (def.water ? t.terrain !== "coast" && t.terrain !== "lake" : !isLand(t)) continue;
    if (t.resource && RESOURCES[t.resource].cls !== "bonus") continue;
    let score = districtAdjacency(state, i, def) * 10;
    // Prefer not to cover good tiles.
    const ty = tileYields(state, i);
    score -= ty.food + ty.production + ty.gold * 0.5;
    score -= distance(state.map, city.tile, i) * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export function districtAdjacency(state: GameState, i: number, def: DistrictDef): number {
  if (!def.yieldType) return 0;
  const bal = state.balance.districts;
  const m = state.map;
  let total = 0;
  for (const rule of def.adjacency) {
    const amt = rule.amount === "major" ? bal.adjacencyMajor : bal.adjacencyMinor;
    if (rule.kind === "river") {
      if (m.tiles[i].river) total += amt * 2;
      continue;
    }
    for (const v of neighbors(m, i)) {
      const t = m.tiles[v];
      const hit =
        (rule.kind === "mountain" && t.mountain) ||
        (rule.kind === "jungle" && t.feature === "jungle") ||
        (rule.kind === "forest" && t.feature === "forest") ||
        (rule.kind === "district" && t.district !== null) ||
        (rule.kind === "mine" && t.improvement === "mine") ||
        (rule.kind === "quarry" && t.improvement === "quarry") ||
        (rule.kind === "coast" && (t.terrain === "coast" || t.terrain === "lake")) ||
        (rule.kind === "hills" && t.hills) ||
        (rule.kind === "luxury" && t.resource !== null && RESOURCES[t.resource].cls === "luxury");
      if (hit) total += amt;
    }
  }
  return Math.floor(total);
}

/** Air wings based in the city on this tile (not counting those on carriers). */
export function airWingsAt(state: GameState, tile: number): number {
  return state.units.filter((u) => u.tile === tile && UNITS[u.type]?.role === "air" && u.carrier === undefined).length;
}

export function canBuild(state: GameState, city: City, item: { kind: string; id: string }): boolean {
  const p = state.players[city.owner];
  if (item.kind === "unit") {
    const u = UNITS[item.id];
    if (!u || !knows(p, u)) return false;
    if (u.role === "messenger" || u.role === "religious") return false;
    if (u.role === "general" && generalCount(state, p.id) + queuedGenerals(state, p.id, city.id) >= maxGenerals(state, p.id)) return false;
    if (u.domain === "sea" && !isCoastal(state, city.tile)) return false;
    if (u.domain === "air" && airWingsAt(state, city.tile) >= state.balance.naval.airSlotsPerCity) return false;
    return true;
  }
  if (item.kind === "district") {
    const d = DISTRICTS[item.id];
    if (!d || !knows(p, d) || city.districts[item.id] !== undefined) return false;
    const counted = Object.keys(city.districts).filter((k) => !DISTRICTS[k]?.noCap).length;
    if (counted >= districtCap(state, city) && !d.housing && !d.noCap) return false;
    if (d.water && !isCoastal(state, city.tile)) return false;
    return districtSite(state, city, d) >= 0;
  }
  if (item.kind === "project") {
    if (isGoodsProject(item)) return true;
    const def = PROJECT_BY_ID[item.id];
    if (!def || !state.settings.victories.includes("science")) return false;
    if (city.districts["launch-site"] === undefined || !knows(p, def) || p.projects.includes(def.id)) return false;
    if (!def.requires.every((r) => p.projects.includes(r))) return false;
    return !queuedElsewhere(state, city, item);
  }
  const b = BUILDINGS[item.id];
  if (!b || b.capitalOnly || city.buildings.includes(item.id) || !knows(p, b)) return false;
  if (b.wonder && (state.wonders[b.id] !== undefined || queuedElsewhere(state, city, item))) return false;
  if (b.district && city.districts[b.district] === undefined) return false;
  if (b.requires && !city.buildings.includes(b.requires)) return false;
  if (b.river && !state.map.tiles[city.tile].river) return false;
  if (b.coastal && !isCoastal(state, city.tile)) return false;
  return true;
}

/** True while the city's production goes into civilian goods (the goods project is at the front, or nothing is queued). */
export function makingGoods(city: City): boolean {
  return !city.queue.length || isGoodsProject(city.queue[0]);
}

/** Keep the goods project as the last item of every queue, so a city makes goods whenever it has nothing else to build. */
export function normalizeQueue(city: City): void {
  city.queue = city.queue.filter((q) => !isGoodsProject(q)).slice(0, 8);
  city.queue.push({ kind: "project", id: GOODS_PROJECT });
}

/** True if another city of the same owner already has this item in its queue (wonders and projects: one at a time). */
export function queuedElsewhere(state: GameState, city: City, item: { kind: string; id: string }): boolean {
  return state.cities.some((c) => c.owner === city.owner && c.id !== city.id && c.queue.some((q) => q.kind === item.kind && q.id === item.id));
}

/** World wonders and space projects cannot be bought. */
export function isPurchasable(item: { kind: string; id: string }): boolean {
  if (item.kind === "district" || item.kind === "project") return false;
  return !(item.kind === "building" && BUILDINGS[item.id]?.wonder);
}

export function buildOptions(state: GameState, city: City): { kind: "unit" | "building" | "district" | "project"; id: string }[] {
  const out: { kind: "unit" | "building" | "district" | "project"; id: string }[] = [];
  for (const id of Object.keys(UNITS)) if (canBuild(state, city, { kind: "unit", id })) out.push({ kind: "unit", id });
  for (const id of Object.keys(DISTRICTS)) if (canBuild(state, city, { kind: "district", id })) out.push({ kind: "district", id });
  for (const id of Object.keys(BUILDINGS)) if (canBuild(state, city, { kind: "building", id })) out.push({ kind: "building", id });
  for (const pr of PROJECTS) if (canBuild(state, city, { kind: "project", id: pr.id })) out.push({ kind: "project", id: pr.id });
  return out;
}

export function housing(state: GameState, city: City): number {
  const c = state.balance.city;
  let h = isFreshWater(state, city.tile) ? c.housingFreshWater : isCoastal(state, city.tile) ? c.housingCoastal : c.housingNone;
  if (city.buildings.includes("palace")) h += c.palaceHousing;
  for (const b of city.buildings) h += BUILDINGS[b]?.housing ?? 0;
  for (const d of Object.keys(city.districts)) h += DISTRICTS[d]?.housing ?? 0;
  return h;
}

export function tradeCapacity(state: GameState, pid: number): number {
  return tradeCapacitySources(state, pid).reduce((s, x) => s + x.n, 0);
}

/** Where trade capacity comes from, and what would raise it next (n = 0 lines are "not yet"). */
export function tradeCapacitySources(state: GameState, pid: number): { label: string; n: number }[] {
  const p = state.players[pid];
  const tr = state.balance.trade;
  const cities = citiesOf(state, pid);
  const out: { label: string; n: number }[] = [{ label: "Base", n: tr.baseCapacity }];
  out.push({ label: `Cities (1 per ${tr.citiesPerExtraCapacity}; you have ${cities.length})`, n: Math.floor(cities.length / tr.citiesPerExtraCapacity) });
  for (const t of TRADE_CAPACITY_TECHS) out.push({ label: `Tech: ${TECH_BY_ID[t].name}`, n: p.tech.known[t] ? 1 : 0 });
  for (const t of TRADE_CAPACITY_CIVICS) out.push({ label: `Civic: ${CIVIC_BY_ID[t].name}`, n: p.civics.known[t] ? 1 : 0 });
  const built = new Map<string, number>();
  for (const c of cities) {
    for (const d of Object.keys(c.districts)) if (DISTRICTS[d]?.tradeCapacity) built.set(DISTRICTS[d].name, (built.get(DISTRICTS[d].name) ?? 0) + DISTRICTS[d].tradeCapacity!);
    for (const b of c.buildings) if (BUILDINGS[b]?.tradeCapacity) built.set(BUILDINGS[b].name, (built.get(BUILDINGS[b].name) ?? 0) + BUILDINGS[b].tradeCapacity!);
  }
  for (const d of Object.values(DISTRICTS)) if (d.tradeCapacity && !built.has(d.name)) built.set(d.name, 0);
  for (const b of Object.values(BUILDINGS)) if (b.tradeCapacity && !built.has(b.name)) built.set(b.name, 0);
  for (const [name, n] of built) out.push({ label: `Each ${name}`, n });
  if (hasAbility(p.civId, "seaLanes")) {
    const cap0 = cities.find((c) => c.id === p.capitalCityId);
    out.push({ label: "Civ ability: coastal capital", n: cap0 && isCoastal(state, cap0.tile) ? 1 : 0 });
  }
  return out;
}

export function spareTradeCapacity(state: GameState, pid: number): number {
  return tradeCapacity(state, pid) - tradePartners(state, pid).length;
}

/** Percent yield bonus from the government and its slotted policy cards. */
export function governmentBonus(p: Player, key: "science" | "culture" | "gold" | "production" | "faith" | "goods"): number {
  let b = GOVERNMENTS[p.government]?.bonus[key] ?? 0;
  for (const id of p.policies ?? []) b += POLICY_BY_ID[id]?.bonus?.[key] ?? 0;
  return b;
}

export function moodBand(state: GameState, mood: number) {
  for (const b of state.balance.mood.bands) if (mood >= b.min) return b;
  return state.balance.mood.bands[state.balance.mood.bands.length - 1];
}

export function migrationRange(state: GameState, p: Player): number {
  const m = state.balance.migration;
  let r = m.baseRange;
  for (const [tech, range] of Object.entries(m.rangeByTech)) if (p.tech.known[tech]) r = Math.max(r, range as number);
  if (hasAbility(p.civId, "allRoads")) r += m.romeRangeBonus;
  return r;
}

export function civName(p: Player): string {
  return CIV_BY_ID[p.civId]?.name ?? p.name;
}

export function canFoundCityAt(state: GameState, tile: number, pid: number): boolean {
  return foundCityProblem(state, tile, pid) === null;
}

/** Why a city cannot be founded on this tile, in one sentence, or null if it can. */
export function foundCityProblem(state: GameState, tile: number, pid: number): string | null {
  const t = state.map.tiles[tile];
  if (!t) return "There is no tile there.";
  if (!isLand(t)) return "Cities must be founded on land.";
  if (t.mountain) return "Mountains cannot hold a city.";
  if (t.owner >= 0 && t.owner !== pid) return `This is ${state.players[t.owner].name}'s land: cities go on your own land or unclaimed land.`;
  const minD = state.balance.city.minCityDistance;
  let near: City | null = null;
  let nearD = Infinity;
  for (const c of state.cities) {
    const d = distance(state.map, c.tile, tile);
    if (d < minD && d < nearD) {
      near = c;
      nearD = d;
    }
  }
  if (near) {
    if (nearD === 0) return `${near.name} is already here.`;
    return `Too close to ${near.name} (${nearD} tile${nearD === 1 ? "" : "s"} away): city centers must be at least ${minD} tiles apart, with ${minD - 1} tiles between them.`;
  }
  return null;
}

export interface SitePreview {
  /** Why the site is not allowed, or null. */
  problem: string | null;
  freshWater: boolean;
  coastal: boolean;
  /** Housing the new city would start with (fresh water > coast > neither). */
  housing: number;
  /** Total yields of the six tiles next to the site (what a young city works first). */
  ring1: Yields;
  /** Resources within the city's first two rings, closest first. */
  resources: { id: string; name: string; cls: string; tile: number }[];
  /** Tiles within two rings already owned by someone else (they will not join the city). */
  foreignTiles: number;
}

/** What founding a city here would give, shown before the player commits. */
export function sitePreview(state: GameState, tile: number, pid: number): SitePreview {
  const p = state.players[pid];
  const c = state.balance.city;
  const freshWater = isFreshWater(state, tile);
  const coastal = isCoastal(state, tile);
  const ring1: Yields = emptyYields();
  for (const v of radius(state.map, tile, 1)) {
    if (v === tile) continue;
    const y = tileYields(state, v, p);
    for (const k of Object.keys(ring1) as (keyof Yields)[]) ring1[k] += y[k] ?? 0;
  }
  const resources: SitePreview["resources"] = [];
  let foreignTiles = 0;
  for (const v of radius(state.map, tile, 2).sort((a, b) => distance(state.map, tile, a) - distance(state.map, tile, b))) {
    const t = state.map.tiles[v];
    if (t.owner >= 0 && t.owner !== pid) foreignTiles++;
    if (t.resource && resourceVisible(p, t.resource)) {
      const r = RESOURCES[t.resource];
      resources.push({ id: r.id, name: r.name, cls: r.cls, tile: v });
    }
  }
  return {
    problem: foundCityProblem(state, tile, pid),
    freshWater,
    coastal,
    housing: freshWater ? c.housingFreshWater : coastal ? c.housingCoastal : c.housingNone,
    ring1,
    resources,
    foreignTiles,
  };
}

/** Unknown techs or civics needed to reach a goal (the goal included), in an order they can be learned. */
export function researchPath(p: Player, kind: "tech" | "civic", goal: string): ResearchDef[] {
  const byId = kind === "tech" ? TECH_BY_ID : CIVIC_BY_ID;
  const known = (kind === "tech" ? p.tech : p.civics).known;
  const need = new Set<string>();
  const visit = (id: string) => {
    if (known[id] || need.has(id) || !byId[id]) return;
    need.add(id);
    for (const q of byId[id].prereqs) visit(q);
  };
  visit(goal);
  return [...need].map((id) => byId[id]).sort((a, b) => a.column - b.column || a.id.localeCompare(b.id));
}

/** Make `id` the current research, moving any carried-over points onto it. */
export function startResearch(rs: ResearchState, id: string): void {
  rs.current = id;
  const carry = rs.progress["_carry"] ?? 0;
  if (carry > 0) {
    rs.progress[id] = (rs.progress[id] ?? 0) + carry;
    delete rs.progress["_carry"];
  }
}

/** The next step toward a goal that can be researched now, or null. */
export function nextResearchStep(p: Player, kind: "tech" | "civic", goal: string): string | null {
  const known = (kind === "tech" ? p.tech : p.civics).known;
  for (const d of researchPath(p, kind, goal)) if (d.prereqs.every((q) => known[q])) return d.id;
  return null;
}

function queuedGenerals(state: GameState, pid: number, exceptCity: number): number {
  return state.cities.filter((c) => c.owner === pid && c.id !== exceptCity && c.queue[0]?.id === "general").length;
}
