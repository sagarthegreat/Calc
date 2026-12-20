import { UNITS, isAir, isInfluenceUnit, unitDomain } from "./content/units";
import { armyCap, armyMoves, generalName, newArmy } from "./combat";
import { distance, neighborTable, neighbors } from "./hex";
import { reveal, sightRange } from "./visibility";
import { moveCost } from "./rules";
import { isLand } from "./mapgen";
import type { GameState, Unit } from "./types";

/**
 * Whether a player's unit may enter a tile. Foreign land needs open borders (alliances grant them) or war.
 * Preachers go anywhere, as religious units do in the usual 4X ruleset; messengers need open borders.
 */
export function canEnter(state: GameState, pid: number, tile: number, unitType?: string): boolean {
  const t = state.map.tiles[tile];
  const dom = unitType ? unitDomain(unitType) : "land";
  if (dom === "air") return false;
  if (!isLand(t)) {
    // Water: ships always; land units embark once they know the embark tech. Ocean needs the ocean tech. Borders do not apply at sea.
    const nb = state.balance.naval;
    const known = state.players[pid].tech.known;
    if (dom === "land" && !known[nb.embarkTech]) return false;
    if (t.terrain === "ocean" && !known[nb.oceanTech]) return false;
    return true;
  }
  if (dom === "sea") return false;
  if (moveCost(t) === Infinity) return false;
  if (t.owner >= 0 && t.owner !== pid) {
    if (unitType && UNITS[unitType]?.role === "religious" && !state.players[pid].atWarWith.includes(t.owner)) return true;
    const owner = state.players[t.owner];
    const me = state.players[pid];
    const allied = state.alliances.some((a) => (a.a === pid && a.b === t.owner) || (a.b === pid && a.a === t.owner));
    if (!allied && !owner.openBordersTo.includes(pid) && !me.atWarWith.includes(t.owner)) return false;
  }
  return true;
}

/** A land army or civilian standing on water. */
export function isEmbarked(state: GameState, u: Unit): boolean {
  return unitDomain(u.type) === "land" && !isLand(state.map.tiles[u.tile]);
}

/** Armies cannot land from a sea region controlled by an enemy at war. */
export function landingBlocked(state: GameState, pid: number, seaTile: number): boolean {
  const r = state.map.tiles[seaTile].sea;
  if (r < 0) return false;
  const c = state.seaControl[r] ?? -1;
  return c >= 0 && c !== pid && state.players[pid].atWarWith.includes(c);
}

/**
 * Moves spent stepping from one tile to the next. Ships pay 1 per water tile. Land units pay terrain costs;
 * embarking and landing end their move, and at sea they cover `embarkedMoves` tiles per turn.
 */
export function stepCost(state: GameState, pid: number, type: string, from: number, to: number, full: number): number {
  const dom = unitDomain(type);
  if (dom === "sea") return 1;
  const tf = state.map.tiles[from];
  const tt = state.map.tiles[to];
  const lf = isLand(tf);
  const lt = isLand(tt);
  if (lf && lt) return moveCost(tt);
  if (lf) return full;
  if (lt) return landingBlocked(state, pid, from) ? Infinity : full;
  return full / state.balance.naval.embarkedMoves;
}

/** Tiles a player's units cannot pass through: foreign armies and foreign units, and enemy cities. */
export function blockedTiles(state: GameState, pid: number): Set<number> {
  const out = new Set<number>();
  for (const u of state.units) if (u.owner !== pid && !isInfluenceUnit(u.type) && !isAir(u.type)) out.add(u.tile);
  for (const c of state.cities) if (c.owner !== pid && state.players[pid].atWarWith.includes(c.owner)) out.add(c.tile);
  return out;
}

/** Tiles where entering stops movement: next to an army or city of an enemy at war (zone of control). */
export function zocTiles(state: GameState, pid: number): Set<number> {
  const out = new Set<number>();
  const enemies = state.players[pid].atWarWith;
  if (!enemies.length) return out;
  const nt = neighborTable(state.map);
  const mark = (tile: number) => {
    for (let k = 0; k < 6; k++) {
      const v = nt[tile * 6 + k];
      if (v >= 0) out.add(v);
    }
  };
  for (const u of state.units) if (u.army && enemies.includes(u.owner)) mark(u.tile);
  for (const c of state.cities) if (enemies.includes(c.owner)) mark(c.tile);
  return out;
}

/** A* over land. Returns the path excluding the start, or null when unreachable. */
export function findPath(
  state: GameState,
  pid: number,
  from: number,
  to: number,
  maxNodes = 4000,
  blocked?: Set<number>,
  unitType?: string,
): number[] | null {
  if (from === to) return [];
  if (!canEnter(state, pid, to, unitType)) return null;
  const block = blocked ?? blockedTiles(state, pid);
  if (block.has(to)) return null;
  const map = state.map;
  const nt = neighborTable(map);
  const full = UNITS[unitType ?? ""]?.moves ?? 2;
  // Sea steps of embarked units can cost a little less than 1; the plain distance heuristic is kept anyway
  // (slightly inadmissible at sea) because a weaker one made every land path search far wider.
  const hScale = 1;
  // Land units embark only to reach another landmass: within one landmass they keep to land.
  const tf = map.tiles[from];
  const tt = map.tiles[to];
  const landOnly = unitDomain(unitType ?? "") === "land" && isLand(tf) && isLand(tt) && tf.area === tt.area;
  const g = new Map<number, number>([[from, 0]]);
  const came = new Map<number, number>();
  // Binary heap of [f, tile].
  const heap: [number, number][] = [[distance(map, from, to) * hScale, from]];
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
      if (v < 0 || block.has(v) || (landOnly && !isLand(map.tiles[v])) || !canEnter(state, pid, v, unitType)) continue;
      const step = stepCost(state, pid, unitType ?? "warband", cur, v, full);
      if (step === Infinity) continue;
      const ng = gc + step;
      if (ng < (g.get(v) ?? Infinity)) {
        g.set(v, ng);
        came.set(v, cur);
        push([ng + distance(map, v, to) * hScale, v]);
      }
    }
  }
  return null;
}

export function maxMoves(u: Unit): number {
  return armyMoves(u);
}

/** Move a unit toward its target as far as its remaining moves allow. Returns true if it reached the target. */
export function advanceUnit(state: GameState, u: Unit): boolean {
  if (u.target < 0 || u.target === u.tile) {
    u.target = -1;
    return true;
  }
  if (u.army?.pinned) return false;
  const influence = isInfluenceUnit(u.type);
  const path = findPath(state, u.owner, u.tile, u.target, 4000, influence ? new Set<number>() : undefined, u.type);
  if (!path) {
    u.target = -1;
    return false;
  }
  const zoc = influence ? new Set<number>() : zocTiles(state, u.owner);
  const start = u.tile;
  for (const step of path) {
    if (u.moves <= 0) break;
    // Armies cannot end on a tile with another of their armies; merge into it when it is the destination.
    if (u.army) {
      const other = state.units.find((x) => x.id !== u.id && x.tile === step && x.army);
      if (other) {
        if (step === u.target && other.owner === u.owner && unitDomain(other.type) === unitDomain(u.type)) {
          mergeArmies(state, u, other);
          if (!state.units.includes(u)) return true;
          u.target = -1;
          return false;
        }
        const rest = path.slice(path.indexOf(step));
        const passable = rest.some((x) => !state.units.some((y) => y.id !== u.id && y.tile === x && y.army));
        if (!passable) break;
      }
    }
    if (u.type === "general") {
      const host = state.units.find((x) => x.owner === u.owner && x.tile === step && x.army && !x.army.general);
      if (host && step === u.target) {
        host.army!.general = generalName(state, u.owner);
        removeUnit(state, u.id);
        return true;
      }
    }
    const cost = stepCost(state, u.owner, u.type, u.tile, step, maxMoves(u));
    if (cost === Infinity) break;
    // Embarking and landing end the move.
    const shore = unitDomain(u.type) === "land" && isLand(state.map.tiles[u.tile]) !== isLand(state.map.tiles[step]);
    u.moves = shore ? 0 : Math.max(0, u.moves - cost);
    u.tile = step;
    if (u.army) u.army.fortify = 0;
    reveal(state, u.owner, step, sightRange(state, step));
    if (zoc.has(step)) u.moves = 0;
  }
  // An army may have passed over a friendly army; never end stacked.
  if (u.army && state.units.some((x) => x.id !== u.id && x.tile === u.tile && x.army)) {
    const back = path.slice(0, path.indexOf(u.tile)).reverse().find((x) => !state.units.some((y) => y.id !== u.id && y.tile === x && y.army));
    u.tile = back ?? start;
  }
  carryWings(state, u);
  if (u.tile === u.target) {
    u.target = -1;
    return true;
  }
  return false;
}

/** Air wings based on a carrier move with it. */
export function carryWings(state: GameState, carrier: Unit): void {
  for (const w of state.units) if (w.carrier === carrier.id) w.tile = carrier.tile;
}

/**
 * Merge army `from` into army `into` (same owner). Members beyond the cap stay in `from`.
 * A general moves over if `into` has none. Returns the number of units moved.
 */
export function mergeArmies(state: GameState, from: Unit, into: Unit): number {
  if (!from.army || !into.army || from.owner !== into.owner) return 0;
  if (unitDomain(from.type) !== unitDomain(into.type)) return 0;
  if (!into.army.general && from.army.general) {
    into.army.general = from.army.general;
    from.army.general = null;
  }
  const room = armyCap(state, into) - into.army.members.length;
  const moving = from.army.members.splice(0, Math.max(0, room));
  if (moving.length) {
    const total = into.army.members.length + moving.length;
    into.hp = Math.round((into.hp * into.army.members.length + from.hp * moving.length) / total);
    into.army.morale = Math.round((into.army.morale * into.army.members.length + from.army.morale * moving.length) / total);
    into.army.xp = Math.max(into.army.xp, from.army.xp);
    into.army.members.push(...moving);
    into.moves = Math.min(into.moves, from.moves);
  }
  if (!from.army.members.length) {
    if (from.army.general) {
      // A general with no army left walks on alone.
      from.type = "general";
      from.army = undefined;
    } else removeUnit(state, from.id);
  }
  return moving.length;
}

export function createUnit(state: GameState, owner: number, type: string, tile: number): Unit {
  const def = UNITS[type];
  const u: Unit = {
    id: state.nextUnitId++,
    owner,
    type,
    tile,
    moves: def?.moves ?? 2,
    hp: state.balance.units.maxHp,
    charges:
      type === "builder"
        ? state.balance.units.builderCharges
        : type === "messenger"
          ? state.balance.politics.messengerCharges
          : type === "preacher"
            ? state.balance.politics.preacherCharges
            : 0,
    automated: type === "builder",
    target: -1,
  };
  if (def?.role === "military") u.army = newArmy(state, [type], owner);
  // A new general takes command of an army on its tile that lacks one.
  if (def?.role === "general") {
    const host = state.units.find((x) => x.owner === owner && x.tile === tile && x.army && !x.army.general);
    if (host) {
      host.army!.general = generalName(state, owner);
      reveal(state, owner, tile, sightRange(state, tile));
      return host;
    }
  }
  state.units.push(u);
  // Ships are launched onto open water next to the city, joining a fleet there when there is room.
  if (def?.domain === "sea" && isLand(state.map.tiles[tile])) {
    const water = neighbors(state.map, tile).filter((v) => !isLand(state.map.tiles[v]));
    const fleet = water.map((v) => state.units.find((x) => x.tile === v && x.owner === owner && x.army && unitDomain(x.type) === "sea" && x.army.members.length < armyCap(state, x))).find((x) => x);
    if (fleet) {
      u.tile = fleet.tile;
      mergeArmies(state, u, fleet);
      reveal(state, owner, fleet.tile, sightRange(state, fleet.tile));
      return state.units.includes(u) ? u : fleet;
    }
    const free = water.find((v) => canEnter(state, owner, v, type) && !state.units.some((x) => x.tile === v && (x.army || x.owner !== owner))) ?? water[0];
    if (free !== undefined) u.tile = free;
    reveal(state, owner, u.tile, sightRange(state, u.tile));
    return u;
  }
  // A new unit joins an army already standing on its tile when there is room; otherwise it steps aside.
  if (u.army) {
    const host = state.units.find((x) => x.id !== u.id && x.owner === owner && x.tile === tile && x.army);
    if (host) {
      mergeArmies(state, u, host);
      if (state.units.includes(u)) {
        const free = neighbors(state.map, tile).find(
          (v) => isLand(state.map.tiles[v]) && canEnter(state, owner, v, type) && !state.units.some((x) => x.tile === v && (x.army || x.owner !== owner)) && state.map.tiles[v].owner === owner,
        );
        if (free !== undefined) u.tile = free;
      }
    }
  }
  reveal(state, owner, tile, sightRange(state, tile));
  return u;
}

export function removeUnit(state: GameState, id: number): void {
  const k = state.units.findIndex((u) => u.id === id);
  if (k >= 0) state.units.splice(k, 1);
}
