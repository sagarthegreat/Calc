import { describe, expect, it } from "vitest";
import { applyCommand } from "../src/commands";
import {
  attack,
  baseMorale,
  conquestPopLoss,
  declareWar,
  makePeace,
  moraleMultiplier,
  previewAttack,
  processMilitaryTurn,
  updateConcealment,
  wearinessMood,
} from "../src/combat";
import { distance, neighbors } from "../src/hex";
import { nationalMood } from "../src/economy";
import { stepTurn } from "../src/game";
import { advanceUnit, createUnit } from "../src/units";
import { lineOfSight, unitVisibleTo } from "../src/visibility";
import type { GameState, Unit } from "../src/types";
import { city, known, labGame, tileAt } from "./helpers";

function army(g: GameState, owner: number, tile: number, members: string[], morale = 80): Unit {
  const u = createUnit(g, owner, members[0], tile);
  u.army!.members = [...members];
  u.army!.morale = morale;
  u.moves = 2;
  return u;
}

/** Two neighbors of `a` that are also adjacent to each other... and a target next to `a`. */
function nextTo(g: GameState, tile: number, k = 0): number {
  return neighbors(g.map, tile)[k];
}

function war(): GameState {
  const g = labGame(2);
  declareWar(g, 0, 1);
  return g;
}

describe("morale", () => {
  it("national mood sets base morale (Content 80, Unrest 20)", () => {
    const g = labGame(2);
    const p = g.players[0];
    p.mood = 65;
    expect(baseMorale(g, p)).toBe(80);
    p.mood = 85;
    expect(baseMorale(g, p)).toBe(100);
    p.mood = 5;
    expect(baseMorale(g, p)).toBe(20);
  });

  it("scales combat strength smoothly: 0 → 0%, 25 → 60%, 50 → 85%, 75 → 100%, 100 → 110%", () => {
    const g = labGame(2);
    expect(moraleMultiplier(g, 0)).toBe(0);
    expect(moraleMultiplier(g, 25)).toBeCloseTo(0.6);
    expect(moraleMultiplier(g, 50)).toBeCloseTo(0.85);
    expect(moraleMultiplier(g, 75)).toBeCloseTo(1.0);
    expect(moraleMultiplier(g, 100)).toBeCloseTo(1.1);
    expect(moraleMultiplier(g, 62.5)).toBeCloseTo(0.925);
  });

  it("an army at 0 morale cannot fight", () => {
    const g = war();
    const a = army(g, 0, tileAt(g, 10, 10), ["warband"], 0);
    army(g, 1, nextTo(g, a.tile), ["warband"]);
    const pv = previewAttack(g, a, nextTo(g, a.tile));
    expect(pv.ok).toBe(false);
    expect(pv.error).toMatch(/morale/);
  });

  it("losing a fight lowers morale; a general cuts the loss", () => {
    const g = war();
    const t = tileAt(g, 10, 10);
    const weak = army(g, 0, t, ["warband"]);
    const strong = army(g, 1, nextTo(g, t), ["shield-line", "shield-line"]);
    attack(g, weak, strong.tile);
    const plain = 80 - weak.army!.morale;
    const g2 = war();
    const weak2 = army(g2, 0, t, ["warband"]);
    weak2.army!.general = "General Test";
    const strong2 = army(g2, 1, nextTo(g2, t), ["shield-line", "shield-line"]);
    attack(g2, weak2, strong2.tile);
    expect(plain).toBeGreaterThan(0);
    expect(80 - weak2.army!.morale).toBeLessThan(plain);
  });

  it("drifts back toward base while resting in its own territory", () => {
    const g = labGame(2);
    const c = city(g, 0, 10, 10, 3);
    const a = army(g, 0, c.tile, ["warband"], 40);
    a.moves = 0;
    processMilitaryTurn(g);
    expect(a.army!.morale).toBeGreaterThan(40);
    const b = army(g, 0, tileAt(g, 30, 15), ["warband"], 40);
    processMilitaryTurn(g);
    expect(b.army!.morale).toBe(40);
  });

  it("defensive civs get a morale bonus at home, more on rough terrain", () => {
    const g = war();
    g.players[1].ideology.posture = -0.8;
    const c = city(g, 1, 10, 10, 3);
    const home = neighbors(g.map, c.tile)[0];
    const def = army(g, 1, home, ["warband"], 50);
    const atk = army(g, 0, nextTo(g, home, 0) === c.tile ? nextTo(g, home, 1) : nextTo(g, home, 0), ["warband"]);
    const flat = previewAttack(g, atk, home).defender!.morale;
    g.map.tiles[home].hills = true;
    const rough = previewAttack(g, atk, home).defender!.morale;
    expect(flat).toBe(60);
    expect(rough).toBe(70);
    expect(def.army!.morale).toBe(50);
  });

  it("offensive civs gain morale from kills; the Tumen ability doubles it", () => {
    const run = (civ: string) => {
      const g = war();
      g.players[0].ideology.posture = 0.8;
      g.players[0].civId = civ;
      const a = army(g, 0, tileAt(g, 10, 10), ["shield-line", "shield-line"], 60);
      const d = army(g, 1, nextTo(g, a.tile), ["warband"]);
      d.hp = 5;
      attack(g, a, d.tile);
      return a.army!.morale;
    };
    expect(run("greece")).toBe(70);
    expect(run("mongolia")).toBe(75);
  });
});

describe("armies", () => {
  it("hold 2 units without a general and 4 with one; new units join the army in their city", () => {
    const g = labGame(2);
    const c = city(g, 0, 10, 10, 3);
    const a = army(g, 0, c.tile, ["warband"]);
    createUnit(g, 0, "warband", c.tile);
    expect(a.army!.members.length).toBe(2);
    const extra = createUnit(g, 0, "warband", c.tile);
    expect(extra.id).not.toBe(a.id);
    expect(extra.tile).not.toBe(c.tile);
    createUnit(g, 0, "general", c.tile);
    expect(a.army!.general).toBeTruthy();
    extra.moves = 2;
    expect(applyCommand(g, { type: "mergeArmy", player: 0, unit: extra.id, into: a.id }).ok).toBe(true);
    expect(a.army!.members.length).toBe(3);
  });

  it("share health: when it empties one unit is lost and the rest fight on", () => {
    const g = war();
    const a = army(g, 0, tileAt(g, 10, 10), ["warband"]);
    const d = army(g, 1, nextTo(g, a.tile), ["warband", "warband"]);
    d.hp = 5;
    attack(g, a, d.tile);
    expect(d.army!.members.length).toBe(1);
    expect(d.hp).toBeGreaterThan(0);
    expect(g.players[1].stats.unitsLost).toBe(1);
  });

  it("split and upgrade (gold, inside own borders)", () => {
    const g = labGame(2);
    const c = city(g, 0, 10, 10, 3);
    const a = army(g, 0, c.tile, ["warband", "warband"]);
    expect(applyCommand(g, { type: "splitArmy", player: 0, unit: a.id, member: 1 }).ok).toBe(true);
    expect(a.army!.members.length).toBe(1);
    known(g, 0, ["bronze-casting"]);
    g.players[0].gold = 500;
    expect(applyCommand(g, { type: "upgradeArmy", player: 0, unit: a.id }).ok).toBe(true);
    expect(a.army!.members[0]).toBe("spearmen");
    expect(g.players[0].gold).toBeLessThan(500);
  });

  it("generals are capped by empire size", () => {
    const g = labGame(2);
    const c = city(g, 0, 10, 10, 3);
    createUnit(g, 0, "general", c.tile);
    expect(applyCommand(g, { type: "setProduction", player: 0, city: c.id, queue: [{ kind: "unit", id: "general" }] }).ok).toBe(false);
  });
});

describe("battle", () => {
  it("the stronger side deals more damage; ranged attacks take no retaliation", () => {
    const g = war();
    const a = army(g, 0, tileAt(g, 10, 10), ["shield-line"]);
    const d = army(g, 1, nextTo(g, a.tile), ["warband"]);
    const pv = previewAttack(g, a, d.tile);
    expect(pv.damageToDefender).toBeGreaterThan(pv.damageToAttacker);
    const r = army(g, 0, tileAt(g, 20, 10), ["archers"]);
    const far = army(g, 1, tileAt(g, 22, 10), ["warband"]);
    expect(distance(g.map, r.tile, far.tile)).toBe(2);
    const rp = previewAttack(g, r, far.tile);
    expect(rp.mode).toBe("ranged");
    expect(rp.damageToAttacker).toBe(0);
  });

  it("terrain: hills and forest defend; rivers punish attackers; marsh weakens attacks out of it; open ground favors cavalry", () => {
    const g = war();
    const a = army(g, 0, tileAt(g, 10, 10), ["warband"]);
    const dt = nextTo(g, a.tile);
    army(g, 1, dt, ["warband"]);
    const flat = previewAttack(g, a, dt).damageToDefender;
    g.map.tiles[dt].hills = true;
    expect(previewAttack(g, a, dt).damageToDefender).toBeLessThan(flat);
    g.map.tiles[dt].hills = false;
    g.map.tiles[dt].feature = "forest";
    expect(previewAttack(g, a, dt).damageToDefender).toBeLessThan(flat);
    g.map.tiles[dt].feature = null;
    g.map.tiles[dt].river = true;
    expect(previewAttack(g, a, dt).attacker.mods.some((m) => m.label === "Across a river")).toBe(true);
    g.map.tiles[dt].river = false;
    g.map.tiles[a.tile].feature = "marsh";
    expect(previewAttack(g, a, dt).damageToDefender).toBeLessThan(flat);
    g.map.tiles[a.tile].feature = null;
    a.army!.members = ["horse-riders"];
    expect(previewAttack(g, a, dt).attacker.mods.some((m) => m.label === "Cavalry charge")).toBe(true);
  });

  it("flanking: each other army next to the target adds a bonus, more for cavalry; rivers anchor; pikes ignore the cavalry extra", () => {
    const g = war();
    const dt = tileAt(g, 15, 10);
    const d = army(g, 1, dt, ["warband"]);
    const ring = neighbors(g.map, dt);
    const a = army(g, 0, ring[0], ["warband"]);
    const solo = previewAttack(g, a, dt).damageToDefender;
    army(g, 0, ring[3], ["warband"]);
    const pv = previewAttack(g, a, dt);
    expect(pv.flankers).toBe(1);
    expect(pv.damageToDefender).toBeGreaterThan(solo);
    a.army!.members = ["horse-riders"];
    const cav = previewAttack(g, a, dt).attacker.mods.find((m) => m.label.startsWith("Flanking"))!.pct;
    expect(cav).toBeCloseTo(0.2);
    d.army!.promotions = ["pikes"];
    expect(previewAttack(g, a, dt).attacker.mods.find((m) => m.label.startsWith("Flanking"))!.pct).toBeCloseTo(0.1);
    g.map.tiles[ring[3]].river = true;
    expect(previewAttack(g, a, dt).flankers).toBe(0);
  });

  it("encirclement: surrounded on every side, an army loses morale each turn and surrenders at 0", () => {
    const g = war();
    const t = tileAt(g, 15, 10);
    const trapped = army(g, 1, t, ["warband"], 30);
    const ring = neighbors(g.map, t);
    ring.slice(0, 4).forEach((v) => army(g, 0, v, ["warband"]));
    g.map.tiles[ring[4]].mountain = true;
    g.map.tiles[ring[5]].terrain = "ocean";
    processMilitaryTurn(g);
    expect(trapped.army!.encircled).toBe(true);
    expect(trapped.army!.morale).toBe(15);
    processMilitaryTurn(g);
    expect(g.units.includes(trapped)).toBe(false);
    expect(g.players[0].stats.unitsKilled).toBe(1);
  });

  it("an army hit in melee is pinned; entering an enemy's zone of control ends movement", () => {
    const g = war();
    const a = army(g, 0, tileAt(g, 10, 10), ["shield-line"]);
    const d = army(g, 1, nextTo(g, a.tile), ["warband", "warband"]);
    attack(g, a, d.tile);
    expect(applyCommand(g, { type: "moveUnit", player: 1, unit: d.id, to: tileAt(g, 20, 20) }).ok).toBe(false);
    const g2 = war();
    const e = army(g2, 1, tileAt(g2, 14, 10), ["warband"]);
    const m = army(g2, 0, tileAt(g2, 10, 10), ["horse-riders"]);
    m.moves = 4;
    m.target = tileAt(g2, 18, 10);
    advanceUnit(g2, m);
    expect(distance(g2.map, m.tile, e.tile)).toBe(1);
    expect(m.moves).toBe(0);
  });
});

describe("visibility", () => {
  it("forest blocks the view beyond it, unless the viewer stands on hills", () => {
    const g = labGame(2);
    const a = tileAt(g, 10, 10);
    const b = tileAt(g, 12, 10);
    expect(lineOfSight(g, a, b)).toBe(true);
    for (const v of neighbors(g.map, b)) if (distance(g.map, a, v) === 1) g.map.tiles[v].feature = "forest";
    expect(lineOfSight(g, a, b)).toBe(false);
    g.map.tiles[a].hills = true;
    expect(lineOfSight(g, a, b)).toBe(true);
  });

  it("an army in forest is hidden until an enemy is adjacent or a scout spots it; attacking from hiding is an ambush", () => {
    const g = war();
    const hideout = tileAt(g, 12, 10);
    g.map.tiles[hideout].feature = "forest";
    const hidden = army(g, 0, hideout, ["warband"]);
    const watcher = army(g, 1, tileAt(g, 14, 10), ["warband"]);
    expect(unitVisibleTo(g, 1, hidden)).toBe(false);
    updateConcealment(g);
    expect(hidden.army!.hiddenFrom).toContain(1);
    hidden.target = neighbors(g.map, watcher.tile).find((v) => distance(g.map, v, hideout) === 1)!;
    hidden.army!.hiddenFrom = [1];
    const pvTile = watcher.tile;
    hidden.tile = hidden.target;
    const pv = previewAttack(g, hidden, pvTile);
    expect(pv.ambush).toBe(true);
    hidden.tile = hideout;
    const scout = createUnit(g, 1, "scout", tileAt(g, 14, 11));
    expect(unitVisibleTo(g, 1, hidden)).toBe(distance(g.map, scout.tile, hideout) <= 2);
  });
});

describe("war and peace", () => {
  it("declaring war ends trade and closes borders; peace needs a few turns of war", () => {
    const g = labGame(2);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    g.players[0].openBordersTo = [1];
    g.players[1].openBordersTo = [0];
    expect(applyCommand(g, { type: "declareWar", player: 0, target: 1 }).ok).toBe(true);
    expect(g.trade.length).toBe(0);
    expect(g.players[0].openBordersTo).toEqual([]);
    expect(g.players[1].openBordersTo).toEqual([]);
    expect(applyCommand(g, { type: "proposePeace", player: 0, to: 1 }).ok).toBe(false);
    g.turn += 10;
    g.players[1].isHuman = true;
    const c = city(g, 0, 10, 10, 3);
    g.players[1].gold = 0;
    expect(applyCommand(g, { type: "proposePeace", player: 0, to: 1, gold: 50, citiesGiven: [c.id] }).ok).toBe(true);
    g.players[0].gold = 100;
    expect(applyCommand(g, { type: "respondPeace", player: 1, from: 0, accept: true }).ok).toBe(true);
    expect(g.players[0].atWarWith).toEqual([]);
    expect(c.owner).toBe(1);
    expect(g.players[1].gold).toBe(50);
  });

  it("war weariness builds each turn and with losses, falls with victories, and lowers national mood", () => {
    const g = war();
    g.players[0].ideology.posture = 0;
    g.players[1].ideology.posture = 0;
    processMilitaryTurn(g);
    expect(g.players[0].warWeariness).toBe(1);
    const a = army(g, 0, tileAt(g, 10, 10), ["musket-line", "musket-line"]);
    const d = army(g, 1, nextTo(g, a.tile), ["warband"]);
    d.hp = 1;
    attack(g, a, d.tile);
    expect(g.players[1].warWeariness).toBe(4);
    expect(g.players[0].warWeariness).toBe(0);
    g.players[1].warWeariness = 40;
    expect(wearinessMood(g, g.players[1])).toBe(-10);
    expect(nationalMood(g, g.players[1])).toBe(nationalMood(g, g.players[0]) - 10);
    makePeace(g, 0, 1);
    processMilitaryTurn(g);
    expect(g.players[1].warWeariness).toBeLessThan(40);
  });

  it("ideology changes weariness: defensive aggressors tire faster, defensive defenders shrug off losses", () => {
    const g = labGame(2);
    g.players[0].ideology.posture = -1;
    g.players[1].ideology.posture = -1;
    declareWar(g, 0, 1);
    processMilitaryTurn(g);
    expect(g.players[0].warWeariness).toBe(2);
    expect(g.players[1].warWeariness).toBe(1);
  });
});

describe("cities at war", () => {
  it("walls take half damage from non-siege attacks; a city falls to melee only at 0 health with walls down", () => {
    const g = war();
    known(g, 1, ["masonry"]);
    const c = city(g, 1, 15, 10, 4);
    c.buildings.push("walls");
    c.wallHp = 100;
    const ring = neighbors(g.map, c.tile);
    const inf = army(g, 0, ring[0], ["shield-line", "shield-line"]);
    const pv = previewAttack(g, inf, c.tile);
    expect(pv.wallDamage).toBeGreaterThan(0);
    expect(pv.damageToDefender).toBe(0);
    known(g, 0, ["construction"]);
    const siege = army(g, 0, tileAt(g, 17, 10), ["stone-thrower"]);
    const sp = previewAttack(g, siege, c.tile);
    expect(sp.mode).toBe("ranged");
    expect(sp.wallDamage).toBeGreaterThan(pv.wallDamage);
    c.wallHp = 0;
    c.hp = 1;
    const r = attack(g, inf, c.tile);
    expect(r.captured).toBe(true);
    expect(c.owner).toBe(0);
    expect(c.pop).toBeLessThan(4);
    expect(g.players[0].moodEffects.length).toBe(1);
  });

  it("captured cities lose less population when the conqueror is more attractive", () => {
    const g = labGame(2);
    const c = city(g, 1, 15, 10, 10);
    g.players[0].stats.avgAmenityBalance = -5;
    const miserable = conquestPopLoss(g, c, 0);
    g.players[0].stats.avgAmenityBalance = 8;
    g.players[0].stats.goodsAmenityPerCitizen = 1;
    const happy = conquestPopLoss(g, c, 0);
    expect(happy).toBeLessThan(miserable);
  });

  it("can raze a captured city, but never an original capital; losing every city eliminates a civ", () => {
    const g = war();
    const cap = city(g, 1, 15, 10, 3);
    const other = city(g, 1, 25, 10, 3);
    expect(cap.isOriginalCapital).toBe(true);
    other.hp = 0;
    const a = army(g, 0, neighbors(g.map, other.tile)[0], ["warband"]);
    expect(attack(g, a, other.tile, true).razed).toBe(true);
    expect(g.cities.includes(other)).toBe(false);
    cap.hp = 0;
    const b = army(g, 0, neighbors(g.map, cap.tile)[0], ["warband"]);
    const r = attack(g, b, cap.tile, true);
    expect(r.captured).toBe(true);
    expect(r.razed).toBe(false);
    expect(g.players[1].alive).toBe(false);
  });

  it("a walled city strikes an enemy army in range at the end of the turn", () => {
    const g = war();
    const c = city(g, 1, 15, 10, 3);
    c.buildings.push("walls");
    c.wallHp = 100;
    const a = army(g, 0, tileAt(g, 17, 10), ["warband"]);
    stepTurn(g);
    expect(!g.units.includes(a) || a.hp < 100).toBe(true);
  });
});
