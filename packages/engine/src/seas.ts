/**
 * Sea regions (milestone 7). Every body of water is split into regions of roughly
 * balance.naval.regionTiles tiles. Fleets fight for control of a region; control
 * protects your sea trade routes through it and blockades enemy ports on it.
 */
import { distance, neighbors } from "./hex";
import { isLand } from "./mapgen";
import { hashInts } from "./rng";
import type { GameMap, GameState, SeaRegion } from "./types";

const FIRST = ["Amber", "Gray", "Salt", "Windward", "Quiet", "Iron", "Coral", "Storm", "Pearl", "Mist", "Copper", "Long", "Silver", "Dark", "Sunlit", "Jade"];
const SECOND = ["Sea", "Gulf", "Reach", "Deep", "Sound", "Bight", "Straits", "Waters"];

/** Split water into regions: small bodies stay whole, large ones are cut around spread-out seeds. */
export function assignSeaRegions(map: GameMap, regionTiles: number): void {
  const tiles = map.tiles;
  for (const t of tiles) t.sea = -1;
  const seas: SeaRegion[] = [];
  const used = new Set<string>();
  const seen = new Uint8Array(tiles.length);
  for (let i = 0; i < tiles.length; i++) {
    if (seen[i] || isLand(tiles[i])) continue;
    // Collect one connected body of water.
    const body: number[] = [];
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const cur = stack.pop()!;
      body.push(cur);
      for (const v of neighbors(map, cur)) {
        if (!seen[v] && !isLand(tiles[v])) {
          seen[v] = 1;
          stack.push(v);
        }
      }
    }
    body.sort((a, b) => a - b);
    const k = Math.max(1, Math.round(body.length / regionTiles));
    // Farthest-point seeds, then a multi-source flood so every region is connected.
    const seeds = [body[0]];
    while (seeds.length < k) {
      let best = body[0];
      let bestD = -1;
      for (const t of body) {
        const d = Math.min(...seeds.map((s) => distance(map, s, t)));
        if (d > bestD) {
          bestD = d;
          best = t;
        }
      }
      seeds.push(best);
    }
    const base = seas.length;
    const queue: number[] = [];
    seeds.forEach((s, j) => {
      tiles[s].sea = base + j;
      queue.push(s);
    });
    for (let q = 0; q < queue.length; q++) {
      const cur = queue[q];
      for (const v of neighbors(map, cur)) {
        if (tiles[v].sea < 0 && !isLand(tiles[v])) {
          tiles[v].sea = tiles[cur].sea;
          queue.push(v);
        }
      }
    }
    const lake = body.every((t) => tiles[t].terrain === "lake");
    for (let j = 0; j < seeds.length; j++) {
      const id = base + j;
      const h = hashInts(map.width, map.height, id, seeds[j]);
      const size = body.filter((t) => tiles[t].sea === id).length;
      // Every region gets a distinct name: step through the combinations from a hashed start.
      let name = "";
      for (let k = 0; k < FIRST.length * SECOND.length && (!name || used.has(name)); k++) {
        const f = FIRST[(h + k) % FIRST.length];
        name = lake ? `${f} Lake` : `${f} ${SECOND[((h >>> 8) + Math.floor((h % FIRST.length + k) / FIRST.length)) % SECOND.length]}`;
      }
      for (let n = 2; used.has(name); n++) name = `${name.replace(/ \d+$/, "")} ${n}`;
      used.add(name);
      seas.push({ id, name, size, center: seeds[j], lake });
    }
  }
  map.seas = seas;
  adjCache.delete(map);
}

const adjCache = new WeakMap<GameMap, number[][]>();

/** Region adjacency (regions touching across water). */
export function seaAdjacency(map: GameMap): number[][] {
  let adj = adjCache.get(map);
  if (adj) return adj;
  const sets = map.seas.map(() => new Set<number>());
  for (let i = 0; i < map.tiles.length; i++) {
    const a = map.tiles[i].sea;
    if (a < 0) continue;
    for (const v of neighbors(map, i)) {
      const b = map.tiles[v].sea;
      if (b >= 0 && b !== a) sets[a].add(b);
    }
  }
  adj = sets.map((s) => [...s].sort((x, y) => x - y));
  adjCache.set(map, adj);
  return adj;
}

/** Regions next to a land tile (a port's waters). */
export function portRegions(map: GameMap, tile: number): number[] {
  const out = new Set<number>();
  for (const v of neighbors(map, tile)) if (map.tiles[v].sea >= 0) out.add(map.tiles[v].sea);
  return [...out].sort((a, b) => a - b);
}

/** Shortest chain of regions from any of `from` to any of `to` (BFS on the region graph), or null. */
export function seaPath(map: GameMap, from: number[], to: number[]): number[] | null {
  if (!from.length || !to.length) return null;
  const adj = seaAdjacency(map);
  const goal = new Set(to);
  const prev = new Map<number, number>();
  const queue = [...from];
  for (const f of from) prev.set(f, -1);
  for (let q = 0; q < queue.length; q++) {
    const cur = queue[q];
    if (goal.has(cur)) {
      const path: number[] = [];
      for (let c = cur; c >= 0; c = prev.get(c)!) path.push(c);
      return path.reverse();
    }
    for (const v of adj[cur]) {
      if (prev.has(v)) continue;
      prev.set(v, cur);
      queue.push(v);
    }
  }
  return null;
}

export function seaName(state: GameState, id: number): string {
  return state.map.seas[id]?.name ?? "open sea";
}
