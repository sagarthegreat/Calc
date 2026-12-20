/**
 * Religion, following the usual 4X model: a civ founds a religion with faith, picks one follower and one
 * founder belief, and the religion spreads by pressure from nearby cities and by preachers bought with faith.
 * A city follows the religion held by more than half its citizens.
 */
import { addEvent } from "./cityops";
import { BELIEF_BY_ID, RELIGION_BY_ID, type BeliefDef } from "./content/politics";
import { distance } from "./hex";
import { citiesOf, playerEra } from "./rules";
import type { City, FoundedReligion, GameState, Player, Unit, Yields } from "./types";

export function religionOf(state: GameState, id: string): FoundedReligion | undefined {
  return state.religions.find((r) => r.id === id);
}

/** The religion more than half the city follows, or null. */
export function majorityReligion(state: GameState, city: City): string | null {
  let best: string | null = null;
  let bestShare = state.balance.religion.majorityShare;
  for (const [id, share] of Object.entries(city.faiths)) {
    if (share > bestShare) {
      best = id;
      bestShare = share;
    }
  }
  return best;
}

/** The religion most of a civ's citizens follow (population-weighted), or null. Sets the religion side of ideology. */
export function nationalReligion(state: GameState, pid: number): string | null {
  const tally = new Map<string, number>();
  let total = 0;
  for (const c of citiesOf(state, pid)) {
    total += c.pop;
    for (const [id, share] of Object.entries(c.faiths)) tally.set(id, (tally.get(id) ?? 0) + share * c.pop);
  }
  let best: string | null = null;
  let bestV = total * state.balance.religion.majorityShare;
  for (const [id, v] of tally) {
    if (v > bestV) {
      best = id;
      bestV = v;
    }
  }
  return best;
}

export function maxReligions(state: GameState): number {
  const r = state.balance.religion;
  return r.maxReligionsBase + Math.floor(state.settings.numPlayers / 2) * r.maxReligionsPerTwoPlayers;
}

export function religionsLeft(state: GameState): string[] {
  const taken = new Set(state.religions.map((r) => r.id));
  return Object.keys(RELIGION_BY_ID).filter((id) => !taken.has(id));
}

export function beliefsLeft(state: GameState, kind: "follower" | "founder"): BeliefDef[] {
  const taken = new Set(state.religions.flatMap((r) => r.beliefs));
  return Object.values(BELIEF_BY_ID).filter((b) => b.kind === kind && !taken.has(b.id));
}

/** Why the player cannot found a religion now, or null if it can. */
export function cannotFoundReligion(state: GameState, p: Player): string | null {
  const r = state.balance.religion;
  if (p.religion) return "already founded a religion";
  if (!p.civics.known[r.unlockCivic]) return "needs the Rites civic";
  if (state.religions.length >= maxReligions(state)) return "every religion slot in this world is taken";
  if (p.faith < r.foundFaith) return `needs ${r.foundFaith} faith`;
  if (!citiesOf(state, p.id).length) return "needs a city";
  return null;
}

export function foundReligion(state: GameState, p: Player, id: string, follower: string, founder: string): string | null {
  const why = cannotFoundReligion(state, p);
  if (why) return why;
  if (!RELIGION_BY_ID[id] || state.religions.some((r) => r.id === id)) return "religion not available";
  const fb = BELIEF_BY_ID[follower];
  const fd = BELIEF_BY_ID[founder];
  if (!fb || fb.kind !== "follower" || !fd || fd.kind !== "founder") return "pick one follower and one founder belief";
  const taken = new Set(state.religions.flatMap((r) => r.beliefs));
  if (taken.has(follower) || taken.has(founder)) return "belief already taken";
  const holy = citiesOf(state, p.id).find((c) => c.id === p.capitalCityId) ?? citiesOf(state, p.id)[0];
  p.faith -= state.balance.religion.foundFaith;
  p.religion = id;
  state.religions.push({ id, founder: p.id, holyCity: holy.id, beliefs: [follower, founder], turn: state.turn });
  holy.faiths = { [id]: state.balance.religion.holyCityShare };
  const name = RELIGION_BY_ID[id].name;
  addEvent(state, p.id, "religion", `You founded ${name} in ${holy.name}`, holy.tile);
  for (const q of state.players) if (q.alive && q.id !== p.id && q.met.includes(p.id)) addEvent(state, q.id, "religion", `${p.name} founded ${name}`);
  return null;
}

/** Flat yields a city gets from its majority religion's follower belief. */
export function religionCityYields(state: GameState, city: City): Partial<Yields> {
  const id = majorityReligion(state, city);
  if (!id) return {};
  const rel = religionOf(state, id);
  if (!rel) return {};
  const out: Partial<Yields> = {};
  for (const b of rel.beliefs) {
    const def = BELIEF_BY_ID[b];
    if (def?.kind !== "follower" || !def.cityYields) continue;
    for (const [k, v] of Object.entries(def.cityYields)) out[k as keyof Yields] = (out[k as keyof Yields] ?? 0) + (v ?? 0);
  }
  return out;
}

export function religionCityAmenities(state: GameState, city: City): number {
  const id = majorityReligion(state, city);
  const rel = id ? religionOf(state, id) : undefined;
  if (!rel) return 0;
  let a = 0;
  for (const b of rel.beliefs) a += BELIEF_BY_ID[b]?.cityAmenities ?? 0;
  return a;
}

export function followerCities(state: GameState, id: string): City[] {
  return state.cities.filter((c) => majorityReligion(state, c) === id);
}

/** Founder belief income: yields per city in the world that follows the founder's religion. */
export function founderIncome(state: GameState, pid: number): Partial<Yields> {
  const p = state.players[pid];
  if (!p.religion) return {};
  const rel = religionOf(state, p.religion);
  if (!rel) return {};
  const n = followerCities(state, rel.id).length;
  const out: Partial<Yields> = {};
  for (const b of rel.beliefs) {
    const def = BELIEF_BY_ID[b];
    if (def?.kind !== "founder" || !def.perFollowerCity) continue;
    for (const [k, v] of Object.entries(def.perFollowerCity)) out[k as keyof Yields] = (out[k as keyof Yields] ?? 0) + (v ?? 0) * n;
  }
  return out;
}

/** How easily a city's citizens convert: insular civs resist, extroverted civs are more open. */
export function conversionOpenness(state: GameState, city: City, conversionResist = 1): number {
  const r = state.balance.religion;
  const o = state.players[city.owner].ideology.outlook;
  return (1 - r.insularResist * Math.max(0, -o)) * (1 + r.extrovertVulnerability * Math.max(0, o)) * conversionResist;
}

/** Shift a city's followers toward religion `id` by `amount` (0..1 of its citizens). */
export function convert(city: City, id: string, amount: number): void {
  const a = Math.max(0, Math.min(1, amount));
  for (const k of Object.keys(city.faiths)) city.faiths[k] *= 1 - a;
  city.faiths[id] = (city.faiths[id] ?? 0) + a;
  for (const k of Object.keys(city.faiths)) if (city.faiths[k] < 0.005) delete city.faiths[k];
}

/**
 * Religious pressure step: every city that follows a religion presses on cities nearby (and on itself);
 * holy cities press harder. Followers move a little toward the pressure mix each turn.
 */
export function processReligion(state: GameState, resistOf: (pid: number) => number): void {
  const r = state.balance.religion;
  if (!state.religions.length) return;
  const sources: { tile: number; id: string; w: number; city: number }[] = [];
  const holy = new Set(state.religions.map((x) => x.holyCity));
  for (const c of state.cities) {
    const id = majorityReligion(state, c);
    if (id) sources.push({ tile: c.tile, id, w: holy.has(c.id) ? r.holyCityPressure : r.pressurePerCity, city: c.id });
  }
  const updates: [City, Map<string, number>][] = [];
  for (const c of state.cities) {
    const inflow = new Map<string, number>();
    for (const s of sources) {
      const w = s.city === c.id ? r.selfPressure * s.w : s.w * (1 - distance(state.map, s.tile, c.tile) / (r.pressureRange + 1));
      if (w <= 0) continue;
      inflow.set(s.id, (inflow.get(s.id) ?? 0) + w);
    }
    if (inflow.size) updates.push([c, inflow]);
  }
  for (const [c, inflow] of updates) {
    let total = 0;
    for (const v of inflow.values()) total += v;
    const open = conversionOpenness(state, c, resistOf(c.owner));
    const shift = Math.min(r.maxShiftPerTurn, (total * r.conversionRate * open) / Math.sqrt(Math.max(1, c.pop)));
    // Move `shift` of the citizens toward the pressure mix.
    for (const k of Object.keys(c.faiths)) c.faiths[k] *= 1 - shift;
    for (const [id, v] of inflow) c.faiths[id] = (c.faiths[id] ?? 0) + (shift * v) / total;
    for (const k of Object.keys(c.faiths)) if (c.faiths[k] < 0.005) delete c.faiths[k];
  }
}

export function preacherCost(state: GameState, p: Player): number {
  const r = state.balance.religion;
  return Math.round(r.preacherBaseCost + r.preacherCostPerEra * playerEra(p));
}

/** Share of a city's citizens a preacher converts. */
export function preacherStrength(state: GameState, u: Unit): number {
  const rel = u.religion ? religionOf(state, u.religion) : undefined;
  let s = state.balance.religion.preacherSpread;
  if (rel) for (const b of rel.beliefs) s *= 1 + (BELIEF_BY_ID[b]?.spreadBonus ?? 0);
  return s;
}
