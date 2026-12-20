/**
 * Naval and air AI: what ships and wings to build, where fleets sail (contest, blockade, raid, escort,
 * patrol) and what wings strike. Acts only through applyCommand.
 */
import { applyCommand } from "./commands";
import { atWar, isArmy, posture } from "./combat";
import { UNITS, isAir, unitDomain, type UnitClass } from "./content/units";
import { distance } from "./hex";
import { isLand } from "./mapgen";
import { capitalOf, routePath, routeRaiders } from "./naval";
import { isAllied } from "./politics";
import { airWingsAt, canBuild, citiesOf, isCoastal, radius } from "./rules";
import { portRegions } from "./seas";
import { isFighter, previewStrike, rebaseTargets, wingReady, wingRange, type StrikeTarget } from "./air";
import type { BuildItem, City, GameState, Player, Unit } from "./types";
import { blockedTiles, canEnter } from "./units";
import { moveToward, tryAttack } from "./ai-military";

export function fleets(state: GameState, pid: number): Unit[] {
  return state.units.filter((u) => u.owner === pid && isArmy(u) && unitDomain(u.type) === "sea");
}

export function wings(state: GameState, pid: number): Unit[] {
  return state.units.filter((u) => u.owner === pid && isAir(u.type));
}

function fleetClass(u: Unit): UnitClass {
  const order: UnitClass[] = ["carrier", "raider", "escort", "fleet"];
  for (const c of order) if (u.army!.members.some((m) => UNITS[m].cls === c)) return c;
  return "fleet";
}

function seaPower(state: GameState, pid: number): number {
  let s = 0;
  for (const u of fleets(state, pid)) for (const m of u.army!.members) s += UNITS[m].strength ?? 0;
  return s;
}

/** An enemy whose nearest city is on another landmass from our capital. */
export function isOverseas(state: GameState, p: Player, q: number): boolean {
  const cap = capitalOf(state, p.id);
  if (!cap) return false;
  const area = state.map.tiles[cap.tile].area;
  return !citiesOf(state, q).some((c) => state.map.tiles[c.tile].area === area);
}

/** Can this civ carry a war across the sea: embarkation known and a fleet at least close to the target's? */
export function canFightOverseas(state: GameState, p: Player, q: number): boolean {
  const nb = state.balance.naval;
  if (!p.tech.known[nb.embarkTech]) return false;
  const mine = seaPower(state, p.id);
  return mine > 0 && mine >= seaPower(state, q) * state.balance.ai.naval.overseasFleetRatio;
}

/** Rival this civ would harass with privateers in peacetime, or -1. */
function privateerTarget(state: GameState, p: Player): number {
  const an = state.balance.ai.naval;
  if (p.ideology.posture < an.privateerPosture) return -1;
  let best = -1;
  let bestG = an.privateerGrievance;
  for (const q of p.met) {
    if (!state.players[q].alive || atWar(state, p.id, q) || isAllied(state, p.id, q)) continue;
    const g = p.grievances[q] ?? 0;
    if (g > bestG && state.trade.some((t) => (t.a === q || t.b === q) && t.a !== p.id && t.b !== p.id && routePath(state, t).kind === "sea")) {
      bestG = g;
      best = q;
    }
  }
  return best;
}

function newestOfClass(state: GameState, city: City, cls: UnitClass, privateer = false): string | null {
  let best: string | null = null;
  for (const def of Object.values(UNITS)) {
    if (def.cls !== cls || !!def.privateer !== privateer || !canBuild(state, city, { kind: "unit", id: def.id })) continue;
    if (!best || def.cost > UNITS[best].cost) best = def.id;
  }
  return best;
}

function queued(state: GameState, pid: number, f: (id: string) => boolean): number {
  return state.cities.filter((c) => c.owner === pid && c.queue[0]?.kind === "unit" && f(c.queue[0].id)).length;
}

/** Value per 100 production of a ship or air wing, or null for anything else. */
export function navalBuildValue(state: GameState, city: City, item: BuildItem): number | null {
  if (item.kind !== "unit") return null;
  const def = UNITS[item.id];
  if (!def || (def.domain !== "sea" && def.domain !== "air")) return null;
  const p = state.players[city.owner];
  const an = state.balance.ai.naval;
  const atWarNow = p.atWarWith.length > 0;
  if (def.domain === "sea") {
    const coastal = citiesOf(state, p.id).filter((c) => isCoastal(state, c.tile)).length;
    if (!coastal) return -1;
    const overseasWar = p.atWarWith.some((e) => isOverseas(state, p, e));
    let want = Math.round(coastal * (atWarNow ? an.shipsPerCoastalCityAtWar : an.shipsPerCoastalCity));
    if (overseasWar) want = Math.max(want, an.overseasWarShips);
    const priv = privateerTarget(state, p);
    const ships = fleets(state, p.id);
    const count = (cls: UnitClass, pr?: boolean) =>
      ships.reduce((s, u) => s + u.army!.members.filter((m) => UNITS[m].cls === cls && (pr === undefined || !!UNITS[m].privateer === pr)).length, 0) +
      queued(state, p.id, (id) => UNITS[id]?.cls === cls && (pr === undefined || !!UNITS[id].privateer === pr));
    // Privateers are wanted on their own account, only against a rival we hold a grudge against.
    if (def.privateer) {
      if (priv < 0 || count("raider", true) >= an.maxPrivateers || item.id !== newestOfClass(state, city, "raider", true)) return -1;
      return an.shipValue;
    }
    const have = count("fleet") + count("escort") + count("raider", false) + count("carrier");
    if (have >= want) return -1;
    const mix = an.mix as Record<string, number>;
    const total = Math.max(1, have);
    let wanted: UnitClass = "fleet";
    let gap = -Infinity;
    for (const cls of Object.keys(mix) as UnitClass[]) {
      if (cls === "raider" && !atWarNow) continue;
      if (cls === "escort" && count("escort") >= an.maxEscorts) continue;
      if (!newestOfClass(state, city, cls)) continue;
      const g = mix[cls] - count(cls, cls === "raider" ? false : undefined) / total;
      if (g > gap) {
        gap = g;
        wanted = cls;
      }
    }
    // One carrier once we have bombers and an overseas war.
    if (def.cls === "carrier") return overseasWar && wings(state, p.id).length && !count("carrier") ? an.shipValue + 1 : -1;
    if (item.id !== newestOfClass(state, city, wanted)) return -1;
    return an.shipValue + (atWarNow ? an.shipValueAtWar : 0) + (2 * (want - have)) / Math.max(1, want);
  }
  // Air wings.
  const threatened = atWarNow || p.met.some((q) => state.players[q].alive && wings(state, q).length > wings(state, p.id).length);
  if (!threatened) return -1;
  const cities = citiesOf(state, p.id).length;
  const want = Math.round(cities * (atWarNow ? an.wingsPerCityAtWar : an.wingsPerCity));
  const mine = wings(state, p.id);
  const have = mine.length + queued(state, p.id, (id) => isAir(id));
  if (have >= want || airWingsAt(state, city.tile) >= state.balance.naval.airSlotsPerCity) return -1;
  const share = posture(p) < 0 ? an.fighterShareDefensive : an.fighterShare;
  const fighters = mine.filter((w) => isFighter(w)).length + queued(state, p.id, (id) => UNITS[id]?.cls === "fighter");
  const wantCls: UnitClass = fighters < have * share || !newestOfClass(state, city, "bomber") ? "fighter" : "bomber";
  if (item.id !== newestOfClass(state, city, wantCls)) return -1;
  return an.airValue + (atWarNow ? 2 : 0);
}

// ---------- Fleet orders ----------

/** A free water tile in a region, nearest to `near`. */
function freeTileIn(state: GameState, u: Unit, region: number, near: number): number {
  const blocked = blockedTiles(state, u.owner);
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < state.map.tiles.length; i++) {
    if (state.map.tiles[i].sea !== region || blocked.has(i) || !canEnter(state, u.owner, i, u.type)) continue;
    if (state.units.some((x) => x.id !== u.id && x.tile === i && x.army)) continue;
    const d = distance(state.map, near, i) * 2 + distance(state.map, u.tile, i);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Water next to one of our cities: where a fleet rests and mends. */
function portTile(state: GameState, u: Unit): number {
  let best = -1;
  let bd = Infinity;
  for (const c of citiesOf(state, u.owner)) {
    for (const t of radius(state.map, c.tile, 1)) {
      if (isLand(state.map.tiles[t]) || !canEnter(state, u.owner, t, u.type)) continue;
      if (state.units.some((x) => x.id !== u.id && x.tile === t && x.army)) continue;
      const d = distance(state.map, u.tile, t);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
  }
  return best;
}

/** Enemy port region to contest: next to the enemy city nearest our capital. */
function enemyPortRegion(state: GameState, p: Player): { region: number; city: City } | null {
  const cap = capitalOf(state, p.id);
  if (!cap) return null;
  let best: { region: number; city: City } | null = null;
  let bd = Infinity;
  for (const e of p.atWarWith) {
    for (const c of citiesOf(state, e)) {
      const regs = portRegions(state.map, c.tile);
      if (!regs.length) continue;
      const d = distance(state.map, cap.tile, c.tile);
      if (d < bd) {
        bd = d;
        best = { region: regs[0], city: c };
      }
    }
  }
  return best;
}

/** Region on a route of a rival (enemy at war, or privateer target) with no escort of theirs. */
function raidRegion(state: GameState, p: Player, u: Unit, victims: number[]): number {
  let best = -1;
  let bd = Infinity;
  for (const t of state.trade) {
    if (t.a === p.id || t.b === p.id || !(victims.includes(t.a) || victims.includes(t.b))) continue;
    const path = routePath(state, t);
    if (path.kind !== "sea") continue;
    for (const r of path.regions) {
      const escorted = state.units.some((x) => (x.owner === t.a || x.owner === t.b) && isArmy(x) && state.map.tiles[x.tile].sea === r && x.army!.members.some((m) => UNITS[m].cls === "escort"));
      if (escorted) continue;
      const d = distance(state.map, u.tile, state.map.seas[r].center);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
  }
  return best;
}

/** One of our sea routes that is being raided (or merely exposed), for escorts. */
function escortRegion(state: GameState, p: Player, u: Unit, claimed: Set<number>): number {
  let best = -1;
  let bv = -Infinity;
  for (const t of state.trade) {
    if (t.a !== p.id && t.b !== p.id) continue;
    const path = routePath(state, t);
    if (path.kind !== "sea") continue;
    const raided = t.raided && t.raided.turn >= state.turn - 3 ? 10 : 0;
    for (const r of path.regions) {
      if (claimed.has(r)) continue;
      const v = raided - distance(state.map, u.tile, state.map.seas[r].center) / 10;
      if (v > bv) {
        bv = v;
        best = r;
      }
    }
  }
  return best;
}

function manageFleets(state: GameState, p: Player): void {
  const an = state.balance.ai.naval;
  const front = enemyPortRegion(state, p);
  const priv = privateerTarget(state, p);
  const claimed = new Set<number>();
  for (const u of fleets(state, p.id)) {
    if (!state.units.includes(u)) continue;
    tryAttack(state, u);
    if (!state.units.includes(u) || u.moves <= 0) continue;
    if (u.hp < an.retreatHp) {
      const t = portTile(state, u);
      if (t >= 0) moveToward(state, u, t);
      continue;
    }
    const cls = fleetClass(u);
    let region = -1;
    let near = u.tile;
    if (cls === "raider") {
      const privateer = u.army!.members.every((m) => UNITS[m].privateer);
      const victims = p.atWarWith.length ? [...p.atWarWith] : privateer && priv >= 0 ? [priv] : [];
      if (victims.length) region = raidRegion(state, p, u, victims);
    } else if (cls === "escort") {
      region = escortRegion(state, p, u, claimed);
      if (region >= 0) claimed.add(region);
    }
    if (region < 0 && front && cls !== "raider") {
      region = front.region;
      near = front.city.tile;
    }
    if (region >= 0) {
      if (state.map.tiles[u.tile].sea === region && region !== front?.region) continue;
      const t = freeTileIn(state, u, region, near);
      if (t >= 0) moveToward(state, u, t);
    } else if (!citiesOf(state, p.id).some((c) => distance(state.map, c.tile, u.tile) <= 1)) {
      const t = portTile(state, u);
      if (t >= 0) moveToward(state, u, t);
    }
    tryAttack(state, u);
  }
}

// ---------- Air orders ----------

/** Pick and fly the best strike for a wing, if any is worth the risk. Used for AI wings and automated human wings. */
export function autoStrike(state: GameState, u: Unit): boolean {
  if (!wingReady(state, u)) return false;
  const p = state.players[u.owner];
  if (!p.atWarWith.length) return false;
  const an = state.balance.ai.naval;
  const enemyBombers = p.atWarWith.some((e) => wings(state, e).some((w) => !isFighter(w)));
  // Fighters stand ready to intercept while the enemy has bombers.
  if (isFighter(u) && enemyBombers) return false;
  let best: { target: StrikeTarget; value: number } | null = null;
  const consider = (target: StrikeTarget, base: (pv: ReturnType<typeof previewStrike>) => number) => {
    const pv = previewStrike(state, u, target);
    if (!pv.ok) return;
    if (pv.interceptLoss >= u.hp * an.strikeMaxLossShare) return;
    const v = base(pv) - pv.interceptLoss;
    if (v > 0 && (!best || v > best.value)) best = { target, value: v };
  };
  const range = wingRange(u);
  for (const x of state.units) {
    if (!isArmy(x) || !p.atWarWith.includes(x.owner) || distance(state.map, u.tile, x.tile) > range) continue;
    consider({ kind: "tile", tile: x.tile }, (pv) => pv.damage + (pv.damage >= x.hp ? 30 : 0) + pv.moraleLoss);
  }
  if (!isFighter(u)) {
    for (const c of state.cities) {
      if (!p.atWarWith.includes(c.owner) || distance(state.map, u.tile, c.tile) > range) continue;
      consider({ kind: "tile", tile: c.tile }, (pv) => (pv.damage + pv.wallDamage) * an.cityStrikeWeight);
    }
    state.trade.forEach((t, k) => {
      if (!p.atWarWith.includes(t.a) && !p.atWarWith.includes(t.b)) return;
      if (t.cutUntil !== undefined && t.cutUntil >= state.turn) return;
      if (routeRaiders(state, t).some((r) => r.pid === p.id)) return;
      consider({ kind: "route", trade: k }, () => an.routeStrikeValue);
    });
    for (const i of radius(state.map, u.tile, range)) {
      const t = state.map.tiles[i];
      if (!t.improvement || t.pillaged || !t.resource || !p.atWarWith.includes(t.owner)) continue;
      consider({ kind: "tile", tile: i }, () => an.luxuryStrikeValue);
    }
  }
  const pick = best as { target: StrikeTarget; value: number } | null;
  if (!pick) return false;
  return applyCommand(state, { type: "strike", player: u.owner, unit: u.id, target: pick.target }).ok;
}

/** Move an idle wing toward the front: the city of ours nearest an enemy city, if it has a free slot. */
function rebaseForward(state: GameState, u: Unit): void {
  const p = state.players[u.owner];
  if (!p.atWarWith.length || !wingReady(state, u)) return;
  const enemyCities = p.atWarWith.flatMap((e) => citiesOf(state, e));
  if (!enemyCities.length) return;
  const gap = (tile: number) => Math.min(...enemyCities.map((c) => distance(state.map, tile, c.tile)));
  const here = gap(u.tile);
  if (here <= wingRange(u)) return;
  const opts = rebaseTargets(state, u).filter((o) => o.carrier === undefined && gap(o.tile) < here);
  if (!opts.length) return;
  opts.sort((a, b) => gap(a.tile) - gap(b.tile));
  applyCommand(state, { type: "rebase", player: u.owner, unit: u.id, tile: opts[0].tile });
}

function manageWings(state: GameState, p: Player): void {
  // Bombers first, so fighters that would have escorted are still ready.
  const list = wings(state, p.id).sort((a, b) => Number(isFighter(a)) - Number(isFighter(b)));
  for (const u of list) {
    if (!state.units.includes(u)) continue;
    if (!autoStrike(state, u)) rebaseForward(state, u);
  }
}

export function navalAi(state: GameState, p: Player): void {
  manageFleets(state, p);
  manageWings(state, p);
}
