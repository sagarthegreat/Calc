import { foundCity } from "../src/cityops";
import { createGame } from "../src/game";
import { idx } from "../src/hex";
import type { City, GameState } from "../src/types";
import type { DeepPartial, Balance } from "../src/balance";

/** A 2+ player game on a flat, featureless grassland map with no units: a clean lab for rule tests. */
export function labGame(players = 2, balance?: DeepPartial<Balance>): GameState {
  const g = createGame({ seed: 42, numPlayers: players, mapSize: "duel", balance });
  for (const t of g.map.tiles) {
    t.terrain = "grassland";
    t.hills = false;
    t.mountain = false;
    t.feature = null;
    t.river = false;
    t.riverFlow = -1;
    t.resource = null;
    t.improvement = null;
    t.owner = -1;
    t.cityId = -1;
    t.district = null;
    t.area = 0;
  }
  g.units = [];
  for (const p of g.players) p.met = g.players.filter((q) => q.id !== p.id).map((q) => q.id);
  return g;
}

export function tileAt(g: GameState, c: number, r: number): number {
  return idx(g.map, c, r);
}

export function city(g: GameState, owner: number, c: number, r: number, pop = 1): City {
  const city = foundCity(g, owner, tileAt(g, c, r));
  city.pop = pop;
  return city;
}

export function known(g: GameState, pid: number, techs: string[]): void {
  for (const t of techs) g.players[pid].tech.known[t] = true;
}
