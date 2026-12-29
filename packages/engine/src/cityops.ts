import { checkElimination } from "./combat";
import { BUILDINGS, DISTRICTS } from "./content/buildings";
import { CIV_BY_ID } from "./content/civs";
import { GOODS_PROJECT, PROJECT_BY_ID } from "./content/projects";
import { RESOURCES } from "./content/terrain";
import { UNITS } from "./content/units";
import { neighbors } from "./hex";
import { isLand } from "./mapgen";
import { cityTiles, districtSite, normalizeQueue, radius, tileYields } from "./rules";
import type { BuildItem, City, GameState } from "./types";
import { reveal } from "./visibility";
import { createUnit } from "./units";

export function addEvent(state: GameState, player: number, kind: string, text: string, tile?: number): void {
  state.events.push({ turn: state.turn, player, kind, text, tile });
  if (state.events.length > 300) state.events.splice(0, state.events.length - 300);
}

export function emptyBreakdown(): City["last"] {
  return {
    yields: { food: 0, production: 0, gold: 0, science: 0, culture: 0, faith: 0 },
    goods: 0,
    housing: 0,
    amenitySupply: 0,
    amenityDemand: 0,
    amenityBalance: 0,
    attraction: 0,
    foodSurplus: 0,
    growthNeeded: 0,
  };
}

export function claimTile(state: GameState, city: City, tile: number): void {
  const t = state.map.tiles[tile];
  t.owner = city.owner;
  t.cityId = city.id;
}

function nextCityName(state: GameState, pid: number): string {
  const p = state.players[pid];
  const names = CIV_BY_ID[p.civId]?.cities ?? [];
  const used = new Set(state.cities.map((c) => c.name));
  for (const n of names) if (!used.has(n)) return n;
  let k = 2;
  for (;;) {
    const n = `${names[0] ?? "City"} ${k}`;
    if (!used.has(n)) return n;
    k++;
  }
}

export function foundCity(state: GameState, pid: number, tile: number): City {
  const p = state.players[pid];
  const isFirst = !state.cities.some((c) => c.originalOwner === pid);
  const city: City = {
    id: state.nextCityId++,
    owner: pid,
    originalOwner: pid,
    name: nextCityName(state, pid),
    tile,
    pop: 1,
    food: 0,
    productionStored: 0,
    queue: [{ kind: "project", id: GOODS_PROJECT }],
    buildings: [],
    districts: {},
    borderProgress: 0,
    tilesAcquired: 0,
    loyalty: state.balance.loyalty.max,
    declinePoints: 0,
    migrationPoints: 0,
    foundedTurn: state.turn,
    isOriginalCapital: isFirst,
    blockadedBy: -1,
    hp: state.balance.combat.city.hp,
    wallHp: 0,
    lastHitTurn: -1,
    workedTiles: [],
    last: emptyBreakdown(),
    faiths: {},
    leanings: {},
    preferred: "",
  };
  if (p.capitalCityId < 0) {
    city.buildings.push("palace");
    p.capitalCityId = city.id;
    if (isFirst) p.originalCapitalTile = tile;
  }
  state.cities.push(city);
  const t = state.map.tiles[tile];
  t.feature = t.feature === "floodplain" ? t.feature : null;
  t.improvement = null;
  for (const v of radius(state.map, tile, 1)) {
    const u = state.map.tiles[v];
    if (u.owner < 0) claimTile(state, city, v);
  }
  claimTile(state, city, tile);
  reveal(state, pid, tile, 3);
  addEvent(state, pid, "city", `${city.name} founded`, tile);
  return city;
}

export function borderCost(state: GameState, city: City): number {
  const c = state.balance.city;
  return c.borderBaseCost + Math.pow(c.borderGrowthFactor * city.tilesAcquired, c.borderExponent);
}

/** Pick the most valuable unowned tile next to the city's territory, within its work radius. */
export function acquireNextTile(state: GameState, city: City): number {
  const p = state.players[city.owner];
  let best = -1;
  let bestS = -Infinity;
  for (const i of radius(state.map, city.tile, state.balance.city.workRadius)) {
    const t = state.map.tiles[i];
    if (t.owner >= 0) continue;
    if (!neighbors(state.map, i).some((v) => state.map.tiles[v].cityId === city.id)) continue;
    const y = tileYields(state, i, p);
    let s = y.food * 1.2 + y.production + y.gold * 0.5 + y.science + y.culture + y.faith * 0.5;
    if (t.resource) s += RESOURCES[t.resource].cls === "luxury" ? 4 : 1.5;
    if (!isLand(t) && t.terrain === "ocean") s -= 1;
    s += (i % 7) * 0.001;
    if (s > bestS) {
      bestS = s;
      best = i;
    }
  }
  if (best >= 0) {
    claimTile(state, city, best);
    city.tilesAcquired++;
    reveal(state, city.owner, best, 1);
  }
  return best;
}

export function completeItem(state: GameState, city: City, item: BuildItem): void {
  const p = state.players[city.owner];
  if (item.kind === "unit") {
    const def = UNITS[item.id];
    if (def.role === "settler") city.pop = Math.max(1, city.pop - state.balance.city.settlerPopCost);
    createUnit(state, city.owner, item.id, city.tile);
    addEvent(state, p.id, "unit", `${city.name} trained ${def.role === "general" ? "a General" : `a ${def.name}`}`, city.tile);
  } else if (item.kind === "building") {
    const def = BUILDINGS[item.id];
    city.buildings.push(item.id);
    city.wallHp += def?.wallHp ?? 0;
    if (def?.wonder) {
      state.wonders[item.id] = p.id;
      for (const q of state.players) addEvent(state, q.id, "wonder", q.id === p.id ? `${city.name} completed the ${def.name}` : `${p.name} completed the ${def.name}`, q.id === p.id ? city.tile : undefined);
    } else addEvent(state, p.id, "building", `${city.name} built ${def?.name ?? item.id}`, city.tile);
  } else if (item.kind === "project") {
    completeProject(state, city, item.id);
  } else {
    const def = DISTRICTS[item.id];
    const site = districtSite(state, city, def);
    if (site < 0) return;
    city.districts[item.id] = site;
    const t = state.map.tiles[site];
    t.district = item.id;
    t.improvement = "district";
    t.feature = null;
    addEvent(state, p.id, "district", `${city.name} completed ${def.name}`, site);
  }
}

/** Space race project finished: record it and apply its effect; everyone hears about it. */
export function completeProject(state: GameState, city: City, id: string): void {
  const p = state.players[city.owner];
  const def = PROJECT_BY_ID[id];
  if (!def || p.projects.includes(id)) return;
  p.projects.push(id);
  if (id === "orbital-satellite") p.explored = p.explored.map(() => 1);
  if (id === "colony-launch") p.shipArrives = state.turn + state.balance.victory.science.travelTurns;
  for (const q of state.players) {
    const text =
      id === "colony-launch"
        ? `${q.id === p.id ? "Our" : `${p.name}'s`} colony ship has launched and arrives in ${state.balance.victory.science.travelTurns} turns`
        : `${q.id === p.id ? city.name : p.name} completed ${def.name}`;
    addEvent(state, q.id, "space", text, q.id === p.id ? city.tile : undefined);
  }
}

export function transferCity(state: GameState, city: City, newOwner: number, reason: string): void {
  const old = city.owner;
  const oldP = state.players[old];
  city.owner = newOwner;
  city.loyalty = state.balance.loyalty.max / 2;
  city.queue = [];
  normalizeQueue(city);
  city.productionStored = 0;
  city.migrationPoints = 0;
  city.declinePoints = 0;
  for (const i of cityTiles(state, city)) state.map.tiles[i].owner = newOwner;
  for (const i of radius(state.map, city.tile, state.balance.city.workRadius)) {
    const t = state.map.tiles[i];
    if (t.cityId === city.id) t.owner = newOwner;
  }
  if (city.buildings.includes("palace")) {
    city.buildings = city.buildings.filter((b) => b !== "palace");
    oldP.capitalCityId = -1;
    const next = state.cities.filter((c) => c.owner === old).sort((a, b) => b.pop - a.pop)[0];
    if (next) {
      next.buildings.push("palace");
      oldP.capitalCityId = next.id;
    }
  }
  const np = state.players[newOwner];
  reveal(state, newOwner, city.tile, 3);
  if (np.capitalCityId < 0) {
    city.buildings.push("palace");
    np.capitalCityId = city.id;
  }
  // Foreign units standing in the city are expelled (removed in this prototype).
  state.units = state.units.filter((u) => !(u.tile === city.tile && u.owner !== newOwner));
  addEvent(state, newOwner, "flip", `${city.name} joined ${np.name} (${reason})`, city.tile);
  addEvent(state, old, "flip", `${city.name} was lost to ${np.name} (${reason})`, city.tile);
  checkElimination(state, old);
}
