/**
 * Air wings: based in a city or on a carrier, each acts once per turn within its range.
 *
 * One-sentence rules (shown as tooltips in the client):
 * - Air wings: based in one of your cities or on a carrier; each turn a wing either strikes one target in range or stands ready to intercept.
 * - Strikes: hit an army (damage and morale), a city (damage; offensive civs' nearby armies gain morale), a luxury improvement (pillaged) or a trade route (cut for the turn).
 * - Interception: an enemy fighter in range that has not acted this turn meets every strike; an escort fighter of yours in range halves the loss.
 * - Fighters reveal hidden armies within their range.
 * - Defensive civs that are bombed build weariness and lose morale far more slowly.
 */
import { UNITS, isAir } from "./content/units";
import { RESOURCES } from "./content/terrain";
import { addEvent } from "./cityops";
import {
  armyAt,
  atWar,
  changeMorale,
  cityStrength,
  damage,
  damageArmy,
  defendingArmyStrength,
  isArmy,
  addWeariness,
  posture,
  recordLosses,
  removeUnitById,
  roll,
} from "./combat";
import { distance } from "./hex";
import { routePath } from "./naval";
import { airWingsAt } from "./rules";
import type { GameState, TradeAgreement, Unit } from "./types";
import { unitVisibleTo } from "./visibility";

export type StrikeTarget = { kind: "tile"; tile: number } | { kind: "route"; trade: number };

export interface StrikePreview {
  ok: boolean;
  error?: string;
  kind: "army" | "city" | "luxury" | "route" | "none";
  targetOwner: number;
  /** Expected damage to the army or city (before the ±20% roll). */
  damage: number;
  wallDamage: number;
  moraleLoss: number;
  /** The enemy fighter that would intercept, if any, and the expected damage it deals to this wing. */
  interceptor: number;
  interceptLoss: number;
  /** Your fighter that would escort (halving the loss), if any. */
  escort: number;
  label: string;
}

export function wingRange(u: Unit): number {
  return UNITS[u.type]?.range ?? 0;
}

export function isFighter(u: Unit): boolean {
  return UNITS[u.type]?.cls === "fighter";
}

export function wingReady(state: GameState, u: Unit): boolean {
  return isAir(u.type) && u.strikeTurn !== state.turn;
}

/** Strength of a wing after damage. */
function wingStrength(state: GameState, u: Unit, key: "strength" | "ranged"): number {
  const base = UNITS[u.type]?.[key] ?? 0;
  const maxHp = state.balance.units.maxHp;
  return base * (1 - state.balance.combat.hpStrengthLoss * (1 - u.hp / maxHp));
}

/** Tiles of a trade route a wing could strike: the land band, or every tile of the sea regions crossed. */
function routeInRange(state: GameState, t: TradeAgreement, from: number, range: number): boolean {
  const path = routePath(state, t);
  if (path.kind === "land") return path.tiles.some((i) => distance(state.map, from, i) <= range);
  if (path.kind === "sea") {
    const regions = new Set(path.regions);
    for (let i = 0; i < state.map.tiles.length; i++) if (regions.has(state.map.tiles[i].sea) && distance(state.map, from, i) <= range) return true;
  }
  return false;
}

/** The tile the strike is aimed at (for interception range): the route tile nearest the wing. */
function aimTile(state: GameState, u: Unit, target: StrikeTarget): number {
  if (target.kind === "tile") return target.tile;
  const t = state.trade[target.trade];
  const path = routePath(state, t);
  let best = u.tile;
  let bd = Infinity;
  const consider = (i: number) => {
    const d = distance(state.map, u.tile, i);
    if (d < bd) {
      bd = d;
      best = i;
    }
  };
  if (path.kind === "land") path.tiles.forEach(consider);
  else if (path.kind === "sea") {
    const regions = new Set(path.regions);
    for (let i = 0; i < state.map.tiles.length; i++) if (regions.has(state.map.tiles[i].sea)) consider(i);
  }
  return best;
}

/** Best ready enemy fighter (at war with the striker) whose base reaches the tile. */
export function findInterceptor(state: GameState, striker: number, tile: number): Unit | undefined {
  let best: Unit | undefined;
  for (const f of state.units) {
    if (!isFighter(f) || !wingReady(state, f) || !atWar(state, f.owner, striker)) continue;
    if (distance(state.map, f.tile, tile) > wingRange(f)) continue;
    if (!best || wingStrength(state, f, "strength") > wingStrength(state, best, "strength")) best = f;
  }
  return best;
}

function findEscort(state: GameState, u: Unit, tile: number): Unit | undefined {
  return state.units.find((f) => f.owner === u.owner && f.id !== u.id && isFighter(f) && wingReady(state, f) && distance(state.map, f.tile, tile) <= wingRange(f));
}

function interceptDamage(state: GameState, a: number, d: number): number {
  const ab = state.balance.air;
  if (a <= 0) return 0;
  if (d <= 0) return 100;
  return Math.min(100, ab.interceptDamageBase * Math.pow(a / d, state.balance.combat.damageExponent));
}

function bombedMult(state: GameState, victim: number): number {
  return posture(state.players[victim]) < 0 ? state.balance.air.defensiveBombedMult : 1;
}

export function previewStrike(state: GameState, u: Unit, target: StrikeTarget): StrikePreview {
  const ab = state.balance.air;
  const none: StrikePreview = { ok: false, kind: "none", targetOwner: -1, damage: 0, wallDamage: 0, moraleLoss: 0, interceptor: -1, interceptLoss: 0, escort: -1, label: "" };
  const fail = (error: string): StrikePreview => ({ ...none, error });
  if (!isAir(u.type)) return fail("only air wings strike");
  if (!wingReady(state, u)) return fail("this wing has already acted this turn");
  const range = wingRange(u);
  const power = wingStrength(state, u, "ranged") * ab.strikeDamageMult;
  let res: StrikePreview;
  if (target.kind === "route") {
    const t = state.trade[target.trade];
    if (!t) return fail("no such trade route");
    const enemy = [t.a, t.b].find((q) => atWar(state, u.owner, q));
    if (enemy === undefined) return fail("neither side of that route is at war with you");
    if (!routeInRange(state, t, u.tile, range)) return fail("that route is out of range");
    res = { ...none, ok: true, kind: "route", targetOwner: enemy, label: `${state.players[t.a].name}–${state.players[t.b].name} trade route` };
  } else {
    const tile = target.tile;
    if (distance(state.map, u.tile, tile) > range) return fail("out of range");
    const city = state.cities.find((c) => c.tile === tile);
    const army = armyAt(state, tile);
    const t = state.map.tiles[tile];
    if (city && city.owner !== u.owner) {
      if (!atWar(state, u.owner, city.owner)) return fail(`not at war with ${state.players[city.owner].name}`);
      const raw = damage(state, power, cityStrength(state, city).total);
      const wall = Math.min(city.wallHp, raw);
      const rest = raw - wall;
      res = { ...none, ok: true, kind: "city", targetOwner: city.owner, damage: Math.min(city.hp, rest), wallDamage: wall, label: city.name };
    } else if (army && army.owner !== u.owner) {
      if (!atWar(state, u.owner, army.owner)) return fail(`not at war with ${state.players[army.owner].name}`);
      if (!unitVisibleTo(state, u.owner, army)) return fail("cannot see a target there");
      const ds = defendingArmyStrength(state, army, u.owner);
      res = {
        ...none,
        ok: true,
        kind: "army",
        targetOwner: army.owner,
        damage: Math.min(100, damage(state, power, ds.total)),
        moraleLoss: ab.bombardMoraleLoss * bombedMult(state, army.owner),
        label: `${state.players[army.owner].name} army`,
      };
    } else if (t.improvement && !t.pillaged && t.resource && RESOURCES[t.resource].cls === "luxury" && t.owner >= 0 && t.owner !== u.owner) {
      if (!atWar(state, u.owner, t.owner)) return fail(`not at war with ${state.players[t.owner].name}`);
      res = { ...none, ok: true, kind: "luxury", targetOwner: t.owner, label: `${RESOURCES[t.resource].name} (luxury)` };
    } else return fail("nothing to strike there");
  }
  const aim = aimTile(state, u, target);
  const icpt = findInterceptor(state, u.owner, aim);
  if (icpt) {
    const esc = findEscort(state, u, aim);
    let loss = interceptDamage(state, wingStrength(state, icpt, "strength"), wingStrength(state, u, "strength"));
    if (esc) loss *= ab.escortLossMult;
    res.interceptor = icpt.id;
    res.interceptLoss = Math.min(100, loss);
    res.escort = esc?.id ?? -1;
  }
  return res;
}

export interface StrikeResult {
  ok: boolean;
  error?: string;
  intercepted: boolean;
  wingLost: boolean;
  dealt: number;
}

export function strike(state: GameState, u: Unit, target: StrikeTarget): StrikeResult {
  const pv = previewStrike(state, u, target);
  const res: StrikeResult = { ok: false, intercepted: false, wingLost: false, dealt: 0 };
  if (!pv.ok) return { ...res, error: pv.error };
  const ab = state.balance.air;
  const me = state.players[u.owner];
  res.ok = true;
  u.strikeTurn = state.turn;
  me.navalLog.strikes++;
  const enemy = pv.targetOwner;
  // Interception first.
  if (pv.interceptor >= 0) {
    const f = state.units.find((x) => x.id === pv.interceptor)!;
    f.strikeTurn = state.turn;
    if (pv.escort >= 0) state.units.find((x) => x.id === pv.escort)!.strikeTurn = state.turn;
    const loss = pv.interceptLoss * roll(state);
    const back = interceptDamage(state, wingStrength(state, u, "strength"), wingStrength(state, f, "strength")) * 0.5 * roll(state);
    u.hp = Math.max(0, Math.round(u.hp - loss));
    f.hp = Math.max(0, Math.round(f.hp - back));
    state.players[f.owner].navalLog.intercepts++;
    res.intercepted = true;
    addEvent(state, f.owner, "air", `Your ${UNITS[f.type].name} intercepted a ${me.name} strike`, f.tile);
    if (f.hp <= 0) {
      removeUnitById(state, f.id);
      state.players[f.owner].navalLog.wingsLost++;
      recordLosses(state, f.owner, u.owner, 1);
    }
    if (u.hp <= 0) {
      removeUnitById(state, u.id);
      me.navalLog.wingsLost++;
      recordLosses(state, u.owner, f.owner, 1);
      res.wingLost = true;
      addEvent(state, u.owner, "air", `Your ${UNITS[u.type].name} was shot down by ${state.players[f.owner].name}`, u.tile);
      return res;
    }
  }
  const scale = pv.interceptor >= 0 ? 1 - state.balance.combat.hpStrengthLoss * (1 - u.hp / state.balance.units.maxHp) : 1;
  const r = roll(state) * scale;
  const mult = bombedMult(state, enemy);
  addWeariness(state, enemy, u.owner, ab.strikeWeariness * mult, "time");
  if (pv.kind === "army" && target.kind === "tile") {
    const d = armyAt(state, target.tile)!;
    const dealt = Math.min(100, pv.damage * r);
    d.army!.fought = true;
    d.army!.fortify = 0;
    const dr = damageArmy(state, d, dealt);
    recordLosses(state, d.owner, u.owner, dr.lost);
    changeMorale(state, d, -ab.bombardMoraleLoss * mult, u.owner);
    res.dealt = dealt;
    addEvent(state, u.owner, "air", `Your ${UNITS[u.type].name} struck a ${state.players[enemy].name} army: ${Math.round(dealt)} damage`, target.tile);
    addEvent(state, enemy, "air", `${me.name} bombed your army: ${Math.round(dealt)} damage`, target.tile);
    if (dr.destroyed) {
      removeUnitById(state, d.id);
      addEvent(state, enemy, "combat", `An army was destroyed from the air by ${me.name}`, target.tile);
    }
  } else if (pv.kind === "city" && target.kind === "tile") {
    const city = state.cities.find((c) => c.tile === target.tile)!;
    const wall = Math.min(city.wallHp, pv.wallDamage * r);
    const dealt = Math.min(city.hp, pv.damage * r);
    city.wallHp = Math.max(0, Math.round(city.wallHp - wall));
    city.hp = Math.max(0, Math.round(city.hp - dealt));
    city.lastHitTurn = state.turn;
    res.dealt = wall + dealt;
    // Offensive civs' armies near the city take heart.
    const pos = posture(me);
    if (pos > 0) {
      for (const a of state.units) {
        if (a.owner === u.owner && isArmy(a) && distance(state.map, a.tile, city.tile) <= 3) changeMorale(state, a, ab.offensiveCityHitMorale * pos, enemy);
      }
    }
    addEvent(state, u.owner, "air", `Your ${UNITS[u.type].name} bombed ${city.name}: ${Math.round(wall)} to walls, ${Math.round(dealt)} to the city`, city.tile);
    addEvent(state, enemy, "air", `${me.name} bombed ${city.name}`, city.tile);
  } else if (pv.kind === "luxury" && target.kind === "tile") {
    state.map.tiles[target.tile].pillaged = true;
    addEvent(state, u.owner, "air", `Your ${UNITS[u.type].name} wrecked a luxury improvement`, target.tile);
    addEvent(state, enemy, "air", `${me.name} bombed a luxury improvement`, target.tile);
  } else if (pv.kind === "route" && target.kind === "route") {
    const t = state.trade[target.trade];
    t.cutUntil = state.turn + ab.routeCutTurns - 1;
    addEvent(state, u.owner, "air", `Your ${UNITS[u.type].name} cut the ${pv.label} this turn`);
    for (const q of [t.a, t.b]) addEvent(state, q, "air", `${me.name} bombed your trade route (${pv.label}): it carries nothing this turn`);
  }
  return res;
}

/** Places a wing could rebase to: your cities with a free slot, or your carriers with room, within twice its range. */
export function rebaseTargets(state: GameState, u: Unit): { tile: number; carrier?: number }[] {
  if (!isAir(u.type)) return [];
  const out: { tile: number; carrier?: number }[] = [];
  const reach = wingRange(u) * 2;
  for (const c of state.cities) {
    if (c.owner !== u.owner || c.tile === u.tile && u.carrier === undefined) continue;
    if (distance(state.map, u.tile, c.tile) > reach) continue;
    if (airWingsAt(state, c.tile) >= state.balance.naval.airSlotsPerCity) continue;
    out.push({ tile: c.tile });
  }
  for (const f of state.units) {
    if (f.owner !== u.owner || f.id === u.carrier || !f.army) continue;
    const slots = f.army.members.filter((m) => UNITS[m].cls === "carrier").length * state.balance.naval.airSlotsPerCarrier;
    if (!slots || distance(state.map, u.tile, f.tile) > reach) continue;
    if (state.units.filter((w) => w.carrier === f.id).length >= slots) continue;
    out.push({ tile: f.tile, carrier: f.id });
  }
  return out;
}

export function rebase(state: GameState, u: Unit, tile: number, carrier?: number): string | null {
  if (!wingReady(state, u)) return "this wing has already acted this turn";
  const ok = rebaseTargets(state, u).find((x) => x.tile === tile && x.carrier === carrier);
  if (!ok) return carrier !== undefined ? "that carrier is full or out of reach" : "no free air slot in a city of yours there, within twice the wing's range";
  u.tile = tile;
  u.carrier = carrier;
  u.strikeTurn = state.turn;
  return null;
}

/** Wings that did not act heal; wings in a city that changed hands are lost. Runs once per world turn. */
export function processAirTurn(state: GameState): void {
  for (const w of [...state.units]) {
    if (!isAir(w.type)) continue;
    if (w.carrier === undefined) {
      const city = state.cities.find((c) => c.tile === w.tile);
      if (!city || city.owner !== w.owner) {
        removeUnitById(state, w.id);
        state.players[w.owner].navalLog.wingsLost++;
        addEvent(state, w.owner, "combat", `A ${UNITS[w.type].name} was lost with its base`, w.tile);
        continue;
      }
    }
    if (w.strikeTurn !== state.turn) w.hp = Math.min(state.balance.units.maxHp, w.hp + state.balance.air.heal);
  }
}
