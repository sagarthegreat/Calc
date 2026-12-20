export type UnitRole = "settler" | "builder" | "scout" | "military" | "general" | "messenger" | "religious";

/** Combat class of a military unit. Classes decide how an army attacks and which bonuses apply. */
export type UnitClass = "infantry" | "ranged" | "cavalry" | "siege";

export interface UnitDef {
  id: string;
  name: string;
  role: UnitRole;
  cost: number;
  moves: number;
  cls?: UnitClass;
  /** Melee strength (also used to defend). */
  strength?: number;
  /** Ranged strength for ranged and siege units (range 2). */
  ranged?: number;
  tech?: string;
  civic?: string;
  /** Upgrades into this unit when its tech is known. */
  upgradesTo?: string;
  tooltip: string;
}

const U = (u: UnitDef) => u;

export const UNITS: Record<string, UnitDef> = Object.fromEntries(
  [
    U({ id: "settler", name: "Settler", role: "settler", cost: 80, moves: 2, tooltip: "Founds a new city. Costs 1 population." }),
    U({ id: "builder", name: "Builder", role: "builder", cost: 50, moves: 2, tooltip: "Improves tiles (3 charges). Can be automated." }),
    U({ id: "scout", name: "Scout", role: "scout", cost: 30, moves: 3, tooltip: "Fast explorer. Spots armies hidden in forest and jungle." }),
    U({ id: "messenger", name: "Messenger", role: "messenger", cost: 0, moves: 3, tooltip: "Bought with influence (from culture). Travels to a foreign city and shifts its citizens toward your government family, once per turn (3 times). Needs open borders." }),
    U({ id: "preacher", name: "Preacher", role: "religious", cost: 0, moves: 3, tooltip: "Bought with faith. Travels to any city and converts citizens to your religion, once per turn (3 times)." }),
    U({ id: "general", name: "General", role: "general", cost: 70, moves: 3, tooltip: "Leads one army: more units per army, +10 morale, morale losses cut by 40%." }),
    // Infantry: holds ground and captures cities.
    U({ id: "warband", name: "Warband", role: "military", cls: "infantry", cost: 40, moves: 2, strength: 20, upgradesTo: "spearmen", tooltip: "Early infantry." }),
    U({ id: "spearmen", name: "Spear Company", role: "military", cls: "infantry", cost: 65, moves: 2, strength: 28, tech: "bronze-casting", upgradesTo: "shield-line", tooltip: "Bronze-age infantry." }),
    U({ id: "shield-line", name: "Shield Line", role: "military", cls: "infantry", cost: 90, moves: 2, strength: 36, tech: "iron-smelting", upgradesTo: "pike-square", tooltip: "Iron-age heavy infantry." }),
    U({ id: "pike-square", name: "Pike Square", role: "military", cls: "infantry", cost: 160, moves: 2, strength: 44, tech: "fortification", upgradesTo: "musket-line", tooltip: "Disciplined medieval infantry." }),
    U({ id: "musket-line", name: "Musket Line", role: "military", cls: "infantry", cost: 240, moves: 2, strength: 55, tech: "gunpowder", upgradesTo: "rifle-line", tooltip: "Gunpowder infantry." }),
    U({ id: "rifle-line", name: "Rifle Line", role: "military", cls: "infantry", cost: 330, moves: 2, strength: 65, tech: "metallurgy", upgradesTo: "infantry-corps", tooltip: "Industrial-era infantry." }),
    U({ id: "infantry-corps", name: "Infantry Corps", role: "military", cls: "infantry", cost: 430, moves: 2, strength: 75, tech: "assembly-lines", upgradesTo: "armored-infantry", tooltip: "Modern infantry." }),
    U({ id: "armored-infantry", name: "Armored Infantry", role: "military", cls: "infantry", cost: 520, moves: 3, strength: 85, tech: "computing", tooltip: "Mechanized infantry." }),
    // Ranged: damage from behind the front line, no retaliation.
    U({ id: "archers", name: "Bow Company", role: "military", cls: "ranged", cost: 55, moves: 2, strength: 15, ranged: 25, tech: "archery", upgradesTo: "crossbows", tooltip: "Ranged attack at 2 tiles." }),
    U({ id: "crossbows", name: "Crossbow Company", role: "military", cls: "ranged", cost: 150, moves: 2, strength: 30, ranged: 40, tech: "gearworks", upgradesTo: "field-guns", tooltip: "Ranged attack at 2 tiles." }),
    U({ id: "field-guns", name: "Field Guns", role: "military", cls: "ranged", cost: 320, moves: 2, strength: 50, ranged: 60, tech: "industrialization", upgradesTo: "machine-guns", tooltip: "Ranged attack at 2 tiles." }),
    U({ id: "machine-guns", name: "Machine Gun Team", role: "military", cls: "ranged", cost: 430, moves: 2, strength: 70, ranged: 75, tech: "electricity", tooltip: "Ranged attack at 2 tiles." }),
    // Cavalry: fast flankers.
    U({ id: "horse-riders", name: "Horse Riders", role: "military", cls: "cavalry", cost: 80, moves: 4, strength: 36, tech: "riding", upgradesTo: "lancers", tooltip: "Fast flanker: charge bonus on open ground, double flanking bonus." }),
    U({ id: "lancers", name: "Lancers", role: "military", cls: "cavalry", cost: 180, moves: 4, strength: 48, tech: "apprenticeship", upgradesTo: "saber-cavalry", tooltip: "Armored flankers." }),
    U({ id: "saber-cavalry", name: "Saber Cavalry", role: "military", cls: "cavalry", cost: 330, moves: 5, strength: 62, tech: "industrialization", upgradesTo: "tank-column", tooltip: "Gunpowder-era cavalry." }),
    U({ id: "tank-column", name: "Tank Column", role: "military", cls: "cavalry", cost: 480, moves: 4, strength: 80, tech: "refining", upgradesTo: "modern-armor", tooltip: "Armored breakthrough force." }),
    U({ id: "modern-armor", name: "Modern Armor", role: "military", cls: "cavalry", cost: 620, moves: 5, strength: 90, tech: "robotics", tooltip: "Late-game armor." }),
    // Siege: breaks city walls.
    U({ id: "stone-thrower", name: "Stone Thrower", role: "military", cls: "siege", cost: 120, moves: 2, strength: 20, ranged: 35, tech: "construction", upgradesTo: "siege-cannon", tooltip: "Full damage to city walls; weak against armies." }),
    U({ id: "siege-cannon", name: "Siege Cannon", role: "military", cls: "siege", cost: 250, moves: 2, strength: 35, ranged: 55, tech: "gunpowder", upgradesTo: "artillery", tooltip: "Full damage to city walls; weak against armies." }),
    U({ id: "artillery", name: "Artillery Battery", role: "military", cls: "siege", cost: 400, moves: 2, strength: 50, ranged: 80, tech: "steam-power", upgradesTo: "rocket-battery", tooltip: "Full damage to city walls; weak against armies." }),
    U({ id: "rocket-battery", name: "Rocket Battery", role: "military", cls: "siege", cost: 560, moves: 3, strength: 60, ranged: 95, tech: "rocketry", tooltip: "Full damage to city walls; weak against armies." }),
  ].map((u) => [u.id, u]),
);

export function isInfluenceUnit(type: string): boolean {
  const r = UNITS[type]?.role;
  return r === "messenger" || r === "religious";
}

export function isMilitary(type: string): boolean {
  return UNITS[type]?.role === "military";
}
