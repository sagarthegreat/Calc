/**
 * Unit automation (no micromanagement): automated builders pick and improve tiles on their own.
 * Used for AI players and for human units with automation on.
 */
import { isAir } from "./content/units";
import { autoStrike } from "./ai-naval";
import { addEvent } from "./cityops";
import { IMPROVEMENTS, RESOURCES } from "./content/terrain";
import { distance } from "./hex";
import { bestImprovementFor } from "./rules";
import type { GameState, Unit } from "./types";
import { advanceUnit, findPath, removeUnit } from "./units";

export function doImprove(state: GameState, u: Unit): boolean {
  const p = state.players[u.owner];
  const t = state.map.tiles[u.tile];
  if (t.owner !== u.owner || u.charges <= 0 || u.moves <= 0) return false;
  if (t.pillaged && t.improvement) {
    t.pillaged = false;
  } else {
    const imp = bestImprovementFor(state, u.tile, p);
    if (!imp) return false;
    t.improvement = imp;
    if (imp === "mine" || imp === "farm") {
      if (t.feature === "jungle" || t.feature === "forest" || t.feature === "marsh") {
        if (!(t.resource && RESOURCES[t.resource].on.feature?.includes(t.feature))) t.feature = null;
      }
    }
    addEvent(state, u.owner, "improve", `Built ${IMPROVEMENTS[imp].name}`, u.tile);
  }
  u.charges--;
  u.moves = 0;
  if (u.charges <= 0) removeUnit(state, u.id);
  return true;
}

function improvementScore(state: GameState, i: number, u: Unit): number {
  const t = state.map.tiles[i];
  if (t.pillaged && t.improvement) return 6;
  const p = state.players[u.owner];
  const imp = bestImprovementFor(state, i, p);
  if (!imp) return -1;
  let s = 2;
  if (t.resource) {
    const cls = RESOURCES[t.resource].cls;
    s = cls === "luxury" ? 10 : cls === "strategic" ? 4 : 3;
  }
  const city = state.cities.find((c) => c.id === t.cityId);
  if (city && city.workedTiles.includes(i)) s += 1.5;
  return s;
}

export function automateBuilder(state: GameState, u: Unit, claimed: Set<number>): void {
  if (u.moves <= 0) return;
  if (u.target >= 0 && !claimed.has(u.target) && improvementScore(state, u.target, u) > 0) {
    claimed.add(u.target);
  } else {
    let best = -1;
    let bestS = 0;
    for (let i = 0; i < state.map.tiles.length; i++) {
      const t = state.map.tiles[i];
      if (t.owner !== u.owner || claimed.has(i)) continue;
      const s0 = improvementScore(state, i, u);
      if (s0 <= 0) continue;
      const s = s0 - distance(state.map, u.tile, i) * 0.35;
      if (s > bestS) {
        bestS = s;
        best = i;
      }
    }
    if (best < 0) return;
    if (best !== u.tile && !findPath(state, u.owner, u.tile, best)) {
      claimed.add(best);
      return;
    }
    u.target = best;
    claimed.add(best);
  }
  if (u.tile !== u.target) advanceUnit(state, u);
  if (u.tile === u.target || u.target < 0) {
    if (u.moves > 0) doImprove(state, u);
    u.target = -1;
  }
}

/** Run automation for automated units of players matching the filter. */
export function automateUnits(state: GameState, filter: (pid: number) => boolean): void {
  const claimedBy = new Map<number, Set<number>>();
  for (const u of [...state.units]) {
    if (!u.automated || !filter(u.owner)) continue;
    // Automated air wings strike the best target in range each turn.
    if (isAir(u.type)) {
      autoStrike(state, u);
      continue;
    }
    if (u.type !== "builder") continue;
    if (!claimedBy.has(u.owner)) claimedBy.set(u.owner, new Set());
    automateBuilder(state, u, claimedBy.get(u.owner)!);
  }
}
