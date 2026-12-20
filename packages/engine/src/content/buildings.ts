import type { Yields } from "../types";

type Y = Partial<Yields>;

export interface DistrictDef {
  id: string;
  name: string;
  tech?: string;
  civic?: string;
  /** Main yield, receives base yield + adjacency. */
  yieldType?: keyof Yields;
  housing?: number;
  amenities?: number;
  tradeCapacity?: number;
  /** Must be placed on a coast/lake tile adjacent to the city's land. */
  water?: boolean;
  /** Requires the city to have fresh water or be adjacent to it. */
  needsRiverOrLake?: boolean;
  /** Adjacency rules: tile predicate names -> bonus kind. */
  adjacency: { kind: AdjacencySource; amount: "major" | "minor" }[];
  tooltip: string;
}

export type AdjacencySource = "mountain" | "jungle" | "forest" | "river" | "district" | "mine" | "quarry" | "coast" | "hills" | "luxury";

export const DISTRICTS: Record<string, DistrictDef> = Object.fromEntries(
  (
    [
      {
        id: "academy",
        name: "Academy Quarter",
        tech: "writing",
        yieldType: "science",
        adjacency: [
          { kind: "mountain", amount: "major" },
          { kind: "jungle", amount: "minor" },
          { kind: "district", amount: "minor" },
        ],
        tooltip: "Science district; likes mountains and jungle.",
      },
      {
        id: "shrine",
        name: "Shrine Grounds",
        tech: "star-lore",
        yieldType: "faith",
        adjacency: [
          { kind: "mountain", amount: "major" },
          { kind: "forest", amount: "minor" },
          { kind: "district", amount: "minor" },
        ],
        tooltip: "Faith district; likes mountains and forest.",
      },
      {
        id: "arts",
        name: "Arts Quarter",
        civic: "stagecraft",
        yieldType: "culture",
        adjacency: [{ kind: "district", amount: "minor" }, { kind: "hills", amount: "minor" }],
        tooltip: "Culture district; likes other districts.",
      },
      {
        id: "market",
        name: "Market Quarter",
        tech: "currency",
        yieldType: "gold",
        tradeCapacity: 1,
        adjacency: [
          { kind: "river", amount: "major" },
          { kind: "coast", amount: "minor" },
          { kind: "district", amount: "minor" },
        ],
        tooltip: "Gold district; +1 trade capacity; likes rivers.",
      },
      {
        id: "harbor",
        name: "Harbor",
        tech: "star-navigation",
        yieldType: "gold",
        water: true,
        tradeCapacity: 1,
        adjacency: [{ kind: "coast", amount: "minor" }, { kind: "district", amount: "minor" }],
        tooltip: "Coastal gold district; +1 trade capacity.",
      },
      {
        id: "workshop",
        name: "Workshop Quarter",
        tech: "apprenticeship",
        yieldType: "production",
        adjacency: [
          { kind: "mine", amount: "minor" },
          { kind: "quarry", amount: "major" },
          { kind: "district", amount: "minor" },
        ],
        tooltip: "Production district; likes mines and quarries.",
      },
      {
        id: "gardens",
        name: "Pleasure Gardens",
        civic: "public-games",
        amenities: 1,
        adjacency: [],
        tooltip: "+1 amenity; its buildings add more.",
      },
      {
        id: "waterworks",
        name: "Waterworks",
        tech: "construction",
        housing: 4,
        needsRiverOrLake: false,
        adjacency: [],
        tooltip: "+4 housing.",
      },
      {
        id: "residential",
        name: "Residential Quarter",
        civic: "urban-planning",
        housing: 5,
        adjacency: [],
        tooltip: "+5 housing.",
      },
    ] as DistrictDef[]
  ).map((d) => [d.id, d]),
);

export interface BuildingDef {
  id: string;
  name: string;
  cost: number;
  district?: string;
  requires?: string;
  tech?: string;
  civic?: string;
  yields?: Y;
  housing?: number;
  amenities?: number;
  /** Percent bonus to a yield in this city. */
  percent?: Y;
  coastal?: boolean;
  river?: boolean;
  maintenance?: number;
  capitalOnly?: boolean;
  /** Wall health this building adds; a city with walls also strikes nearby enemy armies each turn. */
  wallHp?: number;
  tooltip: string;
}

const B = (b: BuildingDef): BuildingDef => b;

export const BUILDINGS: Record<string, BuildingDef> = Object.fromEntries(
  [
    B({ id: "palace", name: "Seat of Government", cost: 0, capitalOnly: true, tooltip: "The capital's palace: yields, housing and +1 amenity.", amenities: 1 }),
    B({ id: "granary", name: "Granary", cost: 65, tech: "pottery", yields: { food: 1 }, housing: 2, tooltip: "+1 food, +2 housing." }),
    B({ id: "monument", name: "Standing Stone", cost: 60, yields: { culture: 2 }, tooltip: "+2 culture." }),
    B({ id: "watermill", name: "Watermill", cost: 80, tech: "the-wheel", river: true, yields: { food: 1, production: 1 }, tooltip: "+1 food, +1 production (river cities)." }),
    B({ id: "park", name: "Public Park", cost: 70, civic: "public-works", amenities: 1, maintenance: 1, tooltip: "+1 amenity: a cheap local improvement." }),
    B({ id: "town-square", name: "Town Square", cost: 120, civic: "urban-planning", amenities: 1, yields: { culture: 1 }, maintenance: 1, tooltip: "+1 amenity, +1 culture." }),
    B({ id: "walls", name: "Stone Walls", cost: 80, tech: "masonry", wallHp: 100, tooltip: "+100 wall health. Walls take half damage from non-siege attacks, and a walled city strikes an enemy army within 2 tiles each turn." }),
    B({ id: "bastions", name: "Bastions", cost: 180, tech: "fortification", requires: "walls", wallHp: 100, tooltip: "+100 wall health." }),
    B({ id: "ramparts", name: "Earthwork Ramparts", cost: 300, tech: "metallurgy", requires: "bastions", wallHp: 100, tooltip: "+100 wall health." }),
    B({ id: "sewers", name: "Sewers", cost: 200, tech: "sanitation", district: "waterworks", housing: 2, tooltip: "+2 housing." }),
    // Academy
    B({ id: "library", name: "Scriptorium", cost: 90, district: "academy", yields: { science: 2 }, housing: 0, maintenance: 1, tooltip: "+2 science." }),
    B({ id: "university", name: "College", cost: 250, district: "academy", requires: "library", tech: "scholasticism", yields: { science: 4 }, housing: 1, maintenance: 2, tooltip: "+4 science, +1 housing." }),
    B({ id: "laboratory", name: "Laboratory", cost: 480, district: "academy", requires: "university", tech: "computing", yields: { science: 5 }, maintenance: 3, tooltip: "+5 science." }),
    // Shrine
    B({ id: "chapel", name: "Chapel", cost: 70, district: "shrine", yields: { faith: 2 }, maintenance: 1, tooltip: "+2 faith." }),
    B({ id: "temple", name: "Great Temple", cost: 120, district: "shrine", requires: "chapel", civic: "rites", yields: { faith: 4 }, amenities: 0, maintenance: 2, tooltip: "+4 faith." }),
    // Arts
    B({ id: "theater", name: "Playhouse", cost: 150, district: "arts", yields: { culture: 3 }, maintenance: 1, tooltip: "+3 culture." }),
    B({ id: "gallery", name: "Gallery", cost: 290, district: "arts", requires: "theater", civic: "humanism", yields: { culture: 4 }, maintenance: 2, tooltip: "+4 culture." }),
    B({ id: "broadcaster", name: "Broadcast Tower", cost: 440, district: "arts", requires: "gallery", tech: "radio", yields: { culture: 5 }, maintenance: 3, tooltip: "+5 culture." }),
    // Market
    B({ id: "bazaar", name: "Bazaar", cost: 120, district: "market", yields: { gold: 3 }, tooltip: "+3 gold." }),
    B({ id: "counting-house", name: "Counting House", cost: 290, district: "market", requires: "bazaar", tech: "banking", yields: { gold: 5 }, tooltip: "+5 gold." }),
    B({ id: "exchange", name: "Exchange", cost: 400, district: "market", requires: "counting-house", tech: "political-economy", yields: { gold: 7 }, tooltip: "+7 gold." }),
    // Harbor
    B({ id: "beacon", name: "Beacon", cost: 120, district: "harbor", yields: { food: 2 }, housing: 1, tooltip: "+2 food, +1 housing." }),
    B({ id: "dockyard", name: "Dockyard", cost: 290, district: "harbor", requires: "beacon", tech: "cartography", yields: { production: 2, gold: 2 }, tooltip: "+2 production, +2 gold." }),
    B({ id: "port", name: "Port Authority", cost: 430, district: "harbor", requires: "dockyard", tech: "electricity", yields: { food: 2, gold: 3 }, housing: 2, tooltip: "+2 food, +3 gold, +2 housing." }),
    // Workshop
    B({ id: "forge", name: "Forge", cost: 195, district: "workshop", yields: { production: 2 }, percent: { production: 0.1 }, maintenance: 1, tooltip: "+2 production, +10%." }),
    B({ id: "mill", name: "Mill Works", cost: 330, district: "workshop", requires: "forge", tech: "industrialization", yields: { production: 3 }, percent: { production: 0.15 }, maintenance: 2, tooltip: "+3 production, +15%." }),
    B({ id: "power-station", name: "Power Station", cost: 450, district: "workshop", requires: "mill", tech: "electricity", yields: { production: 4 }, percent: { production: 0.15 }, maintenance: 3, tooltip: "+4 production, +15%." }),
    // Gardens
    B({ id: "arena", name: "Arena", cost: 150, district: "gardens", amenities: 1, maintenance: 1, tooltip: "+1 amenity." }),
    B({ id: "menagerie", name: "Menagerie", cost: 300, district: "gardens", requires: "arena", civic: "nationalism", amenities: 1, maintenance: 2, tooltip: "+1 amenity." }),
    B({ id: "stadium", name: "Stadium", cost: 450, district: "gardens", requires: "menagerie", civic: "mass-media", amenities: 2, maintenance: 3, tooltip: "+2 amenities." }),
  ].map((b) => [b.id, b]),
);

/** Unique buildings replace a base building for one civ. */
export interface UniqueBuildingDef extends BuildingDef {
  civ: string;
  replaces?: string;
}
