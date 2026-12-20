/**
 * Politics: philosophy and ideology, citizens' government preference (influence counters), messengers,
 * grievances, government solidarity, restlessness, ideological wars, alliances and policy cards.
 *
 * One-line rules (tooltips):
 * - Ideology = your civ's lean, plus your philosophy (founding + tenets), plus your citizens' main religion.
 * - Philosophy and religion pulling the same way raise mood; pulling opposite ways lower it.
 * - Each city keeps an influence counter per government family; citizens prefer the highest one.
 * - Cities that prefer your government family gain loyalty; others lose it (flips still need population 1).
 * - Messengers (bought with influence) add influence for your family in a city; insular civs resist them.
 * - Grievances: rival actions build outrage that lowers mood until you go to war with them, where it becomes morale.
 * - Solidarity: an attacked civ of your government family costs you mood until you join its war (then morale).
 * - Restlessness: offensive civs lose mood in a long peace.
 */
import { addEvent } from "./cityops";
import { GOVERNMENTS, type GovFamily } from "./content/governments";
import { CIV_BY_ID, hasAbility } from "./content/civs";
import {
  PHILOSOPHIES,
  PHILOSOPHY_BY_ID,
  POLICIES,
  POLICY_BY_ID,
  RELIGION_BY_ID,
  TENETS,
  TENET_BY_ID,
  slotCounts,
  type PolicyDef,
  type Push,
  type SlotCounts,
} from "./content/politics";
import { CIVIC_BY_ID } from "./content/research";
import { UNITS } from "./content/units";
import { distance } from "./hex";
import { citiesOf, knows, playerEra } from "./rules";
import { convert, conversionOpenness, majorityReligion, nationalReligion, preacherStrength, processReligion } from "./religion";
import type { City, GameState, Ideology, Player, Unit } from "./types";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** A penalty of size x as a mood change (avoids -0). */
const penalty = (x: number) => (x > 0 ? -x : 0);

export interface MoodLine {
  label: string;
  amount: number;
}

// ---------- Government family ----------

export function govFamily(p: Player): GovFamily {
  return GOVERNMENTS[p.government]?.family ?? "none";
}

export function govTier(p: Player): number {
  return GOVERNMENTS[p.government]?.tier ?? 0;
}

export const FAMILY_NAMES: Record<GovFamily, string> = {
  none: "Chiefdom",
  republican: "Republican",
  autocratic: "Autocratic",
  collectivist: "Collectivist",
  theocratic: "Theocratic",
};

// ---------- Ideology ----------

export function philosophyPush(state: GameState, p: Player): Push {
  const out = { outlook: 0, posture: 0 };
  const ph = p.philosophy ? PHILOSOPHY_BY_ID[p.philosophy] : undefined;
  if (ph) {
    out.outlook += ph.push.outlook;
    out.posture += ph.push.posture;
  }
  const s = state.balance.politics.tenetShift;
  for (const t of p.tenets) {
    const d = TENET_BY_ID[t];
    if (!d) continue;
    out.outlook += d.dir.outlook * s;
    out.posture += d.dir.posture * s;
  }
  return out;
}

export function religionPush(state: GameState, p: Player): Push {
  const id = nationalReligion(state, p.id);
  const def = id ? RELIGION_BY_ID[id] : undefined;
  const w = state.balance.politics.religionWeight;
  return def ? { outlook: def.push.outlook * w, posture: def.push.posture * w } : { outlook: 0, posture: 0 };
}

export function computeIdeology(state: GameState, p: Player): Ideology {
  const w = state.balance.politics.leanWeight;
  const ph = philosophyPush(state, p);
  const rel = religionPush(state, p);
  // Before a philosophy is founded the civ's full lean applies.
  const lw = p.philosophy ? w : 1;
  return {
    outlook: clamp(p.lean.outlook * lw + ph.outlook + rel.outlook, -1, 1),
    posture: clamp(p.lean.posture * lw + ph.posture + rel.posture, -1, 1),
  };
}

/** Mood from philosophy and religion agreeing (+) or clashing (−), per axis. */
export function ideologyHarmony(state: GameState, p: Player): number {
  if (!p.philosophy) return 0;
  const id = nationalReligion(state, p.id);
  if (!id) return 0;
  const ph = philosophyPush(state, p);
  const rel = religionPush(state, p);
  const thr = state.balance.politics.clashThreshold;
  const m = state.balance.mood;
  let mood = 0;
  for (const k of ["outlook", "posture"] as const) {
    if (Math.abs(ph[k]) < thr || Math.abs(rel[k]) < thr) continue;
    mood += Math.sign(ph[k]) === Math.sign(rel[k]) ? m.ideologyReinforceBonus / 2 : -m.ideologyClashPenalty / 2;
  }
  return mood;
}

export type Stance = "Conqueror" | "Crusader" | "Hermit" | "Missionary";
export function stance(i: Ideology): Stance {
  if (i.posture >= 0) return i.outlook >= 0 ? "Crusader" : "Conqueror";
  return i.outlook >= 0 ? "Missionary" : "Hermit";
}

// ---------- Philosophy and tenets ----------

export function philosophyIsDue(state: GameState, p: Player): boolean {
  return !p.philosophy && Object.keys(p.civics.known).length >= state.balance.politics.philosophyCivicCount;
}

export function availablePhilosophies(state: GameState): string[] {
  const taken = new Set(state.players.map((p) => p.philosophy).filter(Boolean));
  return PHILOSOPHIES.filter((x) => !taken.has(x.id)).map((x) => x.id);
}

export function foundPhilosophy(state: GameState, p: Player, id: string): string | null {
  if (p.philosophy) return "already founded";
  if (!philosophyIsDue(state, p)) return `needs ${state.balance.politics.philosophyCivicCount} civics`;
  if (!availablePhilosophies(state).includes(id)) return "taken";
  p.philosophy = id;
  p.philosophyDue = -1;
  p.ideology = computeIdeology(state, p);
  addEvent(state, p.id, "politics", `You founded the philosophy ${PHILOSOPHY_BY_ID[id].name}`);
  for (const q of state.players) if (q.alive && q.id !== p.id && q.met.includes(p.id)) addEvent(state, q.id, "politics", `${p.name} founded ${PHILOSOPHY_BY_ID[id].name}`);
  return null;
}

/** Tenets earned: one per civic era reached after the first. */
export function tenetsEarned(p: Player): number {
  if (!p.philosophy) return 0;
  const eras = new Set<number>();
  for (const id of Object.keys(p.civics.known)) eras.add(CIVIC_BY_ID[id]?.era ?? 0);
  eras.delete(0);
  return eras.size;
}

export function tenetsOwed(p: Player): number {
  return Math.max(0, Math.min(TENETS.length, tenetsEarned(p)) - p.tenets.length);
}

export function adoptTenet(state: GameState, p: Player, id: string): string | null {
  if (tenetsOwed(p) <= 0) return "no tenet to adopt";
  if (!TENET_BY_ID[id] || p.tenets.includes(id)) return "not available";
  p.tenets.push(id);
  if (tenetsOwed(p) <= 0) p.philosophyDue = -1;
  p.ideology = computeIdeology(state, p);
  addEvent(state, p.id, "politics", `Adopted the tenet ${TENET_BY_ID[id].name}`);
  return null;
}

/** Pick the option whose push is closest to `want` (used by the AI and when a human lets the timer run out). */
function closest<T extends { id: string }>(items: T[], push: (x: T) => Push, want: Push): T | undefined {
  let best: T | undefined;
  let bestD = Infinity;
  for (const x of items) {
    const v = push(x);
    const d = (v.outlook - want.outlook) ** 2 + (v.posture - want.posture) ** 2;
    if (d < bestD) {
      bestD = d;
      best = x;
    }
  }
  return best;
}

export function suggestPhilosophy(state: GameState, p: Player): string | null {
  const left = availablePhilosophies(state).map((id) => PHILOSOPHY_BY_ID[id]);
  const civ = CIV_BY_ID[p.civId];
  const want = { outlook: civ.ideology.outlook * 0.5, posture: civ.ideology.posture * 0.5 };
  return closest(left, (x) => x.push, want)?.id ?? null;
}

export function suggestTenet(state: GameState, p: Player): string | null {
  const left = TENETS.filter((t) => !p.tenets.includes(t.id));
  const civ = CIV_BY_ID[p.civId];
  // Tenets drift the civ toward its traditional lean.
  const gap = { outlook: civ.ideology.outlook - p.ideology.outlook, posture: civ.ideology.posture - p.ideology.posture };
  const n = Math.hypot(gap.outlook, gap.posture) || 1;
  return closest(left, (x) => x.dir, { outlook: gap.outlook / n, posture: gap.posture / n })?.id ?? null;
}

// ---------- Policy cards ----------

export function policySlots(p: Player): SlotCounts {
  return slotCounts(govTier(p), govFamily(p));
}

export function availablePolicies(p: Player): PolicyDef[] {
  return POLICIES.filter((x) => knows(p, x));
}

/** True when the cards fit the government's slots (wildcards take any card). */
export function policiesFit(p: Player, ids: string[]): boolean {
  if (new Set(ids).size !== ids.length) return false;
  const slots = { ...policySlots(p) };
  for (const id of ids) {
    const def = POLICY_BY_ID[id];
    if (!def || !knows(p, def)) return false;
    if (slots[def.slot] > 0) slots[def.slot]--;
    else if (slots.wildcard > 0) slots.wildcard--;
    else return false;
  }
  return true;
}

export function policySwapCost(state: GameState, p: Player): number {
  const b = state.balance.politics;
  return p.policyFree ? 0 : Math.round(b.policySwapGoldBase + b.policySwapGoldPerEra * playerEra(p));
}

export function setPolicies(state: GameState, p: Player, ids: string[]): string | null {
  if (!policiesFit(p, ids)) return "those cards do not fit your government's slots";
  const same = ids.length === p.policies.length && ids.every((x) => p.policies.includes(x));
  if (same) return null;
  const cost = policySwapCost(state, p);
  if (p.gold < cost) return `changing cards costs ${cost} gold`;
  p.gold -= cost;
  p.policies = [...ids];
  p.policyFree = false;
  return null;
}

/** Drop cards that no longer fit (after a government change). */
export function trimPolicies(p: Player): void {
  const keep: string[] = [];
  for (const id of p.policies) if (policiesFit(p, [...keep, id])) keep.push(id);
  p.policies = keep;
}

function policyDefs(p: Player): PolicyDef[] {
  return p.policies.map((id) => POLICY_BY_ID[id]).filter(Boolean);
}

export function policyBonus(p: Player, key: "science" | "culture" | "gold" | "production" | "faith" | "goods"): number {
  let s = 0;
  for (const d of policyDefs(p)) s += d.bonus?.[key] ?? 0;
  return s;
}
export function policyMorale(p: Player): number {
  return policyDefs(p).reduce((s, d) => s + (d.morale ?? 0), 0);
}
export function policyMaintenance(p: Player): number {
  return policyDefs(p).reduce((s, d) => s * (d.maintenance ?? 1), 1);
}
export function policyMood(p: Player): number {
  return policyDefs(p).reduce((s, d) => s + (d.mood ?? 0), 0);
}
/** Loyalty per turn from cards, which depends on outlook (censorship helps insular civs, hurts extroverted ones). */
export function policyLoyalty(p: Player): number {
  return policyDefs(p).reduce((s, d) => s + (d.loyaltyByOutlook ?? 0) * -p.ideology.outlook, 0);
}
export function policyConversionResist(p: Player): number {
  return policyDefs(p).reduce((s, d) => s * (d.conversionResist ?? 1), 1);
}
export function policyInfluence(p: Player): number {
  return policyDefs(p).reduce((s, d) => s + (d.influence ?? 0), 0);
}

/** Greedy card choice for the AI and the "auto" button. */
export function suggestPolicies(state: GameState, p: Player): string[] {
  const atWar = p.atWarWith.length > 0;
  const score = (d: PolicyDef): number => {
    let s = 0;
    const y = p.stats.yields;
    for (const [k, v] of Object.entries(d.bonus ?? {})) {
      const base = k === "goods" ? p.stats.goodsProduced * 2 : (y as Record<string, number>)[k] ?? 0;
      const w = k === "science" ? 1.2 : k === "faith" ? (p.religion ? 0.8 : 0.3) : k === "gold" ? 0.8 : 1;
      s += (v ?? 0) * base * w;
    }
    s += (d.morale ?? 0) * (atWar ? 1.5 : 0.3 + 0.4 * Math.max(0, p.ideology.posture));
    s += (1 - (d.maintenance ?? 1)) * p.stats.maintenance * 1.5;
    s += (d.mood ?? 0) * 0.8;
    s += (d.loyaltyByOutlook ?? 0) * -p.ideology.outlook * 2;
    s += (1 - (d.conversionResist ?? 1)) * 4 * (p.ideology.outlook < 0 ? 2 : 1);
    s += (d.influence ?? 0) * (govFamily(p) !== "none" ? 6 : 0) * (0.5 + Math.max(0, p.ideology.outlook));
    return s;
  };
  const cards = availablePolicies(p)
    .map((d) => ({ d, s: score(d) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.d.id.localeCompare(b.d.id));
  const out: string[] = [];
  for (const { d } of cards) if (policiesFit(p, [...out, d.id])) out.push(d.id);
  return out;
}

// ---------- Influence counters and government preference ----------

/** Update every city's influence counters and preferred family. */
export function processInfluence(state: GameState): void {
  const b = state.balance.politics;
  for (const c of state.cities) {
    const p = state.players[c.owner];
    for (const k of Object.keys(c.influence)) {
      c.influence[k] *= 1 - b.influenceDecay;
      if (c.influence[k] < 0.05) delete c.influence[k];
    }
    const add = (fam: string, v: number) => (c.influence[fam] = (c.influence[fam] ?? 0) + v);
    // Home government, weighted by how happy the city is.
    const happy = clamp(1 + c.last.amenityBalance * b.homeHappyPerAmenity, b.homeHappyMin, b.homeHappyMax);
    add(govFamily(p), b.homeInfluence * happy);
    const ph = p.philosophy ? PHILOSOPHY_BY_ID[p.philosophy] : undefined;
    if (ph) add(ph.family, b.philosophyInfluence);
    const rel = majorityReligion(state, c);
    if (rel) add(RELIGION_BY_ID[rel].family, b.religionInfluence);
    c.preferred = preferredFamily(state, c);
  }
}

export function preferredFamily(state: GameState, c: City): string {
  const home = govFamily(state.players[c.owner]);
  let best: string = home;
  let bestV = c.influence[home] ?? 0;
  for (const [k, v] of Object.entries(c.influence)) {
    if (v > bestV + 1e-9) {
      best = k;
      bestV = v;
    }
  }
  return best;
}

export function prefersOwnGovernment(state: GameState, c: City): boolean {
  return c.preferred === govFamily(state.players[c.owner]);
}

/** City amenities from politics: foreign government preference and a foreign majority religion cause unrest. */
export function politicsAmenities(state: GameState, c: City): number {
  const p = state.players[c.owner];
  if (hasAbility(p.civId, "kingOfKings")) return 0;
  const b = state.balance.politics;
  let a = 0;
  if (c.preferred && !prefersOwnGovernment(state, c)) a += b.mismatchAmenity;
  const rel = majorityReligion(state, c);
  const nat = nationalReligion(state, p.id);
  if (rel && rel !== nat && rel !== p.religion) a += b.foreignReligionAmenity;
  return a;
}

/** Foreign-influence resistance of a city: insular owners, policy cards, and the lamas ability. 1 = no resistance. */
export function influenceResist(state: GameState, c: City): number {
  const b = state.balance.politics;
  const owner = state.players[c.owner];
  let r = (1 - b.insularResist * Math.max(0, -owner.ideology.outlook)) * policyConversionResist(owner);
  if (hasAbility(owner.civId, "lamas") && owner.religion && majorityReligion(state, c) === owner.religion) r *= 1 - b.lamasResist;
  return r;
}

export function messengerRange(state: GameState, p: Player): number {
  const b = state.balance.politics;
  return Math.round(b.messengerBaseRange + b.messengerOutlookRange * Math.max(0, p.ideology.outlook));
}

export function messengerCost(state: GameState, p: Player): number {
  const b = state.balance.politics;
  return Math.round(b.messengerBaseCost + b.messengerCostPerEra * playerEra(p));
}

/** Distance from a player's nearest city to a tile. */
export function distanceFromEmpire(state: GameState, pid: number, tile: number): number {
  let d = Infinity;
  for (const c of citiesOf(state, pid)) d = Math.min(d, distance(state.map, c.tile, tile));
  return d;
}

export interface SpreadPreview {
  ok: boolean;
  error?: string;
  kind: "messenger" | "preacher";
  /** Messenger: influence added for `family`. Preacher: share of citizens converted. */
  amount: number;
  family?: string;
  religion?: string;
  /** What the city would prefer / follow afterwards. */
  after?: string;
  /** The city owner gains a grievance against the sender. */
  grievance: number;
}

/** Whether a messenger or preacher can target a city at all (range, borders, religion), ignoring its position. */
export function influenceTargetError(state: GameState, u: Unit, city: City): string | null {
  const p = state.players[u.owner];
  const role = UNITS[u.type]?.role;
  const owner = state.players[city.owner];
  if (role === "messenger") {
    if (govFamily(p) === "none") return "adopt a government family first";
    if (city.owner !== p.id) {
      if (p.atWarWith.includes(city.owner)) return "at war";
      if (distanceFromEmpire(state, p.id, city.tile) > messengerRange(state, p)) return `out of messenger range (${messengerRange(state, p)})`;
      const allied = isAllied(state, p.id, city.owner);
      if (!allied && !owner.openBordersTo.includes(p.id)) return "needs open borders";
    }
    return null;
  }
  if (role === "religious") {
    if (!u.religion) return "carries no religion";
    if (p.atWarWith.includes(city.owner)) return "at war";
    return null;
  }
  return "not a messenger or preacher";
}

export function previewSpread(state: GameState, u: Unit, city: City): SpreadPreview {
  const role = UNITS[u.type]?.role;
  const kind = role === "religious" ? "preacher" : "messenger";
  const out: SpreadPreview = { ok: false, kind, amount: 0, grievance: 0 };
  const err = influenceTargetError(state, u, city);
  if (err) return { ...out, error: err };
  if (u.charges <= 0) return { ...out, error: "no charges left" };
  if (distance(state.map, u.tile, city.tile) > 1) return { ...out, error: "must be in or next to the city" };
  if (u.spreadTurn === state.turn) return { ...out, error: "already spread this turn" };
  const p = state.players[u.owner];
  const b = state.balance.politics;
  const foreign = city.owner !== u.owner;
  if (kind === "messenger") {
    const fam = govFamily(p);
    let amt = b.messengerInfluence * (1 + policyInfluence(p) + (hasAbility(p.civId, "agora") ? b.agoraInfluenceBonus : 0));
    if (foreign) amt *= influenceResist(state, city);
    const after = { ...city.influence, [fam]: (city.influence[fam] ?? 0) + amt };
    const tmp = { ...city, influence: after } as City;
    return { ok: true, kind, amount: amt, family: fam, after: preferredFamily(state, tmp), grievance: foreign ? b.grievance.messenger : 0 };
  }
  const owner = state.players[city.owner];
  let amt = preacherStrength(state, u);
  if (foreign) amt *= conversionOpenness(state, city, policyConversionResist(owner));
  const tmp = { ...city, faiths: { ...city.faiths } } as City;
  convert(tmp, u.religion!, amt);
  return {
    ok: true,
    kind,
    amount: Math.min(1, amt),
    religion: u.religion,
    after: majorityReligion(state, tmp) ?? "none",
    grievance: foreign && owner.religion !== u.religion ? b.grievance.conversion : 0,
  };
}

/** Use one charge: a messenger adds influence for its civ's family; a preacher converts citizens. */
export function spread(state: GameState, u: Unit, city: City): string | null {
  const pv = previewSpread(state, u, city);
  if (!pv.ok) return pv.error ?? "cannot spread";
  const p = state.players[u.owner];
  const owner = state.players[city.owner];
  u.charges--;
  u.spreadTurn = state.turn;
  u.moves = 0;
  if (pv.kind === "messenger") {
    const fam = pv.family!;
    city.influence[fam] = (city.influence[fam] ?? 0) + pv.amount;
    city.preferred = preferredFamily(state, city);
    if (city.owner !== p.id) {
      const tier = govTier(p);
      owner.tierSeen[fam] = Math.max(owner.tierSeen[fam] ?? 0, tier);
      addGrievance(state, owner.id, p.id, pv.grievance);
      addEvent(state, owner.id, "influence", `A ${p.name} messenger is promoting ${FAMILY_NAMES[fam as GovFamily]} government in ${city.name}`, city.tile);
    }
  } else {
    convert(city, pv.religion!, pv.amount);
    if (city.owner !== p.id) {
      addGrievance(state, owner.id, p.id, pv.grievance);
      addEvent(state, owner.id, "religion", `A ${p.name} preacher is converting ${city.name} to ${RELIGION_BY_ID[pv.religion!].name}`, city.tile);
    }
  }
  if (u.charges <= 0) state.units = state.units.filter((x) => x.id !== u.id);
  return null;
}

/** Messengers and preachers with a target city spread there automatically once they arrive. */
export function autoSpread(state: GameState): void {
  for (const u of [...state.units]) {
    if (u.targetCity === undefined) continue;
    const city = state.cities.find((c) => c.id === u.targetCity);
    if (!city || influenceTargetError(state, u, city)) {
      u.targetCity = undefined;
      continue;
    }
    if (distance(state.map, u.tile, city.tile) <= 1 && u.spreadTurn !== state.turn) spread(state, u, city);
  }
}

// ---------- Grievances ----------

export function addGrievance(state: GameState, victim: number, offender: number, amount: number): void {
  if (amount <= 0 || victim === offender || victim < 0 || offender < 0) return;
  const p = state.players[victim];
  p.grievances[offender] = (p.grievances[offender] ?? 0) + amount;
}

export function grievanceMood(state: GameState, p: Player): number {
  const g = state.balance.politics.grievance;
  let s = 0;
  for (const [q, v] of Object.entries(p.grievances)) if (!p.atWarWith.includes(Number(q))) s += v * g.moodPerPoint;
  return penalty(Math.min(g.maxMood, s));
}

function decayGrievances(state: GameState): void {
  const g = state.balance.politics.grievance;
  for (const p of state.players) {
    for (const k of Object.keys(p.grievances)) {
      const q = state.players[Number(k)];
      // Outrage only fades when the rival stops; at war it is spent as morale instead of fading.
      if (p.atWarWith.includes(Number(k))) continue;
      p.grievances[k] = p.grievances[k] * (1 - g.decay) - g.decayFlat;
      if (p.grievances[k] < 0.5 || !q?.alive) delete p.grievances[k];
    }
  }
}

// ---------- Solidarity and restlessness ----------

export function solidarityCare(state: GameState, p: Player): number {
  const s = state.balance.politics.solidarity;
  return s.careMin + (1 - s.careMin) * Math.pow((p.ideology.outlook + 1) / 2, s.careExponent);
}

/** Wars in which a civ of p's government family is being attacked by someone p is not fighting. */
export function solidarityCalls(state: GameState, p: Player): { defender: number; aggressor: number; joined: boolean }[] {
  const fam = govFamily(p);
  if (fam === "none") return [];
  const out: { defender: number; aggressor: number; joined: boolean }[] = [];
  for (const w of state.wars) {
    const defender = w.aggressor === w.a ? w.b : w.a;
    if (defender === p.id || w.aggressor === p.id) continue;
    const d = state.players[defender];
    if (!d.alive || govFamily(d) !== fam || !p.met.includes(defender)) continue;
    if (isAllied(state, p.id, w.aggressor)) continue;
    out.push({ defender, aggressor: w.aggressor, joined: p.atWarWith.includes(w.aggressor) });
  }
  return out;
}

export function solidarityMood(state: GameState, p: Player): number {
  const s = state.balance.politics.solidarity;
  const unanswered = solidarityCalls(state, p).filter((x) => !x.joined).length;
  return penalty(Math.min(s.maxMood, unanswered * s.mood * solidarityCare(state, p)));
}

export function restlessnessMood(state: GameState, p: Player): number {
  const r = state.balance.politics.restlessness;
  if (p.ideology.posture <= r.postureMin) return 0;
  return penalty(Math.min(r.max, Math.max(0, p.peaceTurns - r.graceTurns) * r.perTurn * p.ideology.posture));
}

/** Political parts of national mood, for the mood total and its tooltip. */
export function politicalMood(state: GameState, p: Player): MoodLine[] {
  const out: MoodLine[] = [];
  const h = ideologyHarmony(state, p);
  if (h) out.push({ label: h > 0 ? "Philosophy and religion agree" : "Philosophy and religion clash", amount: h });
  const g = grievanceMood(state, p);
  if (g) out.push({ label: "Grievances against rivals", amount: g });
  const s = solidarityMood(state, p);
  if (s) out.push({ label: "Allies in our government family under attack", amount: s });
  const r = restlessnessMood(state, p);
  if (r) out.push({ label: "Restless in a long peace", amount: r });
  const pm = policyMood(p);
  if (pm) out.push({ label: "Policy cards", amount: pm });
  return out;
}

// ---------- Morale from politics ----------

/** Morale modifiers for p's armies fighting `enemy`: ideological war, grievances, solidarity, shared enemies, betrayal. */
export function politicalMorale(state: GameState, pid: number, enemy: number): MoodLine[] {
  const b = state.balance.politics;
  const p = state.players[pid];
  const out: MoodLine[] = [];
  if (enemy < 0 || enemy === pid) return out;
  const war = state.wars.find((w) => (w.a === pid && w.b === enemy) || (w.a === enemy && w.b === pid));
  if (war?.ideological && war.aggressor === pid) out.push({ label: "Ideological war", amount: b.ideologicalWarMorale });
  const g = p.grievances[enemy] ?? 0;
  if (g > 0) out.push({ label: "Grievances", amount: Math.min(b.grievance.maxMorale, g * b.grievance.moralePerPoint) });
  const usa = hasAbility(p.civId, "arsenal") ? 2 : 1;
  if (solidarityCalls(state, p).some((x) => x.joined && x.aggressor === enemy)) {
    out.push({ label: "Defending our government family", amount: b.solidarity.morale * solidarityCare(state, p) * usa });
  }
  if (allyIds(state, pid).some((a) => state.players[a].atWarWith.includes(enemy))) {
    out.push({ label: "Fighting beside an ally", amount: b.alliance.sharedEnemyMorale * usa });
  }
  for (const x of p.betrayals) if (x.target === enemy && x.until >= state.turn) out.push({ label: "Turned on an ally", amount: -x.amount });
  return out;
}

export function politicalMoraleTotal(state: GameState, pid: number, enemy: number): number {
  return politicalMorale(state, pid, enemy).reduce((s, x) => s + x.amount, 0);
}

/** An offensive civ attacking a civ with a different government family or religion fights an ideological war. */
export function isIdeologicalWar(state: GameState, from: number, to: number): boolean {
  const a = state.players[from];
  const b = state.players[to];
  if (a.ideology.posture < state.balance.combat.morale.offensiveThreshold) return false;
  if (govFamily(a) !== govFamily(b)) return true;
  const ra = nationalReligion(state, from);
  const rb = nationalReligion(state, to);
  return !!ra && !!rb && ra !== rb;
}

// ---------- Alliances ----------

export function isAllied(state: GameState, a: number, b: number): boolean {
  return state.alliances.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
}

export function allyIds(state: GameState, pid: number): number[] {
  const out: number[] = [];
  for (const x of state.alliances) {
    if (x.a === pid) out.push(x.b);
    else if (x.b === pid) out.push(x.a);
  }
  return out;
}

export function formAlliance(state: GameState, a: number, b: number): void {
  if (isAllied(state, a, b)) return;
  state.alliances.push({ a, b, since: state.turn });
  // Shared vision: each side sees the other's territory from now on.
  for (let i = 0; i < state.map.tiles.length; i++) {
    const o = state.map.tiles[i].owner;
    if (o === a) state.players[b].explored[i] = 1;
    if (o === b) state.players[a].explored[i] = 1;
  }
  state.allianceProposals = state.allianceProposals.filter((x) => !((x.from === a && x.to === b) || (x.from === b && x.to === a)));
  addEvent(state, a, "alliance", `Alliance formed with ${state.players[b].name}`);
  addEvent(state, b, "alliance", `Alliance formed with ${state.players[a].name}`);
}

export function breakAlliance(state: GameState, a: number, b: number): void {
  if (!isAllied(state, a, b)) return;
  state.alliances = state.alliances.filter((x) => !((x.a === a && x.b === b) || (x.a === b && x.b === a)));
  addEvent(state, a, "alliance", `Alliance with ${state.players[b].name} ended`);
  addEvent(state, b, "alliance", `${state.players[a].name} ended your alliance`);
}

/** Declaring war on an ally: the alliance ends and the betrayer's armies lose morale against that civ for a while. */
export function betrayalOnWar(state: GameState, from: number, to: number): void {
  const al = state.alliances.find((x) => (x.a === from && x.b === to) || (x.a === to && x.b === from));
  if (!al) return;
  const b = state.balance.politics.alliance;
  const p = state.players[from];
  const same = govFamily(p) === govFamily(state.players[to]) && govFamily(p) !== "none";
  const amount = b.betrayalMorale + (same ? b.betrayalSameFamilyExtra : 0);
  const turns = b.betrayalTurns + Math.min(b.betrayalTurnsMax, Math.floor((state.turn - al.since) / b.betrayalTurnsPerAllianceTurns));
  p.betrayals.push({ target: to, until: state.turn + turns, amount });
  addGrievance(state, to, from, state.balance.politics.grievance.betrayal);
  breakAlliance(state, from, to);
  addEvent(state, from, "alliance", `Your armies are uneasy about attacking a former ally: -${amount} morale against ${state.players[to].name} for ${turns} turns`);
}

// ---------- Turn processing ----------

/** Political step of the world turn: religion pressure, influence counters, ideology, grievances, restlessness. */
export function processPolitics(state: GameState): void {
  processReligion(state, (pid) => policyConversionResist(state.players[pid]));
  processInfluence(state);
  decayGrievances(state);
  for (const p of state.players) {
    if (!p.alive) continue;
    p.peaceTurns = p.atWarWith.length ? 0 : p.peaceTurns + 1;
    p.betrayals = p.betrayals.filter((x) => x.until >= state.turn);
    // Philosophy and tenets: humans get a turn to choose, then the engine picks for them.
    const owed = philosophyIsDue(state, p) || tenetsOwed(p) > 0;
    if (owed) {
      if (p.philosophyDue < 0) {
        p.philosophyDue = state.turn;
        if (p.isHuman) addEvent(state, p.id, "politics", philosophyIsDue(state, p) ? "Found your philosophy (Politics panel)" : "Adopt a new tenet (Politics panel)");
      }
      if (!p.isHuman || state.turn > p.philosophyDue) autoPhilosophy(state, p);
    }
    p.ideology = computeIdeology(state, p);
  }
}

/** Choose the philosophy and owed tenets for a player (AI, or a human who let the turn pass). */
export function autoPhilosophy(state: GameState, p: Player): void {
  if (philosophyIsDue(state, p)) {
    const id = suggestPhilosophy(state, p);
    if (id) foundPhilosophy(state, p, id);
  }
  let guard = 8;
  while (tenetsOwed(p) > 0 && guard-- > 0) {
    const t = suggestTenet(state, p);
    if (!t) break;
    adoptTenet(state, p, t);
  }
  p.philosophyDue = -1;
}
