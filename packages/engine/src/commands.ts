/**
 * Every game action is a command applied to state. applyCommand validates and mutates
 * the state in place; callers that need immutability clone first (see cloneState).
 */
import { doImprove } from "./automation";
import { completeItem, foundCity, transferCity } from "./cityops";
import { GOVERNMENTS } from "./content/governments";
import { CIVIC_BY_ID, TECH_BY_ID } from "./content/research";
import { UNITS } from "./content/units";
import {
  availableResearch,
  buildCost,
  canBuild,
  canFoundCityAt,
  hasTradeAgreement,
  isPurchasable,
  knows,
  spareTradeCapacity,
  nextResearchStep,
  researchPath,
  startResearch,
} from "./rules";
import type { BuildItem, GameState, PeaceProposal } from "./types";
import { advanceUnit, canEnter, createUnit, mergeArmies, removeUnit } from "./units";
import {
  armyCap,
  atWar,
  attack,
  canMakePeace,
  declareWar,
  generalName,
  makePeace,
  promotionsAvailable,
  upgradeCost,
  upgradeTarget,
} from "./combat";
import { aiRespondPeace } from "./ai-military";
import { aiRespondAlliance } from "./ai-politics";
import { addEvent } from "./cityops";
import { isInfluenceUnit } from "./content/units";
import {
  addGrievance,
  adoptTenet,
  breakAlliance,
  formAlliance,
  foundPhilosophy,
  govFamily,
  influenceTargetError,
  isAllied,
  messengerCost,
  preferredFamily,
  setPolicies,
  spread,
  trimPolicies,
} from "./politics";
import { foundReligion, majorityReligion, preacherCost } from "./religion";
import { distance, neighbors } from "./hex";
import { rebase, strike, type StrikeTarget } from "./air";

export type Command =
  | { type: "moveUnit"; player: number; unit: number; to: number }
  | { type: "foundCity"; player: number; unit: number }
  | { type: "improve"; player: number; unit: number }
  | { type: "automate"; player: number; unit: number; on: boolean }
  | { type: "disband"; player: number; unit: number }
  | { type: "setProduction"; player: number; city: number; queue: BuildItem[] }
  | { type: "purchase"; player: number; city: number; item: BuildItem; currency: "gold" | "faith" }
  | { type: "setResearch"; player: number; tech: string }
  | { type: "setCivic"; player: number; civic: string }
  /** Aim for a later tech or civic: research follows the path to it, one step at a time. null clears the goal. */
  | { type: "setResearchGoal"; player: number; kind: "tech" | "civic"; goal: string | null }
  | { type: "setGovernment"; player: number; government: string }
  | { type: "setExportShare"; player: number; share: number }
  | { type: "proposeTrade"; player: number; to: number }
  | { type: "respondTrade"; player: number; from: number; accept: boolean }
  | { type: "cancelTrade"; player: number; partner: number }
  | { type: "setOpenBorders"; player: number; to: number; open: boolean }
  | { type: "attack"; player: number; unit: number; tile: number; raze?: boolean }
  | { type: "declareWar"; player: number; target: number }
  | { type: "proposePeace"; player: number; to: number; gold?: number; citiesGiven?: number[]; citiesAsked?: number[] }
  | { type: "respondPeace"; player: number; from: number; accept: boolean }
  | { type: "mergeArmy"; player: number; unit: number; into: number }
  | { type: "splitArmy"; player: number; unit: number; member: number }
  | { type: "upgradeArmy"; player: number; unit: number }
  | { type: "promote"; player: number; unit: number; promotion: string }
  | { type: "foundPhilosophy"; player: number; philosophy: string }
  | { type: "adoptTenet"; player: number; tenet: string }
  | { type: "foundReligion"; player: number; religion: string; follower: string; founder: string }
  | { type: "setPolicies"; player: number; policies: string[] }
  | { type: "buyInfluenceUnit"; player: number; city: number; unit: "messenger" | "preacher" }
  | { type: "sendInfluence"; player: number; unit: number; city: number }
  | { type: "spread"; player: number; unit: number; city: number }
  | { type: "expel"; player: number; unit: number }
  | { type: "proposeAlliance"; player: number; to: number }
  | { type: "respondAlliance"; player: number; from: number; accept: boolean }
  | { type: "leaveAlliance"; player: number; partner: number }
  | { type: "strike"; player: number; unit: number; target: StrikeTarget }
  | { type: "rebase"; player: number; unit: number; tile: number; carrier?: number }
  | { type: "endTurn"; player: number }
  /** Take back an ended turn while others are still playing (simultaneous turns). */
  | { type: "cancelEndTurn"; player: number };

export interface CommandResult {
  ok: boolean;
  error?: string;
  /** For a trade proposal to an AI civ: its immediate answer. */
  answer?: "accepted" | "declined";
}

const OK: CommandResult = { ok: true };
const fail = (error: string): CommandResult => ({ ok: false, error });

export function purchaseCost(state: GameState, player: number, item: BuildItem, currency: "gold" | "faith"): number {
  const p = state.players[player];
  const c = state.balance.city;
  const per = currency === "gold" ? c.purchaseGoldPerProduction : c.purchaseFaithPerProduction;
  return Math.round(buildCost(state, p, item) * per);
}

/** Validate and apply one command. Does not advance the world turn (see endTurn in game.ts). */
export function applyCommand(state: GameState, cmd: Command): CommandResult {
  const p = state.players[cmd.player];
  if (!p || !p.alive) return fail("no such player");
  if (state.winner) return fail("game over");
  switch (cmd.type) {
    case "moveUnit": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id) return fail("no such unit");
      if (cmd.to < 0 || cmd.to >= state.map.tiles.length) return fail("bad tile");
      if (u.army?.pinned) return fail("pinned: this army was hit in melee and cannot move away this turn");
      u.target = cmd.to;
      u.automated = false;
      advanceUnit(state, u);
      return OK;
    }
    case "foundCity": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id || UNITS[u.type].role !== "settler") return fail("not a settler");
      if (!canFoundCityAt(state, u.tile, p.id)) return fail("cannot found a city here");
      removeUnit(state, u.id);
      foundCity(state, p.id, u.tile);
      return OK;
    }
    case "improve": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id || u.type !== "builder") return fail("not a builder");
      return doImprove(state, u) ? OK : fail("nothing to improve here");
    }
    case "automate": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id) return fail("no such unit");
      u.automated = cmd.on;
      return OK;
    }
    case "disband": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id) return fail("no such unit");
      removeUnit(state, u.id);
      return OK;
    }
    case "setProduction": {
      const city = state.cities.find((c) => c.id === cmd.city);
      if (!city || city.owner !== p.id) return fail("no such city");
      for (const item of cmd.queue) if (!canBuild(state, city, item)) return fail(`cannot build ${item.id}`);
      city.queue = cmd.queue.slice(0, 8);
      return OK;
    }
    case "purchase": {
      const city = state.cities.find((c) => c.id === cmd.city);
      if (!city || city.owner !== p.id) return fail("no such city");
      if (!canBuild(state, city, cmd.item)) return fail("cannot build that");
      if (!isPurchasable(cmd.item)) return fail("districts, wonders and space projects cannot be purchased");
      const cost = purchaseCost(state, p.id, cmd.item, cmd.currency);
      const wallet = cmd.currency === "gold" ? p.gold : p.faith;
      if (wallet < cost) return fail("not enough " + cmd.currency);
      if (cmd.item.kind === "unit" && UNITS[cmd.item.id].role === "settler" && city.pop < 2) return fail("needs 2 population");
      if (cmd.currency === "gold") p.gold -= cost;
      else p.faith -= cost;
      if (city.queue[0]?.kind === cmd.item.kind && city.queue[0]?.id === cmd.item.id) city.queue.shift();
      // Purchases complete immediately.
      completeItem(state, city, cmd.item);
      return OK;
    }
    case "setResearch":
    case "setCivic": {
      const kind = cmd.type === "setResearch" ? "tech" : "civic";
      const id = cmd.type === "setResearch" ? cmd.tech : cmd.civic;
      const def = kind === "tech" ? TECH_BY_ID[id] : CIVIC_BY_ID[id];
      if (!def) return fail("unknown");
      if (!availableResearch(p, kind).some((d) => d.id === id)) return fail("not available");
      const rs = kind === "tech" ? p.tech : p.civics;
      startResearch(rs, id);
      // Picking a step off the goal's path drops the goal.
      if (rs.goal && !researchPath(p, kind, rs.goal).some((x) => x.id === id)) rs.goal = null;
      return OK;
    }
    case "setResearchGoal": {
      const rs = cmd.kind === "tech" ? p.tech : p.civics;
      if (cmd.goal === null) {
        rs.goal = null;
        return OK;
      }
      const def = cmd.kind === "tech" ? TECH_BY_ID[cmd.goal] : CIVIC_BY_ID[cmd.goal];
      if (!def) return fail("unknown");
      if (rs.known[cmd.goal]) return fail("already known");
      const next = nextResearchStep(p, cmd.kind, cmd.goal);
      if (!next) return fail("not reachable");
      rs.goal = cmd.goal;
      // Keep the current step if it is already on the way; otherwise switch to the first step.
      if (!rs.current || !researchPath(p, cmd.kind, cmd.goal).some((x) => x.id === rs.current)) startResearch(rs, next);
      return OK;
    }
    case "setGovernment": {
      const g = GOVERNMENTS[cmd.government];
      if (!g || !knows(p, g) || g.tier === 0) return fail("government not available");
      if (p.government === g.id) return OK;
      const cur = GOVERNMENTS[p.government];
      if (p.governmentTransition > 0) return fail("already in transition");
      if (g.tier > cur.tier) {
        p.government = g.id;
      } else {
        // Sideways (or down) switch: a transition during which production, science and culture pause.
        const turns = state.balance.government.transitionTurns[g.tier] * state.balance.government.gameSpeedMultiplier;
        p.government = g.id;
        p.governmentTransition = Math.round(turns);
      }
      trimPolicies(p);
      p.policyFree = true;
      shiftSupport(state, p.id, cur.family, g.family);
      return OK;
    }
    case "setExportShare": {
      if (!(cmd.share >= 0 && cmd.share <= 1)) return fail("share must be 0..1");
      p.exportShare = cmd.share;
      return OK;
    }
    case "proposeTrade": {
      const q = state.players[cmd.to];
      if (!q || !q.alive || q.id === p.id) return fail("no such player");
      if (!p.met.includes(q.id)) return fail("not met");
      if (p.atWarWith.includes(q.id)) return fail("at war");
      if (hasTradeAgreement(state, p.id, q.id)) return fail("already trading");
      if (spareTradeCapacity(state, p.id) <= 0) return fail("no trade capacity");
      if (spareTradeCapacity(state, q.id) <= 0) return fail(`${q.name} has no free trade capacity`);
      if (state.proposals.some((x) => x.from === p.id && x.to === q.id)) return OK;
      state.proposals.push({ from: p.id, to: q.id, turn: state.turn });
      return OK;
    }
    case "respondTrade": {
      const k = state.proposals.findIndex((x) => x.from === cmd.from && x.to === p.id);
      if (k < 0) return fail("no such proposal");
      state.proposals.splice(k, 1);
      if (!cmd.accept) {
        addGrievance(state, cmd.from, p.id, state.balance.politics.grievance.tradeDeclined);
        state.players[cmd.from].tradeRefusals[p.id] = state.turn;
        return OK;
      }
      if (hasTradeAgreement(state, p.id, cmd.from)) return OK;
      if (spareTradeCapacity(state, p.id) <= 0) return fail("no trade capacity");
      if (spareTradeCapacity(state, cmd.from) <= 0) return fail(`${state.players[cmd.from].name} has no free trade capacity`);
      if (p.atWarWith.includes(cmd.from)) return fail("at war");
      state.trade.push({ a: cmd.from, b: p.id, sinceTurn: state.turn });
      return OK;
    }
    case "cancelTrade": {
      const had = hasTradeAgreement(state, p.id, cmd.partner);
      state.trade = state.trade.filter((t) => !((t.a === p.id && t.b === cmd.partner) || (t.b === p.id && t.a === cmd.partner)));
      // Cutting off trade is an embargo in the victim's eyes.
      if (had) addGrievance(state, cmd.partner, p.id, state.balance.politics.grievance.embargo);
      return OK;
    }
    case "setOpenBorders": {
      const has = p.openBordersTo.includes(cmd.to);
      if (cmd.open && !has) p.openBordersTo.push(cmd.to);
      if (!cmd.open && has) p.openBordersTo = p.openBordersTo.filter((x) => x !== cmd.to);
      return OK;
    }
    case "attack": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id) return fail("no such unit");
      const r = attack(state, u, cmd.tile, !!cmd.raze);
      return r.ok ? OK : fail(r.error ?? "cannot attack");
    }
    case "strike": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id) return fail("no such air wing");
      const r = strike(state, u, cmd.target);
      return r.ok ? OK : fail(r.error ?? "cannot strike");
    }
    case "rebase": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id) return fail("no such air wing");
      const err = rebase(state, u, cmd.tile, cmd.carrier);
      return err ? fail(err) : OK;
    }
    case "declareWar": {
      const q = state.players[cmd.target];
      if (!q || !q.alive || q.id === p.id) return fail("no such player");
      if (!p.met.includes(q.id)) return fail("not met");
      if (atWar(state, p.id, q.id)) return fail("already at war");
      declareWar(state, p.id, q.id);
      return OK;
    }
    case "proposePeace": {
      const q = state.players[cmd.to];
      if (!q || !atWar(state, p.id, cmd.to)) return fail("not at war");
      if (!canMakePeace(state, p.id, cmd.to)) return fail(`peace needs ${state.balance.combat.minWarTurnsBeforePeace} turns of war`);
      const given = cmd.citiesGiven ?? [];
      const asked = cmd.citiesAsked ?? [];
      if (given.some((id) => state.cities.find((c) => c.id === id)?.owner !== p.id)) return fail("you can only give your own cities");
      if (asked.some((id) => state.cities.find((c) => c.id === id)?.owner !== cmd.to)) return fail("you can only ask for their cities");
      state.peaceProposals = state.peaceProposals.filter((x) => !(x.from === p.id && x.to === cmd.to));
      state.peaceProposals.push({ from: p.id, to: cmd.to, turn: state.turn, gold: Math.round(cmd.gold ?? 0), citiesGiven: given, citiesAsked: asked });
      if (!q.isHuman) aiRespondPeace(state, q.id);
      return OK;
    }
    case "respondPeace": {
      const k = state.peaceProposals.findIndex((x) => x.from === cmd.from && x.to === p.id);
      if (k < 0) return fail("no such proposal");
      const pr = state.peaceProposals[k];
      state.peaceProposals.splice(k, 1);
      if (!cmd.accept) return OK;
      return executePeace(state, pr) ? OK : fail("the terms can no longer be met");
    }
    case "mergeArmy": {
      const u = state.units.find((x) => x.id === cmd.unit);
      const into = state.units.find((x) => x.id === cmd.into);
      if (!u || !into || u.owner !== p.id || into.owner !== p.id || u.id === into.id) return fail("no such army");
      const d = distance(state.map, u.tile, into.tile);
      if (d > 1) return fail("armies must be on the same or adjacent tiles");
      if (d === 1 && u.moves <= 0) return fail("no moves left");
      if (u.type === "general" && !u.army) {
        if (!into.army || into.army.general) return fail("that army already has a general");
        into.army.general = generalName(state, p.id);
        removeUnit(state, u.id);
        return OK;
      }
      if (!u.army || !into.army) return fail("not an army");
      if (into.army.members.length >= armyCap(state, into) && !(u.army.general && !into.army.general)) return fail("that army is full");
      mergeArmies(state, u, into);
      return OK;
    }
    case "splitArmy": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id || !u.army) return fail("no such army");
      if (u.army.members.length < 2) return fail("an army of one cannot split");
      const type = u.army.members[cmd.member];
      if (!type) return fail("no such member");
      const free = neighbors(state.map, u.tile).find(
        (v) => canEnter(state, p.id, v, type) && !state.units.some((x) => x.tile === v && (x.army || x.owner !== p.id)),
      );
      if (free === undefined) return fail("no free tile next to this army");
      u.army.members.splice(cmd.member, 1);
      const n = createUnit(state, p.id, type, free);
      n.hp = u.hp;
      n.moves = 0;
      n.army!.morale = u.army.morale;
      n.army!.xp = u.army.xp;
      return OK;
    }
    case "upgradeArmy": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id || !u.army) return fail("no such army");
      const cost = upgradeCost(state, u);
      if (cost <= 0) return fail("nothing to upgrade");
      if (p.gold < cost) return fail("not enough gold");
      if (state.map.tiles[u.tile].owner !== p.id) return fail("upgrade inside your borders");
      p.gold -= cost;
      u.army.members = u.army.members.map((m) => upgradeTarget(p, m) ?? m);
      u.moves = 0;
      return OK;
    }
    case "promote": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner !== p.id || !u.army) return fail("no such army");
      if (!promotionsAvailable(state, u).includes(cmd.promotion)) return fail("promotion not available");
      u.army.promotions.push(cmd.promotion);
      return OK;
    }
    case "foundPhilosophy": {
      const err = foundPhilosophy(state, p, cmd.philosophy);
      return err ? fail(err) : OK;
    }
    case "adoptTenet": {
      const err = adoptTenet(state, p, cmd.tenet);
      return err ? fail(err) : OK;
    }
    case "foundReligion": {
      const err = foundReligion(state, p, cmd.religion, cmd.follower, cmd.founder);
      return err ? fail(err) : OK;
    }
    case "setPolicies": {
      const err = setPolicies(state, p, cmd.policies);
      return err ? fail(err) : OK;
    }
    case "buyInfluenceUnit": {
      const city = state.cities.find((c) => c.id === cmd.city);
      if (!city || city.owner !== p.id) return fail("no such city");
      if (cmd.unit === "messenger") {
        if (govFamily(p) === "none") return fail("adopt a government family first");
        const cost = messengerCost(state, p);
        if (p.influence < cost) return fail(`needs ${cost} influence`);
        p.influence -= cost;
        createUnit(state, p.id, "messenger", city.tile);
        return OK;
      }
      const rel = majorityReligion(state, city);
      if (!rel) return fail("this city follows no religion");
      const cost = preacherCost(state, p);
      if (p.faith < cost) return fail(`needs ${cost} faith`);
      p.faith -= cost;
      const u = createUnit(state, p.id, "preacher", city.tile);
      u.religion = rel;
      return OK;
    }
    case "sendInfluence": {
      const u = state.units.find((x) => x.id === cmd.unit);
      const city = state.cities.find((c) => c.id === cmd.city);
      if (!u || u.owner !== p.id || !isInfluenceUnit(u.type)) return fail("not a messenger or preacher");
      if (!city) return fail("no such city");
      const err = influenceTargetError(state, u, city);
      if (err) return fail(err);
      u.targetCity = city.id;
      u.target = city.tile;
      u.automated = false;
      advanceUnit(state, u);
      if (u.targetCity === city.id && distance(state.map, u.tile, city.tile) > 1 && u.target < 0) {
        u.targetCity = undefined;
        return fail("no path to that city");
      }
      if (distance(state.map, u.tile, city.tile) <= 1 && u.spreadTurn !== state.turn) spread(state, u, city);
      return OK;
    }
    case "spread": {
      const u = state.units.find((x) => x.id === cmd.unit);
      const city = state.cities.find((c) => c.id === cmd.city);
      if (!u || u.owner !== p.id) return fail("no such unit");
      if (!city) return fail("no such city");
      const err = spread(state, u, city);
      return err ? fail(err) : OK;
    }
    case "expel": {
      const u = state.units.find((x) => x.id === cmd.unit);
      if (!u || u.owner === p.id || !isInfluenceUnit(u.type)) return fail("not a foreign messenger or preacher");
      if (state.map.tiles[u.tile].owner !== p.id) return fail("only inside your borders");
      removeUnit(state, u.id);
      addEvent(state, u.owner, "influence", `${p.name} expelled your ${UNITS[u.type].name}`, u.tile);
      return OK;
    }
    case "proposeAlliance": {
      const q = state.players[cmd.to];
      if (!q || !q.alive || q.id === p.id) return fail("no such player");
      if (!p.met.includes(q.id)) return fail("not met");
      if (atWar(state, p.id, q.id)) return fail("at war");
      if (isAllied(state, p.id, q.id)) return fail("already allied");
      state.allianceProposals = state.allianceProposals.filter((x) => !(x.from === p.id && x.to === q.id));
      state.allianceProposals.push({ from: p.id, to: q.id, turn: state.turn });
      if (!q.isHuman) aiRespondAlliance(state, q.id);
      return OK;
    }
    case "respondAlliance": {
      const k = state.allianceProposals.findIndex((x) => x.from === cmd.from && x.to === p.id);
      if (k < 0) return fail("no such proposal");
      state.allianceProposals.splice(k, 1);
      if (!cmd.accept) return OK;
      if (atWar(state, p.id, cmd.from)) return fail("at war");
      formAlliance(state, p.id, cmd.from);
      return OK;
    }
    case "leaveAlliance": {
      if (!isAllied(state, p.id, cmd.partner)) return fail("not allied");
      breakAlliance(state, p.id, cmd.partner);
      return OK;
    }
    case "endTurn": {
      p.endedTurn = true;
      return OK;
    }
    case "cancelEndTurn": {
      if (!p.isHuman) return fail("not a human player");
      p.endedTurn = false;
      return OK;
    }
  }
}


/**
 * When a civ changes government family, its cities move support from the old family to the new one:
 * all of it when leaving the family-less Chiefdom, a share otherwise.
 */
export function shiftSupport(state: GameState, pid: number, from: string, to: string): void {
  if (from === to) return;
  const share = from === "none" ? 1 : state.balance.politics.familySwitchSupportShift;
  for (const c of state.cities) {
    if (c.owner !== pid) continue;
    const v = (c.influence[from] ?? 0) * share;
    if (v <= 0) continue;
    c.influence[from] -= v;
    c.influence[to] = (c.influence[to] ?? 0) + v;
    c.preferred = preferredFamily(state, c);
  }
}

/** Carry out an accepted peace: gold, cities, then peace. Returns false if the terms no longer hold. */
export function executePeace(state: GameState, pr: PeaceProposal): boolean {
  const a = state.players[pr.from];
  const b = state.players[pr.to];
  if (!atWar(state, a.id, b.id)) return false;
  const given = pr.citiesGiven.map((id) => state.cities.find((c) => c.id === id));
  const asked = pr.citiesAsked.map((id) => state.cities.find((c) => c.id === id));
  if (given.some((c) => !c || c.owner !== a.id) || asked.some((c) => !c || c.owner !== b.id)) return false;
  const payer = pr.gold >= 0 ? a : b;
  const amount = Math.min(Math.abs(pr.gold), Math.max(0, payer.gold));
  payer.gold -= amount;
  (payer === a ? b : a).gold += amount;
  makePeace(state, a.id, b.id);
  for (const c of given) transferCity(state, c!, b.id, "treaty");
  for (const c of asked) transferCity(state, c!, a.id, "treaty");
  return true;
}
