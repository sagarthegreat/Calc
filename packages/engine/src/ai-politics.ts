/**
 * Politics AI: philosophy and tenets, religion, policy cards, messengers and preachers, expulsions,
 * alliances and answering solidarity calls. Acts only through applyCommand.
 */
import { victoryTrack } from "./victory";
import { applyCommand } from "./commands";
import { militaryPower } from "./combat";
import { CIV_BY_ID } from "./content/civs";
import { GOVERNMENTS, type GovFamily } from "./content/governments";
import { PHILOSOPHY_BY_ID, RELIGIONS } from "./content/politics";
import { UNITS, isInfluenceUnit } from "./content/units";
import { distance } from "./hex";
import {
  allyIds,
  autoPhilosophy,
  distanceFromEmpire,
  govFamily,
  influenceTargetError,
  isAllied,
  messengerCost,
  messengerRange,
  philosophyIsDue,
  previewSpread,
  setPolicies,
  solidarityCalls,
  solidarityCare,
  suggestPolicies,
  tenetsOwed,
  policySwapCost,
} from "./politics";
import { beliefsLeft, cannotFoundReligion, majorityReligion, preacherCost, religionsLeft } from "./religion";
import { random, type RngHolder } from "./rng";
import { citiesOf, knows } from "./rules";
import type { City, GameState, Player, Unit } from "./types";

/** Family the AI wants: what most of its citizens prefer, else its philosophy's, else its ideology's. */
export function aiPreferredFamily(state: GameState, p: Player): GovFamily {
  const tally = new Map<string, number>();
  let total = 0;
  for (const c of citiesOf(state, p.id)) {
    if (!c.preferred) continue;
    tally.set(c.preferred, (tally.get(c.preferred) ?? 0) + c.pop);
    total += c.pop;
  }
  let best: string | null = null;
  let bestV = total * 0.6;
  for (const [k, v] of tally) {
    if (k !== "none" && v >= bestV) {
      best = k;
      bestV = v;
    }
  }
  if (best) return best as GovFamily;
  if (p.philosophy) return PHILOSOPHY_BY_ID[p.philosophy].family;
  const { outlook, posture } = p.ideology;
  if (posture > 0.35) return "autocratic";
  if (outlook > 0.25) return "republican";
  if (outlook < -0.25) return "collectivist";
  return "theocratic";
}

export function aiChooseGovernment(state: GameState, p: Player): void {
  if (p.governmentTransition > 0) return;
  const fam = aiPreferredFamily(state, p);
  const cur = GOVERNMENTS[p.government];
  const known = Object.values(GOVERNMENTS).filter((g) => g.family === fam && knows(p, g) && g.tier > 0);
  known.sort((a, b) => b.tier - a.tier);
  const best = known[0];
  if (!best || best.id === cur.id) return;
  // Move up a tier freely; switch sideways only in peace, when the citizens clearly want another family.
  if (best.tier > cur.tier || (best.tier === cur.tier && cur.family !== fam && !p.atWarWith.length)) {
    applyCommand(state, { type: "setGovernment", player: p.id, government: best.id });
  }
}

export function aiAcceptsAlliance(state: GameState, p: Player, from: number): boolean {
  const q = state.players[from];
  if (!q?.alive || p.atWarWith.includes(from)) return false;
  if (allyIds(state, p.id).length >= 3) return false;
  if ((p.grievances[from] ?? 0) >= 8) return false;
  const fam = govFamily(p);
  if (fam !== "none" && fam === govFamily(q)) return true;
  return p.atWarWith.some((e) => q.atWarWith.includes(e));
}

export function aiRespondAlliance(state: GameState, pid: number): void {
  const p = state.players[pid];
  for (const pr of state.allianceProposals.filter((x) => x.to === pid)) {
    applyCommand(state, { type: "respondAlliance", player: pid, from: pr.from, accept: aiAcceptsAlliance(state, p, pr.from) });
  }
}

function seekAlliances(state: GameState, p: Player): void {
  if ((state.turn + p.id) % 10 !== 0) return;
  const fam = govFamily(p);
  for (const q of p.met) {
    const other = state.players[q];
    if (!other.alive || isAllied(state, p.id, q) || p.atWarWith.includes(q)) continue;
    if ((p.grievances[q] ?? 0) >= 5) continue;
    const like = fam !== "none" && fam === govFamily(other);
    const shared = p.atWarWith.some((e) => other.atWarWith.includes(e));
    if (!like && !shared) continue;
    if (state.allianceProposals.some((x) => x.from === p.id && x.to === q)) continue;
    applyCommand(state, { type: "proposeAlliance", player: p.id, to: q });
    return;
  }
}

function foundReligionIfAble(state: GameState, p: Player): void {
  if (cannotFoundReligion(state, p)) return;
  const civ = CIV_BY_ID[p.civId];
  const left = new Set(religionsLeft(state));
  const options = RELIGIONS.filter((r) => left.has(r.id));
  if (!options.length) return;
  options.sort(
    (a, b) =>
      (a.push.outlook - civ.ideology.outlook) ** 2 + (a.push.posture - civ.ideology.posture) ** 2 -
      ((b.push.outlook - civ.ideology.outlook) ** 2 + (b.push.posture - civ.ideology.posture) ** 2),
  );
  const fol = beliefsLeft(state, "follower");
  const fdr = beliefsLeft(state, "founder");
  if (!fol.length || !fdr.length) return;
  // Stable per-civ preference: rotate by player id.
  const f1 = fol[p.id % fol.length];
  const f2 = fdr[p.id % fdr.length];
  applyCommand(state, { type: "foundReligion", player: p.id, religion: options[0].id, follower: f1.id, founder: f2.id });
}

function managePolicies(state: GameState, p: Player): void {
  if (!p.policyFree && (state.turn + p.id) % 30 !== 0) return;
  const want = suggestPolicies(state, p);
  if (!p.policyFree && policySwapCost(state, p) > p.gold - state.balance.ai.goldReserve) return;
  setPolicies(state, p, want);
}

/** Best city for a messenger or preacher, by value of the spread there. */
function bestInfluenceTarget(state: GameState, p: Player, u: Unit): City | null {
  const role = UNITS[u.type].role;
  let best: City | null = null;
  let bestV = 0;
  // A civ chasing a religious win sends preachers farther, to the civs still holding out.
  const crusade = role === "religious" && p.ai.focus === "religious" && state.settings.victories.includes("religious");
  const holdouts = crusade ? new Set(victoryTrack(state, p.id, "religious").lines.filter((l) => !l.ok).map((l) => l.pid)) : new Set<number>();
  const vb = state.balance.ai.victory;
  for (const c of state.cities) {
    if (influenceTargetError(state, u, c)) continue;
    const d = distance(state.map, u.tile, c.tile);
    if (d > (crusade ? vb.crusadeRange : 20)) continue;
    const own = c.owner === p.id;
    let v = 0;
    if (role === "messenger") {
      const fam = govFamily(p);
      if (c.preferred === fam) continue;
      const pv = previewSpread(state, { ...u, tile: c.tile, spreadTurn: -1, charges: Math.max(1, u.charges) }, c);
      if (!pv.ok) continue;
      v = own ? 6 : 2 + 2 * Math.max(0, p.ideology.outlook);
      if (pv.after === fam) v += 3;
      // Insular civs mostly send counter-messengers home.
      if (!own && p.ideology.outlook < -0.2) v *= 0.4;
    } else {
      if (majorityReligion(state, c) === u.religion) continue;
      const share = c.faiths[u.religion!] ?? 0;
      v = (own ? 5 : 2 + 2 * Math.max(0, p.ideology.outlook)) + share * 4 - c.pop * 0.1;
      if (!own && p.ideology.outlook < -0.4 && !crusade) continue;
      if (holdouts.has(c.owner)) v += vb.holdoutBonus;
    }
    v /= 1 + d / 8;
    if (v > bestV) {
      bestV = v;
      best = c;
    }
  }
  return best;
}

function manageInfluenceUnits(state: GameState, p: Player): void {
  const mine = state.units.filter((u) => u.owner === p.id && isInfluenceUnit(u.type));
  for (const u of mine) {
    if (!state.units.includes(u)) continue;
    const cur = u.targetCity !== undefined ? state.cities.find((c) => c.id === u.targetCity) : undefined;
    if (cur && !influenceTargetError(state, u, cur) && u.target >= 0) continue;
    const t = bestInfluenceTarget(state, p, u);
    if (t) applyCommand(state, { type: "sendInfluence", player: p.id, unit: u.id, city: t.id });
    else if (u.charges > 0 && state.turn % 20 === 0) applyCommand(state, { type: "disband", player: p.id, unit: u.id });
  }
  const cities = citiesOf(state, p.id);
  if (!cities.length) return;
  // Messengers.
  const messengers = mine.filter((u) => u.type === "messenger").length;
  const maxM = (p.ideology.outlook > 0.2 ? 3 : 1) + (p.influence > 3 * messengerCost(state, p) ? 1 : 0);
  if (govFamily(p) !== "none" && messengers < maxM && p.influence >= messengerCost(state, p)) {
    const probe = { id: -1, owner: p.id, type: "messenger", tile: cities[0].tile, moves: 0, hp: 100, charges: 3, automated: false, target: -1 } as Unit;
    const range = messengerRange(state, p);
    const t = bestInfluenceTarget(state, p, probe);
    if (t && distanceFromEmpire(state, p.id, t.tile) <= range) {
      const from = [...cities].sort((a, b) => distance(state.map, a.tile, t.tile) - distance(state.map, b.tile, t.tile))[0];
      applyCommand(state, { type: "buyInfluenceUnit", player: p.id, city: from.id, unit: "messenger" });
    }
  }
  // Preachers.
  if (p.religion) {
    const preachers = mine.filter((u) => u.type === "preacher").length;
    const maxP = 1 + Math.floor(cities.length / 4) + (p.ai.focus === "religious" ? state.balance.ai.victory.preachersFocusBonus : 0);
    const followers = cities.filter((c) => majorityReligion(state, c) === p.religion);
    if (preachers < maxP && followers.length && p.faith >= preacherCost(state, p) + 10) {
      applyCommand(state, { type: "buyInfluenceUnit", player: p.id, city: followers[0].id, unit: "preacher" });
    }
  }
  // Newly bought units get orders right away.
  for (const u of state.units.filter((x) => x.owner === p.id && isInfluenceUnit(x.type) && x.targetCity === undefined)) {
    const t = bestInfluenceTarget(state, p, u);
    if (t) applyCommand(state, { type: "sendInfluence", player: p.id, unit: u.id, city: t.id });
  }
}

/** A rival's religion is close enough to a religious victory that preachers get turned away. */
function religionThreat(state: GameState, owner: number): boolean {
  if (!state.settings.victories.includes("religious")) return false;
  return victoryTrack(state, owner, "religious").progress >= state.balance.ai.victory.threatLevel;
}

function expelForeigners(state: GameState, p: Player): void {
  for (const u of [...state.units]) {
    if (u.owner === p.id || !isInfluenceUnit(u.type)) continue;
    if (state.map.tiles[u.tile].owner !== p.id) continue;
    if (isAllied(state, p.id, u.owner)) continue;
    const messenger = u.type === "messenger";
    const expel = messenger
      ? p.ideology.outlook < 0 || govFamily(state.players[u.owner]) !== govFamily(p)
      : u.religion !== p.religion && (p.ideology.outlook < -0.3 || (!!p.religion && (p.ai.focus === "religious" || religionThreat(state, u.owner))));
    if (expel) applyCommand(state, { type: "expel", player: p.id, unit: u.id });
  }
}

function answerSolidarity(state: GameState, p: Player, rng: RngHolder): void {
  if (p.atWarWith.length || state.turn < state.balance.ai.warMinTurn) return;
  const calls = solidarityCalls(state, p).filter((x) => !x.joined);
  // Allies under attack call too.
  for (const a of allyIds(state, p.id)) {
    for (const w of state.wars) {
      const defender = w.aggressor === w.a ? w.b : w.a;
      if (defender === a && w.aggressor !== p.id && !p.atWarWith.includes(w.aggressor)) calls.push({ defender, aggressor: w.aggressor, joined: false });
    }
  }
  if (!calls.length) return;
  const care = solidarityCare(state, p) + 0.2 * Math.max(0, p.ideology.posture);
  if (random(rng) > care * state.balance.ai.solidarityJoinChance) return;
  const mine = militaryPower(state, p.id);
  for (const c of calls) {
    if (isAllied(state, p.id, c.aggressor)) continue;
    if (!p.met.includes(c.aggressor)) continue;
    const theirs = militaryPower(state, c.aggressor);
    if (mine + militaryPower(state, c.defender) < theirs * 1.1) continue;
    applyCommand(state, { type: "declareWar", player: p.id, target: c.aggressor });
    return;
  }
}

export function politicsAi(state: GameState, p: Player, rng: RngHolder): void {
  if (philosophyIsDue(state, p) || tenetsOwed(p) > 0) autoPhilosophy(state, p);
  foundReligionIfAble(state, p);
  managePolicies(state, p);
  expelForeigners(state, p);
  manageInfluenceUnits(state, p);
  aiRespondAlliance(state, p.id);
  seekAlliances(state, p);
  answerSolidarity(state, p, rng);
}
