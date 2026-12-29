import { describe, expect, it } from "vitest";
import { applyCommand } from "../src/commands";
import {
  buildPlayerCtxs,
  computeCityBase,
  exportPrice,
  goodsHappiness,
  goodsQuality,
  processLoyalty,
  processMigration,
  referenceQuality,
  routeScience,
  runMarket,
} from "../src/economy";
import { amenityDemand, diffusionDiscount, isPurchasable, makingGoods, researchBaseCost, researchCost } from "../src/rules";
import { GOODS_PROJECT } from "../src/content/projects";
import { transferCity } from "../src/cityops";
import { TECH_BY_ID } from "../src/content/research";
import { processWorldTurn } from "../src/turn";
import { city, known, labGame } from "./helpers";

describe("population multiplies yields", () => {
  it("each citizen adds a percentage to every city yield", () => {
    const g = labGame();
    const c = city(g, 0, 10, 10, 1);
    const ctx = buildPlayerCtxs(g)[0];
    const y1 = computeCityBase(g, c, ctx).yields;
    c.pop = 5;
    const y5 = computeCityBase(g, c, ctx).yields;
    // Five citizens work four more grassland tiles (+8 food) and the multiplier rises from 1.03 to 1.15.
    const m = g.balance.city.popYieldBonusPerCitizen;
    expect(y5.food / y1.food).toBeGreaterThan(1);
    const baseFood1 = y1.food / (1 + m);
    expect(y5.food).toBeCloseTo((baseFood1 + 8) * (1 + 5 * m), 5);
    expect(y5.science / y1.science).toBeCloseTo(((2 + 2.5) / (2 + 0.5)) * ((1 + 5 * m) / (1 + m)), 5);
  });
});

describe("amenities", () => {
  it("demand per citizen grows faster than population", () => {
    const g = labGame();
    const c = city(g, 0, 10, 10, 1);
    const d: number[] = [];
    for (let p = 1; p <= 20; p++) {
      c.pop = p;
      d.push(amenityDemand(g, c));
    }
    for (let k = 2; k < d.length; k++) expect(d[k] - d[k - 1]).toBeGreaterThan(d[k - 1] - d[k - 2]);
  });
  it("a deficit shrinks the city over time, never below 1", () => {
    const g = labGame(2, { amenity: { demandBase: 5 } });
    const c = city(g, 0, 10, 10, 6);
    let min = Infinity;
    for (let t = 0; t < 60; t++) {
      processWorldTurn(g);
      min = Math.min(min, c.pop);
    }
    // It empties down to 1 and then hovers at the size its amenities can support.
    expect(min).toBe(1);
    expect(c.pop).toBeLessThanOrEqual(2);
  });
});

describe("civilian goods", () => {
  it("are made by the city-center goods project, which always sits last in the queue", () => {
    const g = labGame();
    const a = city(g, 0, 8, 8, 4);
    a.queue = [];
    expect(applyCommand(g, { type: "setProduction", player: 0, city: a.id, queue: [{ kind: "project", id: GOODS_PROJECT }, { kind: "unit", id: "builder" }] }).ok).toBe(true);
    expect(a.queue.map((q) => q.id)).toEqual(["builder", GOODS_PROJECT]);
    expect(makingGoods(a)).toBe(false);
    a.productionStored = 1e6;
    processWorldTurn(g);
    // The builder finished; the city falls back to the goods project on its own.
    expect(a.queue.map((q) => q.id)).toEqual([GOODS_PROJECT]);
    expect(makingGoods(a)).toBe(true);
    expect(isPurchasable({ kind: "project", id: GOODS_PROJECT })).toBe(false);
  });

  it("a new or captured city starts on the goods project", () => {
    const g = labGame(2);
    const a = city(g, 0, 8, 8, 4);
    expect(a.queue.map((q) => q.id)).toEqual([GOODS_PROJECT]);
    a.queue = [{ kind: "unit", id: "builder" }];
    transferCity(g, a, 1, "test");
    expect(a.queue.map((q) => q.id)).toEqual([GOODS_PROJECT]);
  });

  it("are made only while the city builds nothing, and are pooled empire-wide", () => {
    const g = labGame();
    const a = city(g, 0, 8, 8, 4);
    const b = city(g, 0, 16, 8, 4);
    const ctx = buildPlayerCtxs(g)[0];
    expect(computeCityBase(g, a, ctx).goods).toBeGreaterThan(0);
    a.queue = [{ kind: "unit", id: "builder" }];
    expect(computeCityBase(g, a, ctx).goods).toBe(0);
    processWorldTurn(g);
    expect(g.players[0].stats.goodsProduced).toBeCloseTo(b.last.goods, 6);
  });
  it("cost more production per unit as quality rises", () => {
    const g = labGame();
    const c = city(g, 0, 10, 10, 4);
    const ctx = buildPlayerCtxs(g)[0];
    const lo = computeCityBase(g, c, { ...ctx, quality: 1 }).goods;
    const hi = computeCityBase(g, c, { ...ctx, quality: 4 }).goods;
    expect(hi).toBeCloseTo(lo / Math.pow(4, g.balance.goods.unitCostExponent), 6);
    // ...but value (quantity x quality) still rises.
    expect(hi * 4).toBeGreaterThan(lo * 1);
  });
  it("quality rises with techs, later eras and improved luxuries; a monopoly counts extra", () => {
    const g = labGame();
    const p = g.players[0];
    const q0 = goodsQuality(g, p, 0, 0);
    known(g, 0, ["pottery", "writing", "currency"]);
    const q1 = goodsQuality(g, p, 0, 0);
    expect(q1).toBeGreaterThan(q0);
    expect(goodsQuality(g, p, 1, 0)).toBeGreaterThan(q1);
    expect(goodsQuality(g, p, 1, 1)).toBeGreaterThan(goodsQuality(g, p, 2, 0) - 1e-9);
  });
  it("Venice doubles the monopoly bonus", () => {
    const g = labGame();
    const p = g.players[0];
    const plain = goodsQuality(g, p, 1, 1) - goodsQuality(g, p, 1, 0);
    p.civId = "venice";
    const ven = goodsQuality(g, p, 1, 1) - goodsQuality(g, p, 1, 0);
    expect(ven).toBeCloseTo(plain * 2, 6);
  });
  it("happiness has diminishing returns per citizen; higher quality raises the knee", () => {
    const g = labGame();
    const h = (x: number, q: number) => goodsHappiness(g, x, q);
    // First unit gives (nearly) full happiness: slope at 0 equals relative quality.
    expect(h(0.001, 1) / 0.001).toBeCloseTo(1, 2);
    // Concave.
    expect(h(2, 1) - h(1, 1)).toBeLessThan(h(1, 1) - h(0, 1));
    // Better goods: more happiness per unit and diminishing returns start later.
    expect(h(2, 1.5)).toBeGreaterThan(h(2, 1));
    const marginalLow = (h(2.01, 1) - h(2, 1)) / 1;
    const marginalHigh = (h(2.01, 1.5) - h(2, 1.5)) / 1.5;
    expect(marginalHigh).toBeGreaterThan(marginalLow);
  });
});

describe("goods market", () => {
  it("prices goods by the quality gap", () => {
    const g = labGame();
    const s = g.players[0];
    expect(exportPrice(g, s, 2, 1, false)).toBeGreaterThan(exportPrice(g, s, 2, 2, false));
    expect(exportPrice(g, s, 2, 1, true)).toBeGreaterThan(exportPrice(g, s, 2, 1, false));
  });
  it("citizens compare only against trade partners' goods", () => {
    const g = labGame(3);
    const q = [1, 3, 5];
    expect(referenceQuality(g, 0, q)).toBe(1);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    expect(referenceQuality(g, 0, q)).toBeCloseTo(1 + g.balance.goods.comparisonWeight * 2, 6);
  });
  it("GDP counts goods at quantity x quality whether used at home or exported", () => {
    const g = labGame(2);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    g.players[0].exportShare = 0.5;
    const ctxs = buildPlayerCtxs(g);
    ctxs[0].quality = 2;
    ctxs[1].quality = 1;
    const m = runMarket(g, ctxs, [10, 4], [20, 20], [10, 10]);
    expect(m.gdp[0]).toBeCloseTo(20, 6);
    expect(m.sold[0][1]).toBeGreaterThan(0);
    expect(m.goldEarned[0]).toBeGreaterThan(0);
    expect(m.goldOwed[1]).toBeGreaterThan(0);
    // Importing better goods raises the buyer's consumed quality.
    expect(m.consumedQuality[1]).toBeGreaterThan(1);
  });
  it("a civ without partners exports nothing and earns no trade gold", () => {
    const g = labGame(2);
    const ctxs = buildPlayerCtxs(g);
    const m = runMarket(g, ctxs, [10, 4], [20, 20], [10, 10]);
    expect(m.sold[0][1]).toBe(0);
    expect(m.goldEarned[0]).toBe(0);
    expect(m.homeQty[0]).toBe(10);
  });
  it("tracks market dominance totals (exports into each rival vs domestic consumption)", () => {
    const g = labGame(2);
    city(g, 0, 8, 8, 6);
    city(g, 1, 20, 14, 6);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    g.players[0].exportShare = 0.5;
    processWorldTurn(g);
    expect(g.players[0].exportTotals[1]).toBeGreaterThan(0);
    expect(g.players[1].domesticTotal).toBeGreaterThan(0);
  });
});

describe("trade science and diffusion", () => {
  it("route science scales with the partner's output, and the stronger side gets more", () => {
    const g = labGame(2);
    const [a, b] = g.players;
    expect(routeScience(g, a, 10, 40)).toBeGreaterThan(routeScience(g, a, 10, 10));
    expect(routeScience(g, b, 40, 10)).toBeGreaterThan(routeScience(g, a, 10, 40));
  });
  it("discounts a tech per trade partner that knows it, only through trade, up to a cap", () => {
    const g = labGame(4);
    for (const p of [1, 2, 3]) known(g, p, ["pottery"]);
    expect(diffusionDiscount(g, 0, "pottery", "tech")).toBe(0);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    expect(diffusionDiscount(g, 0, "pottery", "tech")).toBeCloseTo(g.balance.trade.techDiffusionPerPartner, 9);
    g.trade.push({ a: 0, b: 2, sinceTurn: 1 }, { a: 0, b: 3, sinceTurn: 1 });
    expect(diffusionDiscount(g, 0, "pottery", "tech")).toBeLessThanOrEqual(g.balance.trade.techDiffusionMax);
    const base = researchBaseCost(g, TECH_BY_ID["pottery"], "tech");
    expect(researchCost(g, 0, "pottery", "tech")).toBeLessThan(base);
    // The leader (first to know it) pays full price.
    expect(researchCost(g, 1, "writing", "tech")).toBe(researchBaseCost(g, TECH_BY_ID["writing"], "tech"));
  });
  it("extroverted civs benefit more from civics diffusion", () => {
    const g = labGame(2);
    g.players[1].civics.known["customary-law"] = true;
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    g.players[0].ideology.outlook = 1;
    const ext = diffusionDiscount(g, 0, "customary-law", "civic");
    g.players[0].ideology.outlook = -1;
    const ins = diffusionDiscount(g, 0, "customary-law", "civic");
    expect(ext).toBeGreaterThan(ins);
  });
  it("trade agreements need both sides and can be broken at any time", () => {
    const g = labGame(2);
    expect(applyCommand(g, { type: "proposeTrade", player: 0, to: 1 }).ok).toBe(true);
    expect(g.trade).toHaveLength(0);
    expect(applyCommand(g, { type: "respondTrade", player: 1, from: 0, accept: true }).ok).toBe(true);
    expect(g.trade).toHaveLength(1);
    expect(applyCommand(g, { type: "cancelTrade", player: 1, partner: 0 }).ok).toBe(true);
    expect(g.trade).toHaveLength(0);
  });
});

describe("migration", () => {
  it("moves population from low- to high-attraction cities in the same empire", () => {
    const g = labGame();
    const a = city(g, 0, 8, 10, 6);
    const b = city(g, 0, 12, 10, 2);
    a.last.attraction = -1;
    b.last.attraction = 1;
    let moved = 0;
    for (let t = 0; t < 10; t++) moved += processMigration(g).length;
    expect(moved).toBeGreaterThan(0);
    expect(b.pop).toBeGreaterThan(2);
  });
  it("is gated across borders without mutual open borders", () => {
    const g = labGame();
    const a = city(g, 0, 8, 10, 6);
    const b = city(g, 1, 12, 10, 2);
    a.last.attraction = -1;
    b.last.attraction = 1;
    for (let t = 0; t < 10; t++) processMigration(g);
    expect(a.pop).toBe(6);
    g.players[0].openBordersTo.push(1);
    g.players[1].openBordersTo.push(0);
    for (let t = 0; t < 10; t++) processMigration(g);
    expect(a.pop).toBeLessThan(6);
  });
  it("is limited by distance (mobility range)", () => {
    const g = labGame();
    const a = city(g, 0, 2, 10, 6);
    const b = city(g, 0, 30, 10, 2);
    a.last.attraction = -1;
    b.last.attraction = 1;
    for (let t = 0; t < 10; t++) processMigration(g);
    expect(a.pop).toBe(6);
  });
});

describe("loyalty", () => {
  it("only cities at 1 population are open to loyalty pressure", () => {
    const g = labGame();
    const small = city(g, 0, 10, 10, 2);
    const big = city(g, 1, 14, 10, 12);
    big.last.amenityBalance = 3;
    small.loyalty = 50;
    processLoyalty(g);
    expect(small.loyalty).toBeGreaterThan(50);
    small.pop = 1;
    small.loyalty = 50;
    processLoyalty(g);
    expect(small.loyalty).toBeLessThan(50);
  });
  it("flips to the empire exerting the most pressure when loyalty runs out", () => {
    const g = labGame(3);
    const target = city(g, 0, 10, 10, 1);
    const strong = city(g, 1, 14, 10, 15);
    const weak = city(g, 2, 10, 14, 3);
    strong.last.amenityBalance = 4;
    weak.last.amenityBalance = 0;
    target.loyalty = 5;
    for (let t = 0; t < 5; t++) {
      for (const [id, owner] of processLoyalty(g)) {
        expect(id).toBe(target.id);
        expect(owner).toBe(1);
        return;
      }
    }
    throw new Error("no flip");
  });
});

describe("governments", () => {
  it("moving up a tier is instant; switching sideways pauses production and science", () => {
    const g = labGame();
    const c = city(g, 0, 10, 10, 4);
    c.queue = [{ kind: "unit", id: "builder" }];
    g.players[0].civics.known["statecraft"] = true;
    expect(applyCommand(g, { type: "setGovernment", player: 0, government: "despotism" }).ok).toBe(true);
    expect(g.players[0].governmentTransition).toBe(0);
    expect(applyCommand(g, { type: "setGovernment", player: 0, government: "classical-republic" }).ok).toBe(true);
    expect(g.players[0].governmentTransition).toBe(g.balance.government.transitionTurns[1]);
    processWorldTurn(g);
    expect(c.last.yields.production).toBe(0);
    expect(c.last.yields.science).toBe(0);
    expect(c.last.yields.gold).toBeGreaterThan(0);
  });
});
