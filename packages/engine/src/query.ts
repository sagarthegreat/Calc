/**
 * Read-only queries for the UI: previews that show a decision's effect before the player commits.
 */
import { buildPlayerCtxs, computeCityBase, runMarket, type MarketResult } from "./economy";
import { buildCost, diffusionDiscount, researchCost } from "./rules";
import type { BuildItem, City, GameState } from "./types";

function marketInputs(state: GameState) {
  const ctxs = buildPlayerCtxs(state);
  const pool = state.players.map((p) => p.stats.goodsProduced);
  const pops = state.players.map((p) => p.stats.totalPop);
  const sci = state.players.map((p) => p.stats.yields.science - p.stats.tradeScience);
  return { ctxs, pool, pops, sci };
}

function market(state: GameState): MarketResult {
  const { ctxs, pool, pops, sci } = marketInputs(state);
  return runMarket(state, ctxs, pool, pops, sci);
}

export interface TradePreview {
  /** Science per turn each side gains from the agreement. */
  science: [number, number];
  /** Net gold per turn for each side from goods sales minus purchases. */
  gold: [number, number];
  /** Discount on each side's current research (0..1), after the agreement. */
  diffusionNow: [number, number];
  /** Number of the other side's known techs that you don't know (diffusion candidates). */
  techsToLearn: [number, number];
  /** Change in amenities per citizen from goods (comparison and imports). */
  goodsAmenityDelta: [number, number];
  referenceQualityBefore: [number, number];
  referenceQualityAfter: [number, number];
  /** Goods each side would ship to the other per turn. */
  goodsShipped: [number, number];
}

/** What a trade agreement between a and b would do, computed with this turn's numbers. */
export function previewTrade(state: GameState, a: number, b: number): TradePreview {
  const existing = state.trade.findIndex((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
  const saved = state.trade;
  const without = existing >= 0 ? saved.filter((_, k) => k !== existing) : saved;
  const withT = existing >= 0 ? saved : [...saved, { a, b, sinceTurn: state.turn }];
  state.trade = without;
  const m0 = market(state);
  state.trade = withT;
  const m1 = market(state);
  const dA = state.players[a].tech.current ? diffusionDiscount(state, a, state.players[a].tech.current!, "tech") : 0;
  const dB = state.players[b].tech.current ? diffusionDiscount(state, b, state.players[b].tech.current!, "tech") : 0;
  state.trade = saved;
  const net = (m: MarketResult, x: number) => m.goldEarned[x] - m.goldOwed[x];
  const sciGain = (x: number) => m1.tradeScience[x] - m0.tradeScience[x];
  const unknown = (x: number, y: number) => Object.keys(state.players[y].tech.known).filter((t) => !state.players[x].tech.known[t]).length;
  return {
    science: [sciGain(a), sciGain(b)],
    gold: [net(m1, a) - net(m0, a), net(m1, b) - net(m0, b)],
    diffusionNow: [dA, dB],
    techsToLearn: [unknown(a, b), unknown(b, a)],
    goodsAmenityDelta: [m1.goodsAmenityPerCitizen[a] - m0.goodsAmenityPerCitizen[a], m1.goodsAmenityPerCitizen[b] - m0.goodsAmenityPerCitizen[b]],
    referenceQualityBefore: [m0.referenceQuality[a], m0.referenceQuality[b]],
    referenceQualityAfter: [m1.referenceQuality[a], m1.referenceQuality[b]],
    goodsShipped: [m1.sold[a][b], m1.sold[b][a]],
  };
}

export interface ExportPreview {
  goldPerTurn: number;
  goodsAmenityPerCitizen: number;
  exported: number;
}

/** Effect of setting a different export share (gold vs home happiness). */
export function previewExportShare(state: GameState, pid: number, share: number): ExportPreview {
  const p = state.players[pid];
  const old = p.exportShare;
  p.exportShare = share;
  const m = market(state);
  p.exportShare = old;
  return {
    goldPerTurn: m.goldEarned[pid] - m.goldOwed[pid],
    goodsAmenityPerCitizen: m.goodsAmenityPerCitizen[pid],
    exported: p.stats.goodsProduced - m.homeQty[pid],
  };
}

/** Fresh yields for a city with the current state (e.g. right after founding or a queue change). */
export function cityProjection(state: GameState, city: City) {
  const ctx = buildPlayerCtxs(state)[city.owner];
  return computeCityBase(state, city, ctx);
}

export function turnsToBuild(state: GameState, city: City, item: BuildItem): number {
  const p = state.players[city.owner];
  const cost = buildCost(state, p, item);
  const prod = Math.max(0.5, city.last.yields.production || cityProjection(state, city).yields.production);
  const stored = city.queue[0] && city.queue[0].id === item.id && city.queue[0].kind === item.kind ? city.productionStored : 0;
  return Math.max(1, Math.ceil((cost - stored) / prod));
}

export function turnsToResearch(state: GameState, pid: number, id: string, kind: "tech" | "civic"): number {
  const p = state.players[pid];
  const rs = kind === "tech" ? p.tech : p.civics;
  const rate = Math.max(0.5, kind === "tech" ? p.stats.yields.science : p.stats.yields.culture);
  const cost = researchCost(state, pid, id, kind);
  return Math.max(1, Math.ceil((cost - (rs.progress[id] ?? 0) - (rs.current ? 0 : rs.progress["_carry"] ?? 0)) / rate));
}
