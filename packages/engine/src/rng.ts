/**
 * Seeded, serializable RNG (mulberry32). The whole RNG state is one 32-bit
 * integer stored in GameState, so saves and replays reproduce exactly.
 */
export interface RngHolder {
  rng: number;
}

export function nextU32(h: RngHolder): number {
  let t = (h.rng = (h.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Uniform float in [0, 1). */
export function random(h: RngHolder): number {
  return nextU32(h) / 4294967296;
}

/** Integer in [min, max] inclusive. */
export function randInt(h: RngHolder, min: number, max: number): number {
  return min + Math.floor(random(h) * (max - min + 1));
}

export function pick<T>(h: RngHolder, arr: readonly T[]): T {
  return arr[Math.floor(random(h) * arr.length)];
}

export function shuffle<T>(h: RngHolder, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random(h) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Stable 32-bit hash of several integers, for deriving sub-seeds. */
export function hashInts(...xs: number[]): number {
  let h = 0x811c9dc5;
  for (const x of xs) {
    h ^= x | 0;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

export function makeRng(seed: number): RngHolder {
  return { rng: hashInts(seed, 0x9e3779b9) | 0 };
}
