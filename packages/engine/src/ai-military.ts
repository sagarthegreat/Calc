/**
 * Military AI: army size targets, war and peace decisions, and army orders. Acts only through applyCommand.
 */
import { applyCommand, executePeace } from "./commands";
import {
  armyCap,
  atWar,
  canMakePeace,
  findWar,
  isArmy,
  isCavalryArmy,
  militaryPower,
  previewAttack,
  promotionsAvailable,
  upgradeCost,
} from "./combat";
import { BUILDINGS } from "./content/buildings";
import { isAllied, isIdeologicalWar, restlessnessMood } from "./politics";
import { threatWarBonus } from "./ai-victory";
import { originalCapital } from "./victory";
import { UNITS, type UnitClass } from "./content/units";
import { distance } from "./hex";
import { random, type RngHolder } from "./rng";
import { canBuild, citiesOf, radius } from "./rules";
import type { BuildItem, City, GameState, Player, Unit } from "./types";
import { blockedTiles, canEnter, findPath } from "./units";
import { isLand } from "./mapgen";
import { canFightOverseas, navalAi, navalBuildValue } from "./ai-naval";

const MIX: Partial<Record<UnitClass, number>> = { infantry: 0.5, ranged: 0.25, cavalry: 0.15, siege: 0.1 };

/** Land armies (fleets have their own orders in ai-naval). */
function armies(state: GameState, pid: number): Unit[] {
  return state.units.filter((u) => u.owner === pid && isArmy(u) && !UNITS[u.type]?.domain);
}

function memberCount(state: GameState, pid: number): number {
  return armies(state, pid).reduce((s, u) => s + u.army!.members.length, 0);
}

function queuedMilitary(state: GameState, pid: number): number {
  return state.cities.filter((c) => c.owner === pid && c.queue[0]?.kind === "unit" && UNITS[c.queue[0].id]?.role === "military" && !UNITS[c.queue[0].id].domain).length;
}

const cityDistCache = new WeakMap<GameState, { turn: number; cities: number; d: Map<number, number> }>();

function minCityDistance(state: GameState, a: number, b: number): number {
  let c = cityDistCache.get(state);
  if (!c || c.turn !== state.turn || c.cities !== state.cities.length) {
    c = { turn: state.turn, cities: state.cities.length, d: new Map() };
    cityDistCache.set(state, c);
  }
  const key = Math.min(a, b) * 64 + Math.max(a, b);
  const hit = c.d.get(key);
  if (hit !== undefined) return hit;
  const v = minCityDistanceRaw(state, a, b);
  c.d.set(key, v);
  return v;
}

function minCityDistanceRaw(state: GameState, a: number, b: number): number {
  let best = Infinity;
  const ac = citiesOf(state, a);
  const bc = citiesOf(state, b);
  for (const x of ac) for (const y of bc) best = Math.min(best, distance(state.map, x.tile, y.tile));
  return best;
}

/** Rivals that look dangerous: at war, or met, close and stronger. */
function threatened(state: GameState, p: Player): boolean {
  if (p.atWarWith.length) return true;
  const mine = militaryPower(state, p.id);
  return p.met.some((q) => state.players[q].alive && minCityDistance(state, p.id, q) <= 10 && militaryPower(state, q) > mine * 1.3);
}

export function desiredMembers(state: GameState, p: Player): number {
  const ai = state.balance.ai;
  const cities = citiesOf(state, p.id).length;
  if (!cities) return 0;
  let per = ai.armiesPerCity + Math.max(0, p.ideology.posture) * ai.armiesPerCityOffensive;
  if (p.atWarWith.length) per += ai.armiesPerCityAtWar;
  else if (threatened(state, p)) per += 0.4;
  return Math.max(1, Math.round(cities * per));
}

function classCounts(state: GameState, pid: number): Partial<Record<UnitClass, number>> {
  const out: Partial<Record<UnitClass, number>> = { infantry: 0, ranged: 0, cavalry: 0, siege: 0 };
  for (const u of armies(state, pid)) for (const m of u.army!.members) out[UNITS[m].cls!] = (out[UNITS[m].cls!] ?? 0) + 1;
  return out;
}

/** The newest unit of each class this city can build. */
function bestOfClass(state: GameState, city: City, cls: UnitClass): string | null {
  let best: string | null = null;
  for (const def of Object.values(UNITS)) {
    if (def.cls !== cls || !canBuild(state, city, { kind: "unit", id: def.id })) continue;
    if (!best || def.cost > UNITS[best].cost) best = def.id;
  }
  return best;
}

/**
 * Value per 100 production of a military item (units, generals, walls), on the same scale as buildValue.
 * Returns null for non-military items.
 */
export function militaryBuildValue(state: GameState, city: City, item: BuildItem): number | null {
  const p = state.players[city.owner];
  const nv = navalBuildValue(state, city, item);
  if (nv !== null) return nv;
  if (item.kind === "unit") {
    const def = UNITS[item.id];
    if (def.role === "general") {
      const leaderless = armies(state, p.id).filter((u) => !u.army!.general && u.army!.members.length >= 2).length;
      return leaderless >= 1 && (p.atWarWith.length || armies(state, p.id).length >= 3) ? 3 : -1;
    }
    if (def.role !== "military") return null;
    const want = desiredMembers(state, p);
    const have = memberCount(state, p.id) + queuedMilitary(state, p.id);
    if (have >= want) return -1;
    const counts = classCounts(state, p.id);
    const total = Math.max(1, Object.values(counts).reduce((s, x) => s + x, 0));
    const offensive = p.atWarWith.length > 0 || p.ideology.posture > 0.3;
    let wanted: UnitClass = "infantry";
    let gap = -Infinity;
    for (const cls of Object.keys(MIX) as UnitClass[]) {
      if (cls === "siege" && !offensive) continue;
      if (!bestOfClass(state, city, cls)) continue;
      const g = (MIX[cls] ?? 0) - (counts[cls] ?? 0) / total;
      if (g > gap) {
        gap = g;
        wanted = cls;
      }
    }
    if (item.id !== bestOfClass(state, city, wanted)) return -1;
    const deficit = (want - have) / want;
    return 3.5 + 4 * deficit + (p.atWarWith.length ? 3 : 0);
  }
  if (item.kind === "building" && BUILDINGS[item.id]?.wallHp) {
    const enemyNear = state.players.some(
      (q) => q.alive && q.id !== p.id && (atWar(state, p.id, q.id) || militaryPower(state, q.id) > militaryPower(state, p.id) * 1.3) &&
        citiesOf(state, q.id).some((c) => distance(state.map, c.tile, city.tile) <= 8),
    );
    if (enemyNear) return p.atWarWith.length ? 6 : 3;
    return city.buildings.includes("palace") ? 1.2 : 0.4;
  }
  return null;
}

// ---------- War and peace ----------

function wantsPeace(state: GameState, p: Player, enemy: number): number {
  const ai = state.balance.ai;
  const w = findWar(state, p.id, enemy);
  if (!w) return 0;
  const side = w.a === p.id ? 0 : 1;
  const lostCities = w.citiesLost[side] - w.citiesLost[1 - side];
  const ratio = militaryPower(state, p.id) / Math.max(1, militaryPower(state, enemy));
  return p.warWeariness / ai.peaceWeariness + (state.turn - w.since) / ai.peaceMaxWarTurns + 0.4 * lostCities - 0.5 * Math.max(0, ratio - 1);
}

/** Respond to every pending peace proposal addressed to an AI player. */
export function aiRespondPeace(state: GameState, pid: number): void {
  const p = state.players[pid];
  for (const pr of state.peaceProposals.filter((x) => x.to === pid)) {
    let v = wantsPeace(state, p, pr.from);
    v += 0.6 * pr.citiesGiven.length - 1.2 * pr.citiesAsked.length + pr.gold / 300;
    state.peaceProposals = state.peaceProposals.filter((x) => x !== pr);
    if (v >= 0.7) executePeace(state, pr);
  }
}

function considerPeace(state: GameState, p: Player): void {
  for (const e of [...p.atWarWith]) {
    if (!canMakePeace(state, p.id, e)) continue;
    if (wantsPeace(state, p, e) < 1) continue;
    const q = state.players[e];
    applyCommand(state, { type: "proposePeace", player: p.id, to: e });
    if (q.isHuman) continue; // humans answer in their turn
  }
}

function considerWar(state: GameState, p: Player, rng: RngHolder): void {
  const ai = state.balance.ai;
  if (state.turn < ai.warMinTurn || p.atWarWith.length || p.warWeariness > 10) return;
  if (p.mood < 40) return;
  // Grievances and restlessness push toward war.
  const outrage = Object.values(p.grievances).reduce((s, v) => s + v, 0);
  const pressure = Math.min(ai.warPressureMax, (outrage / 60) * ai.warGrievanceWeight + (-restlessnessMood(state, p) / 10) * ai.warRestlessWeight);
  const focusMult = p.ai.focus === "domination" ? ai.victory.dominationWarMult : 1;
  const chance = ai.warCheckChance * (0.5 + p.ideology.posture) * (1 + pressure) * focusMult;
  if (chance <= 0 || random(rng) >= chance) return;
  const mine = militaryPower(state, p.id);
  const need = ai.warPowerRatio + Math.max(0, -p.ideology.posture) * ai.warPowerRatioDefensiveExtra;
  let best = -1;
  let bestScore = 0;
  for (const q of p.met) {
    const other = state.players[q];
    if (!other.alive) continue;
    const d = minCityDistance(state, p.id, q);
    if (d > ai.warMaxDistance) continue;
    const ratio = mine / Math.max(1, militaryPower(state, q));
    if (ratio < need) continue;
    const myCap = state.cities.find((c) => c.id === p.capitalCityId);
    const target = citiesOf(state, q).sort((a, b) => distance(state.map, a.tile, myCap?.tile ?? a.tile) - distance(state.map, b.tile, myCap?.tile ?? b.tile))[0];
    if (!myCap || !target) continue;
    // Overseas wars need embarkation and a fleet to match theirs.
    const overseas = state.map.tiles[myCap.tile].area !== state.map.tiles[target.tile].area;
    if (overseas && !canFightOverseas(state, p, q)) continue;
    if (isAllied(state, p.id, q)) continue;
    const score = (overseas ? ai.naval.overseasWarMult : 1) * (ratio / (1 + d / 10)) * (1 + Math.min(1, (p.grievances[q] ?? 0) / 30)) * (isIdeologicalWar(state, p.id, q) ? 1.3 : 1) * threatWarBonus(state, q) * (p.ai.focus === "domination" && originalCapital(state, q)?.owner === q ? 1.3 : 1);
    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }
  if (best >= 0) applyCommand(state, { type: "declareWar", player: p.id, target: best });
}

// ---------- Army orders ----------

function bestAttack(state: GameState, u: Unit): { tile: number; value: number } | null {
  let best: { tile: number; value: number } | null = null;
  for (const t of radius(state.map, u.tile, 2)) {
    if (t === u.tile) continue;
    const pv = previewAttack(state, u, t);
    if (!pv.ok) continue;
    let v: number;
    if (pv.target === "civilian") v = 40;
    else if (pv.target === "army") {
      const d = state.units.find((x) => x.tile === t && x.army)!;
      v = pv.damageToDefender - pv.damageToAttacker * 1.1 + (pv.damageToDefender >= d.hp ? 30 : 0);
      if (pv.mode === "melee" && u.hp - pv.damageToAttacker < 30) v -= 40;
    } else {
      v = pv.capture ? 200 : pv.mode === "ranged" ? pv.damageToDefender + pv.wallDamage : pv.damageToDefender + pv.wallDamage * 0.5 - pv.damageToAttacker * 1.3;
      if (pv.mode === "melee" && !pv.capture && u.hp - pv.damageToAttacker < 45) v -= 60;
    }
    if (v > 0 && (!best || v > best.value)) best = { tile: t, value: v };
  }
  return best;
}

export function tryAttack(state: GameState, u: Unit): boolean {
  if (!state.units.includes(u) || u.moves <= 0 || !u.army || u.army.morale <= 0) return false;
  const a = bestAttack(state, u);
  if (!a) return false;
  return applyCommand(state, { type: "attack", player: u.owner, unit: u.id, tile: a.tile }).ok;
}

function nearestOwnCity(state: GameState, u: Unit): City | null {
  let best: City | null = null;
  for (const c of citiesOf(state, u.owner)) if (!best || distance(state.map, u.tile, c.tile) < distance(state.map, u.tile, best.tile)) best = c;
  return best;
}

function isRangedOnly(u: Unit): boolean {
  return !!u.army && u.army.members.every((m) => UNITS[m].cls === "ranged" || UNITS[m].cls === "siege");
}

/** A free tile from which this army can attack the city (adjacent for melee, 2 tiles for ranged-only armies). */
function stagingTile(state: GameState, u: Unit, city: City, blocked: Set<number>): number {
  const want = isRangedOnly(u) ? 2 : 1;
  let best = -1;
  let bestD = Infinity;
  for (const t of radius(state.map, city.tile, want)) {
    if (distance(state.map, t, city.tile) !== want) continue;
    if (!isLand(state.map.tiles[t]) || !canEnter(state, u.owner, t) || blocked.has(t)) continue;
    if (state.units.some((x) => x.id !== u.id && x.tile === t && x.army)) continue;
    const d = distance(state.map, u.tile, t);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function warTarget(state: GameState, p: Player): City | null {
  const cap = state.cities.find((c) => c.id === p.capitalCityId);
  if (!cap) return null;
  let best: City | null = null;
  let bestS = Infinity;
  for (const e of p.atWarWith) {
    // Overseas cities are targets only when we can carry the war across the sea, and cost more to reach.
    const overseasOk = canFightOverseas(state, p, e);
    for (const c of citiesOf(state, e)) {
      const overseas = state.map.tiles[c.tile].area !== state.map.tiles[cap.tile].area;
      if (overseas && !overseasOk) continue;
      const s = distance(state.map, cap.tile, c.tile) * (overseas ? 1.5 : 1) + c.hp / 40 + c.wallHp / 40;
      if (s < bestS) {
        bestS = s;
        best = c;
      }
    }
  }
  return best;
}

export function moveToward(state: GameState, u: Unit, tile: number): void {
  if (tile < 0 || tile === u.tile) return;
  applyCommand(state, { type: "moveUnit", player: u.owner, unit: u.id, to: tile });
}

function manageArmies(state: GameState, p: Player): void {
  const ai = state.balance.ai;
  const target = p.atWarWith.length ? warTarget(state, p) : null;
  const myCities = citiesOf(state, p.id);
  const garrisoned = new Set<number>();
  for (const u of armies(state, p.id)) if (myCities.some((c) => c.tile === u.tile)) garrisoned.add(u.tile);
  const capital = state.cities.find((c) => c.id === p.capitalCityId);
  let homeGuard = capital ? armies(state, p.id).find((u) => u.tile === capital.tile) : undefined;
  if (!homeGuard && capital && p.atWarWith.length) {
    homeGuard = armies(state, p.id).sort((a, b) => distance(state.map, a.tile, capital.tile) - distance(state.map, b.tile, capital.tile))[0];
  }

  for (const u of armies(state, p.id)) {
    if (!state.units.includes(u)) continue;
    // 1. Strike what is in reach.
    tryAttack(state, u);
    if (!state.units.includes(u) || u.moves <= 0) continue;
    if (u.army!.pinned) continue;
    // 2. Fall back to heal.
    if (u.hp < ai.retreatHp || u.army!.morale < ai.retreatMorale) {
      const c = nearestOwnCity(state, u);
      if (c && c.tile !== u.tile) {
        const free = !state.units.some((x) => x.id !== u.id && x.tile === c.tile && x.army);
        moveToward(state, u, free ? c.tile : stagingNear(state, u, c.tile));
      }
      continue;
    }
    // 3. War: march on the target city.
    if (target && u !== homeGuard) {
      const blocked = blockedTiles(state, p.id);
      const st = stagingTile(state, u, target, blocked);
      if (st >= 0) moveToward(state, u, st);
      else moveToward(state, u, stagingNear(state, u, target.tile));
      tryAttack(state, u);
      continue;
    }
    // 4. Peace (or home guard): garrison an empty city, the most exposed first.
    if (myCities.some((c) => c.tile === u.tile)) continue;
    const open = myCities.filter((c) => !garrisoned.has(c.tile));
    if (open.length) {
      const c = open.sort((a, b) => distance(state.map, u.tile, a.tile) - distance(state.map, u.tile, b.tile))[0];
      garrisoned.add(c.tile);
      moveToward(state, u, c.tile);
      continue;
    }
    // Merge with a nearby army that has room.
    const host = armies(state, p.id).find(
      (x) => x.id !== u.id && distance(state.map, x.tile, u.tile) <= 4 && x.army!.members.length + u.army!.members.length <= armyCap(state, x),
    );
    if (host) moveToward(state, u, host.tile);
  }

  // Generals join the largest army without one.
  for (const g of state.units.filter((x) => x.owner === p.id && x.type === "general" && !x.army)) {
    const host = armies(state, p.id).filter((x) => !x.army!.general).sort((a, b) => b.army!.members.length - a.army!.members.length)[0];
    if (!host) continue;
    if (host.tile === g.tile) applyCommand(state, { type: "mergeArmy", player: p.id, unit: g.id, into: host.id });
    else moveToward(state, g, host.tile);
  }
}

/** A free tile near `tile` to stand on. */
function stagingNear(state: GameState, u: Unit, tile: number): number {
  const blocked = blockedTiles(state, u.owner);
  for (let r = 1; r <= 3; r++) {
    let best = -1;
    let bestD = Infinity;
    for (const t of radius(state.map, tile, r)) {
      if (distance(state.map, t, tile) !== r || !isLand(state.map.tiles[t]) || !canEnter(state, u.owner, t) || blocked.has(t)) continue;
      if (state.units.some((x) => x.id !== u.id && x.tile === t && x.army)) continue;
      const d = distance(state.map, u.tile, t);
      if (d < bestD && findPath(state, u.owner, u.tile, t, 1500, blocked)) {
        bestD = d;
        best = t;
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

function upgradesAndPromotions(state: GameState, p: Player): void {
  const reserve = state.balance.ai.goldReserve;
  const enemyCavalry = p.atWarWith.some((e) => armies(state, e).some((u) => isCavalryArmy(u)));
  for (const u of state.units.filter((x) => x.owner === p.id && isArmy(x))) {
    for (const promo of promotionsAvailable(state, u).slice(0, 1)) {
      const lead = UNITS[u.army!.members[0]].cls;
      const pick = promotionsAvailable(state, u).includes("pikes") && enemyCavalry ? "pikes" : lead === "infantry" ? "entrenched" : "drilled";
      applyCommand(state, { type: "promote", player: p.id, unit: u.id, promotion: promotionsAvailable(state, u).includes(pick) ? pick : promo });
    }
    const cost = upgradeCost(state, u);
    if (cost > 0 && p.gold - cost > reserve + (p.atWarWith.length ? 0 : 80)) applyCommand(state, { type: "upgradeArmy", player: p.id, unit: u.id });
  }
}

export function militaryAi(state: GameState, p: Player, rng: RngHolder): void {
  aiRespondPeace(state, p.id);
  considerPeace(state, p);
  considerWar(state, p, rng);
  manageArmies(state, p);
  navalAi(state, p);
  upgradesAndPromotions(state, p);
}

