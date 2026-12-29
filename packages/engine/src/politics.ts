/**
 * Politics: government families spread through citizens the way religions do, plus policy cards,
 * grievances and alliances.
 *
 * One-line rules (tooltips):
 * - Every city spreads its owner's government family to itself and cities nearby; happy cities and the capital spread it hardest.
 * - A city "leans" to a family when more than half its citizens favor it.
 * - Messengers (bought with influence from culture) convert a share of a city's citizens to your government family.
 * - A city leaning to a foreign family has unrest and loses loyalty; at 1 population that family's civ can win it over.
 * - Citizens abroad who lean to your government make your goods count more toward economic victory.
 * - Grievances: rival actions build outrage that lowers mood until you go to war with them, where it becomes morale.
 */
import { addEvent } from "./cityops";
import { GOVERNMENTS, type GovFamily } from "./content/governments";
import { hasAbility } from "./content/civs";
import {
  POLICIES,
  POLICY_BY_ID,
  RELIGION_BY_ID,
  slotCounts,
  type PolicyDef,
  type SlotCounts,
} from "./content/politics";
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

// ---------- Ideology (a civ's fixed temperament) ----------

/** A civ's temperament on the two axes: its traditional lean. It no longer changes during the game. */
export function computeIdeology(_state: GameState, p: Player): Ideology {
  return { outlook: clamp(p.lean.outlook, -1, 1), posture: clamp(p.lean.posture, -1, 1) };
}

export type Stance = "Conqueror" | "Crusader" | "Hermit" | "Missionary";
export function stance(i: Ideology): Stance {
  if (i.posture >= 0) return i.outlook >= 0 ? "Crusader" : "Conqueror";
  return i.outlook >= 0 ? "Missionary" : "Hermit";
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

// ---------- Citizens' leanings (spread like religion) ----------

/** Shift a city's citizens toward government family `fam` by `amount` (0..1 of its citizens). */
export function convertLeaning(city: City, fam: string, amount: number): void {
  const a = clamp(amount, 0, 1);
  for (const k of Object.keys(city.leanings)) city.leanings[k] *= 1 - a;
  city.leanings[fam] = (city.leanings[fam] ?? 0) + a;
  for (const k of Object.keys(city.leanings)) if (city.leanings[k] < 0.005) delete city.leanings[k];
}

/** The government family more than half the city favors, or "" if none has a majority. */
export function majorityLeaning(state: GameState, c: City): string {
  let best = "";
  let bestShare = state.balance.politics.majorityShare;
  for (const [k, v] of Object.entries(c.leanings)) {
    if (v > bestShare) {
      best = k;
      bestShare = v;
    }
  }
  return best;
}

/** How hard a city spreads its owner's government: happier cities spread more, the capital most. */
export function leaningStrength(state: GameState, c: City): number {
  const b = state.balance.politics;
  const p = state.players[c.owner];
  const happy = clamp(1 + c.last.amenityBalance * b.homeHappyPerAmenity, b.homeHappyMin, b.homeHappyMax);
  return b.leaningPerCity * happy * (c.id === p.capitalCityId ? b.capitalLeaning : 1);
}

/**
 * Political pressure step, the same shape as religious pressure: every city whose owner has a government
 * family presses that family on itself and on cities nearby. Citizens drift a little toward the mix each turn;
 * foreign families are resisted by insular owners.
 */
export function processLeanings(state: GameState): void {
  const b = state.balance.politics;
  const sources: { tile: number; fam: string; w: number; city: number }[] = [];
  for (const c of state.cities) {
    const fam = govFamily(state.players[c.owner]);
    if (fam !== "none") sources.push({ tile: c.tile, fam, w: leaningStrength(state, c), city: c.id });
  }
  if (!sources.length) return;
  const updates: [City, Map<string, number>][] = [];
  for (const c of state.cities) {
    const home = govFamily(state.players[c.owner]);
    const resist = influenceResist(state, c);
    const inflow = new Map<string, number>();
    for (const s of sources) {
      let w = s.city === c.id ? b.selfLeaning * s.w : s.w * (1 - distance(state.map, s.tile, c.tile) / (b.leaningRange + 1));
      if (w <= 0) continue;
      if (s.fam !== home) w *= resist;
      inflow.set(s.fam, (inflow.get(s.fam) ?? 0) + w);
    }
    if (inflow.size) updates.push([c, inflow]);
  }
  for (const [c, inflow] of updates) {
    let total = 0;
    for (const v of inflow.values()) total += v;
    const shift = Math.min(b.maxLeaningShift, (total * b.leaningRate) / Math.sqrt(Math.max(1, c.pop)));
    for (const k of Object.keys(c.leanings)) c.leanings[k] *= 1 - shift;
    for (const [fam, v] of inflow) c.leanings[fam] = (c.leanings[fam] ?? 0) + (shift * v) / total;
    for (const k of Object.keys(c.leanings)) if (c.leanings[k] < 0.005) delete c.leanings[k];
    c.preferred = majorityLeaning(state, c);
  }
}

/** True when the city's citizens lean to a government family other than their owner's. */
export function leansForeign(state: GameState, c: City): boolean {
  return !!c.preferred && c.preferred !== govFamily(state.players[c.owner]);
}

/** Kept for callers that ask the positive question. */
export function prefersOwnGovernment(state: GameState, c: City): boolean {
  return !leansForeign(state, c);
}

/** Share of a civ's citizens (population-weighted) who lean to government family `fam`. */
export function leaningShare(state: GameState, pid: number, fam: string): number {
  let total = 0;
  let v = 0;
  for (const c of citiesOf(state, pid)) {
    total += c.pop;
    v += (c.leanings[fam] ?? 0) * c.pop;
  }
  return total > 0 ? v / total : 0;
}

/** City amenities from politics: citizens leaning to a foreign government, and a foreign majority religion, cause unrest. */
export function politicsAmenities(state: GameState, c: City): number {
  const p = state.players[c.owner];
  if (hasAbility(p.civId, "kingOfKings")) return 0;
  const b = state.balance.politics;
  let a = 0;
  if (leansForeign(state, c)) a += b.mismatchAmenity;
  const rel = majorityReligion(state, c);
  const nat = nationalReligion(state, p.id);
  if (rel && rel !== nat && rel !== p.religion) a += b.foreignReligionAmenity;
  return a;
}

/** Resistance to foreign political ideas: insular owners, policy cards, and the lamas ability. 1 = no resistance. */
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
  /** Share of the city's citizens converted. */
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
    let amt = b.messengerSpread * (1 + policyInfluence(p) + (hasAbility(p.civId, "agora") ? b.agoraInfluenceBonus : 0));
    if (foreign) amt *= influenceResist(state, city);
    amt = Math.min(1, amt);
    const tmp = { ...city, leanings: { ...city.leanings } } as City;
    convertLeaning(tmp, fam, amt);
    return { ok: true, kind, amount: amt, family: fam, after: majorityLeaning(state, tmp) || "none", grievance: foreign ? b.grievance.messenger : 0 };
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

/** Use one charge: a messenger converts citizens to its civ's government family; a preacher to its religion. */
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
    convertLeaning(city, fam, pv.amount);
    city.preferred = majorityLeaning(state, city);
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

/** Political parts of national mood, for the mood total and its tooltip. */
export function politicalMood(state: GameState, p: Player): MoodLine[] {
  const out: MoodLine[] = [];
  const g = grievanceMood(state, p);
  if (g) out.push({ label: "Grievances against rivals", amount: g });
  const pm = policyMood(p);
  if (pm) out.push({ label: "Policy cards", amount: pm });
  return out;
}

// ---------- Morale from politics ----------

/** Morale modifiers for p's armies fighting `enemy`: grievances, shared enemies, betrayal. */
export function politicalMorale(state: GameState, pid: number, enemy: number): MoodLine[] {
  const b = state.balance.politics;
  const p = state.players[pid];
  const out: MoodLine[] = [];
  if (enemy < 0 || enemy === pid) return out;
  const g = p.grievances[enemy] ?? 0;
  if (g > 0) out.push({ label: "Grievances", amount: Math.min(b.grievance.maxMorale, g * b.grievance.moralePerPoint) });
  const usa = hasAbility(p.civId, "arsenal") ? 2 : 1;
  if (allyIds(state, pid).some((a) => state.players[a].atWarWith.includes(enemy))) {
    out.push({ label: "Fighting beside an ally", amount: b.alliance.sharedEnemyMorale * usa });
  }
  for (const x of p.betrayals) if (x.target === enemy && x.until >= state.turn) out.push({ label: "Turned on an ally", amount: -x.amount });
  return out;
}

export function politicalMoraleTotal(state: GameState, pid: number, enemy: number): number {
  return politicalMorale(state, pid, enemy).reduce((s, x) => s + x.amount, 0);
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

/** Political step of the world turn: religious and political pressure, grievances. */
export function processPolitics(state: GameState): void {
  processReligion(state, (pid) => policyConversionResist(state.players[pid]));
  processLeanings(state);
  decayGrievances(state);
  for (const p of state.players) {
    if (!p.alive) continue;
    p.betrayals = p.betrayals.filter((x) => x.until >= state.turn);
  }
}
