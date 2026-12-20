/**
 * Every game action is a command applied to state. applyCommand validates and mutates
 * the state in place; callers that need immutability clone first (see cloneState).
 */
import { doImprove } from "./automation";
import { completeItem, foundCity } from "./cityops";
import { GOVERNMENTS } from "./content/governments";
import { CIVIC_BY_ID, TECH_BY_ID } from "./content/research";
import { UNITS } from "./content/units";
import {
  availableResearch,
  buildCost,
  canBuild,
  canFoundCityAt,
  hasTradeAgreement,
  knows,
  spareTradeCapacity,
} from "./rules";
import type { BuildItem, GameState } from "./types";
import { advanceUnit, removeUnit } from "./units";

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
  | { type: "setGovernment"; player: number; government: string }
  | { type: "setExportShare"; player: number; share: number }
  | { type: "proposeTrade"; player: number; to: number }
  | { type: "respondTrade"; player: number; from: number; accept: boolean }
  | { type: "cancelTrade"; player: number; partner: number }
  | { type: "setOpenBorders"; player: number; to: number; open: boolean }
  | { type: "endTurn"; player: number };

export interface CommandResult {
  ok: boolean;
  error?: string;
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
      if (cmd.item.kind === "district") return fail("districts cannot be purchased");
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
      rs.current = id;
      const carry = rs.progress["_carry"] ?? 0;
      if (carry > 0) {
        rs.progress[id] = (rs.progress[id] ?? 0) + carry;
        delete rs.progress["_carry"];
      }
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
      if (state.proposals.some((x) => x.from === p.id && x.to === q.id)) return OK;
      state.proposals.push({ from: p.id, to: q.id, turn: state.turn });
      return OK;
    }
    case "respondTrade": {
      const k = state.proposals.findIndex((x) => x.from === cmd.from && x.to === p.id);
      if (k < 0) return fail("no such proposal");
      state.proposals.splice(k, 1);
      if (!cmd.accept) return OK;
      if (hasTradeAgreement(state, p.id, cmd.from)) return OK;
      if (spareTradeCapacity(state, p.id) <= 0 || spareTradeCapacity(state, cmd.from) <= 0) return fail("no trade capacity");
      if (p.atWarWith.includes(cmd.from)) return fail("at war");
      state.trade.push({ a: cmd.from, b: p.id, sinceTurn: state.turn });
      return OK;
    }
    case "cancelTrade": {
      state.trade = state.trade.filter((t) => !((t.a === p.id && t.b === cmd.partner) || (t.b === p.id && t.a === cmd.partner)));
      return OK;
    }
    case "setOpenBorders": {
      const has = p.openBordersTo.includes(cmd.to);
      if (cmd.open && !has) p.openBordersTo.push(cmd.to);
      if (!cmd.open && has) p.openBordersTo = p.openBordersTo.filter((x) => x !== cmd.to);
      return OK;
    }
    case "endTurn": {
      p.endedTurn = true;
      return OK;
    }
  }
}

