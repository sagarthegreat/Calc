export type GovFamily = "none" | "republican" | "autocratic" | "collectivist" | "theocratic";

export interface GovernmentDef {
  id: string;
  name: string;
  family: GovFamily;
  tier: 0 | 1 | 2 | 3;
  civic?: string;
  /** Flat national mood modifier. */
  mood: number;
  /** Percent yield bonuses empire-wide (placeholder for policy cards). */
  bonus: Partial<Record<"science" | "culture" | "gold" | "production" | "faith" | "goods", number>>;
  tooltip: string;
}

/** Spec placeholder families and tiers. Policy cards are deferred; each government carries a small flat bonus instead. */
export const GOVERNMENTS: Record<string, GovernmentDef> = Object.fromEntries(
  (
    [
      { id: "chiefdom", name: "Chiefdom", family: "none", tier: 0, mood: 0, bonus: {}, tooltip: "Starting government with no bonuses." },
      { id: "classical-republic", name: "Classical Republic", family: "republican", tier: 1, civic: "statecraft", mood: 4, bonus: { gold: 0.1 }, tooltip: "+10% gold, +4 mood." },
      { id: "merchant-republic", name: "Merchant Republic", family: "republican", tier: 2, civic: "merchant-charters", mood: 5, bonus: { gold: 0.15, goods: 0.1 }, tooltip: "+15% gold, +10% goods, +5 mood." },
      { id: "democracy", name: "Democracy", family: "republican", tier: 3, civic: "suffrage", mood: 6, bonus: { gold: 0.15, goods: 0.15, science: 0.05 }, tooltip: "+15% gold and goods, +5% science, +6 mood." },
      { id: "despotism", name: "Despotism", family: "autocratic", tier: 1, civic: "statecraft", mood: 0, bonus: { production: 0.1 }, tooltip: "+10% production." },
      { id: "monarchy", name: "Monarchy", family: "autocratic", tier: 2, civic: "divine-mandate", mood: 2, bonus: { production: 0.15 }, tooltip: "+15% production, +2 mood." },
      { id: "dictatorship", name: "Dictatorship", family: "autocratic", tier: 3, civic: "total-state", mood: 0, bonus: { production: 0.25 }, tooltip: "+25% production." },
      { id: "tribal-council", name: "Tribal Council", family: "collectivist", tier: 1, civic: "statecraft", mood: 3, bonus: { science: 0.05, production: 0.05 }, tooltip: "+5% science and production, +3 mood." },
      { id: "commune", name: "Commune", family: "collectivist", tier: 2, civic: "communal-labor", mood: 3, bonus: { science: 0.1, production: 0.1 }, tooltip: "+10% science and production, +3 mood." },
      { id: "communism", name: "Communism", family: "collectivist", tier: 3, civic: "class-struggle", mood: 2, bonus: { science: 0.1, production: 0.2 }, tooltip: "+10% science, +20% production, +2 mood." },
      { id: "priest-kingdom", name: "Priest-Kingdom", family: "theocratic", tier: 1, civic: "statecraft", mood: 4, bonus: { faith: 0.15 }, tooltip: "+15% faith, +4 mood." },
      { id: "theocracy", name: "Theocracy", family: "theocratic", tier: 2, civic: "reformed-faith", mood: 5, bonus: { faith: 0.2, culture: 0.05 }, tooltip: "+20% faith, +5% culture, +5 mood." },
      { id: "religious-state", name: "Religious State", family: "theocratic", tier: 3, civic: "fundamentalism", mood: 6, bonus: { faith: 0.25, culture: 0.1 }, tooltip: "+25% faith, +10% culture, +6 mood." },
    ] as GovernmentDef[]
  ).map((g) => [g.id, g]),
);
