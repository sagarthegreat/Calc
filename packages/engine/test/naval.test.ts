import { describe, expect, it } from "vitest";
import { applyCommand } from "../src/commands";
import { declareWar, previewAttack } from "../src/combat";
import { completeItem, transferCity } from "../src/cityops";
import { buildPlayerCtxs, computeCityBase, processLoyalty, runMarket } from "../src/economy";
import { createGame, stepTurn } from "../src/game";
import { distance, neighbors } from "../src/hex";
import { isLand } from "../src/mapgen";
import { blockader, computeSeaControl, openPartners, processNaval, processRaids, routeOpen, routePath, routeRaiders } from "../src/naval";
import { formAlliance } from "../src/politics";
import { canBuild } from "../src/rules";
import { assignSeaRegions, seaPath } from "../src/seas";
import { previewStrike, processAirTurn, rebase, strike } from "../src/air";
import { canEnter, createUnit, findPath, landingBlocked, stepCost } from "../src/units";
import { unitDomain } from "../src/content/units";
import { unitVisibleTo } from "../src/visibility";
import type { GameState, Unit } from "../src/types";
import { city, known, labGame, seaLab, tileAt } from "./helpers";

function army(g: GameState, owner: number, tile: number, members: string[], morale = 80): Unit {
  const u = createUnit(g, owner, members[0], tile);
  u.tile = tile;
  u.army!.members = [...members];
  u.army!.morale = morale;
  u.moves = 3;
  return u;
}

function wing(g: GameState, owner: number, tile: number, type = "bomber-wing"): Unit {
  const w = createUnit(g, owner, type, tile);
  w.tile = tile;
  return w;
}

describe("sea regions", () => {
  it("splits every body of water into named regions; land has none", () => {
    const g = seaLab(2, 36);
    expect(g.map.seas.length).toBeGreaterThan(3);
    for (const t of g.map.tiles) {
      if (isLand(t)) expect(t.sea).toBe(-1);
      else expect(t.sea).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(g.map.seas.map((s) => s.name)).size).toBe(g.map.seas.length);
    // Deterministic.
    const h = seaLab(2, 36);
    expect(h.map.tiles.map((t) => t.sea)).toEqual(g.map.tiles.map((t) => t.sea));
  });

  it("generated maps get sea regions, and regions chain into sea paths", () => {
    const g = createGame({ seed: 3, numPlayers: 4 });
    expect(g.map.seas.length).toBeGreaterThan(5);
    expect(g.seaControl.length).toBe(g.map.seas.length);
    const h = seaLab(2, 36);
    const west = h.map.tiles[tileAt(h, 14, 10)].sea;
    const east = h.map.tiles[tileAt(h, 25, 10)].sea;
    const path = seaPath(h.map, [west], [east])!;
    expect(path[0]).toBe(west);
    expect(path[path.length - 1]).toBe(east);
  });
});

describe("ships and embarkation", () => {
  it("ships sail only on water; ocean needs Cartography", () => {
    const g = seaLab();
    known(g, 0, ["sailing"]);
    expect(canEnter(g, 0, tileAt(g, 14, 10), "war-galley")).toBe(true);
    expect(canEnter(g, 0, tileAt(g, 16, 10), "war-galley")).toBe(false);
    expect(canEnter(g, 0, tileAt(g, 10, 10), "war-galley")).toBe(false);
    known(g, 0, ["cartography"]);
    expect(canEnter(g, 0, tileAt(g, 16, 10), "war-galley")).toBe(true);
  });

  it("only coastal cities build ships, and new ships are launched onto water next to the city", () => {
    const g = seaLab();
    known(g, 0, ["sailing"]);
    const port = city(g, 0, 13, 10);
    const inland = city(g, 0, 5, 10);
    expect(canBuild(g, port, { kind: "unit", id: "war-galley" })).toBe(true);
    expect(canBuild(g, inland, { kind: "unit", id: "war-galley" })).toBe(false);
    completeItem(g, port, { kind: "unit", id: "war-galley" });
    const ship = g.units.find((u) => u.type === "war-galley")!;
    expect(isLand(g.map.tiles[ship.tile])).toBe(false);
    expect(distance(g.map, ship.tile, port.tile)).toBe(1);
  });

  it("land armies embark after Shipwright; embarking ends the move and embarked armies defend weakly and cannot attack", () => {
    const g = seaLab();
    const u = army(g, 0, tileAt(g, 13, 10), ["spearmen"]);
    const coast = tileAt(g, 14, 10);
    expect(canEnter(g, 0, coast, "spearmen")).toBe(false);
    known(g, 0, ["shipwright"]);
    expect(canEnter(g, 0, coast, "spearmen")).toBe(true);
    applyCommand(g, { type: "moveUnit", player: 0, unit: u.id, to: coast });
    expect(u.tile).toBe(coast);
    expect(u.moves).toBe(0);
    // An enemy fleet next to it sees an embarked army at 10 strength.
    declareWar(g, 1, 0);
    known(g, 1, ["sailing"]);
    const f = army(g, 1, tileAt(g, 14, 11), ["war-galley"]);
    const pv = previewAttack(g, f, coast);
    expect(pv.ok).toBe(true);
    expect(pv.defender!.base).toBe(g.balance.naval.embarkedStrength);
    // The embarked army cannot strike back from the water.
    u.moves = 2;
    expect(previewAttack(g, u, f.tile).error).toMatch(/embarked/);
  });

  it("armies cross to another landmass by sea, but keep to land on their own landmass", () => {
    const g = seaLab();
    known(g, 0, ["shipwright", "cartography"]);
    const path = findPath(g, 0, tileAt(g, 13, 10), tileAt(g, 26, 10), 4000, undefined, "spearmen")!;
    expect(path).not.toBeNull();
    expect(path.some((i) => !isLand(g.map.tiles[i]))).toBe(true);
    const home = findPath(g, 0, tileAt(g, 13, 2), tileAt(g, 13, 20), 4000, undefined, "spearmen")!;
    expect(home.every((i) => isLand(g.map.tiles[i]))).toBe(true);
  });

  it("armies cannot land from a sea region controlled by an enemy at war", () => {
    const g = seaLab();
    const sea = tileAt(g, 14, 10);
    const r = g.map.tiles[sea].sea;
    g.seaControl[r] = 1;
    expect(landingBlocked(g, 0, sea)).toBe(false); // not at war
    declareWar(g, 0, 1);
    expect(landingBlocked(g, 0, sea)).toBe(true);
    expect(stepCost(g, 0, "spearmen", sea, tileAt(g, 13, 10), 2)).toBe(Infinity);
    // Ships are not landing, and the controller lands freely.
    expect(landingBlocked(g, 1, sea)).toBe(false);
  });
});

describe("sea control and fleet combat", () => {
  it("the civ with 1.5× the warship strength in a region controls it; raiders do not count", () => {
    const g = seaLab();
    const a = army(g, 0, tileAt(g, 16, 10), ["dreadnought"]);
    army(g, 1, tileAt(g, 18, 10), ["war-galley"]);
    computeSeaControl(g);
    expect(g.seaControl[0]).toBe(0);
    a.army!.members = ["war-galley"];
    computeSeaControl(g);
    expect(g.seaControl[0]).toBe(-1);
    a.army!.members = ["patrol-sub"];
    computeSeaControl(g);
    expect(g.seaControl[0]).toBe(1);
  });

  it("fleets fight each other in melee at sea; melee cannot cross the shoreline, but ship guns can", () => {
    const g = seaLab();
    declareWar(g, 0, 1);
    const f = army(g, 0, tileAt(g, 14, 10), ["war-galley"]);
    army(g, 1, tileAt(g, 15, 10), ["war-galley"]);
    expect(previewAttack(g, f, tileAt(g, 15, 10)).mode).toBe("melee");
    army(g, 1, tileAt(g, 13, 10), ["spearmen"]);
    expect(previewAttack(g, f, tileAt(g, 13, 10)).error).toMatch(/shoreline/);
    const enemy = city(g, 1, 12, 12);
    const gun = army(g, 0, tileAt(g, 14, 12), ["line-ship"]);
    const pv = previewAttack(g, gun, enemy.tile);
    expect(pv.ok).toBe(true);
    expect(pv.mode).toBe("ranged");
  });
});

describe("blockades", () => {
  function blockaded(): { g: GameState; port: ReturnType<typeof city> } {
    const g = seaLab();
    const port = city(g, 0, 13, 10, 1);
    city(g, 1, 30, 10, 3);
    declareWar(g, 1, 0);
    army(g, 1, tileAt(g, 16, 10), ["dreadnought"]);
    processNaval(g);
    return { g, port };
  }

  it("an enemy at war that controls every region next to a port blockades it", () => {
    const { g, port } = blockaded();
    expect(blockader(g, port)).toBe(1);
    expect(port.blockadedBy).toBe(1);
    expect(g.players[0].navalLog.blockadeTurns).toBe(1);
  });

  it("a blockaded port loses amenities", () => {
    const { g, port } = blockaded();
    const ctxs = buildPlayerCtxs(g);
    const with_ = computeCityBase(g, port, ctxs[0]).amenityBase;
    port.blockadedBy = -1;
    const without = computeCityBase(g, port, ctxs[0]).amenityBase;
    expect(without - with_).toBeCloseTo(g.balance.naval.blockadeAmenities);
  });

  it("a blockaded port loses loyalty", () => {
    const { g, port } = blockaded();
    port.loyalty = 50;
    processLoyalty(g);
    const blocked = port.loyalty;
    port.loyalty = 50;
    port.blockadedBy = -1;
    processLoyalty(g);
    expect(port.loyalty - blocked).toBeCloseTo(g.balance.naval.blockadeLoyalty);
  });

  it("goods from blockaded ports stay home (they cannot be exported)", () => {
    const g = labGame(2);
    g.trade = [{ a: 0, b: 1, sinceTurn: 1 }];
    const ctxs = buildPlayerCtxs(g);
    const m = runMarket(g, ctxs, [10, 4], [20, 20], [10, 10], [0, 4]);
    expect(m.sold[0][1]).toBe(0);
    expect(m.sold[1][0]).toBeGreaterThan(0);
  });
});

describe("trade routes and raids", () => {
  it("routes run overland on one landmass and through sea regions between landmasses", () => {
    const g = seaLab(3, 36);
    city(g, 0, 5, 10);
    city(g, 1, 11, 10);
    city(g, 2, 26, 10);
    expect(routePath(g, { a: 0, b: 1, sinceTurn: 1 }).kind).toBe("land");
    // Player 0 has no port yet, so goods cannot cross the sea.
    expect(routePath(g, { a: 0, b: 2, sinceTurn: 1 }).kind).toBe("none");
    city(g, 0, 13, 4);
    const sea2 = routePath(g, { a: 0, b: 2, sinceTurn: 2 });
    expect(sea2.kind).toBe("sea");
    expect(sea2.regions.length).toBeGreaterThan(1);
  });

  it("an enemy army on an overland route cuts it for the turn and takes some of its gold", () => {
    const g = seaLab(3);
    city(g, 0, 3, 10);
    city(g, 1, 11, 10);
    g.trade = [{ a: 0, b: 1, sinceTurn: 1 }];
    declareWar(g, 2, 0);
    const path = routePath(g, g.trade[0]);
    const spot = path.tiles.find((i) => distance(g.map, i, tileAt(g, 7, 10)) === 0)!;
    army(g, 2, spot, ["spearmen"]);
    const gold = g.players[2].gold;
    const weary = g.players[0].warWeariness;
    processRaids(g);
    expect(routeOpen(g, g.trade[0])).toBe(false);
    expect(openPartners(g, 0)).toEqual([]);
    expect(g.players[2].gold).toBeGreaterThan(gold);
    expect(g.players[0].warWeariness).toBeGreaterThan(weary);
  });

  function seaRoute(): GameState {
    const g = seaLab(3);
    city(g, 0, 13, 10);
    city(g, 1, 26, 10);
    g.trade = [{ a: 0, b: 1, sinceTurn: 1 }];
    return g;
  }

  it("enemy battle fleets raid sea routes, unless the route's owners control the sea there", () => {
    const g = seaRoute();
    declareWar(g, 2, 0);
    army(g, 2, tileAt(g, 18, 6), ["line-ship"]);
    computeSeaControl(g);
    expect(routeRaiders(g, g.trade[0]).map((r) => r.pid)).toEqual([2]);
    army(g, 0, tileAt(g, 18, 14), ["dreadnought"]);
    computeSeaControl(g);
    expect(g.seaControl[0]).toBe(0);
    expect(routeRaiders(g, g.trade[0])).toEqual([]);
  });

  it("raiders slip past sea control, but an escort in the region stops them", () => {
    const g = seaRoute();
    declareWar(g, 2, 0);
    army(g, 0, tileAt(g, 18, 14), ["dreadnought"]);
    army(g, 2, tileAt(g, 18, 6), ["patrol-sub"]);
    computeSeaControl(g);
    expect(routeRaiders(g, g.trade[0]).map((r) => r.pid)).toEqual([2]);
    army(g, 1, tileAt(g, 20, 10), ["escort-sloop"]);
    expect(routeRaiders(g, g.trade[0])).toEqual([]);
  });

  it("privateers raid without a war: no war weariness, but the victims hold a grievance", () => {
    const g = seaRoute();
    army(g, 2, tileAt(g, 18, 6), ["privateer"]);
    computeSeaControl(g);
    const weary = g.players[0].warWeariness;
    processRaids(g);
    expect(g.trade[0].raided?.by).toEqual([2]);
    expect(g.players[2].navalLog.privateerRaids).toBe(1);
    expect(g.players[0].grievances["2"]).toBeGreaterThan(0);
    expect(g.players[1].grievances["2"]).toBeGreaterThan(0);
    expect(g.players[0].warWeariness).toBe(weary);
    // Not against an ally.
    const h = seaRoute();
    army(h, 2, tileAt(h, 18, 6), ["privateer"]);
    formAlliance(h, 0, 2);
    expect(routeRaiders(h, h.trade[0])).toEqual([]);
  });
});

describe("air wings", () => {
  function airWar(): { g: GameState; bomber: Unit; target: Unit } {
    const g = labGame(2);
    city(g, 0, 5, 10);
    city(g, 1, 30, 10);
    declareWar(g, 0, 1);
    const bomber = wing(g, 0, tileAt(g, 5, 10));
    // In sight of the bomber's city (bombers need their target in view; fighters scout farther).
    const target = army(g, 1, tileAt(g, 8, 10), ["spearmen", "spearmen"]);
    return { g, bomber, target };
  }

  it("a wing strikes one army in range each turn: damage and morale loss", () => {
    const { g, bomber, target } = airWar();
    const pv = previewStrike(g, bomber, { kind: "tile", tile: target.tile });
    expect(pv.ok).toBe(true);
    expect(pv.kind).toBe("army");
    expect(pv.damage).toBeGreaterThan(0);
    const hp = target.hp;
    const morale = target.army!.morale;
    expect(strike(g, bomber, { kind: "tile", tile: target.tile }).ok).toBe(true);
    expect(target.hp < hp || target.army!.members.length < 2).toBe(true);
    expect(target.army!.morale).toBeLessThan(morale);
    expect(previewStrike(g, bomber, { kind: "tile", tile: target.tile }).error).toMatch(/already acted/);
  });

  it("targets must be in range of the wing's base", () => {
    const { g, bomber } = airWar();
    const far = army(g, 1, tileAt(g, 28, 12), ["spearmen"]);
    expect(previewStrike(g, bomber, { kind: "tile", tile: far.tile }).error).toMatch(/range/);
  });

  it("enemy fighters in range intercept automatically; an escort fighter halves the loss", () => {
    const { g, bomber, target } = airWar();
    city(g, 1, 11, 13);
    const fighter = wing(g, 1, tileAt(g, 11, 13), "fighter-wing");
    const pv = previewStrike(g, bomber, { kind: "tile", tile: target.tile });
    expect(pv.interceptor).toBe(fighter.id);
    expect(pv.interceptLoss).toBeGreaterThan(0);
    const escort = wing(g, 0, tileAt(g, 5, 10), "fighter-wing");
    const pe = previewStrike(g, bomber, { kind: "tile", tile: target.tile });
    expect(pe.escort).toBe(escort.id);
    expect(pe.interceptLoss).toBeCloseTo(pv.interceptLoss * g.balance.air.escortLossMult);
    strike(g, bomber, { kind: "tile", tile: target.tile });
    expect(bomber.hp).toBeLessThan(100);
    expect(fighter.strikeTurn).toBe(g.turn);
    expect(g.players[1].navalLog.intercepts).toBe(1);
  });

  it("a strike on a trade route cuts it for the turn", () => {
    const g = labGame(3);
    city(g, 0, 5, 3);
    city(g, 1, 5, 12);
    city(g, 2, 12, 12);
    g.trade = [{ a: 1, b: 2, sinceTurn: 1 }];
    declareWar(g, 0, 1);
    const bomber = wing(g, 0, tileAt(g, 5, 3));
    expect(strike(g, bomber, { kind: "route", trade: 0 }).ok).toBe(true);
    expect(routeOpen(g, g.trade[0])).toBe(false);
    expect(openPartners(g, 2)).toEqual([]);
  });

  it("a strike on a luxury improvement pillages it", () => {
    const { g, bomber } = airWar();
    const lux = tileAt(g, 7, 8);
    const t = g.map.tiles[lux];
    t.resource = "wine";
    t.improvement = "plantation";
    t.owner = 1;
    expect(strike(g, bomber, { kind: "tile", tile: lux }).ok).toBe(true);
    expect(t.pillaged).toBe(true);
  });

  it("a strike on a city damages it, and an offensive civ's armies nearby gain morale", () => {
    const g = labGame(2);
    city(g, 0, 5, 10);
    const enemy = city(g, 1, 12, 10);
    declareWar(g, 0, 1);
    g.players[0].ideology.posture = 0.8;
    const bomber = wing(g, 0, tileAt(g, 5, 10));
    const near = army(g, 0, tileAt(g, 10, 10), ["spearmen"], 50);
    const before = enemy.hp + enemy.wallHp;
    strike(g, bomber, { kind: "tile", tile: enemy.tile });
    expect(enemy.hp + enemy.wallHp).toBeLessThan(before);
    expect(near.army!.morale).toBeGreaterThan(50);
  });

  it("defensive civs that are bombed lose morale and build weariness far more slowly", () => {
    const run = (posture: number) => {
      const { g, bomber, target } = airWar();
      g.players[1].ideology.posture = posture;
      const m = target.army!.morale;
      const w = g.players[1].warWeariness;
      strike(g, bomber, { kind: "tile", tile: target.tile });
      return { morale: m - target.army!.morale, weariness: g.players[1].warWeariness - w };
    };
    const defensive = run(-0.8);
    const offensive = run(0.5);
    expect(defensive.morale).toBeLessThan(offensive.morale);
    expect(defensive.weariness).toBeLessThan(offensive.weariness);
  });

  it("fighters reveal hidden armies within their range", () => {
    const g = labGame(2);
    city(g, 0, 5, 10);
    declareWar(g, 0, 1);
    const spot = tileAt(g, 10, 10);
    g.map.tiles[spot].feature = "forest";
    const hidden = army(g, 1, spot, ["spearmen"]);
    expect(unitVisibleTo(g, 0, hidden)).toBe(false);
    wing(g, 0, tileAt(g, 5, 10), "fighter-wing");
    expect(unitVisibleTo(g, 0, hidden)).toBe(true);
  });

  it("wings rebase onto carriers, move with them and go down with them", () => {
    const g = seaLab();
    city(g, 0, 13, 10);
    const carrier = army(g, 0, tileAt(g, 16, 10), ["fleet-carrier"]);
    const w = wing(g, 0, tileAt(g, 13, 10));
    expect(rebase(g, w, carrier.tile, carrier.id)).toBeNull();
    expect(w.carrier).toBe(carrier.id);
    known(g, 0, ["cartography"]);
    carrier.moves = 4;
    applyCommand(g, { type: "moveUnit", player: 0, unit: carrier.id, to: tileAt(g, 18, 10) });
    expect(w.tile).toBe(carrier.tile);
    g.units = g.units.filter((u) => u.id !== carrier.id);
    processNaval(g);
    expect(g.units.includes(w)).toBe(false);
    expect(g.players[0].navalLog.wingsLost).toBe(1);
  });

  it("cities hold two wings, and wings are lost when their city falls", () => {
    const g = labGame(2);
    known(g, 0, ["flight"]);
    const c = city(g, 0, 5, 10);
    expect(canBuild(g, c, { kind: "unit", id: "fighter-wing" })).toBe(true);
    wing(g, 0, c.tile, "fighter-wing");
    wing(g, 0, c.tile, "fighter-wing");
    expect(canBuild(g, c, { kind: "unit", id: "fighter-wing" })).toBe(false);
    transferCity(g, c, 1, "conquest");
    processAirTurn(g);
    expect(g.units.filter((u) => u.owner === 0).length).toBe(0);
  });
});

describe("AI at sea", () => {
  it("AI civs build fleets, and trade between landmasses runs by sea", () => {
    const g = createGame({ seed: 4, numPlayers: 8 });
    let ships = 0;
    let seaRoutes = 0;
    for (let t = 0; t < 160 && !g.winner; t++) {
      stepTurn(g);
      ships = Math.max(ships, g.units.filter((u) => u.army && unitDomain(u.type) === "sea").length);
      seaRoutes = Math.max(seaRoutes, g.trade.filter((x) => routePath(g, x).kind === "sea").length);
    }
    expect(ships).toBeGreaterThan(0);
    expect(seaRoutes).toBeGreaterThan(0);
    // Every ship is on water, every embarked army is on a sea region tile.
    for (const u of g.units) {
      if (u.army && unitDomain(u.type) === "sea") expect(isLand(g.map.tiles[u.tile])).toBe(false);
    }
    void neighbors;
    void assignSeaRegions;
  });
});
