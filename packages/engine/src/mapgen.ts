import type { Balance } from "./balance";
import { RESOURCES, type ResourceDef } from "./content/terrain";
import { distance, neighbors, neighborTable, row, tilesInRadius, type GridDims } from "./hex";
import { hashInts, random, randInt, shuffle, type RngHolder } from "./rng";
import type { GameMap, TerrainId, Tile } from "./types";
import { assignSeaRegions } from "./seas";

/** Deterministic lattice value noise with smooth interpolation, summed over octaves. */
function lattice(seed: number, x: number, y: number): number {
  return hashInts(seed, x, y) / 4294967296;
}
function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
function valueNoise(seed: number, x: number, y: number, periodX: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const wx = (v: number) => (periodX > 0 ? ((v % periodX) + periodX) % periodX : v);
  const a = lattice(seed, wx(x0), y0);
  const b = lattice(seed, wx(x0 + 1), y0);
  const c = lattice(seed, wx(x0), y0 + 1);
  const d = lattice(seed, wx(x0 + 1), y0 + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(seed: number, x: number, y: number, octaves: number, periodX: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(seed + o * 1013, x * f, y * f, periodX > 0 ? periodX * f : 0);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

export interface MapGenResult {
  map: GameMap;
  starts: number[];
}

export function generateMap(b: Balance, mapSize: string, numPlayers: number, rng: RngHolder): MapGenResult {
  const size = (b.map.sizes as Record<string, number[]>)[mapSize] ?? b.map.sizes.small;
  const [width, height] = size;
  const dims: GridDims = { width, height, wrapX: b.map.wrapX };
  const n = width * height;
  const seed = randInt(rng, 1, 2 ** 30);
  const cs = b.map.continentNoiseScale;
  const ds = b.map.detailNoiseScale;
  const periodX = b.map.wrapX ? Math.round(width * cs) : 0;

  const elev = new Float64Array(n);
  const moist = new Float64Array(n);
  const tempNoise = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = i % width;
    const r = Math.floor(i / width);
    const x = c + 0.5 * (r & 1);
    let e = fbm(seed, x * cs, r * cs, 4, periodX) * 0.75 + fbm(seed + 77, x * ds, r * ds, 2, 0) * 0.25;
    // Fall off toward map edges so continents don't touch the poles (and the sides when not wrapping).
    const fy = Math.min(r, height - 1 - r) / (height * b.map.edgeFalloff);
    const fx = b.map.wrapX ? 1 : Math.min(c, width - 1 - c) / (width * b.map.edgeFalloff);
    const f = Math.min(1, fy, fx);
    e = e * (0.35 + 0.65 * f) - (1 - f) * 0.15;
    elev[i] = e;
    moist[i] = fbm(seed + 9001, x * cs * 1.7, r * cs * 1.7, 3, 0);
    tempNoise[i] = fbm(seed + 4242, x * cs * 2, r * cs * 2, 2, 0);
  }

  // Sea level from the land fraction.
  const sorted = Array.from(elev).sort((a, z) => a - z);
  const seaLevel = sorted[Math.floor(n * (1 - b.map.landFraction))];
  const landTiles: number[] = [];
  for (let i = 0; i < n; i++) if (elev[i] >= seaLevel) landTiles.push(i);
  const landSorted = [...landTiles].sort((a, z) => elev[z] - elev[a]);
  const mountainCut = Math.floor(landSorted.length * b.map.mountainPercentOfLand);
  const mountains = new Set(landSorted.slice(0, mountainCut));

  const tiles: Tile[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const land = elev[i] >= seaLevel;
    const r = row(dims, i);
    const lat = Math.abs((r / (height - 1)) * 2 - 1);
    const temp = 1 - lat + (tempNoise[i] - 0.5) * 0.3;
    let terrain: TerrainId = "ocean";
    if (land) {
      const m = moist[i];
      if (temp < 0.13) terrain = "snow";
      else if (temp < 0.3) terrain = "tundra";
      else if (temp > 0.62 && m < 0.42) terrain = "desert";
      else if (m < 0.5) terrain = "plains";
      else terrain = "grassland";
    }
    tiles[i] = {
      terrain,
      hills: false,
      mountain: land && mountains.has(i),
      feature: null,
      river: false,
      riverFlow: -1,
      resource: null,
      improvement: null,
      pillaged: false,
      sea: -1,
      owner: -1,
      cityId: -1,
      district: null,
      area: -1,
    };
    (tiles[i] as Tile & { _temp?: number })._temp = temp;
  }

  // Hills: noisy selection among high land that is not mountain.
  const hillCandidates = landTiles
    .filter((i) => !tiles[i].mountain)
    .map((i) => ({ i, s: elev[i] + random(rng) * 0.12 }))
    .sort((a, z) => z.s - a.s);
  const hillCount = Math.floor(landTiles.length * b.map.hillPercentOfLand);
  for (let k = 0; k < hillCount && k < hillCandidates.length; k++) tiles[hillCandidates[k].i].hills = true;

  // Coast vs ocean.
  const nt = neighborTable(dims);
  for (let i = 0; i < n; i++) {
    if (tiles[i].terrain !== "ocean") continue;
    for (let k = 0; k < 6; k++) {
      const v = nt[i * 6 + k];
      if (v >= 0 && isLand(tiles[v])) {
        tiles[i].terrain = "coast";
        break;
      }
    }
  }

  // Areas (landmasses and water bodies); small water bodies become lakes.
  assignAreas(dims, tiles);
  const waterAreaSizes = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    if (isLand(tiles[i])) continue;
    const a = tiles[i].area;
    if (!waterAreaSizes.has(a)) waterAreaSizes.set(a, []);
    waterAreaSizes.get(a)!.push(i);
  }
  for (const list of waterAreaSizes.values()) {
    if (list.length <= 8) for (const i of list) tiles[i].terrain = "lake";
  }

  // Features.
  for (const i of landTiles) {
    const t = tiles[i];
    if (t.mountain) continue;
    const temp = (t as Tile & { _temp?: number })._temp ?? 0.5;
    const m = moist[i];
    if ((t.terrain === "grassland" || t.terrain === "plains") && temp > 0.72 && m > 0.55 && random(rng) < b.map.jungleChance) t.feature = "jungle";
    else if ((t.terrain === "grassland" || t.terrain === "plains" || t.terrain === "tundra") && m > 0.48 && random(rng) < b.map.forestChance * 1.6) t.feature = "forest";
    else if (t.terrain === "grassland" && !t.hills && random(rng) < b.map.marshChance) t.feature = "marsh";
    else if (t.terrain === "desert" && !t.hills && random(rng) < 0.03) t.feature = "oasis";
  }

  // Rivers: start on high ground, walk downhill to water.
  const riverCount = Math.max(2, Math.floor(landTiles.length / b.map.riversPerLandTiles));
  const sources = shuffle(
    rng,
    landTiles.filter((i) => (tiles[i].hills || neighbors(dims, i).some((v) => tiles[v].mountain)) && !tiles[i].mountain),
  );
  for (let s = 0; s < riverCount && s < sources.length; s++) {
    let cur = sources[s];
    const visited = new Set<number>();
    for (let step = 0; step < b.map.riverMaxLength; step++) {
      visited.add(cur);
      const t = tiles[cur];
      if (!isLand(t) || t.mountain) break;
      const joined = t.river;
      t.river = true;
      if (t.terrain === "desert" && !t.hills && t.feature === null) t.feature = "floodplain";
      if (joined) break; // merged into an existing river
      const mouth = neighbors(dims, cur).find((v) => !isLand(tiles[v]));
      if (mouth !== undefined) {
        t.riverFlow = mouth;
        break;
      }
      let best = -1;
      let bestE = Infinity;
      for (const v of neighbors(dims, cur)) {
        if (visited.has(v) || tiles[v].mountain) continue;
        const e = elev[v] + random(rng) * 0.02;
        if (e < bestE) {
          bestE = e;
          best = v;
        }
      }
      if (best < 0) break;
      t.riverFlow = best;
      cur = best;
    }
  }

  // Reefs.
  for (let i = 0; i < n; i++) if (tiles[i].terrain === "coast" && random(rng) < 0.04) tiles[i].feature = "reef";

  for (const t of tiles) delete (t as Tile & { _temp?: number })._temp;

  const map: GameMap = { width, height, wrapX: b.map.wrapX, tiles, seas: [] };
  assignSeaRegions(map, b.naval.regionTiles);
  const starts = pickStarts(b, map, numPlayers, rng);
  placeResources(b, map, starts, numPlayers, rng);
  return { map, starts };
}

export function isLand(t: Tile): boolean {
  return t.terrain !== "ocean" && t.terrain !== "coast" && t.terrain !== "lake";
}

function assignAreas(dims: GridDims, tiles: Tile[]): void {
  let next = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].area >= 0) continue;
    const land = isLand(tiles[i]);
    const id = next++;
    const stack = [i];
    tiles[i].area = id;
    while (stack.length) {
      const cur = stack.pop()!;
      for (const v of neighbors(dims, cur)) {
        if (tiles[v].area < 0 && isLand(tiles[v]) === land) {
          tiles[v].area = id;
          stack.push(v);
        }
      }
    }
  }
}

function canHold(def: ResourceDef, t: Tile): boolean {
  if (!isLand(t) && !(def.on.terrain ?? []).some((x) => x === t.terrain)) return false;
  if (t.mountain) return false;
  if (def.on.feature && t.feature && def.on.feature.includes(t.feature)) return true;
  if (def.on.hills && t.hills && t.feature === null && (def.on.terrain ?? []).includes(t.terrain)) return true;
  if (!t.hills && (def.on.terrain ?? []).includes(t.terrain) && (t.feature === null || t.feature === "reef")) {
    return !def.on.hills || def.cls === "luxury" || def.id === "sheep";
  }
  return false;
}

function startScore(map: GameMap, dims: GridDims, i: number, radius: number): number {
  const t = map.tiles[i];
  if (!isLand(t) || t.mountain || t.terrain === "snow" || t.terrain === "tundra" || t.terrain === "desert") return -1;
  let s = 0;
  for (const v of tilesInRadius(dims, i, radius)) {
    const u = map.tiles[v];
    if (u.mountain) s += 0.3;
    else if (u.terrain === "grassland") s += 2 + (u.hills ? 1 : 0);
    else if (u.terrain === "plains") s += 2 + (u.hills ? 1 : 0);
    else if (u.terrain === "coast" || u.terrain === "lake") s += 1.3;
    else if (u.terrain === "ocean") s += 0.5;
    else if (u.terrain === "tundra" || u.terrain === "desert") s += 0.5;
    if (u.feature === "forest" || u.feature === "jungle") s += 0.3;
    if (u.river) s += 0.4;
  }
  if (t.river) s += 4;
  if (neighbors(dims, i).some((v) => map.tiles[v].terrain === "coast" || map.tiles[v].terrain === "lake")) s += 2;
  if (t.hills) s += 1.5;
  return s;
}

function pickStarts(b: Balance, map: GameMap, numPlayers: number, rng: RngHolder): number[] {
  const dims: GridDims = map;
  // Area sizes: starts must be on landmasses large enough to expand.
  const areaSize = new Map<number, number>();
  for (const t of map.tiles) if (isLand(t)) areaSize.set(t.area, (areaSize.get(t.area) ?? 0) + 1);
  const scored: { i: number; s: number }[] = [];
  for (let i = 0; i < map.tiles.length; i++) {
    const t = map.tiles[i];
    if (!isLand(t) || (areaSize.get(t.area) ?? 0) < 25) continue;
    const s = startScore(map, dims, i, b.map.startSiteRadius);
    if (s > 0) scored.push({ i, s: s + random(rng) * 3 });
  }
  scored.sort((a, z) => z.s - a.s);
  let minD = b.map.minStartDistance;
  while (minD >= 3) {
    const chosen: number[] = [];
    for (const { i } of scored) {
      if (chosen.every((c) => distance(dims, c, i) >= minD)) chosen.push(i);
      if (chosen.length === numPlayers) return chosen;
    }
    minD--;
  }
  throw new Error("Map too small for player count");
}

function placeResources(b: Balance, map: GameMap, starts: number[], numPlayers: number, rng: RngHolder): void {
  const dims: GridDims = map;
  const all = Object.values(RESOURCES);
  const lux = shuffle(rng, all.filter((r) => r.cls === "luxury"));
  const typeCount = Math.min(lux.length, b.map.luxuryTypesPerPlayer * numPlayers + 2);
  const chosenLux = lux.slice(0, typeCount);
  const startSet = new Set(starts);
  const tileOk = (i: number) => !startSet.has(i) && map.tiles[i].resource === null;

  // Guarantee one luxury near each start (distinct where possible).
  starts.forEach((s, k) => {
    const def = chosenLux[k % chosenLux.length];
    const near = shuffle(rng, tilesInRadius(dims, s, 3).filter((i) => distance(dims, s, i) >= 1 && tileOk(i) && canHold(def, map.tiles[i])));
    if (near.length) map.tiles[near[0]].resource = def.id;
    else {
      // Fall back to any luxury that fits.
      for (const d2 of chosenLux) {
        const c = tilesInRadius(dims, s, 3).filter((i) => distance(dims, s, i) >= 1 && tileOk(i) && canHold(d2, map.tiles[i]));
        if (c.length) {
          map.tiles[c[0]].resource = d2.id;
          break;
        }
      }
    }
  });

  // Scatter remaining copies in small clusters.
  for (const def of chosenLux) {
    const [lo, hi] = b.map.luxuryCopiesPerType;
    const copies = randInt(rng, lo, hi);
    const candidates = shuffle(rng, map.tiles.map((_, i) => i).filter((i) => tileOk(i) && canHold(def, map.tiles[i])));
    let placed = 0;
    for (const c of candidates) {
      if (placed >= copies) break;
      if (!tileOk(c)) continue;
      map.tiles[c].resource = def.id;
      placed++;
      for (const v of neighbors(dims, c)) {
        if (placed < copies && tileOk(v) && canHold(def, map.tiles[v]) && random(rng) < 0.5) {
          map.tiles[v].resource = def.id;
          placed++;
        }
      }
    }
  }

  const bonus = all.filter((r) => r.cls === "bonus");
  const strategic = all.filter((r) => r.cls === "strategic");
  for (let i = 0; i < map.tiles.length; i++) {
    if (!tileOk(i)) continue;
    const t = map.tiles[i];
    const roll = random(rng);
    if (roll < b.map.strategicResourceChance) {
      const fits = strategic.filter((d) => canHold(d, t));
      if (fits.length) t.resource = fits[Math.floor(random(rng) * fits.length)].id;
    } else if (roll < b.map.strategicResourceChance + b.map.bonusResourceChance) {
      const fits = bonus.filter((d) => canHold(d, t));
      if (fits.length) t.resource = fits[Math.floor(random(rng) * fits.length)].id;
    }
  }
}
