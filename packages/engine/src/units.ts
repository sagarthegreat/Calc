import { UNITS } from "./content/units";
import { distance, neighborTable } from "./hex";
import { reveal, sightRange } from "./visibility";
import { moveCost } from "./rules";
import type { GameState, Unit } from "./types";

export function canEnter(state: GameState, pid: number, tile: number): boolean {
  const t = state.map.tiles[tile];
  if (moveCost(t) === Infinity) return false;
  if (t.owner >= 0 && t.owner !== pid) {
    const owner = state.players[t.owner];
    const me = state.players[pid];
    if (!owner.openBordersTo.includes(pid) && !me.atWarWith.includes(t.owner)) return false;
  }
  return true;
}

/** A* over land. Returns the path excluding the start, or null when unreachable. */
export function findPath(state: GameState, pid: number, from: number, to: number, maxNodes = 4000): number[] | null {
  if (from === to) return [];
  if (!canEnter(state, pid, to)) return null;
  const map = state.map;
  const nt = neighborTable(map);
  const g = new Map<number, number>([[from, 0]]);
  const came = new Map<number, number>();
  // Binary heap of [f, tile].
  const heap: [number, number][] = [[distance(map, from, to), from]];
  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  let expanded = 0;
  while (heap.length) {
    const [, cur] = pop();
    if (cur === to) {
      const path: number[] = [];
      let c = to;
      while (c !== from) {
        path.push(c);
        c = came.get(c)!;
      }
      return path.reverse();
    }
    if (++expanded > maxNodes) return null;
    const gc = g.get(cur)!;
    for (let k = 0; k < 6; k++) {
      const v = nt[cur * 6 + k];
      if (v < 0 || !canEnter(state, pid, v)) continue;
      const ng = gc + moveCost(map.tiles[v]);
      if (ng < (g.get(v) ?? Infinity)) {
        g.set(v, ng);
        came.set(v, cur);
        push([ng + distance(map, v, to), v]);
      }
    }
  }
  return null;
}

export function maxMoves(u: Unit): number {
  return UNITS[u.type]?.moves ?? 2;
}

/** Move a unit toward its target as far as its remaining moves allow. Returns true if it reached the target. */
export function advanceUnit(state: GameState, u: Unit): boolean {
  if (u.target < 0 || u.target === u.tile) {
    u.target = -1;
    return true;
  }
  const path = findPath(state, u.owner, u.tile, u.target);
  if (!path) {
    u.target = -1;
    return false;
  }
  for (const step of path) {
    if (u.moves <= 0) break;
    const cost = moveCost(state.map.tiles[step]);
    u.moves = Math.max(0, u.moves - cost);
    u.tile = step;
    reveal(state, u.owner, step, sightRange(state, step));
  }
  if (u.tile === u.target) {
    u.target = -1;
    return true;
  }
  return false;
}

export function createUnit(state: GameState, owner: number, type: string, tile: number): Unit {
  const u: Unit = {
    id: state.nextUnitId++,
    owner,
    type,
    tile,
    moves: UNITS[type]?.moves ?? 2,
    hp: state.balance.units.maxHp,
    charges: type === "builder" ? state.balance.units.builderCharges : 0,
    automated: type === "builder",
    target: -1,
  };
  state.units.push(u);
  reveal(state, owner, tile, sightRange(state, tile));
  return u;
}

export function removeUnit(state: GameState, id: number): void {
  const k = state.units.findIndex((u) => u.id === id);
  if (k >= 0) state.units.splice(k, 1);
}
