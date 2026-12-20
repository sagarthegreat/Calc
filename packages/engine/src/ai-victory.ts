/**
 * AI victory play (milestone 6): pick a victory to steer toward, value wonders and
 * space projects, and react when a rival gets close to winning.
 */
import { applyCommand } from "./commands";
import { random, type RngHolder } from "./rng";
import type { BuildingDef } from "./content/buildings";
import { citiesOf } from "./rules";
import type { City, GameState, Player } from "./types";
import { closestVictory, enabledVictories, victoryTrack, type VictoryKind } from "./victory";

/** Re-pick the AI's victory focus every few turns from its progress and ideology. */
export function aiVictoryFocus(state: GameState, p: Player): string {
  const vb = state.balance.ai.victory;
  if (p.ai.focus && state.turn % vb.refocusTurns !== 0) return p.ai.focus;
  const kinds = enabledVictories(state);
  if (!kinds.length) return (p.ai.focus = "");
  const wonders = Object.values(state.wonders).filter((x) => x === p.id).length;
  const alive = state.players.filter((q) => q.alive);
  const meanTech = alive.reduce((s, q) => s + Object.keys(q.tech.known).length, 0) / Math.max(1, alive.length);
  const myTech = Object.keys(p.tech.known).length;
  const score = (k: VictoryKind): number => {
    const prog = victoryTrack(state, p.id, k).progress;
    switch (k) {
      case "science":
        return vb.scienceBase + (myTech >= meanTech ? vb.techLeadBonus : 0) + prog * 2;
      case "culture":
        return vb.cultureBase + wonders * vb.perWonder + Math.max(0, p.ideology.outlook) * 0.3 + prog * 2;
      case "religious":
        return p.religion ? vb.religiousBase + prog * 2 : 0;
      case "economic":
        return vb.economicBase + Math.max(0, p.ideology.outlook) * 0.4 + prog * 1.5;
      case "domination":
        return (p.ideology.posture > 0.3 ? vb.dominationBase : 0) + prog * 2;
    }
  };
  let best: VictoryKind = kinds[0];
  let bestS = -1;
  for (const k of kinds) {
    const s = score(k);
    if (s > bestS) {
      bestS = s;
      best = k;
    }
  }
  p.ai.focus = best;
  return best;
}

/** Cities ranked by production, best first. */
function byProduction(state: GameState, pid: number): City[] {
  return [...citiesOf(state, pid)].sort((a, b) => b.last.yields.production - a.last.yields.production || a.id - b.id);
}

/**
 * Value per 100 production for space race items, or null for anything else.
 * Launch Complexes go in the top production cities; projects are built there.
 */
export function spaceBuildValue(state: GameState, city: City, item: { kind: string; id: string }): number | null {
  const vb = state.balance.ai.victory;
  const p = state.players[city.owner];
  const science = p.ai.focus === "science";
  if (item.kind === "district" && item.id === "launch-site") {
    const sites = citiesOf(state, p.id).filter((c) => c.districts["launch-site"] !== undefined).length;
    const want = science ? vb.launchSitesFocus : 1;
    if (sites >= want) return -1;
    const rank = byProduction(state, p.id).findIndex((c) => c.id === city.id);
    return rank >= 0 && rank < want ? vb.launchSiteValue * (science ? 1.5 : 1) : -1;
  }
  if (item.kind === "project") return vb.projectValue * (science ? 1.5 : 1);
  return null;
}

/** Extra value a world wonder adds on top of its yields, or -1 if this city would take too long. */
export function wonderBonus(state: GameState, city: City, def: BuildingDef): number {
  const vb = state.balance.ai.victory;
  const p = state.players[city.owner];
  const turns = def.cost / Math.max(1, city.last.yields.production);
  if (turns > vb.wonderMaxTurns) return -1;
  const tourism = (def.tourism ?? 0) + state.balance.victory.culture.tourismPerWonder;
  return vb.wonderBase + tourism * (p.ai.focus === "culture" ? vb.tourismWeightFocus : vb.tourismWeight);
}

/** How close a rival is to winning (0..1), and by which victory. */
export function victoryThreat(state: GameState, pid: number): { progress: number; kind: string } {
  const t = closestVictory(state, pid);
  return t ? { progress: t.progress, kind: t.kind } : { progress: 0, kind: "" };
}

/** War-target multiplier against a rival that is close to winning. */
export function threatWarBonus(state: GameState, target: number): number {
  const vb = state.balance.ai.victory;
  const t = victoryThreat(state, target);
  return 1 + vb.threatWarWeight * Math.max(0, t.progress - vb.threatLevel);
}

/** True if q's exports are close to beating our home market while q is near an economic win. */
export function marketThreat(state: GameState, p: Player, q: number): boolean {
  const vb = state.balance.ai.victory;
  if (!state.settings.victories.includes("economic")) return false;
  const track = victoryTrack(state, q, "economic");
  if (track.progress < vb.embargoThreat) return false;
  const line = track.lines.find((l) => l.pid === p.id);
  return !!line && line.target > 0 && line.value / line.target > vb.embargoAt;
}

/** Embargo trade partners that threaten an economic win against us (not every AI reacts at once). */
export function defendMarket(state: GameState, p: Player, rng: RngHolder): void {
  for (const t of [...state.trade]) {
    if (t.a !== p.id && t.b !== p.id) continue;
    const q = t.a === p.id ? t.b : t.a;
    if (marketThreat(state, p, q) && random(rng) < state.balance.ai.victory.embargoChance) {
      applyCommand(state, { type: "cancelTrade", player: p.id, partner: q });
    }
  }
}
