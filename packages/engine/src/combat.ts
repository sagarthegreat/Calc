/**
 * Armies, morale, battles, cities under siege, war weariness, war and peace.
 *
 * One-sentence rules (shown as tooltips in the client):
 * - Armies: a few units that move and fight as one; a general lets an army hold more units.
 * - Morale: national mood sets each army's base morale; morale scales combat strength (0 morale = cannot fight).
 * - Damage: the stronger side deals more damage; an army's health is shared, and each time it empties one unit is lost.
 * - Flanking: every other army of yours next to the target adds a flanking bonus, more for cavalry.
 * - Encirclement: an army with enemies or impassable ground on every side loses morale each turn and surrenders at 0.
 */
import { betrayalOnWar, isIdeologicalWar, policyMaintenance, policyMorale, politicalMorale, type MoodLine } from "./politics";
import { BUILDINGS } from "./content/buildings";
import { hasAbility } from "./content/civs";
import { UNITS, isAir, unitDomain, type UnitClass } from "./content/units";
import { addEvent, transferCity } from "./cityops";
import { attraction } from "./economy";
import { distance, neighborTable } from "./hex";
import { random } from "./rng";
import { cityTiles, knows, moveCost } from "./rules";
import type { Army, City, GameState, Player, Unit, War } from "./types";
import { isEmbarked } from "./units";
import { isLand } from "./mapgen";
import { unitVisibleTo, visibleTiles } from "./visibility";

// ---------- Wars ----------

export function atWar(state: GameState, a: number, b: number): boolean {
  return a !== b && !!state.players[a]?.atWarWith.includes(b);
}

export function findWar(state: GameState, a: number, b: number): War | undefined {
  return state.wars.find((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a));
}

function warSide(w: War, pid: number): 0 | 1 {
  return w.a === pid ? 0 : 1;
}

export function declareWar(state: GameState, from: number, to: number): void {
  if (atWar(state, from, to)) return;
  const a = state.players[from];
  const b = state.players[to];
  betrayalOnWar(state, from, to);
  a.atWarWith.push(to);
  b.atWarWith.push(from);
  const ideological = isIdeologicalWar(state, from, to);
  state.wars.push({ a: from, b: to, aggressor: from, since: state.turn, unitsLost: [0, 0], citiesLost: [0, 0], ideological });
  state.allianceProposals = state.allianceProposals.filter((x) => !((x.from === from && x.to === to) || (x.from === to && x.to === from)));
  // Trade with the enemy stops and borders close.
  state.trade = state.trade.filter((t) => !((t.a === from && t.b === to) || (t.a === to && t.b === from)));
  state.proposals = state.proposals.filter((x) => !((x.from === from && x.to === to) || (x.from === to && x.to === from)));
  a.openBordersTo = a.openBordersTo.filter((x) => x !== to);
  b.openBordersTo = b.openBordersTo.filter((x) => x !== from);
  a.stats.warsDeclared++;
  addEvent(state, from, "war", `You declared war on ${b.name}${ideological ? " (an ideological war: +morale)" : ""}`);
  addEvent(state, to, "war", `${a.name} declared war on you`);
  for (const p of state.players) if (p.alive && p.id !== from && p.id !== to && p.met.includes(from)) addEvent(state, p.id, "war", `${a.name} declared war on ${b.name}`);
}

export function makePeace(state: GameState, a: number, b: number): void {
  const pa = state.players[a];
  const pb = state.players[b];
  pa.atWarWith = pa.atWarWith.filter((x) => x !== b);
  pb.atWarWith = pb.atWarWith.filter((x) => x !== a);
  state.wars = state.wars.filter((w) => !((w.a === a && w.b === b) || (w.a === b && w.b === a)));
  state.peaceProposals = state.peaceProposals.filter((x) => !((x.from === a && x.to === b) || (x.from === b && x.to === a)));
  // Armies left inside the other side's borders go home.
  for (const u of state.units) {
    if (isAir(u.type)) continue;
    const owner = state.map.tiles[u.tile].owner;
    if ((u.owner === a && owner === b) || (u.owner === b && owner === a)) {
      const home = nearestFreeOwnTile(state, u);
      if (home >= 0) u.tile = home;
      u.target = -1;
    }
  }
  addEvent(state, a, "peace", `Peace with ${pb.name}`);
  addEvent(state, b, "peace", `Peace with ${pa.name}`);
}

export function canMakePeace(state: GameState, a: number, b: number): boolean {
  const w = findWar(state, a, b);
  return !!w && state.turn - w.since >= state.balance.combat.minWarTurnsBeforePeace;
}

function nearestFreeOwnTile(state: GameState, u: Unit): number {
  let best = -1;
  let bestD = Infinity;
  const occupied = new Set(state.units.filter((x) => x.army && x.id !== u.id).map((x) => x.tile));
  // Ships go home to open water (their own or nobody's); everything else to their own land.
  const sea = unitDomain(u.type) === "sea";
  for (let i = 0; i < state.map.tiles.length; i++) {
    const t = state.map.tiles[i];
    if (sea ? isLand(t) || (t.owner >= 0 && t.owner !== u.owner) : t.owner !== u.owner || moveCost(t) === Infinity) continue;
    if (u.army && occupied.has(i)) continue;
    const d = distance(state.map, u.tile, i);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

// ---------- War weariness ----------

export function posture(p: Player): number {
  return p.ideology.posture;
}

/** Add war weariness for an event in the war against `enemy`. Positive = losses and time, negative = victories. */
export function addWeariness(state: GameState, pid: number, enemy: number, amount: number, kind: "time" | "loss" | "win"): void {
  const p = state.players[pid];
  const w = state.balance.combat.weariness;
  const war = findWar(state, pid, enemy);
  const pos = posture(p);
  let mult = 1;
  if (pos > 0) {
    if (kind === "win") mult *= 1 + pos * w.offensiveWinMult;
    if (kind === "loss") mult *= 1 + pos * w.offensiveLossMult;
  } else if (pos < 0) {
    const started = war?.aggressor === pid;
    if (kind === "time" && started) mult *= 1 + -pos * w.aggressorDefensiveMult;
    if (kind === "loss" && !started) mult *= 1 - -pos * w.defenderLossReduction;
  }
  p.warWeariness = Math.max(0, p.warWeariness + amount * mult);
}

export function wearinessMood(state: GameState, p: Player): number {
  const w = state.balance.combat.weariness;
  return -Math.min(w.maxMoodPenalty, p.warWeariness * w.moodPerPoint);
}

// ---------- Armies ----------

export function isArmy(u: Unit): u is Unit & { army: Army } {
  return !!u.army && u.army.members.length > 0;
}

export function newArmy(state: GameState, members: string[], owner: number): Army {
  const p = state.players[owner];
  return {
    members,
    general: null,
    morale: baseMorale(state, p),
    xp: 0,
    promotions: [],
    fortify: 0,
    hiddenFrom: [],
    pinned: false,
    encircled: false,
    fought: false,
  };
}

export function armyCap(state: GameState, u: Unit): number {
  const c = state.balance.combat;
  return u.army?.general ? c.armyCapGeneral : c.armyCapNoGeneral;
}

export function armyAt(state: GameState, tile: number): Unit | undefined {
  return state.units.find((u) => u.tile === tile && isArmy(u));
}

export function armyMoves(u: Unit): number {
  if (!u.army) return UNITS[u.type]?.moves ?? 2;
  return Math.min(...u.army.members.map((m) => UNITS[m].moves));
}

/** The member that leads an army for display (its strongest melee unit). */
export function leadType(u: Unit): string {
  if (!u.army) return u.type;
  return [...u.army.members].sort((a, b) => (UNITS[b].strength ?? 0) - (UNITS[a].strength ?? 0))[0] ?? u.type;
}

/** Classes that fight hand to hand (melee): infantry and cavalry on land, every warship at sea. */
const MELEE: (UnitClass | undefined)[] = ["infantry", "cavalry", "fleet", "raider", "escort", "carrier"];
const RANGED: (UnitClass | undefined)[] = ["ranged", "siege", "fleet"];

function bestOf(members: string[], f: (cls: UnitClass | undefined) => boolean, key: "strength" | "ranged"): string | null {
  let best: string | null = null;
  for (const m of members) {
    const d = UNITS[m];
    if (!f(d.cls) || d[key] === undefined) continue;
    if (!best || (d[key] ?? 0) > (UNITS[best][key] ?? 0)) best = m;
  }
  return best;
}

/** How an army attacks a target at distance d: melee next to it, ranged at up to 2 tiles. */
export function attackMode(u: Unit, d: number, crossDomain = false): "melee" | "ranged" | null {
  if (!u.army) return null;
  const hasMelee = u.army.members.some((m) => MELEE.includes(UNITS[m].cls));
  const hasRanged = u.army.members.some((m) => UNITS[m].ranged !== undefined);
  if (d === 1 && hasMelee && !crossDomain) return "melee";
  if (d >= 1 && d <= 2 && hasRanged) return "ranged";
  return null;
}

export function isCavalryArmy(u: Unit): boolean {
  if (!u.army) return false;
  const melee = u.army.members.filter((m) => MELEE.includes(UNITS[m].cls));
  return melee.length > 0 && melee.every((m) => UNITS[m].cls === "cavalry");
}

export function veteranLevel(state: GameState, u: Unit): number {
  const t = state.balance.combat.veteranXp;
  return t.filter((x) => (u.army?.xp ?? 0) >= x).length;
}

export const PROMOTIONS: Record<string, { name: string; tooltip: string; infantryOnly?: boolean }> = {
  drilled: { name: "Drilled", tooltip: "+10% attack strength." },
  entrenched: { name: "Entrenched", tooltip: "+10% defense strength." },
  pikes: { name: "Pike Drill", tooltip: "Ignores the extra flanking bonus of cavalry.", infantryOnly: true },
};

export function promotionsAvailable(state: GameState, u: Unit): string[] {
  if (!u.army) return [];
  if (u.army.promotions.length >= veteranLevel(state, u)) return [];
  const infantry = u.army.members.some((m) => UNITS[m].cls === "infantry");
  return Object.keys(PROMOTIONS).filter((k) => !u.army!.promotions.includes(k) && (!PROMOTIONS[k].infantryOnly || infantry));
}

/** Gold cost to upgrade every member whose upgrade is known. 0 when nothing can upgrade. */
export function upgradeCost(state: GameState, u: Unit): number {
  if (!u.army) return 0;
  const p = state.players[u.owner];
  const c = state.balance.combat;
  let cost = 0;
  for (const m of u.army.members) {
    const next = upgradeTarget(p, m);
    if (next) cost += Math.max(c.upgradeGoldMin, (UNITS[next].cost - UNITS[m].cost) * c.upgradeGoldPerProduction);
  }
  return Math.round(cost);
}

/** The best unit this one can upgrade to right now (following the upgrade line), or null. */
export function upgradeTarget(p: Player, type: string): string | null {
  let cur = type;
  let best: string | null = null;
  for (let i = 0; i < 8; i++) {
    const next = UNITS[cur].upgradesTo;
    if (!next || !knows(p, UNITS[next])) break;
    best = next;
    cur = next;
  }
  return best;
}

export function maxGenerals(state: GameState, pid: number): number {
  const cities = state.cities.filter((c) => c.owner === pid).length;
  return 1 + Math.floor(cities / state.balance.combat.citiesPerExtraGeneral);
}

export function generalCount(state: GameState, pid: number): number {
  return state.units.filter((u) => u.owner === pid && (u.type === "general" || (u.army && u.army.general))).length;
}

const GENERAL_NAMES = [
  "Arvid", "Bela", "Casimir", "Dara", "Eskil", "Fen", "Galen", "Hira", "Ivo", "Jora", "Kestrel", "Lio", "Mara", "Nils", "Orin", "Petra",
  "Quill", "Rhea", "Sorin", "Tamsin", "Ulla", "Vesna", "Wren", "Yara", "Zoltan",
];

export function generalName(state: GameState, pid: number): string {
  const p = state.players[pid];
  const n = p.generalsCommissioned++;
  return `General ${GENERAL_NAMES[(pid * 7 + n) % GENERAL_NAMES.length]}`;
}

/** Gold upkeep per turn for all armies and generals. */
export function militaryMaintenance(state: GameState, pid: number): number {
  const c = state.balance.combat;
  const costs: number[] = [];
  let generals = 0;
  for (const u of state.units) {
    if (u.owner !== pid) continue;
    if (u.type === "general") generals++;
    if (isAir(u.type)) costs.push(c.maintenancePerMember + Math.floor(UNITS[u.type].cost / c.maintenanceCostDivisor));
    if (!u.army) continue;
    if (u.army.general) generals++;
    for (const m of u.army.members) costs.push(c.maintenancePerMember + Math.floor(UNITS[m].cost / c.maintenanceCostDivisor));
  }
  costs.sort((a, b) => a - b);
  const paid = costs.slice(c.freeMembers).reduce((s, x) => s + x, 0);
  return Math.round((paid + generals * c.maintenancePerGeneral) * policyMaintenance(state.players[pid]));
}

export function militaryPower(state: GameState, pid: number): number {
  let s = 0;
  for (const u of state.units) {
    if (u.owner !== pid) continue;
    if (isAir(u.type)) s += Math.max(UNITS[u.type].strength ?? 0, UNITS[u.type].ranged ?? 0);
    if (!isArmy(u)) continue;
    for (const m of u.army.members) s += Math.max(UNITS[m].strength ?? 0, UNITS[m].ranged ?? 0);
  }
  return s;
}

// ---------- Morale ----------

export function baseMorale(state: GameState, p: Player): number {
  const bands = state.balance.mood.bands;
  const band = bands.find((b) => p.mood >= b.min) ?? bands[bands.length - 1];
  return band.baseMorale + policyMorale(p);
}

/** Army morale to combat strength multiplier: 0 → 0, 25 → 60%, 50 → 85%, 75 → 100%, 100 → 110%. */
export function moraleMultiplier(state: GameState, morale: number): number {
  const curve = state.balance.combat.moraleCurve;
  const m = Math.max(0, Math.min(100, morale));
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i];
    const [x0, y0] = curve[i - 1];
    if (m <= x1) return y0 + ((m - x0) / (x1 - x0)) * (y1 - y0);
  }
  return curve[curve.length - 1][1];
}

function isRough(state: GameState, tile: number): boolean {
  const t = state.map.tiles[tile];
  return t.hills || t.feature === "forest" || t.feature === "jungle";
}

/** Morale modifiers for a fight against `enemy`: the defensive-civ home bonus plus political morale. */
export function fightMoraleMods(state: GameState, u: Unit, enemy = -1): MoodLine[] {
  const m = state.balance.combat.morale;
  const p = state.players[u.owner];
  const out: MoodLine[] = [];
  if (posture(p) <= m.defensiveThreshold && state.map.tiles[u.tile].owner === u.owner) {
    out.push({ label: "Defending home", amount: m.defensiveHome });
    if (isRough(state, u.tile)) out.push({ label: "Home rough ground", amount: m.defensiveRoughHome });
  }
  if (enemy >= 0) out.push(...politicalMorale(state, u.owner, enemy));
  return out;
}

/** Morale used in a fight: the army's morale plus situational modifiers. An army at 0 morale stays at 0. */
export function fightingMorale(state: GameState, u: Unit, enemy = -1): number {
  const m = state.balance.combat.morale;
  const morale = u.army?.morale ?? 0;
  if (morale <= 0) return 0;
  const extra = fightMoraleMods(state, u, enemy).reduce((s, x) => s + x.amount, 0);
  return Math.max(0, Math.min(m.max, morale + extra));
}

export function changeMorale(state: GameState, u: Unit, delta: number, enemy: number): void {
  if (!u.army) return;
  const c = state.balance.combat;
  let d = delta;
  if (d < 0) {
    if (u.army.general) d *= c.generalLossMult;
    const p = state.players[u.owner];
    const war = findWar(state, u.owner, enemy);
    if (posture(p) < 0 && war && war.aggressor !== u.owner) d *= 1 - -posture(p) * c.morale.defenderLossReduction;
  }
  u.army.morale = Math.max(0, Math.min(c.morale.max, u.army.morale + d));
}

// ---------- Strength ----------

export interface Modifier {
  label: string;
  pct: number;
}

export interface Strength {
  base: number;
  mods: Modifier[];
  morale: number;
  moraleMult: number;
  total: number;
  /** Political morale modifiers included in `morale` (ideological war, grievances, solidarity, allies, betrayal). */
  moraleMods?: MoodLine[];
}

function finish(state: GameState, base: number, mods: Modifier[], morale: number, moraleMods?: MoodLine[]): Strength {
  const pct = mods.reduce((s, m) => s + m.pct, 0);
  const moraleMult = moraleMultiplier(state, morale);
  return { base, mods, morale, moraleMult, total: Math.max(0, base * (1 + pct) * moraleMult), moraleMods };
}

function sizeBonus(state: GameState, u: Unit): number {
  const t = state.balance.combat.armySizeBonus;
  const n = u.army?.members.length ?? 1;
  return t[Math.min(n, t.length - 1)];
}

function hpMod(state: GameState, hp: number): Modifier | null {
  const loss = state.balance.combat.hpStrengthLoss * (1 - hp / state.balance.units.maxHp);
  return loss > 0.005 ? { label: "Wounded", pct: -loss } : null;
}

function veteranMod(state: GameState, u: Unit): Modifier | null {
  const lvl = veteranLevel(state, u);
  return lvl ? { label: `Veteran ${lvl}`, pct: lvl * state.balance.combat.veteranBonus } : null;
}

function terrainDefense(state: GameState, tile: number): Modifier[] {
  const c = state.balance.combat;
  const t = state.map.tiles[tile];
  const out: Modifier[] = [];
  if (!isLand(t)) return out;
  if (t.hills) out.push({ label: "Hills", pct: c.hillsDefense });
  if (t.feature === "forest" || t.feature === "jungle") out.push({ label: t.feature === "forest" ? "Forest" : "Jungle", pct: c.forestDefense });
  return out;
}

function isOpen(state: GameState, tile: number): boolean {
  const t = state.map.tiles[tile];
  return !t.hills && !t.mountain && !t.feature;
}

/** Other armies of the attacker's side next to the target, not standing on a river (rivers anchor a flank). */
export function flankers(state: GameState, attacker: Unit, targetTile: number): number {
  const nt = neighborTable(state.map);
  let n = 0;
  for (let k = 0; k < 6; k++) {
    const v = nt[targetTile * 6 + k];
    if (v < 0 || v === attacker.tile || state.map.tiles[v].river) continue;
    const a = armyAt(state, v);
    if (a && a.owner === attacker.owner) n++;
  }
  return Math.min(n, state.balance.combat.maxFlankers);
}

export function defendingArmyStrength(state: GameState, d: Unit, enemy = -1): Strength {
  const c = state.balance.combat;
  const best = bestOf(d.army!.members, () => true, "strength")!;
  // Embarked armies defend weakly: the transport, not the troops, takes the fight.
  const embarked = isEmbarked(state, d);
  const base = embarked ? state.balance.naval.embarkedStrength : (UNITS[best].strength ?? 0) + sizeBonus(state, d);
  const mods: Modifier[] = [...terrainDefense(state, d.tile)];
  if (embarked) mods.push({ label: "Embarked", pct: 0 });
  if (d.army!.fortify >= 1) mods.push({ label: "Fortified", pct: c.fortifyDefense });
  if (d.army!.promotions.includes("entrenched")) mods.push({ label: "Entrenched", pct: c.promotionBonus });
  const v = veteranMod(state, d);
  if (v) mods.push(v);
  const h = hpMod(state, d.hp);
  if (h) mods.push(h);
  return finish(state, base, mods, fightingMorale(state, d, enemy), enemy >= 0 ? fightMoraleMods(state, d, enemy) : undefined);
}

export interface ArmyStrengths {
  /** Melee attack before situational modifiers (river, flanking, charge, ambush). */
  melee: Strength | null;
  /** Ranged attack before situational modifiers. */
  ranged: Strength | null;
  /** Defense where the army stands now. */
  defense: Strength;
}

/** The numbers an army card shows: what it attacks and defends with, here and now, against no one in particular. */
export function armyStrengths(state: GameState, u: Unit): ArmyStrengths {
  const c = state.balance.combat;
  const common = (): Modifier[] => {
    const out: Modifier[] = [];
    if (u.army!.promotions.includes("drilled")) out.push({ label: "Drilled", pct: c.promotionBonus });
    const v = veteranMod(state, u);
    if (v) out.push(v);
    const h = hpMod(state, u.hp);
    if (h) out.push(h);
    return out;
  };
  const morale = fightingMorale(state, u);
  const bm = bestOf(u.army!.members, (k) => MELEE.includes(k), "strength");
  let melee: Strength | null = null;
  if (bm) {
    const mods = common();
    const support = u.army!.members.filter((m) => UNITS[m].ranged !== undefined).length;
    if (support) mods.unshift({ label: "Ranged support", pct: support * c.rangedSupportPerMember });
    melee = finish(state, (UNITS[bm].strength ?? 0) + sizeBonus(state, u), mods, morale);
  }
  const br = bestOf(u.army!.members, (k) => RANGED.includes(k), "ranged");
  const ranged = br ? finish(state, (UNITS[br].ranged ?? 0) + sizeBonus(state, u), common(), morale) : null;
  return { melee, ranged, defense: defendingArmyStrength(state, u) };
}

/** Points each modifier adds, so a list of them sums to the total (morale last). */
export function strengthBreakdown(s: Strength): { label: string; points: number }[] {
  const out = s.mods.filter((m) => m.pct !== 0).map((m) => ({ label: m.label, points: s.base * m.pct }));
  const beforeMorale = s.base * (1 + s.mods.reduce((t, m) => t + m.pct, 0));
  const moralePts = Math.max(0, beforeMorale) * (s.moraleMult - 1);
  if (Math.abs(moralePts) >= 0.05) out.push({ label: `Morale ${Math.round(s.morale)}`, points: moralePts });
  return out;
}

export function cityStrength(state: GameState, city: City): Strength {
  const cc = state.balance.combat.city;
  const p = state.players[city.owner];
  let bestUnit = 0;
  for (const def of Object.values(UNITS)) if (def.role === "military" && !def.domain && def.cls !== "siege" && knows(p, def)) bestUnit = Math.max(bestUnit, def.strength ?? 0);
  let base = Math.max(cc.baseStrength, bestUnit - cc.belowBestUnit);
  const g = armyAt(state, city.tile);
  const mods: Modifier[] = [];
  if (g && g.owner === city.owner) {
    const gs = defendingArmyStrength(state, g);
    base = Math.max(base, gs.base) + cc.garrisonBonus;
    mods.push({ label: "Garrison", pct: 0 });
  }
  if (city.buildings.includes("palace")) base += cc.capitalBonus;
  if (state.map.tiles[city.tile].hills) mods.push({ label: "Hills", pct: cc.hillsDefense });
  const h = city.hp < cc.hp ? { label: "Damaged", pct: -state.balance.combat.hpStrengthLoss * (1 - city.hp / cc.hp) } : null;
  if (h) mods.push(h);
  return finish(state, base, mods, baseMorale(state, p));
}

export function maxWallHp(city: City): number {
  return city.buildings.reduce((s, b) => s + (BUILDINGS[b]?.wallHp ?? 0), 0);
}

// ---------- Attack preview and resolution ----------

export interface AttackPreview {
  ok: boolean;
  error?: string;
  mode: "melee" | "ranged";
  target: "army" | "city" | "civilian";
  targetOwner: number;
  attacker: Strength;
  defender: Strength | null;
  /** Expected damage (before the ±20% roll). */
  damageToDefender: number;
  damageToAttacker: number;
  /** Damage to walls (city targets). */
  wallDamage: number;
  /** A melee attack that would capture the city (or civilians). */
  capture: boolean;
  ambush: boolean;
  flankers: number;
}

export function damage(state: GameState, a: number, d: number): number {
  const c = state.balance.combat;
  if (a <= 0) return 0;
  if (d <= 0) return 999;
  return c.damageBase * Math.pow(a / d, c.damageExponent);
}

export function previewAttack(state: GameState, u: Unit, tile: number): AttackPreview {
  const c = state.balance.combat;
  const none: AttackPreview = {
    ok: false,
    mode: "melee",
    target: "army",
    targetOwner: -1,
    attacker: { base: 0, mods: [], morale: 0, moraleMult: 0, total: 0 },
    defender: null,
    damageToDefender: 0,
    damageToAttacker: 0,
    wallDamage: 0,
    capture: false,
    ambush: false,
    flankers: 0,
  };
  const fail = (error: string): AttackPreview => ({ ...none, error });
  if (!isArmy(u)) return fail("only armies attack");
  if (u.moves <= 0) return fail("no moves left");
  if (u.army.morale <= 0) return fail("morale is 0: this army cannot fight");
  if (isEmbarked(state, u)) return fail("embarked armies cannot attack");
  const d = distance(state.map, u.tile, tile);
  // Melee stays in its own element: armies fight on land, fleets at sea. Ranged fire crosses the shoreline.
  const crossDomain = (unitDomain(u.type) === "sea") === isLand(state.map.tiles[tile]);
  const mode = attackMode(u, d, crossDomain);
  if (!mode) return fail(d > 2 ? "out of range" : crossDomain && d === 1 ? "melee cannot cross the shoreline" : "this army cannot attack at that range");
  const city = state.cities.find((x) => x.tile === tile);
  const defender = armyAt(state, tile);
  const civilians = state.units.filter((x) => x.tile === tile && !x.army);
  let target: AttackPreview["target"];
  let targetOwner: number;
  if (city) {
    target = "city";
    targetOwner = city.owner;
  } else if (defender) {
    target = "army";
    targetOwner = defender.owner;
  } else if (civilians.length) {
    target = "civilian";
    targetOwner = civilians[0].owner;
  } else return fail("nothing to attack");
  if (targetOwner === u.owner) return fail("that is yours");
  if (!atWar(state, u.owner, targetOwner)) return fail(`not at war with ${state.players[targetOwner].name}`);
  if (target !== "city" && defender && !unitVisibleTo(state, u.owner, defender)) return fail("cannot see a target there");

  // Attacker strength.
  const atkMods: Modifier[] = [];
  let base: number;
  if (mode === "melee") {
    const best = bestOf(u.army.members, (k) => MELEE.includes(k), "strength")!;
    base = (UNITS[best].strength ?? 0) + sizeBonus(state, u);
    const support = u.army.members.filter((m) => UNITS[m].ranged !== undefined).length;
    if (support) atkMods.push({ label: "Ranged support", pct: support * c.rangedSupportPerMember });
    if (state.map.tiles[tile].river && !state.map.tiles[u.tile].river) atkMods.push({ label: "Across a river", pct: -c.riverAttackPenalty });
    if (state.map.tiles[u.tile].feature === "marsh") atkMods.push({ label: "From marsh", pct: -c.marshAttackPenalty });
    if (isCavalryArmy(u) && isOpen(state, tile) && target !== "city") atkMods.push({ label: "Cavalry charge", pct: c.cavalryChargeBonus });
  } else {
    const best = bestOf(u.army.members, (k) => RANGED.includes(k), "ranged")!;
    base = (UNITS[best].ranged ?? 0) + sizeBonus(state, u);
    if (UNITS[best].cls === "siege" && target !== "city") atkMods.push({ label: "Siege vs army", pct: c.siegeVsArmy - 1 });
  }
  const nFlank = target === "army" ? flankers(state, u, tile) : 0;
  if (nFlank) {
    const pikes = defender?.army?.promotions.includes("pikes");
    const per = isCavalryArmy(u) && !pikes ? c.cavalryFlankBonus : c.flankBonus;
    atkMods.push({ label: `Flanking ×${nFlank}`, pct: nFlank * per });
  }
  const ambush = target === "army" && u.army.hiddenFrom.includes(targetOwner);
  if (ambush) atkMods.push({ label: "Ambush", pct: c.ambushBonus });
  if (u.army.promotions.includes("drilled")) atkMods.push({ label: "Drilled", pct: c.promotionBonus });
  const v = veteranMod(state, u);
  if (v) atkMods.push(v);
  const h = hpMod(state, u.hp);
  if (h) atkMods.push(h);
  const attacker = finish(state, base, atkMods, fightingMorale(state, u, targetOwner), fightMoraleMods(state, u, targetOwner));

  if (target === "civilian") {
    if (mode !== "melee") return fail("civilians can only be captured in melee");
    return { ...none, ok: true, mode, target, targetOwner, attacker, capture: true };
  }
  if (target === "army") {
    const ds = defendingArmyStrength(state, defender!, u.owner);
    return {
      ...none,
      ok: true,
      mode,
      target,
      targetOwner,
      attacker,
      defender: ds,
      damageToDefender: Math.min(100, damage(state, attacker.total, ds.total)),
      damageToAttacker: mode === "melee" ? Math.min(100, damage(state, ds.total, attacker.total)) : 0,
      ambush,
      flankers: nFlank,
    };
  }
  // City.
  const cs = cityStrength(state, city!);
  const siege = mode === "ranged" && UNITS[bestOf(u.army.members, (k) => RANGED.includes(k), "ranged")!].cls === "siege";
  const raw = damage(state, attacker.total, cs.total);
  let wallDamage = 0;
  let cityDamage = raw;
  if (city!.wallHp > 0) {
    const toWalls = raw * (siege ? 1 : c.nonSiegeWallDamage);
    wallDamage = Math.min(city!.wallHp, toWalls);
    cityDamage = toWalls > city!.wallHp ? (toWalls - city!.wallHp) / (siege ? 1 : c.nonSiegeWallDamage) : 0;
  }
  const capture = mode === "melee" && city!.wallHp - wallDamage <= 0 && city!.hp - cityDamage <= 0;
  return {
    ...none,
    ok: true,
    mode,
    target,
    targetOwner,
    attacker,
    defender: cs,
    damageToDefender: Math.min(city!.hp, cityDamage),
    damageToAttacker: mode === "melee" ? Math.min(100, damage(state, cs.total, attacker.total)) : 0,
    wallDamage,
    capture,
  };
}

export interface AttackResult {
  ok: boolean;
  error?: string;
  dealt: number;
  taken: number;
  killed: boolean;
  attackerDestroyed: boolean;
  captured: boolean;
  razed: boolean;
}

export function roll(state: GameState): number {
  const r = state.balance.combat.damageRandom;
  return 1 - r + 2 * r * random(state);
}

/** Apply damage to an army. Each time its health empties one unit is lost. Returns members lost and whether it was destroyed. */
export function damageArmy(state: GameState, u: Unit, dmg: number): { lost: number; destroyed: boolean } {
  let lost = 0;
  u.hp -= dmg;
  while (u.hp <= 0 && u.army && u.army.members.length) {
    // The weakest unit falls first.
    const k = u.army.members.reduce((bi, m, i, arr) => ((UNITS[m].strength ?? 0) < (UNITS[arr[bi]].strength ?? 0) ? i : bi), 0);
    u.army.members.splice(k, 1);
    lost++;
    if (u.army.members.length) u.hp += state.balance.combat.hpLossAfterUnitLost;
  }
  u.hp = Math.max(0, Math.min(state.balance.units.maxHp, Math.round(u.hp)));
  return { lost, destroyed: !u.army || u.army.members.length === 0 };
}

export function removeUnitById(state: GameState, id: number): void {
  const k = state.units.findIndex((x) => x.id === id);
  if (k >= 0) state.units.splice(k, 1);
}

export function recordLosses(state: GameState, loser: number, winner: number, units: number): void {
  if (units <= 0) return;
  const w = state.balance.combat.weariness;
  state.players[loser].stats.unitsLost += units;
  state.players[winner].stats.unitsKilled += units;
  const war = findWar(state, loser, winner);
  if (war) war.unitsLost[warSide(war, loser)] += units;
  addWeariness(state, loser, winner, w.perUnitLost * units, "loss");
  addWeariness(state, winner, loser, w.perUnitKilled * units, "win");
}

export function offensiveKillMorale(state: GameState, u: Unit, base: number): number {
  const p = state.players[u.owner];
  if (posture(p) < state.balance.combat.morale.offensiveThreshold) return 0;
  return base * (hasAbility(p.civId, "tumen") ? 2 : 1);
}

export function attack(state: GameState, u: Unit, tile: number, raze = false): AttackResult {
  const res: AttackResult = { ok: false, dealt: 0, taken: 0, killed: false, attackerDestroyed: false, captured: false, razed: false };
  const pv = previewAttack(state, u, tile);
  if (!pv.ok) return { ...res, error: pv.error };
  const c = state.balance.combat;
  const m = c.morale;
  const army = u.army!;
  const enemy = pv.targetOwner;
  res.ok = true;
  u.moves = 0;
  army.fortify = 0;
  army.fought = true;
  army.hiddenFrom = [];

  if (pv.target === "civilian") {
    for (const x of state.units.filter((y) => y.tile === tile && !y.army && y.owner === enemy)) {
      if (x.type === "settler" || x.type === "builder") {
        x.owner = u.owner;
        x.target = -1;
        x.moves = 0;
        x.automated = false;
        addEvent(state, enemy, "combat", `Your ${UNITS[x.type].name} was captured`, tile);
      } else removeUnitById(state, x.id);
    }
    u.tile = tile;
    res.captured = true;
    return res;
  }

  if (pv.target === "army") {
    const d = armyAt(state, tile)!;
    const dealt = Math.min(100, pv.damageToDefender * roll(state));
    const taken = pv.mode === "melee" ? Math.min(100, pv.damageToAttacker * roll(state)) : 0;
    d.army!.fought = true;
    if (pv.mode === "melee") d.army!.pinned = true;
    d.army!.fortify = 0;
    const dr = damageArmy(state, d, dealt);
    const ar = damageArmy(state, u, taken);
    res.dealt = dealt;
    res.taken = taken;
    recordLosses(state, enemy, u.owner, dr.lost);
    recordLosses(state, u.owner, enemy, ar.lost);
    army.xp += c.xpPerFight + (dr.destroyed ? c.xpPerKill : 0);
    if (!dr.destroyed) d.army!.xp += c.xpPerFight;
    // Morale.
    if (pv.ambush) changeMorale(state, d, -m.ambushLoss, u.owner);
    if (dealt >= taken) {
      changeMorale(state, u, m.winFight + offensiveKillMorale(state, u, dr.lost ? m.killBonusOffensive : 0), enemy);
      changeMorale(state, d, -m.loseFight - (dealt >= m.heavyDamage ? m.heavyDamageLoss : 0), u.owner);
    } else {
      changeMorale(state, d, m.winFight + offensiveKillMorale(state, d, ar.lost ? m.killBonusOffensive : 0), u.owner);
      changeMorale(state, u, -m.loseFight - (taken >= m.heavyDamage ? m.heavyDamageLoss : 0), enemy);
    }
    const an = state.players[u.owner].name;
    const dn = state.players[enemy].name;
    addEvent(state, u.owner, "battle", `Your army hit a ${dn} army: dealt ${Math.round(dealt)}, took ${Math.round(taken)}`, tile);
    addEvent(state, enemy, "battle", `${an} attacked your army: took ${Math.round(dealt)}, dealt ${Math.round(taken)}`, tile);
    if (dr.destroyed) {
      removeUnitById(state, d.id);
      res.killed = true;
      addEvent(state, enemy, "combat", `An army was destroyed by ${state.players[u.owner].name}`, tile);
      addEvent(state, u.owner, "combat", `Your army destroyed a ${state.players[enemy].name} army`, tile);
      // Melee winners advance into the empty tile (capturing any civilians there).
      if (pv.mode === "melee" && !ar.destroyed) {
        for (const x of state.units.filter((y) => y.tile === tile && !y.army && y.owner === enemy)) removeUnitById(state, x.id);
        u.tile = tile;
      }
    } else if (dr.lost) addEvent(state, enemy, "combat", `Your army lost ${dr.lost} unit${dr.lost > 1 ? "s" : ""}`, tile);
    if (ar.destroyed) {
      removeUnitById(state, u.id);
      res.attackerDestroyed = true;
      addEvent(state, u.owner, "combat", `Your army was destroyed attacking`, tile);
    }
    return res;
  }

  // City.
  const city = state.cities.find((x) => x.tile === tile)!;
  const r = roll(state);
  const wall = Math.min(city.wallHp, pv.wallDamage * r);
  const dealt = Math.min(city.hp, pv.damageToDefender * r);
  const taken = pv.mode === "melee" ? Math.min(100, pv.damageToAttacker * roll(state)) : 0;
  city.wallHp = Math.max(0, Math.round(city.wallHp - wall));
  city.hp = Math.max(0, Math.round(city.hp - dealt));
  city.lastHitTurn = state.turn;
  res.dealt = dealt + wall;
  res.taken = taken;
  addEvent(state, u.owner, "battle", `Your army hit ${city.name}: ${Math.round(wall)} to walls, ${Math.round(dealt)} to the city; took ${Math.round(taken)}`, tile);
  addEvent(state, enemy, "battle", `${state.players[u.owner].name} attacked ${city.name} (health ${city.hp}, walls ${city.wallHp})`, tile);
  const ar = damageArmy(state, u, taken);
  recordLosses(state, u.owner, enemy, ar.lost);
  army.xp += c.xpPerFight;
  changeMorale(state, u, offensiveKillMorale(state, u, m.cityHitOffensive), enemy);
  if (ar.destroyed) {
    removeUnitById(state, u.id);
    res.attackerDestroyed = true;
    addEvent(state, u.owner, "combat", `Your army was destroyed attacking ${city.name}`, tile);
    return res;
  }
  if (pv.mode === "melee" && city.wallHp <= 0 && city.hp <= 0) {
    res.captured = true;
    res.razed = conquerCity(state, u, city, raze);
  }
  return res;
}

/** Population lost when a city changes hands by conquest, from its attraction under the new owner. */
export function conquestPopLoss(state: GameState, city: City, newOwner: number): number {
  const cc = state.balance.combat.city;
  const p = state.players[newOwner];
  const att = attraction(state, city, p.stats.avgAmenityBalance, p, p.stats.goodsAmenityPerCitizen);
  let share = Math.max(cc.popLossMin, Math.min(cc.popLossMax, cc.popLossBase - cc.popLossPerAttraction * att));
  if (hasAbility(p.civId, "millet")) share *= cc.milletMult;
  return Math.min(city.pop - 1, Math.round(city.pop * share));
}

export function canRaze(city: City): boolean {
  return !city.isOriginalCapital;
}

/** The conquering army enters the city. Returns true if the city was razed. */
export function conquerCity(state: GameState, u: Unit, city: City, raze: boolean): boolean {
  const cc = state.balance.combat.city;
  const w = state.balance.combat.weariness;
  const old = city.owner;
  const winner = state.players[u.owner];
  // Any garrison is destroyed.
  const g = armyAt(state, city.tile);
  if (g && g.owner === old) {
    recordLosses(state, old, u.owner, g.army!.members.length);
    removeUnitById(state, g.id);
  }
  for (const x of state.units.filter((y) => y.tile === city.tile && y.owner === old)) removeUnitById(state, x.id);
  u.tile = city.tile;
  const war = findWar(state, old, u.owner);
  if (war) war.citiesLost[warSide(war, old)]++;
  state.players[old].stats.citiesLost++;
  winner.stats.citiesCaptured++;
  addWeariness(state, old, u.owner, w.perCityLost, "loss");
  addWeariness(state, u.owner, old, w.perCityCaptured, "win");
  if (u.army) changeMorale(state, u, offensiveKillMorale(state, u, state.balance.combat.morale.killBonusOffensive), old);
  if (raze && canRaze(city)) {
    addEvent(state, old, "conquest", `${city.name} was razed by ${winner.name}`, city.tile);
    addEvent(state, u.owner, "conquest", `You razed ${city.name}`, city.tile);
    razeCity(state, city);
    return true;
  }
  const loss = conquestPopLoss(state, city, u.owner);
  city.pop = Math.max(1, city.pop - loss);
  city.hp = Math.round(cc.hp / 2);
  city.wallHp = 0;
  city.lastHitTurn = state.turn;
  transferCity(state, city, u.owner, "conquest");
  winner.moodEffects.push({ amount: -cc.conquestMoodPenalty, until: state.turn + cc.conquestMoodTurns, reason: `Took ${city.name}` });
  return false;
}

export function razeCity(state: GameState, city: City): void {
  const old = city.owner;
  for (const i of cityTiles(state, city)) {
    const t = state.map.tiles[i];
    t.owner = -1;
    t.cityId = -1;
    if (t.district) {
      t.district = null;
      t.improvement = null;
    }
  }
  state.map.tiles[city.tile].improvement = null;
  state.cities = state.cities.filter((c) => c.id !== city.id);
  const p = state.players[old];
  if (p.capitalCityId === city.id) {
    const next = state.cities.filter((c) => c.owner === old).sort((a, b) => b.pop - a.pop)[0];
    p.capitalCityId = next ? next.id : -1;
    if (next) next.buildings.push("palace");
  }
  checkElimination(state, old);
}

export function checkElimination(state: GameState, pid: number): void {
  const p = state.players[pid];
  if (!p.alive) return;
  if (state.cities.some((c) => c.owner === pid) || state.units.some((u) => u.owner === pid && u.type === "settler")) return;
  p.alive = false;
  state.trade = state.trade.filter((t) => t.a !== pid && t.b !== pid);
  for (const q of state.players) if (q.atWarWith.includes(pid)) makePeace(state, q.id, pid);
  state.units = state.units.filter((u) => u.owner !== pid);
  addEvent(state, pid, "eliminated", `${p.name} has been eliminated`);
  for (const q of state.players) if (q.alive && q.met.includes(pid)) addEvent(state, q.id, "eliminated", `${p.name} has been eliminated`);
}

// ---------- World-turn processing ----------

/** Walled cities strike the most damaged enemy army within range, once per turn. */
export function cityStrikes(state: GameState): void {
  const c = state.balance.combat;
  for (const city of state.cities) {
    if (city.wallHp <= 0 && maxWallHp(city) <= 0) continue;
    const cs = cityStrength(state, city);
    let best: Unit | null = null;
    for (const u of state.units) {
      if (!isArmy(u) || !atWar(state, city.owner, u.owner)) continue;
      if (distance(state.map, city.tile, u.tile) > c.rangedRange) continue;
      if (!best || u.hp < best.hp) best = u;
    }
    if (!best) continue;
    const ds = defendingArmyStrength(state, best, city.owner);
    const dmg = Math.min(100, damage(state, cs.total, ds.total) * roll(state));
    best.army!.fought = true;
    const r = damageArmy(state, best, dmg);
    recordLosses(state, best.owner, city.owner, r.lost);
    if (r.destroyed) {
      removeUnitById(state, best.id);
      addEvent(state, best.owner, "combat", `${city.name}'s walls destroyed your army`, best.tile);
    }
  }
}

function isEncircled(state: GameState, u: Unit): boolean {
  if (!isLand(state.map.tiles[u.tile])) return false;
  const nt = neighborTable(state.map);
  let enemies = 0;
  for (let k = 0; k < 6; k++) {
    const v = nt[u.tile * 6 + k];
    if (v < 0) continue;
    if (moveCost(state.map.tiles[v]) === Infinity) continue;
    const a = armyAt(state, v);
    if (a && atWar(state, a.owner, u.owner)) {
      enemies++;
      continue;
    }
    const city = state.cities.find((x) => x.tile === v);
    if (city && atWar(state, city.owner, u.owner)) {
      enemies++;
      continue;
    }
    return false;
  }
  return enemies > 0;
}

/** Healing, morale drift, encirclement, city repairs, war weariness. Runs once per world turn before moves reset. */
export function processMilitaryTurn(state: GameState): void {
  const c = state.balance.combat;
  for (const u of [...state.units]) {
    if (!isArmy(u)) continue;
    const a = u.army;
    const p = state.players[u.owner];
    const owner = state.map.tiles[u.tile].owner;
    const base = baseMorale(state, p) + (a.general ? c.generalMorale : 0);
    a.encircled = isEncircled(state, u);
    if (a.encircled) {
      a.morale = Math.max(0, a.morale - c.morale.encircledLoss);
      if (a.morale <= 0) {
        const captor = state.units.find((x) => isArmy(x) && atWar(state, x.owner, u.owner) && distance(state.map, x.tile, u.tile) === 1);
        if (captor) recordLosses(state, u.owner, captor.owner, a.members.length);
        addEvent(state, u.owner, "combat", "An encircled army surrendered", u.tile);
        if (captor) addEvent(state, captor.owner, "combat", "An encircled enemy army surrendered", u.tile);
        removeUnitById(state, u.id);
        continue;
      }
    } else if (owner === u.owner && a.morale !== base) {
      // Resting in its own territory: drift back toward base.
      a.morale += Math.sign(base - a.morale) * Math.min(c.morale.restRecovery, Math.abs(base - a.morale));
    }
    if (!a.fought) {
      let heal = owner === u.owner ? c.heal.own : owner < 0 ? c.heal.neutral : atWar(state, owner, u.owner) ? c.heal.enemy : c.heal.neutral;
      if (!isLand(state.map.tiles[u.tile])) {
        // Ships mend in port (next to one of your cities), slowly in your own waters, not at all elsewhere.
        const h = state.balance.naval.shipHeal;
        const port = state.cities.some((x) => x.owner === u.owner && distance(state.map, x.tile, u.tile) === 1);
        heal = port ? h.port : owner === u.owner ? h.own : h.other;
      }
      u.hp = Math.min(state.balance.units.maxHp, u.hp + heal);
    }
    // Armies dig in on land; fleets and embarked armies cannot fortify.
    a.fortify = u.moves >= armyMoves(u) && !a.fought && isLand(state.map.tiles[u.tile]) ? Math.min(2, a.fortify + 1) : 0;
    a.fought = false;
    a.pinned = false;
  }
  for (const city of state.cities) {
    if (city.lastHitTurn === state.turn) continue;
    city.hp = Math.min(c.city.hp, city.hp + c.city.regen);
    city.wallHp = Math.min(maxWallHp(city), city.wallHp + c.city.wallRegen);
  }
  const w = c.weariness;
  for (const p of state.players) {
    if (!p.alive) continue;
    if (p.atWarWith.length) for (const e of p.atWarWith) addWeariness(state, p.id, e, w.perTurnAtWar, "time");
    else p.warWeariness = Math.max(0, p.warWeariness - w.peaceDecay);
    p.moodEffects = p.moodEffects.filter((m) => m.until > state.turn);
  }
}

/** Snapshot which at-war players cannot see each army at the start of a turn (ambush check). */
export function updateConcealment(state: GameState): void {
  const vis = new Map<number, Set<number>>();
  for (const u of state.units) {
    if (!u.army) continue;
    u.army.hiddenFrom = [];
    for (const e of state.players[u.owner].atWarWith) {
      if (!vis.has(e)) vis.set(e, visibleTiles(state, e));
      if (!unitVisibleTo(state, e, u, vis.get(e))) u.army.hiddenFrom.push(e);
    }
  }
}
