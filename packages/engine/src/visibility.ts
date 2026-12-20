import { radius } from "./rules";
import type { GameState } from "./types";

export function sightRange(state: GameState, tile: number): number {
  return state.map.tiles[tile].hills ? 3 : 2;
}

export function reveal(state: GameState, pid: number, tile: number, r: number): void {
  const ex = state.players[pid]?.explored;
  if (!ex) return;
  for (const i of radius(state.map, tile, r)) ex[i] = 1;
}

/** Tiles currently in sight of a player's units and cities (allies share vision in a later milestone). */
export function visibleTiles(state: GameState, pid: number): Set<number> {
  const out = new Set<number>();
  for (const u of state.units) if (u.owner === pid) for (const i of radius(state.map, u.tile, sightRange(state, u.tile))) out.add(i);
  for (const c of state.cities) if (c.owner === pid) for (const i of radius(state.map, c.tile, 3)) out.add(i);
  for (let i = 0; i < state.map.tiles.length; i++) if (state.map.tiles[i].owner === pid) out.add(i);
  return out;
}
