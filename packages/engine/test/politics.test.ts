import { describe, expect, it } from "vitest";
import { applyCommand } from "../src/commands";
import { declareWar, fightingMorale } from "../src/combat";
import { slotCounts } from "../src/content/politics";
import { exportPrice, nationalMood, processLoyalty } from "../src/economy";
import { createGame, stepTurn } from "../src/game";
import { neighbors } from "../src/hex";
import {
  computeIdeology,
  grievanceMood,
  influenceResist,
  isAllied,
  messengerRange,
  policiesFit,
  policyLoyalty,
  politicalMorale,
  politicsAmenities,
  previewSpread,
  leaningStrength,
  processLeanings,
  stance,
} from "../src/politics";
import { cannotFoundReligion, founderIncome, majorityReligion, maxReligions, processReligion, religionCityYields } from "../src/religion";
import { governmentBonus, researchCost } from "../src/rules";
import { canEnter, createUnit } from "../src/units";
import { visibleTiles } from "../src/visibility";
import type { City, GameState, Player } from "../src/types";
import { city, labGame, tileAt } from "./helpers";

function civics(p: Player, ids: string[]): void {
  for (const id of ids) p.civics.known[id] = true;
}

/** Give p a founded religion in city c (bypasses the faith cost). */
function religion(g: GameState, p: Player, c: City, id = "way-of-light", follower = "devotion", founder = "tithes"): void {
  civics(p, ["rites"]);
  p.faith = 1000;
  expect(applyCommand(g, { type: "foundReligion", player: p.id, religion: id, follower, founder }).ok).toBe(true);
  void c;
}

function setGov(p: Player, id: string): void {
  p.government = id;
}

describe("ideology", () => {
  it("outlook × posture gives the four stances", () => {
    expect(stance({ outlook: -0.5, posture: 0.5 })).toBe("Conqueror");
    expect(stance({ outlook: 0.5, posture: 0.5 })).toBe("Crusader");
    expect(stance({ outlook: -0.5, posture: -0.5 })).toBe("Hermit");
    expect(stance({ outlook: 0.5, posture: -0.5 })).toBe("Missionary");
  });

  it("a civ's ideology is its fixed temperament", () => {
    const g = labGame(2);
    const p = g.players[0];
    expect(computeIdeology(g, p)).toEqual({ outlook: p.lean.outlook, posture: p.lean.posture });
  });
});

describe("religion", () => {
  it("is founded with faith after the Rites civic, in limited numbers", () => {
    const g = labGame(2);
    const p = g.players[0];
    const c = city(g, 0, 10, 10, 3);
    expect(cannotFoundReligion(g, p)).toMatch(/Rites/);
    civics(p, ["rites"]);
    expect(cannotFoundReligion(g, p)).toMatch(/faith/);
    p.faith = g.balance.religion.foundFaith;
    expect(applyCommand(g, { type: "foundReligion", player: 0, religion: "way-of-light", follower: "devotion", founder: "tithes" }).ok).toBe(true);
    expect(p.faith).toBe(0);
    expect(majorityReligion(g, c)).toBe("way-of-light");
    expect(maxReligions(g)).toBe(2);
  });

  it("spreads by pressure to nearby cities; insular owners convert more slowly", () => {
    const g = labGame(3);
    const holy = city(g, 0, 10, 10, 8);
    const near1 = city(g, 1, 14, 10, 3);
    const near2 = city(g, 2, 10, 14, 3);
    religion(g, g.players[0], holy);
    g.players[1].ideology.outlook = 0.8;
    g.players[2].ideology.outlook = -0.8;
    for (let k = 0; k < 10; k++) processReligion(g, () => 1);
    expect(near1.faiths["way-of-light"]).toBeGreaterThan(near2.faiths["way-of-light"]);
    for (let k = 0; k < 60; k++) processReligion(g, () => 1);
    expect(majorityReligion(g, near1)).toBe("way-of-light");
  });

  it("follower beliefs give yields in following cities; founder beliefs pay per follower city", () => {
    const g = labGame(2);
    const c = city(g, 0, 10, 10, 3);
    const other = city(g, 1, 20, 10, 3);
    religion(g, g.players[0], c, "way-of-light", "devotion", "tithes");
    other.faiths = { "way-of-light": 1 };
    expect(religionCityYields(g, other).faith).toBe(3);
    expect(founderIncome(g, 0).gold).toBe(4);
  });

  it("preachers are bought with faith, convert once per turn, go anywhere, and anger the owner", () => {
    const g = labGame(2);
    const c = city(g, 0, 10, 10, 3);
    const target = city(g, 1, 16, 10, 3);
    religion(g, g.players[0], c);
    g.players[0].faith = 500;
    expect(applyCommand(g, { type: "buyInfluenceUnit", player: 0, city: c.id, unit: "preacher" }).ok).toBe(true);
    const u = g.units.find((x) => x.type === "preacher")!;
    expect(u.religion).toBe("way-of-light");
    expect(canEnter(g, 0, target.tile, "preacher")).toBe(true);
    expect(canEnter(g, 0, target.tile, "messenger")).toBe(false);
    u.tile = neighbors(g.map, target.tile)[0];
    u.moves = 3;
    const pv = previewSpread(g, u, target);
    expect(pv.ok).toBe(true);
    expect(applyCommand(g, { type: "spread", player: 0, unit: u.id, city: target.id }).ok).toBe(true);
    expect(target.faiths["way-of-light"]).toBeGreaterThan(0.2);
    expect(applyCommand(g, { type: "spread", player: 0, unit: u.id, city: target.id }).ok).toBe(false);
    expect(g.players[1].grievances[0]).toBeGreaterThan(0);
    expect(u.charges).toBe(g.balance.politics.preacherCharges - 1);
  });
});

describe("government preference and messengers", () => {
  function setup() {
    const g = labGame(2);
    const [a, b] = g.players;
    setGov(a, "classical-republic");
    setGov(b, "despotism");
    const home = city(g, 0, 10, 10, 4);
    const target = city(g, 1, 16, 10, 4);
    b.openBordersTo.push(0);
    return { g, a, b, home, target };
  }

  it("every city spreads its owner's government to itself and its neighbors, like religious pressure", () => {
    const { g, home, target } = setup();
    for (let k = 0; k < 40; k++) processLeanings(g);
    expect(target.preferred).toBe("autocratic");
    expect(home.preferred).toBe("republican");
    // The neighbor 6 tiles away picks up some of the other civ's government.
    expect(target.leanings["republican"] ?? 0).toBeGreaterThan(0.05);
    const shares = Object.values(target.leanings).reduce((s, v) => s + v, 0);
    expect(shares).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("happy cities and the capital spread their government harder", () => {
    const { g, home } = setup();
    const base = leaningStrength(g, home);
    home.last.amenityBalance = 3;
    expect(leaningStrength(g, home)).toBeGreaterThan(base);
    g.players[0].capitalCityId = -1;
    const notCapital = leaningStrength(g, home);
    g.players[0].capitalCityId = home.id;
    expect(leaningStrength(g, home)).toBeCloseTo(notCapital * g.balance.politics.capitalLeaning);
  });

  it("a Chiefdom spreads no government", () => {
    const { g, a, home } = setup();
    setGov(a, "chiefdom");
    for (let k = 0; k < 10; k++) processLeanings(g);
    expect(home.leanings["none"] ?? 0).toBe(0);
  });

  it("messengers are bought with influence and shift citizens toward the sender's family", () => {
    const { g, a, home, target } = setup();
    for (let k = 0; k < 20; k++) processLeanings(g);
    a.influence = 500;
    expect(applyCommand(g, { type: "buyInfluenceUnit", player: 0, city: home.id, unit: "messenger" }).ok).toBe(true);
    const u = g.units.find((x) => x.type === "messenger")!;
    u.tile = neighbors(g.map, target.tile)[0];
    const before = target.leanings["republican"] ?? 0;
    expect(applyCommand(g, { type: "spread", player: 0, unit: u.id, city: target.id }).ok).toBe(true);
    expect(target.leanings["republican"]).toBeGreaterThan(before + 0.1);
    expect(g.players[1].grievances[0]).toBe(g.balance.politics.grievance.messenger);
  });

  it("messengers need open borders, and extroverted civs' messengers reach further", () => {
    const { g, a, b, home, target } = setup();
    a.influence = 500;
    applyCommand(g, { type: "buyInfluenceUnit", player: 0, city: home.id, unit: "messenger" });
    const u = g.units.find((x) => x.type === "messenger")!;
    b.openBordersTo = [];
    expect(applyCommand(g, { type: "sendInfluence", player: 0, unit: u.id, city: target.id }).ok).toBe(false);
    a.ideology.outlook = -0.5;
    const short = messengerRange(g, a);
    a.ideology.outlook = 0.9;
    expect(messengerRange(g, a)).toBeGreaterThan(short);
  });

  it("insular civs' cities resist messengers", () => {
    const { g, b, target } = setup();
    b.ideology.outlook = 0;
    const open = influenceResist(g, target);
    b.ideology.outlook = -1;
    expect(influenceResist(g, target)).toBeLessThan(open);
  });

  it("a city that prefers a foreign government loses loyalty and an amenity, but only flips at population 1", () => {
    const { g, target } = setup();
    target.leanings = { republican: 0.8, autocratic: 0.2 };
    target.preferred = "republican";
    expect(politicsAmenities(g, target)).toBe(g.balance.politics.mismatchAmenity);
    target.loyalty = 60;
    processLoyalty(g);
    expect(target.loyalty).toBeLessThan(60);
    for (let k = 0; k < 50; k++) processLoyalty(g);
    expect(target.loyalty).toBe(g.balance.politics.loyaltyFloorAbovePop1);
    target.pop = 1;
    target.loyalty = 5;
    const flips = processLoyalty(g);
    expect(flips.some(([id, to]) => id === target.id && to === 0)).toBe(true);
  });

  it("King of Kings: foreign governments and religions cause no unrest", () => {
    const { g, b, target } = setup();
    b.civId = "persia";
    target.preferred = "republican";
    expect(politicsAmenities(g, target)).toBe(0);
  });

  it("messengers from a higher-tier civ make that tier's civic cheaper", () => {
    const { g, b } = setup();
    const before = researchCost(g, 1, "merchant-charters", "civic");
    b.tierSeen["republican"] = 2;
    expect(researchCost(g, 1, "merchant-charters", "civic")).toBeLessThan(before);
  });

  it("foreign messengers can be expelled inside your borders", () => {
    const { g, a, home, target } = setup();
    a.influence = 500;
    applyCommand(g, { type: "buyInfluenceUnit", player: 0, city: home.id, unit: "messenger" });
    const u = g.units.find((x) => x.type === "messenger")!;
    u.tile = target.tile;
    expect(applyCommand(g, { type: "expel", player: 1, unit: u.id }).ok).toBe(true);
    expect(g.units.includes(u)).toBe(false);
  });
});

describe("grievances", () => {
  it("cancelling trade is an embargo: outrage lowers mood until war turns it into morale", () => {
    const g = labGame(2);
    city(g, 0, 10, 10, 3);
    city(g, 1, 20, 10, 3);
    g.trade.push({ a: 0, b: 1, sinceTurn: 1 });
    applyCommand(g, { type: "cancelTrade", player: 1, partner: 0 });
    const p = g.players[0];
    expect(p.grievances[1]).toBe(g.balance.politics.grievance.embargo);
    expect(grievanceMood(g, p)).toBeLessThan(0);
    declareWar(g, 0, 1);
    expect(grievanceMood(g, p)).toBe(0);
    expect(politicalMorale(g, 0, 1).some((x) => x.label === "Grievances" && x.amount > 0)).toBe(true);
  });

  it("outrage fades over time while the rival stops", () => {
    const g = labGame(2);
    city(g, 0, 10, 10, 3);
    city(g, 1, 20, 10, 3);
    g.players[0].grievances[1] = 10;
    for (let k = 0; k < 30; k++) stepTurn(g);
    expect(g.players[0].grievances[1] ?? 0).toBeLessThan(10);
  });

  it("political mood is part of national mood", () => {
    const g = labGame(2);
    const p = g.players[0];
    const before = nationalMood(g, p);
    p.grievances[1] = 40;
    expect(nationalMood(g, p)).toBeLessThan(before);
  });
});

describe("alliances", () => {
  it("allies get open borders, shared vision, better goods prices and morale against a shared enemy", () => {
    const g = labGame(3);
    const c1 = city(g, 1, 20, 10, 3);
    city(g, 0, 10, 10, 3);
    g.players[1].isHuman = true; // respond manually
    expect(applyCommand(g, { type: "proposeAlliance", player: 0, to: 1 }).ok).toBe(true);
    expect(applyCommand(g, { type: "respondAlliance", player: 1, from: 0, accept: true }).ok).toBe(true);
    expect(isAllied(g, 0, 1)).toBe(true);
    expect(canEnter(g, 0, c1.tile)).toBe(true);
    expect(visibleTiles(g, 0).has(c1.tile)).toBe(true);
    const s = g.players[0];
    expect(exportPrice(g, s, 2, 1, true)).toBeGreaterThan(exportPrice(g, s, 2, 1, false));
    declareWar(g, 2, 0);
    declareWar(g, 1, 2);
    expect(politicalMorale(g, 0, 2).some((x) => x.label === "Fighting beside an ally")).toBe(true);
  });

  it("declaring war on an ally ends the alliance and costs the betrayer morale against it", () => {
    const g = labGame(2);
    city(g, 0, 10, 10, 3);
    city(g, 1, 20, 10, 3);
    g.alliances.push({ a: 0, b: 1, since: 1 });
    const u = createUnit(g, 0, "warband", tileAt(g, 12, 10));
    u.army!.morale = 80;
    declareWar(g, 0, 1);
    expect(isAllied(g, 0, 1)).toBe(false);
    const pen = politicalMorale(g, 0, 1).find((x) => x.label === "Turned on an ally")!;
    expect(pen.amount).toBeLessThan(0);
    expect(fightingMorale(g, u, 1)).toBeLessThan(80);
  });
});

describe("policy cards", () => {
  it("slots grow with tier; each family adds its own extra slot", () => {
    const t1 = slotCounts(1, "republican");
    const t3 = slotCounts(3, "republican");
    expect(t3.military + t3.economic + t3.diplomatic + t3.wildcard).toBeGreaterThan(t1.military + t1.economic + t1.diplomatic + t1.wildcard);
    expect(slotCounts(1, "autocratic").military).toBe(slotCounts(1, "republican").military + 1);
  });

  it("cards must fit the slots; changing them costs gold unless a new civic or government made it free", () => {
    const g = labGame(2);
    const p = g.players[0];
    civics(p, ["foreign-exchange", "civil-registry"]);
    expect(policiesFit(p, ["land-surveys", "market-days"])).toBe(false); // chiefdom has one economic slot
    expect(policiesFit(p, ["land-surveys", "drill-grounds"])).toBe(true);
    p.gold = 0;
    expect(applyCommand(g, { type: "setPolicies", player: 0, policies: ["land-surveys"] }).ok).toBe(true);
    expect(p.policyFree).toBe(false);
    expect(applyCommand(g, { type: "setPolicies", player: 0, policies: ["market-days"] }).ok).toBe(false);
    p.gold = 1000;
    expect(applyCommand(g, { type: "setPolicies", player: 0, policies: ["market-days"] }).ok).toBe(true);
    expect(p.gold).toBeLessThan(1000);
    expect(governmentBonus(p, "gold")).toBeCloseTo(0.12);
  });

  it("censorship raises loyalty in insular civs and lowers it in extroverted ones", () => {
    const g = labGame(2);
    const p = g.players[0];
    p.policies = ["censorship"];
    p.ideology.outlook = -0.8;
    expect(policyLoyalty(p)).toBeGreaterThan(0);
    p.ideology.outlook = 0.8;
    expect(policyLoyalty(p)).toBeLessThan(0);
  });

  it("switching government drops cards that no longer fit and makes the next change free", () => {
    const g = labGame(2);
    const p = g.players[0];
    civics(p, ["statecraft", "early-empire"]);
    setGov(p, "despotism");
    p.policies = ["drill-grounds", "levy-rolls"];
    p.policyFree = false;
    expect(applyCommand(g, { type: "setGovernment", player: 0, government: "classical-republic" }).ok).toBe(true);
    expect(p.policies.length).toBe(1);
    expect(p.policyFree).toBe(true);
  });
});

describe("politics in a full game", () => {
  it("AI civs adopt governments whose ideas spread into their cities over a long game", () => {
    const full = createGame({ seed: 5, numPlayers: 4, mapSize: "small" });
    for (let t = 0; t < 160; t++) stepTurn(full);
    const alive = full.players.filter((p) => p.alive);
    expect(alive.some((p) => p.policies.length > 0)).toBe(true);
    expect(full.cities.filter((c) => c.preferred !== "").length).toBeGreaterThan(full.cities.length / 2);
  });
});

describe("government change and citizens' support", () => {
  it("a family switch moves half of the citizens leaning to the old family over to the new one", () => {
    const g = labGame(2);
    const p = g.players[0];
    const c = city(g, 0, 10, 10, 4);
    p.civics.known["statecraft"] = true;
    applyCommand(g, { type: "setGovernment", player: 0, government: "despotism" });
    for (let k = 0; k < 40; k++) processLeanings(g);
    expect(c.preferred).toBe("autocratic");
    const before = c.leanings["autocratic"];
    applyCommand(g, { type: "setGovernment", player: 0, government: "classical-republic" });
    expect(c.leanings["autocratic"]).toBeCloseTo(before / 2);
    expect(c.leanings["republican"]).toBeCloseTo(before / 2);
  });
});
