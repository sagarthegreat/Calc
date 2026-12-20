import balanceJson from "../../../data/balance.json";

/** The full balance table. Its shape is defined by data/balance.json. */
export type Balance = typeof balanceJson;

export const DEFAULT_BALANCE: Balance = balanceJson;

/** Deep clone of the default balance with overrides merged in (objects merge, everything else replaces). */
export function makeBalance(overrides?: DeepPartial<Balance>): Balance {
  const base = JSON.parse(JSON.stringify(balanceJson)) as Balance;
  if (overrides) deepMerge(base as unknown as Record<string, unknown>, overrides as Record<string, unknown>);
  return base;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K] };

function deepMerge(target: Record<string, unknown>, src: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(src)) {
    const t = target[k];
    if (v && typeof v === "object" && !Array.isArray(v) && t && typeof t === "object" && !Array.isArray(t)) {
      deepMerge(t as Record<string, unknown>, v as Record<string, unknown>);
    } else {
      target[k] = v;
    }
  }
}
