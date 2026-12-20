/**
 * Naval rules: sea control, blockades, trade route paths and raids.
 *
 * One-sentence rules (shown as tooltips in the client):
 * - Sea control: the civ whose warships in a sea region are 1.5× stronger than anyone else's controls it.
 * - Landing: armies cannot land from a sea region controlled by an enemy at war.
 * - Blockade: an enemy at war that controls every sea region next to a port blockades it: the port's goods stay home, and it loses amenities and loyalty.
 * - Raids: an enemy army or warship on a trade route's path cuts that route for the turn and takes some of its gold.
 * - Escorts and control: battle fleets cannot raid where you control the sea, and raiders cannot raid where you have an escort.
 * - Privateers raid without a declared war: no war weariness, but every victim holds a grievance.
 */
import { UNITS, unitDomain } from "./content/units";
import { addEvent } from "./cityops";
import { addWeariness, atWar } from "./combat";
import { lineTiles, tilesInRadius } from "./hex";
import { isLand } from "./mapgen";
import { addGrievance, isAllied } from "./politics";
import { portRegions, seaPath } from "./seas";
import type { City, GameState, TradeAgreement, Unit } from "./types";

export interface RoutePath {
  /** land: a straight road between capitals; sea: a chain of sea regions; none: no path that can be raided. */
  kind: "land" | "sea" | "none";
  /** Land routes: tiles an army must stand on (the line and its edges). */
  tiles: number[];
  /** Sea routes: the regions crossed, in order. */
  regions: number[];
}

export function capitalOf(state: GameState, pid: number): City | undefined {
  return state.cities.find((c) => c.owner === pid && c.buildings.includes("palace")) ?? state.cities.find((c) => c.owner === pid);
}

function isWarship(u: Unit): boolean {
  return !!u.army && u.army.members.length > 0 && unitDomain(u.type) === "sea";
}

function hasClass(u: Unit, cls: string): boolean {
  return !!u.army?.members.some((m) => UNITS[m].cls === cls);
}

/** Strength a fleet adds to sea control in its region. Raiders slip past and add nothing. */
export function fleetControlPower(state: GameState, u: Unit): number {
  if (!isWarship(u)) return 0;
  const w = state.balance.naval.controlWeights as Record<string, number>;
  let s = 0;
  for (const m of u.army!.members) s += (UNITS[m].strength ?? 0) * (w[UNITS[m].cls ?? ""] ?? 0);
  return (s * u.hp) / state.balance.units.maxHp;
}

/** Each civ's control power in one region. */
export function regionPower(state: GameState, region: number): Map<number, number> {
  const out = new Map<number, number>();
  for (const u of state.units) {
    if (!isWarship(u) || state.map.tiles[u.tile].sea !== region) continue;
    out.set(u.owner, (out.get(u.owner) ?? 0) + fleetControlPower(state, u));
  }
  return out;
}

export function computeSeaControl(state: GameState): void {
  const margin = state.balance.naval.controlMargin;
  const power = state.map.seas.map(() => new Map<number, number>());
  for (const u of state.units) {
    if (!isWarship(u)) continue;
    const r = state.map.tiles[u.tile].sea;
    if (r < 0) continue;
    power[r].set(u.owner, (power[r].get(u.owner) ?? 0) + fleetControlPower(state, u));
  }
  state.seaControl = power.map((m) => {
    let best = -1;
    let top = 0;
    let second = 0;
    for (const [pid, v] of m) {
      if (v > top) {
        second = top;
        top = v;
        best = pid;
      } else if (v > second) second = v;
    }
    return top > 0 && top >= second * margin ? best : -1;
  });
}

/** The enemy blockading this port, or -1: an enemy at war that controls every sea region next to it. */
export function blockader(state: GameState, city: City): number {
  const regions = portRegions(state.map, city.tile);
  if (!regions.length) return -1;
  const c = state.seaControl[regions[0]] ?? -1;
  if (c < 0 || c === city.owner || !atWar(state, c, city.owner)) return -1;
  return regions.every((r) => state.seaControl[r] === c) ? c : -1;
}

export function updateBlockades(state: GameState): void {
  for (const city of state.cities) {
    const b = blockader(state, city);
    if (b >= 0 && city.blockadedBy !== b) {
      addEvent(state, city.owner, "blockade", `${state.players[b].name} blockades ${city.name}: its goods stay home and it loses amenities and loyalty`, city.tile);
      addEvent(state, b, "blockade", `Your fleets blockade ${city.name}`, city.tile);
    } else if (b < 0 && city.blockadedBy >= 0) addEvent(state, city.owner, "blockade", `The blockade of ${city.name} is lifted`, city.tile);
    city.blockadedBy = b;
    if (b >= 0) state.players[city.owner].navalLog.blockadeTurns++;
  }
}

const pathCache = new WeakMap<TradeAgreement, { turn: number; cities: number; path: RoutePath }>();

/** The path a trade agreement's goods travel: overland between capitals on one landmass, else by sea between ports. */
export function routePath(state: GameState, t: TradeAgreement): RoutePath {
  const hit = pathCache.get(t);
  if (hit && hit.turn === state.turn && hit.cities === state.cities.length) return hit.path;
  const path = computeRoutePath(state, t);
  pathCache.set(t, { turn: state.turn, cities: state.cities.length, path });
  return path;
}

function computeRoutePath(state: GameState, t: TradeAgreement): RoutePath {
  const ca = capitalOf(state, t.a);
  const cb = capitalOf(state, t.b);
  if (!ca || !cb) return { kind: "none", tiles: [], regions: [] };
  const ta = state.map.tiles[ca.tile];
  const tb = state.map.tiles[cb.tile];
  if (ta.area === tb.area) {
    const line = lineTiles(state.map, ca.tile, cb.tile);
    const band = new Set<number>();
    const r = state.balance.naval.landRaidRadius;
    for (const i of line) for (const v of tilesInRadius(state.map, i, r)) if (isLand(state.map.tiles[v])) band.add(v);
    // A route cannot be raided inside either capital itself.
    band.delete(ca.tile);
    band.delete(cb.tile);
    return { kind: "land", tiles: [...band].sort((x, y) => x - y), regions: [] };
  }
  const ports = (pid: number) => {
    const out = new Set<number>();
    for (const c of state.cities) if (c.owner === pid) for (const r of portRegions(state.map, c.tile)) out.add(r);
    return [...out];
  };
  const regions = seaPath(state.map, ports(t.a), ports(t.b));
  return regions ? { kind: "sea", tiles: [], regions } : { kind: "none", tiles: [], regions: [] };
}

export function routeOpen(state: GameState, t: TradeAgreement): boolean {
  if (t.raided && t.raided.turn === state.turn) return false;
  if (t.cutUntil !== undefined && t.cutUntil >= state.turn) return false;
  return true;
}

/** Trade partners whose routes carry goods, gold, science and diffusion this turn (not raided or cut). */
export function openPartners(state: GameState, pid: number): number[] {
  const out: number[] = [];
  for (const t of state.trade) {
    if (!routeOpen(state, t)) continue;
    if (t.a === pid) out.push(t.b);
    else if (t.b === pid) out.push(t.a);
  }
  return out;
}

/** Who would raid this route right now, and whether each raid is a privateer's (no war needed). */
export function routeRaiders(state: GameState, t: TradeAgreement, path = routePath(state, t)): { pid: number; privateer: boolean }[] {
  const parties = [t.a, t.b];
  const hostile = (x: number) => !parties.includes(x) && parties.some((q) => atWar(state, x, q));
  const found = new Map<number, boolean>();
  if (path.kind === "land") {
    const band = new Set(path.tiles);
    for (const u of state.units) {
      if (!u.army || !u.army.members.length || !band.has(u.tile) || unitDomain(u.type) !== "land") continue;
      if (hostile(u.owner)) found.set(u.owner, false);
    }
  } else if (path.kind === "sea") {
    const regions = new Set(path.regions);
    const escorted = new Set<number>();
    for (const u of state.units) {
      if (isWarship(u) && parties.includes(u.owner) && hasClass(u, "escort")) escorted.add(state.map.tiles[u.tile].sea);
    }
    for (const u of state.units) {
      if (!isWarship(u)) continue;
      const r = state.map.tiles[u.tile].sea;
      if (!regions.has(r) || parties.includes(u.owner)) continue;
      const raider = hasClass(u, "raider");
      const privateer = u.army!.members.some((m) => UNITS[m].privateer);
      if (hostile(u.owner)) {
        // Raiders slip past sea control but not escorts; battle fleets raid only where the route's owners do not control the sea.
        if (raider ? !escorted.has(r) : !parties.includes(state.seaControl[r] ?? -1)) found.set(u.owner, false);
      } else if (privateer && !escorted.has(r) && !parties.some((q) => isAllied(state, u.owner, q))) {
        if (!found.has(u.owner)) found.set(u.owner, true);
      }
    }
  }
  return [...found].map(([pid, privateer]) => ({ pid, privateer }));
}

export function processRaids(state: GameState): void {
  const nb = state.balance.naval;
  for (const t of state.trade) {
    const raiders = routeRaiders(state, t);
    if (!raiders.length) continue;
    const fresh = !t.raided || t.raided.turn < state.turn - 1;
    t.raided = { turn: state.turn, by: raiders.map((r) => r.pid) };
    const flow = t.last ? Math.abs(t.last.gold[0]) + Math.abs(t.last.gold[1]) : 0;
    const loot = (nb.raidGoldPerRoute + nb.raidGoldShare * flow) / raiders.length;
    for (const r of raiders) {
      const raider = state.players[r.pid];
      raider.gold += loot;
      raider.navalLog.raidsMade++;
      if (r.privateer) raider.navalLog.privateerRaids++;
      for (const v of [t.a, t.b]) {
        state.players[v].navalLog.raidsSuffered++;
        if (r.privateer) addGrievance(state, v, r.pid, nb.privateerGrievance);
        else addWeariness(state, v, r.pid, nb.raidWeariness, "loss");
      }
    }
    if (fresh) {
      const names = raiders.map((r) => state.players[r.pid].name + (r.privateer ? " (privateers)" : "")).join(", ");
      addEvent(state, t.a, "raid", `Your trade route with ${state.players[t.b].name} is being raided by ${names}`);
      addEvent(state, t.b, "raid", `Your trade route with ${state.players[t.a].name} is being raided by ${names}`);
      for (const r of raiders) addEvent(state, r.pid, "raid", `Your ${r.privateer ? "privateers are" : "forces are"} raiding the ${state.players[t.a].name}–${state.players[t.b].name} trade route`);
    }
  }
}

/** Air wings whose carrier is gone go down with it. */
function sinkOrphanWings(state: GameState): void {
  for (const w of [...state.units]) {
    if (w.carrier === undefined) continue;
    const c = state.units.find((x) => x.id === w.carrier);
    if (c && c.owner === w.owner) continue;
    state.units.splice(state.units.indexOf(w), 1);
    state.players[w.owner].navalLog.wingsLost++;
    addEvent(state, w.owner, "combat", `A ${UNITS[w.type].name} was lost with its carrier`, w.tile);
  }
}

/** Once per world turn, before the economy: control, blockades, raids. */
export function processNaval(state: GameState): void {
  sinkOrphanWings(state);
  computeSeaControl(state);
  updateBlockades(state);
  processRaids(state);
}
