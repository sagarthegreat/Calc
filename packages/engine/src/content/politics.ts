/**
 * Politics content: religions, beliefs and policy cards.
 * All names are original. Pushes are on the two ideology axes (outlook: -1 insular .. +1 extroverted,
 * posture: -1 defensive .. +1 offensive). Numbers that are not structural live in balance.politics.
 */
import type { GovFamily } from "./governments";

export interface Push {
  outlook: number;
  posture: number;
}

export interface ReligionDef {
  id: string;
  name: string;
  push: Push;
  family: Exclude<GovFamily, "none">;
  color: number;
}

/** Religion templates; a civ picks one when founding. At most balance.religion.maxReligions exist in a game. */
export const RELIGIONS: ReligionDef[] = [
  { id: "way-of-light", name: "Way of Light", push: { outlook: 0.35, posture: 0.1 }, family: "theocratic", color: 0xf7dc6f },
  { id: "river-mothers", name: "River Mothers", push: { outlook: 0.1, posture: -0.35 }, family: "collectivist", color: 0x48c9b0 },
  { id: "sky-father", name: "Sky Father Rite", push: { outlook: -0.15, posture: 0.35 }, family: "autocratic", color: 0x5499c7 },
  { id: "silent-path", name: "Silent Path", push: { outlook: -0.35, posture: -0.2 }, family: "collectivist", color: 0xaab7b8 },
  { id: "fire-covenant", name: "Fire Covenant", push: { outlook: 0.2, posture: 0.35 }, family: "theocratic", color: 0xe74c3c },
  { id: "star-readers", name: "Star Readers", push: { outlook: 0.35, posture: -0.2 }, family: "republican", color: 0xa569bd },
  { id: "old-spirits", name: "Old Spirits", push: { outlook: -0.3, posture: 0.1 }, family: "theocratic", color: 0x7d6608 },
  { id: "golden-scale", name: "Golden Scale", push: { outlook: 0.3, posture: 0.0 }, family: "republican", color: 0xd4ac0d },
];
export const RELIGION_BY_ID: Record<string, ReligionDef> = Object.fromEntries(RELIGIONS.map((x) => [x.id, x]));

export interface BeliefDef {
  id: string;
  name: string;
  kind: "follower" | "founder";
  /** Follower beliefs: flat yields in each city whose majority follows the religion. */
  cityYields?: Partial<Record<"gold" | "science" | "culture" | "faith" | "production", number>>;
  cityAmenities?: number;
  /** Founder beliefs: yields to the founder per city (anywhere) following the religion. */
  perFollowerCity?: Partial<Record<"gold" | "science" | "culture" | "faith", number>>;
  /** Founder belief: preacher spread strength bonus. */
  spreadBonus?: number;
  tooltip: string;
}

export const BELIEFS: BeliefDef[] = [
  { id: "feasts", name: "Communal Feasts", kind: "follower", cityAmenities: 1, tooltip: "+1 amenity in cities that follow this religion." },
  { id: "pilgrim-inns", name: "Pilgrim Inns", kind: "follower", cityYields: { gold: 3 }, tooltip: "+3 gold in cities that follow this religion." },
  { id: "scriptoria", name: "Scriptoria", kind: "follower", cityYields: { science: 2 }, tooltip: "+2 science in cities that follow this religion." },
  { id: "devotion", name: "Daily Devotion", kind: "follower", cityYields: { faith: 3 }, tooltip: "+3 faith in cities that follow this religion." },
  { id: "temple-masons", name: "Temple Masons", kind: "follower", cityYields: { production: 2 }, tooltip: "+2 production in cities that follow this religion." },
  { id: "tithes", name: "Tithes", kind: "founder", perFollowerCity: { gold: 2 }, tooltip: "+2 gold for every city in the world that follows your religion." },
  { id: "pilgrimage", name: "Pilgrimage", kind: "founder", perFollowerCity: { faith: 2 }, tooltip: "+2 faith for every city in the world that follows your religion." },
  { id: "world-church", name: "World Church", kind: "founder", perFollowerCity: { culture: 1 }, tooltip: "+1 culture for every city in the world that follows your religion." },
  { id: "zeal", name: "Zeal", kind: "founder", spreadBonus: 0.4, tooltip: "Your preachers convert 40% more citizens." },
];
export const BELIEF_BY_ID: Record<string, BeliefDef> = Object.fromEntries(BELIEFS.map((x) => [x.id, x]));

export type PolicySlot = "military" | "economic" | "diplomatic";

export interface PolicyDef {
  id: string;
  name: string;
  slot: PolicySlot;
  civic?: string;
  /** Percent yield bonuses empire-wide. */
  bonus?: Partial<Record<"science" | "culture" | "gold" | "production" | "faith" | "goods", number>>;
  /** Added to every army's base morale. */
  morale?: number;
  /** Multiplier on military maintenance. */
  maintenance?: number;
  /** Flat national mood. */
  mood?: number;
  /**
   * Loyalty per turn in every city, scaled by outlook: positive values help insular civs and hurt
   * extroverted ones (loyalty change = value × -outlook); negative values do the reverse.
   */
  loyaltyByOutlook?: number;
  /** Multiplier on foreign messenger and preacher strength in your cities. */
  conversionResist?: number;
  /** Bonus to your messengers' influence. */
  influence?: number;
  tooltip: string;
}

export const POLICIES: PolicyDef[] = [
  // Military
  { id: "drill-grounds", name: "Drill Grounds", slot: "military", morale: 5, tooltip: "+5 base morale for every army." },
  { id: "levy-rolls", name: "Levy Rolls", slot: "military", civic: "early-empire", maintenance: 0.75, tooltip: "-25% army maintenance." },
  { id: "veteran-corps", name: "Veteran Corps", slot: "military", civic: "nationalism", morale: 10, tooltip: "+10 base morale for every army." },
  { id: "mass-levy", name: "Mass Levy", slot: "military", civic: "total-state", maintenance: 0.55, tooltip: "-45% army maintenance." },
  // Economic
  { id: "land-surveys", name: "Land Surveys", slot: "economic", bonus: { production: 0.08 }, tooltip: "+8% production." },
  { id: "market-days", name: "Market Days", slot: "economic", civic: "foreign-exchange", bonus: { gold: 0.12 }, tooltip: "+12% gold." },
  { id: "stipends", name: "Scholars' Stipends", slot: "economic", civic: "civil-registry", bonus: { science: 0.1 }, tooltip: "+10% science." },
  { id: "patronage", name: "Public Patronage", slot: "economic", civic: "stagecraft", bonus: { culture: 0.12 }, tooltip: "+12% culture." },
  { id: "temple-dues", name: "Temple Dues", slot: "economic", civic: "rites", bonus: { faith: 0.2 }, tooltip: "+20% faith." },
  { id: "guild-quotas", name: "Guild Quotas", slot: "economic", civic: "guild-charters", bonus: { goods: 0.15 }, tooltip: "+15% civilian goods." },
  { id: "mass-markets", name: "Mass Markets", slot: "economic", civic: "consumerism", bonus: { goods: 0.2, gold: 0.08 }, tooltip: "+20% goods and +8% gold." },
  // Diplomatic
  { id: "envoy-corps", name: "Envoy Corps", slot: "diplomatic", civic: "statecraft", influence: 0.5, tooltip: "Your messengers add 50% more influence." },
  { id: "border-watch", name: "Border Watch", slot: "diplomatic", civic: "civil-registry", conversionResist: 0.5, tooltip: "Foreign messengers and preachers are half as effective in your cities." },
  { id: "censorship", name: "Censorship", slot: "diplomatic", civic: "statecraft", loyaltyByOutlook: 3, conversionResist: 0.75, tooltip: "Loyalty rises in insular civs and falls in extroverted ones; slows conversion." },
  { id: "open-forum", name: "Open Forum", slot: "diplomatic", civic: "humanism", loyaltyByOutlook: -3, influence: 0.25, tooltip: "Loyalty rises in extroverted civs and falls in insular ones; +25% messenger influence." },
  { id: "propaganda", name: "Propaganda Office", slot: "diplomatic", civic: "mass-media", mood: 5, tooltip: "+5 national mood." },
];
export const POLICY_BY_ID: Record<string, PolicyDef> = Object.fromEntries(POLICIES.map((x) => [x.id, x]));

export interface SlotCounts {
  military: number;
  economic: number;
  diplomatic: number;
  /** Takes any card. */
  wildcard: number;
}

const TIER_SLOTS: SlotCounts[] = [
  { military: 1, economic: 1, diplomatic: 0, wildcard: 0 },
  { military: 1, economic: 1, diplomatic: 1, wildcard: 0 },
  { military: 1, economic: 2, diplomatic: 1, wildcard: 1 },
  { military: 2, economic: 2, diplomatic: 1, wildcard: 2 },
];

const FAMILY_EXTRA: Record<GovFamily, Partial<SlotCounts>> = {
  none: {},
  republican: { economic: 1 },
  autocratic: { military: 1 },
  collectivist: { wildcard: 1 },
  theocratic: { diplomatic: 1 },
};

export function slotCounts(tier: number, family: GovFamily): SlotCounts {
  const base = { ...TIER_SLOTS[Math.max(0, Math.min(3, tier))] };
  for (const [k, v] of Object.entries(FAMILY_EXTRA[family])) base[k as keyof SlotCounts] += v ?? 0;
  return base;
}
