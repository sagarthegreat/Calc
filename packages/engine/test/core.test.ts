import { describe, expect, it } from "vitest";
import { createGame, loadGame, saveGame, stepTurn, submit } from "../src/game";
import { distance, neighbors, tilesInRadius } from "../src/hex";
import { isLand } from "../src/mapgen";
import { visibleTiles } from "../src/visibility";
import { makeRng, random } from "../src/rng";
import { RESOURCES } from "../src/content/terrain";
import { TECHS, CIVICS } from "../src/content/research";

describe("hex grid", () => {
  const d = { width: 20, height: 12, wrapX: false };
  it("has 6 neighbors in the interior, each at distance 1", () => {
    const i = 5 * 20 + 7;
    const ns = neighbors(d, i);
    expect(ns).toHaveLength(6);
    for (const n of ns) expect(distance(d, i, n)).toBe(1);
  });
  it("radius r holds 1 + 3r(r+1) tiles away from edges", () => {
    expect(tilesInRadius(d, 6 * 20 + 10, 2)).toHaveLength(19);
    expect(tilesInRadius(d, 6 * 20 + 10, 3)).toHaveLength(37);
  });
  it("distance is symmetric", () => {
    for (let k = 0; k < 50; k++) {
      const a = (k * 37) % 240;
      const b = (k * 91 + 13) % 240;
      expect(distance(d, a, b)).toBe(distance(d, b, a));
    }
  });
  it("wraps horizontally when enabled", () => {
    const w = { ...d, wrapX: true };
    expect(distance(w, 2 * 20 + 0, 2 * 20 + 19)).toBe(1);
    expect(distance(d, 2 * 20 + 0, 2 * 20 + 19)).toBe(19);
  });
});

describe("seeded RNG", () => {
  it("is deterministic per seed", () => {
    const a = makeRng(7);
    const b = makeRng(7);
    for (let i = 0; i < 100; i++) expect(random(a)).toBe(random(b));
    expect(random(makeRng(8))).not.toBe(random(makeRng(7)));
  });
});

describe("map generation", () => {
  it("is deterministic and places spaced starts with a nearby luxury", () => {
    const a = createGame({ seed: 123, numPlayers: 4 });
    const b = createGame({ seed: 123, numPlayers: 4 });
    expect(saveGame(a)).toBe(saveGame(b));
    const land = a.map.tiles.filter(isLand).length / a.map.tiles.length;
    expect(land).toBeGreaterThan(0.3);
    expect(land).toBeLessThan(0.5);
    const starts = a.players.map((p) => p.originalCapitalTile);
    for (const s of starts) {
      expect(isLand(a.map.tiles[s])).toBe(true);
      const lux = tilesInRadius(a.map, s, 3).some((i) => a.map.tiles[i].resource && RESOURCES[a.map.tiles[i].resource!].cls === "luxury");
      expect(lux).toBe(true);
    }
    for (let i = 0; i < starts.length; i++) for (let j = i + 1; j < starts.length; j++) expect(distance(a.map, starts[i], starts[j])).toBeGreaterThanOrEqual(5);
  });
  it("rivers flow to a neighbor or into water, never in a loop", () => {
    const g = createGame({ seed: 77, numPlayers: 4 });
    const tiles = g.map.tiles;
    const rivers = tiles.map((t, i) => i).filter((i) => tiles[i].riverFlow >= 0);
    expect(rivers.length).toBeGreaterThan(0);
    for (const i of rivers) {
      expect(neighbors(g.map, i)).toContain(tiles[i].riverFlow);
      let cur = i;
      for (let steps = 0; steps <= tiles.length && tiles[cur].riverFlow >= 0 && isLand(tiles[cur]); steps++) {
        cur = tiles[cur].riverFlow;
        expect(steps).toBeLessThan(tiles.length);
      }
    }
  });
  it("varies with the seed", () => {
    expect(saveGame(createGame({ seed: 1 }))).not.toBe(saveGame(createGame({ seed: 2 })));
  });
});

describe("tech and civic trees", () => {
  it("only reference existing prerequisites from earlier columns", () => {
    for (const list of [TECHS, CIVICS]) {
      const ids = new Map(list.map((t) => [t.id, t]));
      for (const t of list) for (const p of t.prereqs) {
        expect(ids.has(p)).toBe(true);
        expect(ids.get(p)!.column).toBeLessThan(t.column);
      }
    }
  });
});

describe("turn loop, save and load", () => {
  it("runs deterministically: same seed gives the same game", () => {
    const a = createGame({ seed: 9, numPlayers: 3 });
    const b = createGame({ seed: 9, numPlayers: 3 });
    for (let t = 0; t < 40; t++) {
      stepTurn(a);
      stepTurn(b);
    }
    expect(a.turn).toBe(41);
    expect(saveGame(a)).toBe(saveGame(b));
    expect(a.cities.length).toBeGreaterThanOrEqual(3);
  });
  it("save/load round-trips and play continues identically", () => {
    const a = createGame({ seed: 11, numPlayers: 3 });
    for (let t = 0; t < 20; t++) stepTurn(a);
    const b = loadGame(saveGame(a));
    for (let t = 0; t < 20; t++) {
      stepTurn(a);
      stepTurn(b);
    }
    expect(saveGame(b)).toBe(saveGame(a));
  });
  it("rejects saves from another version", () => {
    const s = JSON.parse(saveGame(createGame({ seed: 1 })));
    s.version = 999;
    expect(() => loadGame(JSON.stringify(s))).toThrow();
  });
  it("fog of war: players start knowing only the land around their units", () => {
    const g = createGame({ seed: 9, numPlayers: 4 });
    const p = g.players[0];
    const known = p.explored.filter(Boolean).length;
    expect(known).toBeGreaterThan(0);
    expect(known).toBeLessThan(g.map.tiles.length / 4);
    expect(p.explored[p.originalCapitalTile]).toBe(1);
    const visible = visibleTiles(g, 0);
    for (const i of visible) expect(p.explored[i]).toBe(1);
  });
  it("waits for every human before processing the world turn (hotseat)", () => {
    const g = createGame({ seed: 5, numPlayers: 3, humans: [0, 1] });
    submit(g, { type: "endTurn", player: 0 });
    expect(g.turn).toBe(1);
    submit(g, { type: "endTurn", player: 1 });
    expect(g.turn).toBe(2);
  });
});

describe("old saves", () => {
  it("a version 5 save loads: influence counters become citizens' leanings and idle cities get the goods project", () => {
    const g = createGame({ seed: 3, numPlayers: 2, mapSize: "duel" });
    for (let t = 0; t < 3; t++) stepTurn(g);
    const old = JSON.parse(saveGame(g));
    old.version = 5;
    for (const c of old.cities) {
      delete c.leanings;
      c.influence = { republican: 30, autocratic: 10 };
      c.queue = [];
    }
    for (const p of old.players) {
      p.philosophy = null;
      p.tenets = [];
      p.peaceTurns = 4;
    }
    const s = loadGame(JSON.stringify(old));
    expect(s.version).toBe(6);
    const c = s.cities[0];
    expect(c.leanings.republican).toBeCloseTo(0.75);
    expect(c.preferred).toBe("republican");
    expect(c.queue.map((q) => q.id)).toEqual(["civilian-goods"]);
    expect("philosophy" in s.players[0]).toBe(false);
    stepTurn(s);
  });
});
