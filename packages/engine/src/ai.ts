/**
 * Basic AI. It only acts through applyCommand (plus unit automation), so it plays by the same rules as humans.
 * Deterministic: it uses its own RNG derived from (seed, turn, player).
 */
import { militaryAi, militaryBuildValue } from "./ai-military";
import { automateBuilder } from "./automation";
import { applyCommand } from "./commands";
import { BUILDINGS, DISTRICTS } from "./content/buildings";
import { aiChooseGovernment, politicsAi } from "./ai-politics";
import { aiVictoryFocus, defendMarket, marketThreat, spaceBuildValue, wonderBonus } from "./ai-victory";
import { maxReligions } from "./religion";
import { hasAbility } from "./content/civs";
import { RESOURCES } from "./content/terrain";
import { UNITS } from "./content/units";
import { PROJECTS, isGoodsProject } from "./content/projects";
import { TECH_BY_ID } from "./content/research";
import { distance } from "./hex";
import { isLand } from "./mapgen";
import { random, hashInts, type RngHolder } from "./rng";
import {
  availableResearch,
  buildCost,
  buildOptions,
  canFoundCityAt,
  citiesOf,
  districtAdjacency,
  districtSite,
  radius,
  researchCost,
  spareTradeCapacity,
  tileYields,
  tradePartners,
  hasTradeAgreement,
  isPurchasable,
  resourceVisible,
  makingGoods,
} from "./rules";
import { purchaseCost } from "./commands";
import type { BuildItem, City, GameState, Player, Unit } from "./types";
import { findPath } from "./units";

function aiRng(state: GameState, pid: number): RngHolder {
  return { rng: hashInts(state.settings.seed, state.turn, pid, 77) | 0 };
}

export function runAiTurn(state: GameState, pid: number): void {
  const p = state.players[pid];
  const rng = aiRng(state, pid);
  aiVictoryFocus(state, p);
  defendMarket(state, p, rng);
  respondToProposals(state, p, rng);
  chooseResearch(state, p, rng);
  politicsAi(state, p, rng);
  aiChooseGovernment(state, p);
  setEconomyPolicy(state, p);
  seekTrade(state, p, rng);
  moveUnits(state, p, rng);
  militaryAi(state, p, rng);
  chooseProduction(state, p);
  spendGold(state, p);
}

// ---------- Diplomacy & trade ----------

export function aiAcceptsTrade(state: GameState, p: Player, from: number, rng: RngHolder): boolean {
  if (p.ai.refuseTrade) return false;
  if (p.atWarWith.includes(from)) return false;
  if (spareTradeCapacity(state, p.id) <= 0) return false;
  if (marketThreat(state, p, from)) return false;
  return random(rng) < p.ai.tradeWillingness;
}

/** An AI civ answers a trade proposal at once (used when a human proposes). Deterministic per turn and pair. */
export function aiAnswerProposal(state: GameState, to: number, from: number): boolean {
  const accept = aiAcceptsTrade(state, state.players[to], from, { rng: hashInts(state.settings.seed, state.turn, from, to, 91) | 0 });
  applyCommand(state, { type: "respondTrade", player: to, from, accept });
  return accept;
}

function respondToProposals(state: GameState, p: Player, rng: RngHolder): void {
  for (const pr of state.proposals.filter((x) => x.to === p.id)) {
    applyCommand(state, { type: "respondTrade", player: p.id, from: pr.from, accept: aiAcceptsTrade(state, p, pr.from, rng) });
  }
}

function seekTrade(state: GameState, p: Player, rng: RngHolder): void {
  if (p.ai.refuseTrade) return;
  const candidates = p.met
    .map((id) => state.players[id])
    .filter((q) => q.alive && !hasTradeAgreement(state, p.id, q.id) && !p.atWarWith.includes(q.id) && !marketThreat(state, p, q.id))
    .filter((q) => state.turn - (p.tradeRefusals[q.id] ?? -999) >= state.balance.ai.tradeRetryTurns)
    .sort((a, b) => b.stats.yields.science - a.stats.yields.science);
  for (const q of candidates) {
    if (spareTradeCapacity(state, p.id) <= 0) break;
    if (state.proposals.some((x) => x.from === p.id && x.to === q.id)) continue;
    const r = applyCommand(state, { type: "proposeTrade", player: p.id, to: q.id });
    if (r.ok && !q.isHuman) {
      applyCommand(state, { type: "respondTrade", player: q.id, from: p.id, accept: aiAcceptsTrade(state, q, p.id, rng) });
    }
  }
}

function setEconomyPolicy(state: GameState, p: Player): void {
  const bal = p.stats.avgAmenityBalance;
  let share = 0.2 + 0.3 * Math.max(0, p.ideology.outlook) + (p.ai.focus === "economic" ? state.balance.ai.victory.economicExportBonus : 0);
  if (bal > 1.5) share += 0.2;
  if (bal < 0) share -= 0.15;
  share = Math.max(0.05, Math.min(p.ai.focus === "economic" ? 0.8 : 0.7, share));
  if (Math.abs(share - p.exportShare) > 0.02) applyCommand(state, { type: "setExportShare", player: p.id, share: Math.round(share * 100) / 100 });
  // Extroverted civs open their borders to everyone they have met; insular ones keep them shut.
  for (const q of p.met) {
    const open = p.ideology.outlook > state.balance.ai.openBordersOutlookThreshold && !p.atWarWith.includes(q);
    if (open !== p.openBordersTo.includes(q)) applyCommand(state, { type: "setOpenBorders", player: p.id, to: q, open });
  }
}

// ---------- Research & government ----------

const TECH_PRIORITY: Record<string, number> = {
  pottery: 1.3, irrigation: 1.2, writing: 1.4, currency: 1.3, mining: 1.2, "bronze-casting": 0.8, archery: 0.6,
  "star-lore": 0.9, apprenticeship: 1.2, scholasticism: 1.3, construction: 1.1, sanitation: 1.2, banking: 1.2,
};

/** Techs that lead to space race projects (the project techs and all their prerequisites). */
const SPACE_PATH: Set<string> = (() => {
  const out = new Set<string>();
  const add = (id: string) => {
    if (out.has(id)) return;
    out.add(id);
    for (const r of TECH_BY_ID[id]?.prereqs ?? []) add(r);
  };
  for (const pr of PROJECTS) if (pr.tech) add(pr.tech);
  return out;
})();

function chooseResearch(state: GameState, p: Player, rng: RngHolder): void {
  const vb = state.balance.ai.victory;
  for (const kind of ["tech", "civic"] as const) {
    const rs = kind === "tech" ? p.tech : p.civics;
    if (rs.current) continue;
    const opts = availableResearch(p, kind);
    if (!opts.length) continue;
    let best = opts[0];
    let bestS = Infinity;
    for (const d of opts) {
      const cost = researchCost(state, p.id, d.id, kind);
      const space = kind === "tech" && SPACE_PATH.has(d.id) ? (p.ai.focus === "science" ? vb.spaceTechPriorityFocus : vb.spaceTechPriority) : 1;
      const s = cost / ((TECH_PRIORITY[d.id] ?? 1) * space) * (0.9 + random(rng) * 0.2);
      if (s < bestS) {
        bestS = s;
        best = d;
      }
    }
    applyCommand(state, kind === "tech" ? { type: "setResearch", player: p.id, tech: best.id } : { type: "setCivic", player: p.id, civic: best.id });
  }
}

// ---------- Units ----------

/** How good a city site is. `visibleOnly` ignores resources the player cannot see yet (for the player's own lens). */
export function siteScore(state: GameState, pid: number, tile: number, visibleOnly = false): number {
  if (!canFoundCityAt(state, tile, pid)) return -Infinity;
  const t = state.map.tiles[tile];
  const p = state.players[pid];
  let s = 0;
  for (const v of radius(state.map, tile, 2)) {
    const u = state.map.tiles[v];
    if (u.owner >= 0 && u.owner !== pid) continue;
    if (u.cityId >= 0 && u.owner === pid) {
      s += 0.2;
      continue;
    }
    const y = tileYields(state, v, p);
    s += y.food * 1.3 + y.production + y.gold * 0.4 + y.science + y.culture;
    if (u.resource && (!visibleOnly || resourceVisible(p, u.resource))) s += RESOURCES[u.resource].cls === "luxury" ? 3 : 1;
  }
  if (t.river) s += 4;
  if (radius(state.map, tile, 1).some((v) => state.map.tiles[v].terrain === "coast" || state.map.tiles[v].terrain === "lake")) s += 2;
  if (t.hills) s += 1.5;
  return s;
}

function bestSite(state: GameState, u: Unit, claimed: Set<number>): number {
  const p = state.players[u.owner];
  const myCities = citiesOf(state, p.id);
  const area = state.map.tiles[u.tile].area;
  let best = -1;
  let bestS = 0;
  for (let i = 0; i < state.map.tiles.length; i++) {
    const t = state.map.tiles[i];
    if (!isLand(t) || t.area !== area || claimed.has(i)) continue;
    const du = distance(state.map, u.tile, i);
    if (du > 14) continue;
    const near = myCities.length ? Math.min(...myCities.map((c) => distance(state.map, c.tile, i))) : 0;
    if (myCities.length && near > 8) continue;
    if ([...claimed].some((c) => distance(state.map, c, i) < state.balance.city.minCityDistance)) continue;
    const s0 = siteScore(state, p.id, i);
    if (s0 === -Infinity) continue;
    const s = s0 - du * 0.9 - Math.max(0, near - 5) * 1.5;
    if (s > bestS) {
      bestS = s;
      best = i;
    }
  }
  return bestS > 18 ? best : -1;
}

function moveUnits(state: GameState, p: Player, rng: RngHolder): void {
  const claimed = new Set<number>();
  const builderClaims = new Set<number>();
  for (const u of state.units.filter((x) => x.owner === p.id)) {
    if (u.target >= 0 && UNITS[u.type].role === "settler") claimed.add(u.target);
  }
  for (const u of [...state.units]) {
    if (u.owner !== p.id || !state.units.includes(u)) continue;
    const role = UNITS[u.type].role;
    if (role === "settler") {
      // First city: found in place when possible.
      if (!citiesOf(state, p.id).length && canFoundCityAt(state, u.tile, p.id)) {
        applyCommand(state, { type: "foundCity", player: p.id, unit: u.id });
        continue;
      }
      if (u.target < 0 || siteScore(state, p.id, u.target) === -Infinity) {
        claimed.delete(u.target);
        const site = bestSite(state, u, claimed);
        if (site < 0) {
          if (canFoundCityAt(state, u.tile, p.id) && siteScore(state, p.id, u.tile) > 10) applyCommand(state, { type: "foundCity", player: p.id, unit: u.id });
          else applyCommand(state, { type: "disband", player: p.id, unit: u.id });
          continue;
        }
        claimed.add(site);
        u.target = site;
      }
      if (u.tile !== u.target) {
        const target = u.target;
        applyCommand(state, { type: "moveUnit", player: p.id, unit: u.id, to: target });
        if (u.target < 0 && u.tile !== target) {
          // Unreachable; pick again next turn.
          claimed.delete(target);
          continue;
        }
      }
      if (u.tile === u.target || (u.target < 0 && canFoundCityAt(state, u.tile, p.id))) {
        applyCommand(state, { type: "foundCity", player: p.id, unit: u.id });
      }
    } else if (role === "builder") {
      u.automated = true;
      automateBuilder(state, u, builderClaims);
    } else if (role === "scout") {
      if (u.target < 0) {
        for (let tries = 0; tries < 8; tries++) {
          const i = Math.floor(random(rng) * state.map.tiles.length);
          if (isLand(state.map.tiles[i]) && distance(state.map, u.tile, i) < 16 && findPath(state, p.id, u.tile, i, 1500)) {
            applyCommand(state, { type: "moveUnit", player: p.id, unit: u.id, to: i });
            break;
          }
        }
      }
    }
  }
}

// ---------- Production ----------

function yieldWeights(state: GameState, city: City) {
  const growthRoom = city.pop < city.last.housing - 1;
  const p = state.players[city.owner];
  const broke = p.gold < 30;
  // Faith matters to civs with a religion, or that can still found one (religious civs most).
  const canFound = !p.religion && state.religions.length < maxReligions(state);
  const religious = hasAbility(p.civId, "lamas") ? 0.3 : 0;
  const faith = (p.religion ? 0.7 : canFound ? 0.5 : 0.2) + religious;
  const f = p.ai.focus;
  return {
    food: growthRoom ? 1.0 : 0.3,
    production: 1.0,
    gold: broke ? 1.6 : 0.6,
    science: f === "science" ? 1.4 : 1.1,
    culture: f === "culture" ? 1.3 : 0.8,
    faith: faith + (f === "religious" ? 0.4 : 0),
  };
}

/** Value per 100 production of building an item in a city. */
export function buildValue(state: GameState, city: City, item: BuildItem): number {
  const p = state.players[city.owner];
  const cost = Math.max(1, buildCost(state, p, item));
  const w = yieldWeights(state, city);
  const popMult = 1 + state.balance.city.popYieldBonusPerCitizen * city.pop;
  const amenityW = city.last.amenityBalance < 1 ? 2.5 : 0.8;
  const housingW = city.pop >= city.last.housing - 1 ? 1.6 : 0.3;
  let v = 0;
  const mv = militaryBuildValue(state, city, item);
  if (mv !== null) return mv;
  const sv = spaceBuildValue(state, city, item);
  if (sv !== null) return sv;
  if (item.kind === "unit") {
    const def = UNITS[item.id];
    if (def.role === "settler") v = wantsSettler(state, p, city) ? 7 * (cost / 100) : -1;
    else if (def.role === "builder") v = wantsBuilder(state, p) ? 5 * (cost / 100) : -1;
    else v = -1;
    return v < 0 ? -1 : (v * 100) / cost;
  }
  if (item.kind === "building") {
    const def = BUILDINGS[item.id];
    for (const [k, amt] of Object.entries(def.yields ?? {})) v += (w as Record<string, number>)[k] * (amt ?? 0) * popMult;
    for (const [k, pct] of Object.entries(def.percent ?? {})) v += (w as Record<string, number>)[k] * (pct ?? 0) * city.last.yields.production;
    v += (def.amenities ?? 0) * amenityW + (def.housing ?? 0) * housingW;
    v -= (def.maintenance ?? 0) * (p.gold < 30 ? 1.2 : 0.4);
    if (def.wonder) {
      const bonus = wonderBonus(state, city, def);
      if (bonus < 0) return -1;
      v += bonus;
    }
  } else {
    const def = DISTRICTS[item.id];
    if (def.yieldType) {
      const site = districtSite(state, city, def);
      const adj = site >= 0 ? districtAdjacency(state, site, def) : 0;
      v += (w as Record<string, number>)[def.yieldType] * (state.balance.districts.baseYield + adj) * popMult + 1.2;
    }
    v += (def.amenities ?? 0) * amenityW + (def.housing ?? 0) * housingW;
    if (def.tradeCapacity) v += 1;
  }
  return (v * 100) / cost;
}

function wantsSettler(state: GameState, p: Player, city: City): boolean {
  const ai = state.balance.ai;
  if (state.turn > ai.expansionStopTurn || city.pop < 2) return false;
  const cities = citiesOf(state, p.id).length;
  if (cities >= ai.targetCitiesBase + 4) return false;
  const inFlight =
    state.units.filter((u) => u.owner === p.id && u.type === "settler").length +
    state.cities.filter((c) => c.owner === p.id && c.queue[0]?.id === "settler").length;
  if (inFlight >= ai.maxConcurrentSettlers) return false;
  // Is there any reasonable site left near us?
  const fake: Unit = { id: -1, owner: p.id, type: "settler", tile: city.tile, moves: 0, hp: 0, charges: 0, automated: false, target: -1 };
  return bestSite(state, fake, new Set()) >= 0;
}

function wantsBuilder(state: GameState, p: Player): boolean {
  const cities = citiesOf(state, p.id).length;
  const builders =
    state.units.filter((u) => u.owner === p.id && u.type === "builder").length +
    state.cities.filter((c) => c.owner === p.id && c.queue[0]?.id === "builder").length;
  if (builders >= Math.ceil(cities * state.balance.ai.buildersPerCity)) return false;
  // Only if there is something left to improve.
  let open = 0;
  for (const c of citiesOf(state, p.id)) {
    for (const i of radius(state.map, c.tile, 3)) {
      const t = state.map.tiles[i];
      if (t.cityId === c.id && !t.improvement && !t.district && t.resource) open++;
    }
  }
  return open > builders * 2 || (builders === 0 && cities > 0);
}

/** How much this player wants more civilian goods right now, on the same scale as buildValue. */
export function goodsValue(state: GameState, p: Player): number {
  const knee = state.balance.goods.kneeBase;
  const g = p.stats.goodsPerCitizen;
  let v = 2.2 * Math.max(0, 1 - g / knee);
  if (p.stats.avgAmenityBalance < 0) v += 1.2 * Math.min(3, -p.stats.avgAmenityBalance);
  if (tradePartners(state, p.id).length) v += 0.4 + 0.6 * Math.max(0, p.ideology.outlook);
  return p.ai.focus === "economic" ? v * state.balance.ai.victory.economicGoodsMult : v;
}

function chooseProduction(state: GameState, p: Player): void {
  const cities = citiesOf(state, p.id);
  const gv = goodsValue(state, p);
  for (const city of cities) {
    const making = city.queue[0];
    const stuckSettler = making?.kind === "unit" && UNITS[making.id].role === "settler" && city.pop < 2 && city.queue.filter((q) => !isGoodsProject(q)).length === 1;
    if (!makingGoods(city) && !stuckSettler) continue;
    let best: BuildItem | null = null;
    let bestV = 0;
    for (const opt of buildOptions(state, city)) {
      const v = buildValue(state, city, opt);
      if (v > bestV) {
        bestV = v;
        best = opt;
      }
    }
    const cityGoodsBias = city.last.amenityBalance < 0 ? 0.8 : 0;
    if (!best || gv + cityGoodsBias > bestV) {
      if (!makingGoods(city)) applyCommand(state, { type: "setProduction", player: p.id, city: city.id, queue: [] });
    } else {
      applyCommand(state, { type: "setProduction", player: p.id, city: city.id, queue: [best] });
    }
  }
}

function spendGold(state: GameState, p: Player): void {
  const reserve = state.balance.ai.goldReserve;
  if (p.gold < reserve + 100) return;
  let best: { city: City; item: BuildItem; v: number; cost: number } | null = null;
  for (const city of citiesOf(state, p.id)) {
    for (const opt of buildOptions(state, city)) {
      if (!isPurchasable(opt)) continue;
      const cost = purchaseCost(state, p.id, opt, "gold");
      if (cost > p.gold - reserve) continue;
      const v = buildValue(state, city, opt);
      if (v > 0 && (!best || v > best.v)) best = { city, item: opt, v, cost };
    }
  }
  if (best) applyCommand(state, { type: "purchase", player: p.id, city: best.city.id, item: best.item, currency: "gold" });
}
