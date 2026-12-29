import { describe, expect, it } from "vitest";
import { aiVictoryFocus, marketThreat, spaceBuildValue } from "../src/ai-victory";
import { completeItem } from "../src/cityops";
import { applyCommand } from "../src/commands";
import { createGame, stepTurn } from "../src/game";
import { buildCost, canBuild, tradeCapacity } from "../src/rules";
import { processWorldTurn } from "../src/turn";
import type { City, GameState } from "../src/types";
import {
  checkVictories,
  cityTourism,
  cultureTrack,
  domesticTourists,
  dominationTrack,
  economicTrack,
  exportMultiplier,
  processGoodsPresence,
  processTourism,
  religiousTrack,
  scienceTrack,
  tourismMultiplier,
  victoryTracks,
  visitingTourists,
} from "../src/victory";
import { city, known, labGame } from "./helpers";

/** Put a district on the first free land tile next to a city. */
function giveDistrict(g: GameState, c: City, id: string): void {
  completeItem(g, c, { kind: "district", id });
  expect(c.districts[id]).toBeDefined();
}

function allSpaceTechs(g: GameState, pid: number): void {
  known(g, pid, ["rocketry", "satellites", "robotics", "fusion", "nanomaterials"]);
}

describe("world wonders", () => {
  it("only one city in the world can build each wonder", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 4);
    const b = city(g, 1, 25, 15, 4);
    known(g, 0, ["star-lore"]);
    known(g, 1, ["star-lore"]);
    const w = { kind: "building" as const, id: "stone-ring" };
    expect(canBuild(g, a, w)).toBe(true);
    expect(canBuild(g, b, w)).toBe(true);
    completeItem(g, a, w);
    expect(g.wonders["stone-ring"]).toBe(0);
    expect(canBuild(g, b, w)).toBe(false);
    expect(g.events.some((e) => e.player === 1 && e.text.includes("Ring of Standing Stones"))).toBe(true);
  });

  it("a civ builds a wonder in one city at a time, and wonders and projects cannot be bought", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 4);
    const a2 = city(g, 0, 12, 5, 4);
    known(g, 0, ["star-lore"]);
    const w = { kind: "building" as const, id: "stone-ring" };
    expect(applyCommand(g, { type: "setProduction", player: 0, city: a.id, queue: [w] }).ok).toBe(true);
    expect(canBuild(g, a2, w)).toBe(false);
    g.players[0].gold = 99999;
    expect(applyCommand(g, { type: "purchase", player: 0, city: a.id, item: w, currency: "gold" }).ok).toBe(false);
  });

  it("wonders give tourism, arts buildings give tourism, and late culture adds tourism", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 4);
    const cb = g.balance.victory.culture;
    a.buildings.push("grand-opera"); // wonder with +2 extra
    a.buildings.push("theater");
    expect(cityTourism(g, a)).toBe(cb.tourismPerWonder + 2 + 1);
    a.last.yields.culture = 10;
    known(g, 0, [cb.lateTech]);
    expect(cityTourism(g, a)).toBeCloseTo(cb.tourismPerWonder + 3 + 10 * cb.lateCultureShare);
  });

  it("a wonder with trade capacity raises the civ's trade capacity", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 4);
    const before = tradeCapacity(g, 0);
    a.buildings.push("hall-of-coin");
    expect(tradeCapacity(g, 0)).toBe(before + 1);
  });
});

describe("science victory: the space race", () => {
  it("projects need a Launch Complex, their tech and the previous step, in order", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 6);
    const sat = { kind: "project" as const, id: "orbital-satellite" };
    known(g, 0, ["rocketry"]);
    expect(canBuild(g, a, sat)).toBe(false); // no launch site
    giveDistrict(g, a, "launch-site");
    expect(canBuild(g, a, sat)).toBe(true);
    expect(canBuild(g, a, { kind: "project", id: "moon-landing" })).toBe(false);
    expect(buildCost(g, g.players[0], sat)).toBe(g.balance.victory.science.projectCosts["orbital-satellite"]);
    completeItem(g, a, sat);
    expect(g.players[0].explored.every((x) => x === 1)).toBe(true); // the satellite reveals the map
    expect(canBuild(g, a, sat)).toBe(false); // once per civ
  });

  it("the Launch Complex does not count toward the district limit", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 1); // pop 1: room for one district at most
    known(g, 0, ["writing", "rocketry"]);
    giveDistrict(g, a, "academy");
    expect(canBuild(g, a, { kind: "district", id: "launch-site" })).toBe(true);
  });

  it("launching the colony ship starts the trip; arrival wins", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 8);
    city(g, 1, 25, 15, 4);
    allSpaceTechs(g, 0);
    giveDistrict(g, a, "launch-site");
    for (const id of ["orbital-satellite", "moon-landing", "colony-habitat", "colony-reactor", "colony-drive"]) completeItem(g, a, { kind: "project", id });
    expect(scienceTrack(g, 0).progress).toBeCloseTo(5 / 7);
    completeItem(g, a, { kind: "project", id: "colony-launch" });
    const p = g.players[0];
    expect(p.shipArrives).toBe(g.turn + g.balance.victory.science.travelTurns);
    checkVictories(g);
    expect(g.winner).toBeNull();
    g.turn = p.shipArrives;
    checkVictories(g);
    expect(g.winner).toEqual({ player: 0, kind: "science", turn: g.turn });
  });
});

describe("culture victory: tourism", () => {
  it("domestic tourists come from lifetime culture; visiting tourists from tourism sent", () => {
    const g = labGame(2);
    city(g, 0, 5, 5, 4);
    city(g, 1, 25, 15, 4);
    const cb = g.balance.victory.culture;
    g.players[1].lifetimeCulture = cb.culturePerDomestic * 7 + 5;
    expect(domesticTourists(g, 1)).toBe(7);
    g.players[0].tourismIn[1] = cb.tourismPerVisitor * 3;
    expect(visitingTourists(g, 0, 1)).toBe(3);
  });

  it("open borders, trade and a shared religion raise tourism into a rival", () => {
    const g = labGame(2);
    city(g, 0, 5, 5, 4);
    city(g, 1, 25, 15, 4);
    const cb = g.balance.victory.culture;
    expect(tourismMultiplier(g, 0, 1).mult).toBe(1);
    g.players[1].openBordersTo.push(0);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    expect(tourismMultiplier(g, 0, 1).mult).toBeCloseTo(1 + cb.openBordersBonus + cb.tradeBonus);
  });

  it("tourism accumulates each turn into met rivals only", () => {
    const g = labGame(3);
    const a = city(g, 0, 5, 5, 4);
    city(g, 1, 25, 15, 4);
    city(g, 2, 35, 5, 4);
    g.players[0].met = [1];
    a.buildings.push("stone-ring");
    processTourism(g);
    expect(g.players[0].tourismIn[1]).toBe(g.balance.victory.culture.tourismPerWonder);
    expect(g.players[0].tourismIn[2]).toBeUndefined();
  });

  it("you win when your visitors outnumber every rival's domestic tourists", () => {
    const g = labGame(3);
    city(g, 0, 5, 5, 4);
    city(g, 1, 25, 15, 4);
    city(g, 2, 35, 5, 4);
    const cb = g.balance.victory.culture;
    g.players[1].lifetimeCulture = cb.culturePerDomestic * 10;
    g.players[2].lifetimeCulture = cb.culturePerDomestic * 10;
    g.players[0].tourismIn = { 1: cb.tourismPerVisitor * 11, 2: cb.tourismPerVisitor * 10 };
    const t = cultureTrack(g, 0);
    expect(t.lines.find((l) => l.pid === 1)!.ok).toBe(true);
    expect(t.lines.find((l) => l.pid === 2)!.ok).toBe(false); // a tie does not count
    expect(t.won).toBe(false);
    g.players[0].tourismIn[2] = cb.tourismPerVisitor * 11;
    checkVictories(g);
    expect(g.winner?.kind).toBe("culture");
  });
});

describe("religious victory", () => {
  function setup(): { g: GameState; cities: City[][] } {
    const g = labGame(2);
    const cities = [
      [city(g, 0, 4, 4, 4), city(g, 0, 10, 4, 4), city(g, 0, 4, 10, 4)],
      [city(g, 1, 25, 15, 4), city(g, 1, 31, 15, 4), city(g, 1, 25, 21, 4)],
    ];
    g.players[0].civics.known["rites"] = true;
    g.players[0].faith = 1000;
    expect(applyCommand(g, { type: "foundReligion", player: 0, religion: "way-of-light", follower: "devotion", founder: "tithes" }).ok).toBe(true);
    return { g, cities };
  }

  it("needs the majority in more than half the cities of every civ, your own included", () => {
    const { g, cities } = setup();
    for (const c of cities[0]) c.faiths = { "way-of-light": 1 };
    cities[1][0].faiths = { "way-of-light": 0.8 };
    expect(religiousTrack(g, 0).won).toBe(false); // 1 of 3 rival cities
    cities[1][1].faiths = { "way-of-light": 0.6 };
    const t = religiousTrack(g, 0);
    expect(t.lines.map((l) => l.ok)).toEqual([true, true]);
    checkVictories(g);
    expect(g.winner?.kind).toBe("religious");
  });

  it("a civ without a religion has no religious meter", () => {
    const { g } = setup();
    expect(religiousTrack(g, 1).progress).toBe(0);
  });
});

describe("domination victory", () => {
  it("hold more than half of the rivals' original capitals, and your own", () => {
    const g = labGame(4);
    const caps = [city(g, 0, 4, 4, 4), city(g, 1, 30, 4, 4), city(g, 2, 4, 20, 4), city(g, 3, 30, 20, 4)];
    expect(caps.every((c) => c.isOriginalCapital)).toBe(true);
    caps[1].owner = 0;
    expect(dominationTrack(g, 0).won).toBe(false); // 1 of 3
    caps[2].owner = 0;
    expect(dominationTrack(g, 0).won).toBe(true); // 2 of 3
    caps[0].owner = 3; // lost our own
    expect(dominationTrack(g, 0).won).toBe(false);
    caps[0].owner = 0;
    checkVictories(g);
    expect(g.winner?.kind).toBe("domination");
  });
});

describe("economic victory: goods presence, like tourism", () => {
  it("presence in every rival must beat its home market × threshold and the per-turn floor", () => {
    const g = labGame(3);
    city(g, 0, 5, 5, 4);
    city(g, 1, 25, 15, 4);
    city(g, 2, 35, 5, 4);
    const eb = g.balance.victory.economic;
    g.turn = 100;
    const floor = eb.minExport + eb.minExportPerTurn * g.turn;
    g.players[1].domesticTotal = 10; // tiny market: the floor applies
    g.players[2].domesticTotal = (floor * 3) / eb.threshold;
    g.players[0].exportTotals = { 1: floor - 1, 2: floor * 4 };
    let t = economicTrack(g, 0);
    expect(t.lines.find((l) => l.pid === 1)!.ok).toBe(false);
    expect(t.lines.find((l) => l.pid === 2)!.ok).toBe(true);
    g.players[0].exportTotals[1] = floor + 1;
    t = economicTrack(g, 0);
    expect(t.won).toBe(true);
  });

  it("trade, alliances and open borders speed up presence", () => {
    const g = labGame(2);
    const eb = g.balance.victory.economic;
    g.players[0].government = "chiefdom";
    g.players[1].government = "chiefdom";
    expect(exportMultiplier(g, 0, 1).mult).toBe(1); // chiefdom has no family
    g.players[1].openBordersTo.push(0);
    g.alliances.push({ a: 0, b: 1, since: 1 });
    expect(exportMultiplier(g, 0, 1).mult).toBeCloseTo(1 + eb.allianceBonus + eb.openBordersBonus);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    expect(exportMultiplier(g, 0, 1).mult).toBeCloseTo(1 + eb.allianceBonus + eb.openBordersBonus + eb.tradeBonus);
  });

  it("rival citizens who lean to your government make your goods count more there", () => {
    const g = labGame(2);
    const eb = g.balance.victory.economic;
    const c = city(g, 1, 25, 15, 4);
    g.players[0].government = "classical-republic";
    g.players[1].government = "despotism";
    expect(exportMultiplier(g, 0, 1).mult).toBe(1);
    c.leanings = { republican: 0.6, autocratic: 0.4 };
    expect(exportMultiplier(g, 0, 1).mult).toBeCloseTo(1 + 0.6 * eb.leaningBonus);
  });

  it("each turn a civ's goods (quantity × quality) build presence in every met rival; its production grows its home market", () => {
    const g = labGame(3);
    const [a, b, c] = g.players;
    a.met = [1];
    a.stats.goodsProduced = 10;
    a.stats.goodsQuality = 2;
    a.stats.yields.production = 15;
    processGoodsPresence(g);
    expect(a.domesticTotal).toBe(15 * g.balance.victory.economic.homeProductionWeight);
    expect(a.exportTotals[1]).toBeCloseTo(20 * exportMultiplier(g, 0, 1).mult);
    expect(a.exportTotals[2] ?? 0).toBe(0); // not met
    void b;
    void c;
  });

  it("the AI embargoes a partner that is about to win economically against it", () => {
    const g = labGame(2);
    city(g, 0, 5, 5, 4);
    city(g, 1, 25, 15, 4);
    g.turn = 200;
    g.players[0].domesticTotal = 5000;
    g.players[1].exportTotals = { 0: 5000 * g.balance.victory.economic.threshold * 0.95 };
    expect(marketThreat(g, g.players[0], 1)).toBe(true);
    g.players[1].exportTotals = { 0: 1000 };
    expect(marketThreat(g, g.players[0], 1)).toBe(false);
  });
});

describe("ending the game", () => {
  it("disabled victories never end the game", () => {
    const g = labGame(4);
    g.settings.victories = ["science"];
    const caps = [city(g, 0, 4, 4, 4), city(g, 1, 30, 4, 4), city(g, 2, 4, 20, 4), city(g, 3, 30, 20, 4)];
    caps[1].owner = 0;
    caps[2].owner = 0;
    checkVictories(g);
    expect(g.winner).toBeNull();
  });

  it("two winners on the same turn: the higher score wins", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 4);
    const b = city(g, 1, 25, 15, 4);
    for (const p of g.players) p.shipArrives = g.turn;
    for (const p of g.players) p.projects = ["orbital-satellite", "moon-landing", "colony-habitat", "colony-reactor", "colony-drive", "colony-launch"];
    g.players[0].stats.score = 100;
    g.players[1].stats.score = 120;
    checkVictories(g);
    expect(g.winner?.player).toBe(1);
    void a;
    void b;
  });

  it("commands are refused after the game is won, and the score decides at the turn limit", () => {
    const g = createGame({ seed: 9, numPlayers: 2, mapSize: "duel", maxTurns: 3, victories: [] });
    for (let i = 0; i < 3; i++) stepTurn(g);
    expect(g.winner?.kind).toBe("score");
    expect(applyCommand(g, { type: "endTurn", player: 0 }).ok).toBe(false);
  });

  it("victories are checked as part of the world turn", () => {
    const g = labGame(4);
    const caps = [city(g, 0, 4, 4, 4), city(g, 1, 30, 4, 4), city(g, 2, 4, 20, 4), city(g, 3, 30, 20, 4)];
    caps[1].owner = 0;
    caps[2].owner = 0;
    processWorldTurn(g);
    expect(g.winner?.kind).toBe("domination");
  });
});

describe("AI victory play", () => {
  it("the AI picks a victory focus and builds a Launch Complex in its best city once it knows Rocketry", () => {
    const g = labGame(2);
    const a = city(g, 0, 5, 5, 8);
    const b = city(g, 0, 12, 5, 3);
    city(g, 1, 25, 15, 4);
    a.last.yields.production = 40;
    b.last.yields.production = 10;
    known(g, 0, ["rocketry"]);
    expect(aiVictoryFocus(g, g.players[0])).not.toBe("");
    g.players[0].ai.focus = "culture";
    expect(spaceBuildValue(g, a, { kind: "district", id: "launch-site" })).toBeGreaterThan(0);
    expect(spaceBuildValue(g, b, { kind: "district", id: "launch-site" })).toBe(-1);
  });

  it("a full AI game always ends with a winner, and a victory winner really meets its condition", () => {
    const g = createGame({ seed: 11, numPlayers: 6, mapSize: "medium" });
    let peak = 0;
    for (let t = 0; t < 400 && !g.winner; t++) {
      stepTurn(g);
      if (t % 50 === 49) for (const p of g.players) for (const tr of victoryTracks(g, p.id)) peak = Math.max(peak, tr.progress);
    }
    expect(g.winner).not.toBeNull();
    expect(g.winner!.turn).toBeLessThanOrEqual(g.settings.maxTurns);
    if (g.winner!.kind !== "score") {
      g.turn = g.winner!.turn; // the world turn ends by advancing the counter; check at the winning turn
      const tr = victoryTracks(g, g.winner!.player).find((x) => x.kind === g.winner!.kind)!;
      expect(tr.won).toBe(true);
    }
    expect(peak).toBeGreaterThan(0.3); // the meters move during a real game
  }, 120_000);
});
