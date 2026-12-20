import { UNITS } from "./content/units";
import { distance, neighborTable } from "./hex";
import { radius } from "./rules";
import type { GameState, Tile, Unit } from "./types";

/** Hills (and mountains) extend vision by one tile. */
export function sightRange(state: GameState, tile: number): number {
  const t = state.map.tiles[tile];
  return t.hills || t.mountain ? 3 : 2;
}

/** Forest, jungle, hills and mountains block the view of what lies behind them. */
export function blocksSight(t: Tile): boolean {
  return t.mountain || t.hills || t.feature === "forest" || t.feature === "jungle";
}

/**
 * Line of sight from a viewer tile. Adjacent tiles are always visible. Farther tiles need a clear
 * tile in between; a viewer on hills sees over everything but mountains.
 */
export function lineOfSight(state: GameState, from: number, to: number): boolean {
  const map = state.map;
  const d = distance(map, from, to);
  if (d <= 1) return true;
  const elevated = map.tiles[from].hills || map.tiles[from].mountain;
  const nt = neighborTable(map);
  for (let k = 0; k < 6; k++) {
    const v = nt[to * 6 + k];
    if (v < 0 || distance(map, from, v) !== d - 1) continue;
    const t = map.tiles[v];
    const clear = elevated ? !t.mountain : !blocksSight(t);
    if (clear && lineOfSight(state, from, v)) return true;
  }
  return false;
}

export function reveal(state: GameState, pid: number, tile: number, r: number): void {
  const ex = state.players[pid]?.explored;
  if (!ex) return;
  for (const i of radius(state.map, tile, r)) if (lineOfSight(state, tile, i)) ex[i] = 1;
}

/** Tiles currently in sight of a player's units and cities, and those of its allies (shared vision). */
export function visibleTiles(state: GameState, pid: number): Set<number> {
  const out = new Set<number>();
  const who = new Set<number>([pid]);
  for (const a of state.alliances ?? []) {
    if (a.a === pid) who.add(a.b);
    if (a.b === pid) who.add(a.a);
  }
  for (const u of state.units) {
    if (!who.has(u.owner)) continue;
    // Fighter wings scout everything within their range.
    if (UNITS[u.type]?.cls === "fighter") {
      for (const i of radius(state.map, u.tile, fighterSight(state, u))) out.add(i);
      continue;
    }
    for (const i of radius(state.map, u.tile, sightRange(state, u.tile))) if (lineOfSight(state, u.tile, i)) out.add(i);
  }
  for (const c of state.cities) if (who.has(c.owner)) for (const i of radius(state.map, c.tile, 3)) out.add(i);
  for (let i = 0; i < state.map.tiles.length; i++) if (who.has(state.map.tiles[i].owner)) out.add(i);
  return out;
}

export function fighterSight(state: GameState, u: Unit): number {
  return Math.floor((UNITS[u.type]?.range ?? 0) * state.balance.air.revealRange);
}

/** Scouts and cavalry armies spot armies hiding in forest or jungle within their sight. */
export function isSpotter(u: Unit): boolean {
  if (UNITS[u.type]?.role === "scout") return true;
  return !!u.army && u.army.members.some((m) => UNITS[m]?.cls === "cavalry");
}

export function concealing(t: Tile): boolean {
  return t.feature === "forest" || t.feature === "jungle";
}

/**
 * Can player pid see this unit? Units in sight are visible, except armies in forest or jungle,
 * which stay hidden until one of pid's units or cities is adjacent or a scout or cavalry army sees them.
 */
export function unitVisibleTo(state: GameState, pid: number, u: Unit, visible?: Set<number>): boolean {
  if (u.owner === pid) return true;
  const vis = visible ?? visibleTiles(state, pid);
  if (!vis.has(u.tile)) return false;
  if (!u.army || !concealing(state.map.tiles[u.tile])) return true;
  const map = state.map;
  for (const x of state.units) {
    if (x.owner !== pid) continue;
    const d = distance(map, x.tile, u.tile);
    if (d <= 1) return true;
    if (UNITS[x.type]?.cls === "fighter" && d <= fighterSight(state, x)) return true;
    if (isSpotter(x) && d <= sightRange(state, x.tile) && lineOfSight(state, x.tile, u.tile)) return true;
  }
  for (const c of state.cities) if (c.owner === pid && distance(map, c.tile, u.tile) <= 1) return true;
  return false;
}
