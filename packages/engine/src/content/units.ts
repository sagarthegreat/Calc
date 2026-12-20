export type UnitRole = "settler" | "builder" | "scout" | "military" | "messenger" | "religious";

export interface UnitDef {
  id: string;
  name: string;
  role: UnitRole;
  cost: number;
  moves: number;
  strength?: number;
  tech?: string;
  civic?: string;
  /** Upgrades into this unit when its tech is known. */
  upgradesTo?: string;
  tooltip: string;
}

export const UNITS: Record<string, UnitDef> = Object.fromEntries(
  (
    [
      { id: "settler", name: "Settler", role: "settler", cost: 80, moves: 2, tooltip: "Founds a new city. Costs 1 population." },
      { id: "builder", name: "Builder", role: "builder", cost: 50, moves: 2, tooltip: "Improves tiles (3 charges). Can be automated." },
      { id: "scout", name: "Scout", role: "scout", cost: 30, moves: 3, strength: 10, tooltip: "Fast explorer." },
      { id: "warband", name: "Warband", role: "military", cost: 40, moves: 2, strength: 20, upgradesTo: "spearmen", tooltip: "Early infantry." },
      { id: "spearmen", name: "Spear Company", role: "military", cost: 65, moves: 2, strength: 30, tech: "bronze-casting", tooltip: "Classical infantry." },
    ] as UnitDef[]
  ).map((u) => [u.id, u]),
);
