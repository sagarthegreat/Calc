import { describe, expect, it } from "vitest";
import { applyCommand } from "../src/commands";
import { armyStrengths, strengthBreakdown } from "../src/combat";
import { stepTurn } from "../src/game";
import { foundCityProblem, nextResearchStep, researchPath, sitePreview, spareTradeCapacity } from "../src/rules";
import { createUnit } from "../src/units";
import { city, labGame, tileAt } from "./helpers";

describe("settling: reasons and preview", () => {
  it("names the reason a site is refused", () => {
    const g = labGame(2);
    city(g, 1, 10, 10);
    expect(foundCityProblem(g, tileAt(g, 12, 10), 0)).toMatch(/Too close to .* \(2 tiles away\)/);
    g.map.tiles[tileAt(g, 3, 3)].mountain = true;
    expect(foundCityProblem(g, tileAt(g, 3, 3), 0)).toMatch(/Mountains/);
    g.map.tiles[tileAt(g, 3, 5)].terrain = "coast";
    expect(foundCityProblem(g, tileAt(g, 3, 5), 0)).toMatch(/on land/);
    g.map.tiles[tileAt(g, 20, 3)].owner = 1;
    expect(foundCityProblem(g, tileAt(g, 20, 3), 0)).toMatch(/land/);
    expect(foundCityProblem(g, tileAt(g, 20, 20), 0)).toBeNull();
  });

  it("previews housing from water and the yields of the first ring", () => {
    const g = labGame(2);
    const t = tileAt(g, 20, 20);
    const dry = sitePreview(g, t, 0);
    expect(dry.freshWater).toBe(false);
    expect(dry.housing).toBe(g.balance.city.housingNone);
    expect(dry.ring1.food).toBeGreaterThan(0);
    g.map.tiles[t].river = true;
    expect(sitePreview(g, t, 0).housing).toBe(g.balance.city.housingFreshWater);
  });
});

describe("combat strength on the army card", () => {
  it("modifier points add up to the total", () => {
    const g = labGame(2);
    const u = createUnit(g, 0, "warband", tileAt(g, 10, 10));
    u.army!.members = ["warband", "warband", "archers"];
    u.army!.morale = 40;
    u.hp = 70;
    g.map.tiles[u.tile].hills = true;
    const s = armyStrengths(g, u);
    expect(s.melee).not.toBeNull();
    expect(s.ranged).not.toBeNull();
    for (const x of [s.melee!, s.ranged!, s.defense]) {
      const sum = x.base + strengthBreakdown(x).reduce((t, m) => t + m.points, 0);
      expect(sum).toBeCloseTo(x.total, 6);
    }
    expect(s.defense.mods.some((m) => m.label === "Hills")).toBe(true);
  });
});

describe("research goals", () => {
  it("walks the prerequisite path one step at a time", () => {
    const g = labGame(2);
    const p = g.players[0];
    const path = researchPath(p, "tech", "currency").map((d) => d.id);
    expect(path).toEqual(["pottery", "writing", "currency"]);
    expect(applyCommand(g, { type: "setResearchGoal", player: 0, kind: "tech", goal: "currency" }).ok).toBe(true);
    expect(p.tech.current).toBe("pottery");
    p.tech.known["pottery"] = true;
    expect(nextResearchStep(p, "tech", "currency")).toBe("writing");
    // Finishing a step picks the next one.
    p.tech.current = "writing";
    p.tech.progress["writing"] = 1e6;
    p.isHuman = true;
    g.players[1].isHuman = false;
    stepTurn(g);
    expect(p.tech.known["writing"]).toBe(true);
    expect(p.tech.current).toBe("currency");
  });

  it("choosing research off the path drops the goal", () => {
    const g = labGame(2);
    applyCommand(g, { type: "setResearchGoal", player: 0, kind: "tech", goal: "currency" });
    applyCommand(g, { type: "setResearch", player: 0, tech: "archery" });
    expect(g.players[0].tech.goal).toBeNull();
  });
});

describe("trade proposals need capacity on both sides", () => {
  it("refuses to propose to a civ with no free capacity", () => {
    const g = labGame(3);
    city(g, 0, 5, 5);
    city(g, 1, 15, 5);
    city(g, 2, 25, 5);
    g.trade.push({ a: 1, b: 2, sinceTurn: 0 });
    expect(spareTradeCapacity(g, 1)).toBe(0);
    const r = applyCommand(g, { type: "proposeTrade", player: 0, to: 1 });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/no free trade capacity/);
  });
});
