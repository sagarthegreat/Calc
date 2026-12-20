/**
 * Technology and civic trees. Structure and pacing follow the usual 4X model
 * (8 eras, 2 columns each); names are our own. Costs come from balance.research
 * as a function of column.
 */
export interface EraDef {
  id: number;
  name: string;
}

export const ERAS: EraDef[] = [
  { id: 0, name: "Dawn Age" },
  { id: 1, name: "Iron Age" },
  { id: 2, name: "Age of Keeps" },
  { id: 3, name: "Age of Sail" },
  { id: 4, name: "Age of Steam" },
  { id: 5, name: "Age of Engines" },
  { id: 6, name: "Atomic Age" },
  { id: 7, name: "Network Age" },
];

export interface ResearchDef {
  id: string;
  name: string;
  column: number;
  era: number;
  prereqs: string[];
  /** Short description of what it unlocks beyond content that references it. */
  note?: string;
}

const T = (id: string, name: string, column: number, prereqs: string[] = [], note?: string): ResearchDef => ({
  id,
  name,
  column,
  era: Math.floor((column - 1) / 2),
  prereqs,
  note,
});

export const TECHS: ResearchDef[] = [
  // Dawn Age
  T("pottery", "Pottery", 1),
  T("herding", "Herding", 1),
  T("mining", "Mining", 1),
  T("sailing", "Sailing", 1),
  T("star-lore", "Star Lore", 1),
  T("archery", "Archery", 1),
  T("irrigation", "Irrigation", 2, ["pottery"]),
  T("writing", "Writing", 2, ["pottery"]),
  T("masonry", "Masonry", 2, ["mining"]),
  T("bronze-casting", "Bronze Casting", 2, ["mining"]),
  T("riding", "Riding", 2, ["herding"]),
  // Iron Age
  T("currency", "Currency", 3, ["writing"], "+1 trade capacity"),
  T("the-wheel", "The Wheel", 3, ["mining"], "Migration range 8"),
  T("iron-smelting", "Iron Smelting", 3, ["bronze-casting"]),
  T("star-navigation", "Star Navigation", 3, ["sailing", "star-lore"]),
  T("mathematics", "Mathematics", 4, ["currency"]),
  T("construction", "Construction", 4, ["masonry", "the-wheel"]),
  T("shipwright", "Shipwright", 4, ["star-navigation"]),
  // Age of Keeps
  T("apprenticeship", "Apprenticeship", 5, ["iron-smelting", "currency"]),
  T("gearworks", "Gearworks", 5, ["construction"]),
  T("scholasticism", "Scholasticism", 6, ["mathematics", "apprenticeship"]),
  T("fortification", "Fortification", 6, ["construction", "gearworks"]),
  // Age of Sail
  T("cartography", "Cartography", 7, ["shipwright", "mathematics"], "Contact with every civ"),
  T("banking", "Banking", 7, ["scholasticism"], "+1 trade capacity"),
  T("printing", "Printing", 7, ["scholasticism"]),
  T("gunpowder", "Gunpowder", 7, ["apprenticeship", "fortification"]),
  T("optics", "Optics", 8, ["scholasticism", "cartography"]),
  T("metallurgy", "Metallurgy", 8, ["gunpowder"]),
  // Age of Steam
  T("industrialization", "Industrialization", 9, ["banking", "metallurgy"]),
  T("empiricism", "Empiricism", 9, ["optics", "printing"]),
  T("political-economy", "Political Economy", 9, ["banking"], "+1 trade capacity"),
  T("steam-power", "Steam Power", 10, ["industrialization"]),
  T("railways", "Railways", 10, ["industrialization", "metallurgy"], "Migration range 14"),
  T("sanitation", "Sanitation", 10, ["empiricism"]),
  // Age of Engines
  T("electricity", "Electricity", 11, ["steam-power", "empiricism"]),
  T("refining", "Refining", 11, ["railways"]),
  T("flight", "Flight", 12, ["electricity", "refining"], "Migration range 40"),
  T("assembly-lines", "Assembly Lines", 12, ["refining", "electricity"]),
  // Atomic Age
  T("radio", "Radio", 13, ["flight"]),
  T("nuclear-physics", "Nuclear Physics", 13, ["electricity", "sanitation"]),
  T("computing", "Computing", 14, ["radio", "nuclear-physics"]),
  T("rocketry", "Rocketry", 14, ["flight", "nuclear-physics"]),
  // Network Age
  T("satellites", "Satellites", 15, ["rocketry", "computing"]),
  T("robotics", "Robotics", 15, ["computing", "assembly-lines"]),
  T("nanomaterials", "Nanomaterials", 16, ["robotics", "satellites"]),
  T("fusion", "Fusion", 16, ["satellites", "nuclear-physics"]),
];

export const CIVICS: ResearchDef[] = [
  // Dawn Age
  T("customary-law", "Customary Law", 1),
  T("craft-traditions", "Craft Traditions", 1),
  T("early-empire", "Early Empire", 2, ["customary-law"]),
  T("rites", "Rites", 2, ["craft-traditions"]),
  T("foreign-exchange", "Foreign Exchange", 2, ["customary-law"], "+1 trade capacity"),
  // Iron Age
  T("statecraft", "Statecraft", 3, ["early-empire", "foreign-exchange"], "Unlocks tier 1 governments of every family"),
  T("stagecraft", "Stagecraft", 3, ["rites"]),
  T("public-games", "Public Games", 4, ["stagecraft"]),
  T("civil-registry", "Civil Registry", 4, ["statecraft"]),
  // Age of Keeps
  T("guild-charters", "Guild Charters", 5, ["civil-registry"]),
  T("public-works", "Public Works", 5, ["public-games"]),
  T("merchant-charters", "Merchant Charters", 6, ["guild-charters"], "Republican tier 2"),
  T("divine-mandate", "Divine Mandate", 6, ["civil-registry"], "Autocratic tier 2"),
  T("communal-labor", "Communal Labor", 6, ["public-works"], "Collectivist tier 2"),
  T("reformed-faith", "Reformed Faith", 6, ["rites", "civil-registry"], "Theocratic tier 2"),
  // Age of Sail
  T("humanism", "Humanism", 7, ["merchant-charters", "public-works"]),
  T("exploration", "Exploration", 8, ["humanism"], "+1 trade capacity"),
  // Age of Steam
  T("urban-planning", "Urban Planning", 9, ["humanism"]),
  T("nationalism", "Nationalism", 10, ["exploration"]),
  // Age of Engines
  T("mass-media", "Mass Media", 11, ["urban-planning"]),
  T("suffrage", "Suffrage", 12, ["mass-media", "nationalism"], "Republican tier 3"),
  T("total-state", "Total State", 12, ["nationalism"], "Autocratic tier 3"),
  T("class-struggle", "Class Struggle", 12, ["mass-media"], "Collectivist tier 3"),
  T("fundamentalism", "Fundamentalism", 12, ["nationalism"], "Theocratic tier 3"),
  // Atomic & Network
  T("consumerism", "Consumerism", 13, ["mass-media"]),
  T("globalization", "Globalization", 15, ["consumerism"], "+1 trade capacity"),
  T("digital-culture", "Digital Culture", 16, ["globalization"]),
];

export const TECH_BY_ID: Record<string, ResearchDef> = Object.fromEntries(TECHS.map((t) => [t.id, t]));
export const CIVIC_BY_ID: Record<string, ResearchDef> = Object.fromEntries(CIVICS.map((t) => [t.id, t]));

/** Techs/civics that raise trade capacity by 1 each. */
export const TRADE_CAPACITY_TECHS = ["currency", "banking", "political-economy"];
export const TRADE_CAPACITY_CIVICS = ["foreign-exchange", "exploration", "globalization"];
