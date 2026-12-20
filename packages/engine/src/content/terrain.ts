import type { FeatureId, ImprovementId, TerrainId, Yields } from "../types";

type Y = Partial<Yields>;

export interface TerrainDef {
  id: TerrainId;
  name: string;
  yields: Y;
  water: boolean;
  moveCost: number;
  tooltip: string;
}

export const TERRAIN: Record<TerrainId, TerrainDef> = {
  grassland: { id: "grassland", name: "Grassland", yields: { food: 2 }, water: false, moveCost: 1, tooltip: "Fertile open land: good food." },
  plains: { id: "plains", name: "Plains", yields: { food: 1, production: 1 }, water: false, moveCost: 1, tooltip: "Open land with food and production; cavalry charge here." },
  desert: { id: "desert", name: "Desert", yields: {}, water: false, moveCost: 1, tooltip: "Barren unless watered by floodplains or an oasis." },
  tundra: { id: "tundra", name: "Tundra", yields: { food: 1 }, water: false, moveCost: 1, tooltip: "Cold land with a little food." },
  snow: { id: "snow", name: "Snow", yields: {}, water: false, moveCost: 1, tooltip: "Frozen land that yields nothing." },
  coast: { id: "coast", name: "Coast", yields: { food: 1, gold: 1 }, water: true, moveCost: 1, tooltip: "Shallow water: food and gold." },
  ocean: { id: "ocean", name: "Ocean", yields: { food: 1 }, water: true, moveCost: 1, tooltip: "Deep water with a little food." },
  lake: { id: "lake", name: "Lake", yields: { food: 2, gold: 1 }, water: true, moveCost: 1, tooltip: "Fresh water: food, gold and housing for nearby cities." },
};

export const HILLS_YIELD: Y = { production: 1 };
export const HILLS_MOVE = 2;

export interface FeatureDef {
  id: FeatureId;
  name: string;
  yields: Y;
  moveCost: number;
  tooltip: string;
}

export const FEATURES: Record<FeatureId, FeatureDef> = {
  forest: { id: "forest", name: "Forest", yields: { production: 1 }, moveCost: 2, tooltip: "Defense bonus, slow movement, hides armies." },
  jungle: { id: "jungle", name: "Jungle", yields: { food: 1 }, moveCost: 2, tooltip: "Defense bonus, slow movement, hides armies." },
  marsh: { id: "marsh", name: "Marsh", yields: { food: 1 }, moveCost: 2, tooltip: "Slows everyone and weakens attacks out of it." },
  floodplain: { id: "floodplain", name: "Floodplain", yields: { food: 1 }, moveCost: 1, tooltip: "River-fed soil: extra food." },
  oasis: { id: "oasis", name: "Oasis", yields: { food: 3, gold: 1 }, moveCost: 1, tooltip: "Fresh water in the desert." },
  reef: { id: "reef", name: "Reef", yields: { food: 1, production: 1 }, moveCost: 2, tooltip: "Rich shallows: food and production." },
};

export type ResourceClass = "bonus" | "strategic" | "luxury";

export interface ResourceDef {
  id: string;
  name: string;
  cls: ResourceClass;
  yields: Y;
  improvement: ImprovementId;
  /** Terrain/feature placement rules for map generation. */
  on: { terrain?: TerrainId[]; feature?: FeatureId[]; hills?: boolean };
  /** Tech needed to see/use (strategic). */
  revealTech?: string;
}

const R = (
  id: string,
  name: string,
  cls: ResourceClass,
  yields: Y,
  improvement: ImprovementId,
  on: ResourceDef["on"],
  revealTech?: string,
): ResourceDef => ({ id, name, cls, yields, improvement, on, revealTech });

export const RESOURCES: Record<string, ResourceDef> = Object.fromEntries(
  [
    // Bonus
    R("wheat", "Wheat", "bonus", { food: 1 }, "farm", { terrain: ["plains", "grassland"], feature: ["floodplain"] }),
    R("rice", "Rice", "bonus", { food: 1 }, "farm", { terrain: ["grassland"], feature: ["marsh"] }),
    R("cattle", "Cattle", "bonus", { food: 1 }, "pasture", { terrain: ["grassland"] }),
    R("sheep", "Sheep", "bonus", { food: 1 }, "pasture", { terrain: ["grassland", "plains", "desert", "tundra"], hills: true }),
    R("deer", "Deer", "bonus", { production: 1 }, "camp", { terrain: ["tundra"], feature: ["forest"] }),
    R("stone", "Stone", "bonus", { production: 1 }, "quarry", { terrain: ["grassland", "plains", "desert"], hills: true }),
    R("copper", "Copper", "bonus", { gold: 2 }, "mine", { terrain: ["grassland", "plains", "desert", "tundra"], hills: true }),
    R("bananas", "Bananas", "bonus", { food: 1 }, "plantation", { feature: ["jungle"] }),
    R("fish", "Fish", "bonus", { food: 1 }, "fishery", { terrain: ["coast", "lake"] }),
    R("crabs", "Crabs", "bonus", { gold: 2 }, "fishery", { terrain: ["coast"] }),
    // Strategic
    R("horses", "Horses", "strategic", { food: 1, production: 1 }, "pasture", { terrain: ["grassland", "plains"] }, "herding"),
    R("iron", "Iron", "strategic", { science: 1 }, "mine", { terrain: ["grassland", "plains", "desert", "tundra"], hills: true }, "bronze-casting"),
    R("saltpeter", "Saltpeter", "strategic", { food: 1, production: 1 }, "mine", { terrain: ["desert", "plains", "grassland", "tundra"] }, "gunpowder"),
    R("coal", "Coal", "strategic", { production: 2 }, "mine", { terrain: ["plains", "grassland"], feature: ["forest", "jungle"], hills: true }, "industrialization"),
    R("oil", "Oil", "strategic", { production: 3 }, "mine", { terrain: ["desert", "tundra", "snow"], feature: ["marsh"] }, "refining"),
    // Luxury
    R("silk", "Silk", "luxury", { culture: 1 }, "plantation", { feature: ["forest"] }),
    R("spices", "Spices", "luxury", { food: 2 }, "plantation", { feature: ["jungle"] }),
    R("wine", "Wine", "luxury", { food: 1, gold: 1 }, "plantation", { terrain: ["plains", "grassland"] }),
    R("ivory", "Ivory", "luxury", { production: 1, gold: 1 }, "camp", { terrain: ["plains", "desert"], feature: ["jungle"] }),
    R("furs", "Furs", "luxury", { food: 1, gold: 1 }, "camp", { terrain: ["tundra"], feature: ["forest"] }),
    R("dyes", "Dyes", "luxury", { faith: 1 }, "plantation", { feature: ["jungle", "forest"] }),
    R("incense", "Incense", "luxury", { faith: 1 }, "plantation", { terrain: ["plains", "desert"] }),
    R("salt", "Salt", "luxury", { food: 1, gold: 1 }, "mine", { terrain: ["plains", "desert", "tundra"] }),
    R("sugar", "Sugar", "luxury", { food: 2 }, "plantation", { feature: ["floodplain", "marsh"] }),
    R("tea", "Tea", "luxury", { science: 1 }, "plantation", { terrain: ["grassland"], hills: true }),
    R("coffee", "Coffee", "luxury", { culture: 1 }, "plantation", { terrain: ["grassland"], feature: ["jungle"] }),
    R("gems", "Gems", "luxury", { gold: 3 }, "mine", { terrain: ["grassland", "plains", "desert", "tundra"], hills: true }),
    R("silver", "Silver", "luxury", { gold: 3 }, "mine", { terrain: ["desert", "tundra"], hills: true }),
    R("pearls", "Pearls", "luxury", { faith: 1 }, "fishery", { terrain: ["coast"] }),
    R("cotton", "Cotton", "luxury", { gold: 3 }, "plantation", { terrain: ["grassland", "plains"], feature: ["floodplain"] }),
    R("marble", "Marble", "luxury", { culture: 1 }, "quarry", { terrain: ["grassland", "plains"], hills: true }),
    R("jade", "Jade", "luxury", { culture: 1 }, "mine", { terrain: ["grassland", "plains", "tundra"] }),
    R("cocoa", "Cocoa", "luxury", { gold: 3 }, "plantation", { feature: ["jungle"] }),
    R("whales", "Whales", "luxury", { production: 1, gold: 1 }, "fishery", { terrain: ["coast"] }),
  ].map((r) => [r.id, r]),
);

export interface ImprovementDef {
  id: ImprovementId;
  name: string;
  /** Yield added when built on a tile without a matching resource. */
  baseYields: Y;
  /** Where it may be built without a resource. */
  standalone: (t: { terrain: TerrainId; hills: boolean; feature: FeatureId | null }) => boolean;
  tech?: string;
}

export const IMPROVEMENTS: Record<ImprovementId, ImprovementDef> = {
  farm: {
    id: "farm",
    name: "Farm",
    baseYields: { food: 1 },
    standalone: (t) => !t.hills && (t.terrain === "grassland" || t.terrain === "plains" || t.feature === "floodplain") && (t.feature === null || t.feature === "floodplain"),
  },
  mine: { id: "mine", name: "Mine", baseYields: { production: 1 }, standalone: (t) => t.hills && t.feature === null, tech: "mining" },
  quarry: { id: "quarry", name: "Quarry", baseYields: { production: 1 }, standalone: () => false, tech: "mining" },
  pasture: { id: "pasture", name: "Pasture", baseYields: { production: 1 }, standalone: () => false, tech: "herding" },
  plantation: { id: "plantation", name: "Plantation", baseYields: { gold: 2 }, standalone: () => false, tech: "irrigation" },
  camp: { id: "camp", name: "Hunting Camp", baseYields: { gold: 1 }, standalone: () => false, tech: "herding" },
  fishery: { id: "fishery", name: "Fishery", baseYields: { food: 1 }, standalone: () => false, tech: "sailing" },
  district: { id: "district", name: "District", baseYields: {}, standalone: () => false },
};
