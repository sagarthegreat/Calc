import { processNaval } from "./naval";
import { processAirTurn } from "./air";
import { cityStrikes, militaryMaintenance, militaryPower, processMilitaryTurn, updateConcealment } from "./combat";
import { automateUnits } from "./automation";
import { BUILDINGS } from "./content/buildings";
import { CIVIC_BY_ID, TECH_BY_ID } from "./content/research";
import { UNITS } from "./content/units";
import { acquireNextTile, addEvent, borderCost, completeItem, transferCity } from "./cityops";
import {
  attraction,
  buildPlayerCtxs,
  computeCityBase,
  distributeLuxuries,
  nationalMood,
  processLoyalty,
  processMigration,
  runMarket,
  type CityBase,
  type PlayerCtx,
} from "./economy";
import { distance } from "./hex";
import { addGrievance, autoSpread, processPolitics } from "./politics";
import { founderIncome } from "./religion";
import { checkVictories, exportMultiplier, processTourism } from "./victory";
import { RESOURCES } from "./content/terrain";
import {
  amenityDemand,
  buildCost,
  canBuild,
  civicCount,
  diffusionDiscount,
  diffusionSources,
  growthNeeded,
  researchCost,
  techCount,
  nextResearchStep,
  startResearch,
} from "./rules";
import type { City, GameState, Player, PlayerStats, ResearchState } from "./types";
import { addYields, emptyYields } from "./types";
import { advanceUnit, maxMoves } from "./units";

export function emptyStats(): PlayerStats {
  return {
    yields: emptyYields(),
    goodsProduced: 0,
    goodsQuality: 1,
    referenceQuality: 1,
    consumedQuality: 1,
    goodsHome: 0,
    goodsImported: 0,
    goodsExported: 0,
    goodsPerCitizen: 0,
    goodsAmenityPerCitizen: 0,
    gdp: 0,
    tradeScience: 0,
    tradeGoldEarned: 0,
    tradeGoldPaid: 0,
    diffusionSaved: 0,
    diffusionFrom: {},
    totalPop: 0,
    cities: 0,
    avgAmenityBalance: 0,
    migrantsIn: 0,
    migrantsOut: 0,
    score: 0,
    militaryPower: 0,
    unitsKilled: 0,
    unitsLost: 0,
    citiesCaptured: 0,
    citiesLost: 0,
    warsDeclared: 0,
    maintenance: 0,
    tourism: 0,
  };
}

function updateContacts(state: GameState): void {
  const d = state.balance.trade.contactDistance;
  const alive = state.players.filter((p) => p.alive);
  for (const a of alive) {
    for (const b of alive) {
      if (a.id >= b.id || a.met.includes(b.id)) continue;
      let meet = !!(a.tech.known["cartography"] && b.tech.known["cartography"]);
      if (!meet) {
        const ac = state.cities.filter((c) => c.owner === a.id).map((c) => c.tile);
        const bc = state.cities.filter((c) => c.owner === b.id).map((c) => c.tile);
        const au = state.units.filter((u) => u.owner === a.id).map((u) => u.tile);
        const bu = state.units.filter((u) => u.owner === b.id).map((u) => u.tile);
        outer: for (const x of [...ac, ...au]) {
          for (const y of [...bc, ...bu]) {
            if (distance(state.map, x, y) <= d) {
              meet = true;
              break outer;
            }
          }
        }
      }
      if (meet) {
        a.met.push(b.id);
        b.met.push(a.id);
        addEvent(state, a.id, "contact", `Met ${b.name}`);
        addEvent(state, b.id, "contact", `Met ${a.name}`);
      }
    }
  }
}

function applyResearch(state: GameState, p: Player, amount: number, kind: "tech" | "civic"): number {
  const rs: ResearchState = kind === "tech" ? p.tech : p.civics;
  if (!rs.current) {
    rs.progress["_carry"] = (rs.progress["_carry"] ?? 0) + amount;
    return 0;
  }
  const id = rs.current;
  const d = diffusionDiscount(state, p.id, id, kind);
  const saved = d < 1 ? (amount * d) / (1 - d) : 0;
  const sources = diffusionSources(state, p.id, id, kind);
  for (const q of sources) p.stats.diffusionFrom[q] = (p.stats.diffusionFrom[q] ?? 0) + saved / sources.length;
  rs.progress[id] = (rs.progress[id] ?? 0) + amount;
  const cost = researchCost(state, p.id, id, kind);
  if (rs.progress[id] >= cost) {
    const left = rs.progress[id] - cost;
    delete rs.progress[id];
    rs.known[id] = true;
    rs.current = null;
    if (state.balance.research.overflowKeep) rs.progress["_carry"] = (rs.progress["_carry"] ?? 0) + left;
    if (kind === "civic") p.policyFree = true;
    const name = kind === "tech" ? TECH_BY_ID[id].name : CIVIC_BY_ID[id].name;
    addEvent(state, p.id, kind, `${kind === "tech" ? "Researched" : "Adopted"} ${name}`);
    // Follow the goal, if any, to its next step.
    if (rs.goal) {
      const next = rs.known[rs.goal] ? null : nextResearchStep(p, kind, rs.goal);
      if (next) startResearch(rs, next);
      else rs.goal = null;
    }
  }
  return saved;
}

function processCityGrowth(state: GameState, city: City): void {
  const b = state.balance;
  const last = city.last;
  let surplus = last.foodSurplus;
  if (surplus > 0) {
    let mod = 1;
    if (city.pop >= last.housing) mod = b.city.growthAtHousingCap;
    else if (city.pop === last.housing - 1) mod = b.city.growthAtHousingMinusOne;
    if (last.amenityBalance < 0 && b.amenity.deficitStopsGrowth) mod = 0;
    else if (last.amenityBalance > 0) mod *= 1 + Math.min(b.amenity.maxGrowthBonus, b.amenity.growthBonusPerSurplus * last.amenityBalance);
    surplus *= mod;
  }
  city.food += surplus;
  const need = growthNeeded(state, city.pop);
  if (city.food >= need) {
    city.food -= need;
    city.pop += 1;
  } else if (city.food < 0) {
    city.food = 0;
    if (city.pop > 1) {
      city.pop -= 1;
      addEvent(state, city.owner, "starve", `${city.name} is starving`, city.tile);
    }
  }
  // Amenity deficit empties the city over time, down to 1.
  if (last.amenityBalance < 0) {
    city.declinePoints += -last.amenityBalance;
    if (city.declinePoints >= b.amenity.shrinkThreshold && city.pop > 1) {
      city.pop -= 1;
      city.declinePoints = 0;
      addEvent(state, city.owner, "decline", `${city.name} lost a citizen to unhappiness`, city.tile);
    }
  } else {
    city.declinePoints = Math.max(0, city.declinePoints - 1);
  }
}

function processCityProduction(state: GameState, city: City): void {
  const p = state.players[city.owner];
  const prod = city.last.yields.production;
  // Drop items that are no longer buildable.
  while (city.queue.length && !canBuild(state, city, city.queue[0])) city.queue.shift();
  if (!city.queue.length) return; // making goods
  city.productionStored += prod;
  const item = city.queue[0];
  const cost = buildCost(state, p, item);
  if (city.productionStored >= cost) {
    if (item.kind === "unit" && UNITS[item.id].role === "settler" && city.pop < 2) return;
    city.productionStored = state.balance.city.overflowKeep ? city.productionStored - cost : 0;
    city.queue.shift();
    completeItem(state, city, item);
  }
}

/** A civ that held the only copy of a luxury blames whoever broke the monopoly. */
function monopolyGrievances(state: GameState, ctxs: PlayerCtx[]): void {
  const holders = new Map<string, number[]>();
  for (const c of ctxs) for (const lux of c.luxuries) holders.set(lux, [...(holders.get(lux) ?? []), c.pid]);
  for (const p of state.players) {
    if (!p.alive) continue;
    const now = ctxs[p.id].monopolies;
    for (const lux of p.monopolies ?? []) {
      if (now.includes(lux)) continue;
      for (const q of holders.get(lux) ?? []) {
        if (q === p.id) continue;
        addGrievance(state, p.id, q, state.balance.politics.grievance.monopoly);
        addEvent(state, p.id, "grievance", `${state.players[q].name} broke our monopoly on ${RESOURCES[lux]?.name ?? lux}`);
      }
    }
    p.monopolies = [...now];
  }
}

/** Process one world turn: yields, market, research, growth, production, migration, loyalty. */
export function processWorldTurn(state: GameState): void {
  const b = state.balance;
  updateContacts(state);
  processPolitics(state);
  for (const p of state.players) if (p.alive) p.mood = nationalMood(state, p);
  const ctxs = buildPlayerCtxs(state);
  monopolyGrievances(state, ctxs);
  const n = state.players.length;

  // 0. Seas: control, blockades and raids decide which routes carry anything this turn.
  processNaval(state);

  // 1. City base yields.
  const bases = new Map<number, CityBase>();
  const pool = new Array(n).fill(0);
  const exportable = new Array(n).fill(0);
  const pops = new Array(n).fill(0);
  const science = new Array(n).fill(0);
  const playerYields = state.players.map(() => emptyYields());
  for (const c of state.cities) {
    const base = computeCityBase(state, c, ctxs[c.owner]);
    bases.set(c.id, base);
    pool[c.owner] += base.goods;
    if (c.blockadedBy < 0) exportable[c.owner] += base.goods;
    pops[c.owner] += c.pop;
    science[c.owner] += base.yields.science;
    const py = playerYields[c.owner];
    for (const k of Object.keys(py) as (keyof typeof py)[]) py[k] += base.yields[k];
  }
  // Founder beliefs pay per follower city anywhere in the world.
  for (const p of state.players) if (p.alive) addYields(playerYields[p.id], founderIncome(state, p.id));

  // 2. Goods market over trade agreements.
  const market = runMarket(state, ctxs, pool, pops, science, exportable);

  // 3. Amenities per city, attraction.
  for (const p of state.players) {
    if (!p.alive) continue;
    const cities = state.cities.filter((c) => c.owner === p.id);
    const pre = cities.map((c) => bases.get(c.id)!.amenityBase + market.goodsAmenityPerCitizen[p.id] * c.pop - amenityDemand(state, c));
    const lux = distributeLuxuries(state, cities, pre, ctxs[p.id].luxuries.length);
    let balSum = 0;
    cities.forEach((c, k) => {
      const base = bases.get(c.id)!;
      const demand = amenityDemand(state, c);
      const supply = base.amenityBase + lux[k] + market.goodsAmenityPerCitizen[p.id] * c.pop;
      const balance = supply - demand;
      balSum += balance;
      c.workedTiles = base.worked;
      c.last = {
        yields: base.yields,
        goods: base.goods,
        housing: base.housing,
        amenitySupply: supply,
        amenityDemand: demand,
        amenityBalance: balance,
        attraction: 0,
        foodSurplus: base.yields.food - b.city.foodPerCitizen * c.pop,
        growthNeeded: growthNeeded(state, c.pop),
      };
      c.last.attraction = attraction(state, c, balance, p, market.goodsAmenityPerCitizen[p.id]);
    });
    p.stats.avgAmenityBalance = cities.length ? balSum / cities.length : 0;
  }

  // 4. Player economy: research, gold, faith.
  for (const p of state.players) {
    if (!p.alive) continue;
    const y = playerYields[p.id];
    const tradeSci = market.tradeScience[p.id];
    const inTransition = p.governmentTransition > 0;
    let saved = 0;
    p.stats.diffusionFrom = {};
    if (!inTransition) {
      saved += applyResearch(state, p, y.science + tradeSci, "tech");
      saved += applyResearch(state, p, y.culture, "civic");
    }
    let maintenance = militaryMaintenance(state, p.id);
    p.stats.maintenance = maintenance;
    for (const c of state.cities) {
      if (c.owner !== p.id) continue;
      for (const id of c.buildings) maintenance += BUILDINGS[id]?.maintenance ?? 0;
    }
    const income = y.gold - maintenance + market.goldEarned[p.id];
    p.gold += income;
    const paid = Math.min(market.goldOwed[p.id], Math.max(0, p.gold));
    p.gold -= paid;
    p.faith += y.faith;
    p.influence += y.culture * b.politics.cultureToInfluence;
    if (inTransition) p.governmentTransition--;

    const s = p.stats;
    s.yields = { ...y, science: y.science + tradeSci };
    s.goodsProduced = pool[p.id];
    s.goodsQuality = ctxs[p.id].quality;
    s.referenceQuality = market.referenceQuality[p.id];
    s.consumedQuality = market.consumedQuality[p.id];
    s.goodsHome = market.homeQty[p.id];
    s.goodsImported = market.importQty[p.id];
    s.goodsExported = pool[p.id] - market.homeQty[p.id];
    s.goodsPerCitizen = market.goodsPerCitizen[p.id];
    s.goodsAmenityPerCitizen = market.goodsAmenityPerCitizen[p.id];
    s.gdp = market.gdp[p.id];
    s.tradeScience = tradeSci;
    s.tradeGoldEarned = market.goldEarned[p.id];
    s.tradeGoldPaid = paid;
    s.diffusionSaved = saved;
    // Market dominance running totals.
    for (let j = 0; j < n; j++) {
      const v = market.sold[p.id][j] * ctxs[p.id].quality * (market.sold[p.id][j] > 0 ? exportMultiplier(state, p.id, j).mult : 1);
      if (v > 0) p.exportTotals[j] = (p.exportTotals[j] ?? 0) + v;
    }
    p.domesticTotal += market.homeQty[p.id] * ctxs[p.id].quality;
  }

  // 5. Cities: growth, production, borders.
  for (const c of [...state.cities]) {
    processCityGrowth(state, c);
    processCityProduction(state, c);
    c.borderProgress += c.last.yields.culture;
    const cost = borderCost(state, c);
    if (c.borderProgress >= cost) {
      if (acquireNextTile(state, c) >= 0) c.borderProgress -= cost;
      else c.borderProgress = cost;
    }
  }

  // 6. Migration.
  for (const p of state.players) {
    p.stats.migrantsIn = 0;
    p.stats.migrantsOut = 0;
  }
  for (const [fromId, toId] of processMigration(state)) {
    const from = state.cities.find((c) => c.id === fromId)!;
    const to = state.cities.find((c) => c.id === toId)!;
    state.players[from.owner].stats.migrantsOut++;
    state.players[to.owner].stats.migrantsIn++;
    if (from.owner !== to.owner) {
      addEvent(state, from.owner, "emigration", `A citizen left ${from.name} for ${to.name}`, from.tile);
      addGrievance(state, from.owner, to.owner, b.politics.grievance.migrant);
    }
  }

  // 7. Loyalty flips.
  for (const [cityId, newOwner] of processLoyalty(state)) {
    const c = state.cities.find((x) => x.id === cityId)!;
    transferCity(state, c, newOwner, "loyalty");
  }

  // 8. Armies and cities at war: walled cities strike, then healing, morale, encirclement, repairs, weariness.
  cityStrikes(state);
  processMilitaryTurn(state);
  processAirTurn(state);

  // 9. Stats and score.
  for (const p of state.players) {
    p.stats.militaryPower = militaryPower(state, p.id);
    const cities = state.cities.filter((c) => c.owner === p.id);
    p.stats.totalPop = cities.reduce((s, c) => s + c.pop, 0);
    p.stats.cities = cities.length;
    const sc = b.score;
    p.stats.score = Math.round(
      sc.perTech * techCount(p) + sc.perCivic * civicCount(p) + sc.perPop * p.stats.totalPop + sc.perCity * cities.length + p.domesticTotal / sc.gdpDivisor,
    );
  }

  // 10. Tourism and victories.
  processTourism(state);
  checkVictories(state);

  // 11. Next turn.
  state.turn++;
  for (const u of state.units) u.moves = maxMoves(u);
  for (const p of state.players) p.endedTurn = !p.alive;
  for (const u of [...state.units]) if (u.target >= 0 && state.units.includes(u)) advanceUnit(state, u);
  autoSpread(state);
  automateUnits(state, (pid) => state.players[pid].isHuman);
  updateConcealment(state);
  if (state.turn > state.settings.maxTurns && !state.winner) {
    const best = [...state.players].filter((p) => p.alive).sort((a, z) => z.stats.score - a.stats.score)[0];
    if (best) {
      state.winner = { player: best.id, kind: "score", turn: state.turn - 1 };
      for (const p of state.players) addEvent(state, p.id, "victory", `${best.name} won on score at the turn limit`);
    }
  }
}
