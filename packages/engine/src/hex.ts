/**
 * Pointy-top hex grid stored in "odd-r" offset layout: odd rows are shifted
 * half a hex to the right. A tile is addressed by its index r * width + c.
 * Optional horizontal wrap (as on a cylinder world).
 */
export interface GridDims {
  width: number;
  height: number;
  wrapX: boolean;
}

export interface Cube {
  x: number;
  y: number;
  z: number;
}

const EVEN_ROW: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1],
];
const ODD_ROW: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1],
];

export function idx(d: GridDims, c: number, r: number): number {
  return r * d.width + c;
}
export function col(d: GridDims, i: number): number {
  return i % d.width;
}
export function row(d: GridDims, i: number): number {
  return Math.floor(i / d.width);
}

export function toCube(c: number, r: number): Cube {
  const x = c - (r - (r & 1)) / 2;
  const z = r;
  return { x, y: -x - z, z };
}

function cubeDist(a: Cube, b: Cube): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

const neighborCache = new Map<string, Int32Array>();

/** Precomputed neighbor table: 6 entries per tile, -1 where off-map. */
export function neighborTable(d: GridDims): Int32Array {
  const key = `${d.width},${d.height},${d.wrapX}`;
  let t = neighborCache.get(key);
  if (t) return t;
  t = new Int32Array(d.width * d.height * 6);
  for (let r = 0; r < d.height; r++) {
    for (let c = 0; c < d.width; c++) {
      const offs = r & 1 ? ODD_ROW : EVEN_ROW;
      for (let k = 0; k < 6; k++) {
        let nc = c + offs[k][0];
        const nr = r + offs[k][1];
        let v = -1;
        if (nr >= 0 && nr < d.height) {
          if (d.wrapX) nc = (nc + d.width) % d.width;
          if (nc >= 0 && nc < d.width) v = nr * d.width + nc;
        }
        t[(r * d.width + c) * 6 + k] = v;
      }
    }
  }
  neighborCache.set(key, t);
  return t;
}

export function neighbors(d: GridDims, i: number): number[] {
  const t = neighborTable(d);
  const out: number[] = [];
  for (let k = 0; k < 6; k++) {
    const v = t[i * 6 + k];
    if (v >= 0) out.push(v);
  }
  return out;
}

/** Neighbor in direction k (0..5, starting east, counter-clockwise), or -1. */
export function neighborDir(d: GridDims, i: number, k: number): number {
  return neighborTable(d)[i * 6 + k];
}

export function distance(d: GridDims, a: number, b: number): number {
  const ca = toCube(col(d, a), row(d, a));
  const rb = row(d, b);
  const cb = col(d, b);
  let best = cubeDist(ca, toCube(cb, rb));
  if (d.wrapX) {
    best = Math.min(best, cubeDist(ca, toCube(cb + d.width, rb)), cubeDist(ca, toCube(cb - d.width, rb)));
  }
  return best;
}

/** All tile indices within `radius` of center (including center), via BFS on the neighbor table. */
export function tilesInRadius(d: GridDims, center: number, radius: number): number[] {
  const out = [center];
  if (radius <= 0) return out;
  const seen = new Set<number>([center]);
  let frontier = [center];
  const t = neighborTable(d);
  for (let step = 0; step < radius; step++) {
    const next: number[] = [];
    for (const f of frontier) {
      for (let k = 0; k < 6; k++) {
        const v = t[f * 6 + k];
        if (v >= 0 && !seen.has(v)) {
          seen.add(v);
          next.push(v);
          out.push(v);
        }
      }
    }
    frontier = next;
  }
  return out;
}

/** Pixel center of a tile for a pointy-top hex of the given size (circumradius). */
export function tileToPixel(d: GridDims, i: number, size: number): { x: number; y: number } {
  const c = col(d, i);
  const r = row(d, i);
  const w = Math.sqrt(3) * size;
  return { x: w * (c + 0.5 * (r & 1)) + w / 2, y: size * 1.5 * r + size };
}

/** Tiles on the straight line from a to b, both included (cube interpolation, the short way round on a wrapped map). */
export function lineTiles(d: GridDims, a: number, b: number): number[] {
  const ca = toCube(col(d, a), row(d, a));
  const rb = row(d, b);
  let cb = toCube(col(d, b), rb);
  if (d.wrapX) {
    for (const shift of [d.width, -d.width]) {
      const alt = toCube(col(d, b) + shift, rb);
      if (cubeDist(ca, alt) < cubeDist(ca, cb)) cb = alt;
    }
  }
  const n = cubeDist(ca, cb);
  const out: number[] = [];
  for (let k = 0; k <= n; k++) {
    const t = n === 0 ? 0 : k / n;
    // Nudge off exact edges so ties round consistently.
    let x = ca.x + (cb.x - ca.x) * t + 1e-6;
    let y = ca.y + (cb.y - ca.y) * t + 1e-6;
    let z = ca.z + (cb.z - ca.z) * t - 2e-6;
    let rx = Math.round(x);
    let ry = Math.round(y);
    let rz = Math.round(z);
    const dx = Math.abs(rx - x);
    const dy = Math.abs(ry - y);
    const dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    void ry;
    const r = rz;
    let c = rx + (r - (r & 1)) / 2;
    if (d.wrapX) c = ((c % d.width) + d.width) % d.width;
    if (r < 0 || r >= d.height || c < 0 || c >= d.width) continue;
    const i = idx(d, c, r);
    if (out[out.length - 1] !== i) out.push(i);
  }
  return out;
}
