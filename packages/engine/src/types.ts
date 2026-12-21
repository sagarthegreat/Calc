import type { Balance } from "./balance";

export const YIELD_TYPES = ["food", "production", "gold", "science", "culture", "faith"] as const;
export type YieldType = (typeof YIELD_TYPES)[number];
export type Yields = Record<YieldType, number>;

export type TerrainId = "grassland" | "plains" | "desert" | "tundra" | "snow" | "coast" | "ocean" | "lake";
export type FeatureId = "forest" | "jungle" | "marsh" | "floodplain" | "oasis" | "reef";
export type ImprovementId =
  | "farm"
  | "mine"
  | "quarry"
  | "pasture"
  | "plantation"
  | "camp"
  | "fishery"
  | "district";

export interface Tile {
  terrain: TerrainId;
  hills: boolean;
  mountain: boolean;
  feature: FeatureId | null;
  river: boolean;
  /** Downstream neighbor tile of a river tile (-1 if none). */
  riverFlow: number;
  resource: string | null;
  improvement: ImprovementId | null;
  pillaged: boolean;
  /** Owning player id, or -1. */
  owner: number;
  /** City id whose territory this tile is in, or -1. */
  cityId: number;
  district: string | null;
  /** Landmass / water body id from map generation. */
  area: number;
  /** Sea region id for water tiles, -1 on land. */
  sea: number;
}

export interface SeaRegion {
  id: number;
  name: string;
  size: number;
  /** A tile near the middle (for labels). */
  center: number;
  lake: boolean;
}

export interface GameMap {
  width: number;
  height: number;
  wrapX: boolean;
  tiles: Tile[];
  seas: SeaRegion[];
}

export interface Ideology {
  /** -1 insular .. +1 extroverted */
  outlook: number;
  /** -1 defensive .. +1 offensive */
  posture: number;
}

export interface ResearchState {
  current: string | null;
  progress: Record<string, number>;
  known: Record<string, true>;
  /** A later tech or civic the player aims for; each finished step picks the next one on the way. */
  goal?: string | null;
}

/** Per-turn economic snapshot of a player, recomputed every world turn. Read by UI, AI and the simulator. */
export interface PlayerStats {
  yields: Yields;
  goodsProduced: number;
  goodsQuality: number;
  referenceQuality: number;
  consumedQuality: number;
  goodsHome: number;
  goodsImported: number;
  goodsExported: number;
  goodsPerCitizen: number;
  goodsAmenityPerCitizen: number;
  gdp: number;
  tradeScience: number;
  tradeGoldEarned: number;
  tradeGoldPaid: number;
  /** Science-equivalent saved by diffusion discounts this turn (tech + civic). */
  diffusionSaved: number;
  /** diffusionSaved split by the partner that provided it. */
  diffusionFrom: Record<string, number>;
  totalPop: number;
  cities: number;
  avgAmenityBalance: number;
  migrantsIn: number;
  migrantsOut: number;
  score: number;
  /** Strength-weighted size of all armies. */
  militaryPower: number;
  /** Running totals. */
  unitsKilled: number;
  unitsLost: number;
  citiesCaptured: number;
  citiesLost: number;
  warsDeclared: number;
  maintenance: number;
  /** Tourism produced last turn (before per-rival multipliers). */
  tourism: number;
}

export interface Player {
  id: number;
  name: string;
  civId: string;
  color: number;
  isHuman: boolean;
  alive: boolean;
  ideology: Ideology;
  gold: number;
  faith: number;
  tech: ResearchState;
  civics: ResearchState;
  government: string;
  /** Turns left in a sideways government transition (production and science pause). */
  governmentTransition: number;
  /** Empire setting: share of the civilian goods pool offered for export. */
  exportShare: number;
  mood: number;
  /** Ids of players this player has met. */
  met: number[];
  /** Players this player grants open borders to. */
  openBordersTo: number[];
  atWarWith: number[];
  /** Ended turn this round (for simultaneous turns / hotseat). */
  endedTurn: boolean;
  /** Market dominance running totals. */
  exportTotals: Record<string, number>;
  domesticTotal: number;
  capitalCityId: number;
  originalCapitalTile: number;
  stats: PlayerStats;
  /** Fog of war: 1 where this player has ever seen the tile. */
  explored: number[];
  /** Builds with every turn of war and every loss; lowers national mood. */
  warWeariness: number;
  /** Temporary national mood changes (for example after a conquest). */
  moodEffects: MoodEffect[];
  generalsCommissioned: number;
  /** Civ's starting lean (with jitter); ideology = lean × weight + philosophy + religion. */
  lean: Ideology;
  /** Founded philosophy id (unique per game), or null until founded. */
  philosophy: string | null;
  /** Turn the philosophy (or a tenet) became due; humans get one turn to choose before it is picked for them. */
  philosophyDue: number;
  tenets: string[];
  /** Religion this civ founded, or null. */
  religion: string | null;
  /** Influence points (from culture) that buy messengers. */
  influence: number;
  /** Outrage held against each rival (player id -> points). */
  grievances: Record<string, number>;
  /** Slotted policy card ids. */
  policies: string[];
  /** Policy cards can be changed for free (after a new civic or government). */
  policyFree: boolean;
  /** Highest government tier seen per family through foreign messengers (civic discounts). */
  tierSeen: Record<string, number>;
  /** Consecutive turns at peace (restlessness). */
  peaceTurns: number;
  /** Army morale penalties for betraying an ally, per target. */
  betrayals: { target: number; until: number; amount: number }[];
  /** Luxury monopolies held last turn (grievance when another civ breaks one). */
  monopolies: string[];
  /** AI-only knobs (also used by the simulator for experiments). */
  /** Turn each civ last turned down our trade offer (AI waits before asking again). */
  tradeRefusals: Record<string, number>;
  /** Running naval and air counters (for the simulator and the war report). */
  navalLog: NavalLog;
  /** Space race projects finished. */
  projects: string[];
  /** Turn the colony ship arrives (science victory), or -1. */
  shipArrives: number;
  /** Culture earned over the whole game (domestic tourists). */
  lifetimeCulture: number;
  /** Tourism this civ has sent into each rival's lands, by rival id (visiting tourists). */
  tourismIn: Record<string, number>;
  ai: {
    refuseTrade: boolean;
    tradeWillingness: number;
    /** Victory the AI is steering toward ("" until chosen). */
    focus: string;
  };
}

export type BuildKind = "unit" | "building" | "district" | "project";
export interface BuildItem {
  kind: BuildKind;
  id: string;
}

export interface CityYieldBreakdown {
  yields: Yields;
  goods: number;
  housing: number;
  amenitySupply: number;
  amenityDemand: number;
  amenityBalance: number;
  attraction: number;
  foodSurplus: number;
  growthNeeded: number;
}

export interface City {
  id: number;
  owner: number;
  originalOwner: number;
  name: string;
  tile: number;
  pop: number;
  food: number;
  productionStored: number;
  queue: BuildItem[];
  buildings: string[];
  /** District id -> tile index. */
  districts: Record<string, number>;
  borderProgress: number;
  tilesAcquired: number;
  loyalty: number;
  declinePoints: number;
  migrationPoints: number;
  foundedTurn: number;
  isOriginalCapital: boolean;
  /** Player blockading this port (controls a sea region next to it while at war), or -1. */
  blockadedBy: number;
  /** City health; at 0 (with walls down) a melee army can capture it. */
  hp: number;
  wallHp: number;
  /** Last turn the city was attacked (no repairs that turn). */
  lastHitTurn: number;
  workedTiles: number[];
  last: CityYieldBreakdown;
  /** Religion id -> share of citizens following it (sum <= 1). */
  faiths: Record<string, number>;
  /** Government family -> influence counter (citizens' preference). */
  influence: Record<string, number>;
  /** Family the citizens currently prefer (highest counter). */
  preferred: string;
}

export interface NavalLog {
  raidsMade: number;
  raidsSuffered: number;
  privateerRaids: number;
  blockadeTurns: number;
  strikes: number;
  intercepts: number;
  wingsLost: number;
}

export interface Unit {
  id: number;
  owner: number;
  type: string;
  tile: number;
  moves: number;
  hp: number;
  charges: number;
  /** Automation: the engine/AI picks targets for this unit. */
  automated: boolean;
  /** Destination for multi-turn moves. */
  target: number;
  /** Set for military units: the map entity is an army of one or more units. */
  army?: Army;
  /** Religion carried by a preacher. */
  religion?: string;
  /** Last turn this messenger or preacher spread (one spread per turn). */
  spreadTurn?: number;
  /** City a messenger or preacher is travelling to; it spreads there automatically on arrival. */
  targetCity?: number;
  /** Air wing: the carrier it is based on (else it is based in the city on its tile). */
  carrier?: number;
  /** Air wing: last turn it struck or intercepted. */
  strikeTurn?: number;
}

/** An army: a few units that move and fight as one, optionally led by a general. Health is shared (Unit.hp). */
export interface Army {
  /** Unit type ids of the members. */
  members: string[];
  /** The leading general's name, or null. */
  general: string | null;
  morale: number;
  xp: number;
  promotions: string[];
  /** Turns spent without moving (fortified when at least 1). */
  fortify: number;
  /** At-war players this army was hidden from at the start of the turn (ambush check). */
  hiddenFrom: number[];
  /** Hit in melee: cannot move away until its owner's next turn ends. */
  pinned: boolean;
  encircled: boolean;
  /** Fought (attacked or was attacked) this turn: no healing. */
  fought: boolean;
}

export interface War {
  a: number;
  b: number;
  /** Who declared it. */
  aggressor: number;
  since: number;
  /** Per side (index 0 = a, 1 = b): units lost and cities lost. */
  unitsLost: [number, number];
  citiesLost: [number, number];
  /** Declared by an offensive civ on a civ with a different government family or religion. */
  ideological: boolean;
}

export interface FoundedReligion {
  id: string;
  founder: number;
  holyCity: number;
  beliefs: string[];
  turn: number;
}

export interface Alliance {
  a: number;
  b: number;
  since: number;
}

export interface AllianceProposal {
  from: number;
  to: number;
  turn: number;
}

export interface PeaceProposal {
  from: number;
  to: number;
  turn: number;
  /** Gold paid by the proposer (negative: paid to the proposer). */
  gold: number;
  /** City ids the proposer hands over. */
  citiesGiven: number[];
  /** City ids the proposer asks for. */
  citiesAsked: number[];
}

export interface MoodEffect {
  amount: number;
  until: number;
  reason: string;
}

export interface TradeAgreement {
  a: number;
  b: number;
  sinceTurn: number;
  /** Turn this route was last raided, and by whom (route yields fall that turn). */
  raided?: { turn: number; by: number[] };
  /** Air strikes cut this route until this turn. */
  cutUntil?: number;
  /** Last turn's flows, for previews and metrics: index 0 is side a, 1 is side b. */
  last?: { science: [number, number]; gold: [number, number]; goods: [number, number] };
}

export interface TradeProposal {
  from: number;
  to: number;
  turn: number;
}

export interface GameEvent {
  turn: number;
  player: number;
  kind: string;
  text: string;
  tile?: number;
}

export interface GameSettings {
  seed: number;
  mapSize: string;
  numPlayers: number;
  /** Civ ids by seat; empty entries are picked randomly. */
  civs: (string | null)[];
  humans: number[];
  maxTurns: number;
  /** Victory kinds that can end the game (score at maxTurns always applies). */
  victories: string[];
}

export interface GameState {
  version: number;
  settings: GameSettings;
  balance: Balance;
  rng: number;
  turn: number;
  map: GameMap;
  players: Player[];
  cities: City[];
  units: Unit[];
  nextCityId: number;
  nextUnitId: number;
  trade: TradeAgreement[];
  proposals: TradeProposal[];
  wars: War[];
  peaceProposals: PeaceProposal[];
  religions: FoundedReligion[];
  alliances: Alliance[];
  allianceProposals: AllianceProposal[];
  events: GameEvent[];
  winner: { player: number; kind: string; turn: number } | null;
  /** Sea region id -> controlling player, or -1 (recomputed each world turn). */
  seaControl: number[];
  /** World wonders built: wonder id -> player who built it. */
  wonders: Record<string, number>;
}

export function emptyYields(): Yields {
  return { food: 0, production: 0, gold: 0, science: 0, culture: 0, faith: 0 };
}

export function addYields(a: Yields, b: Partial<Yields>, mult = 1): Yields {
  for (const k of YIELD_TYPES) a[k] += (b[k] ?? 0) * mult;
  return a;
}
