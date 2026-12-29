/**
 * Victory conditions (milestone 6) and the progress meters every player sees.
 *
 * - Science: finish the space race projects, then the colony ship must arrive.
 * - Culture: your visiting tourists in every rival outnumber its domestic tourists.
 * - Religious: your religion is the majority in more than half the cities of every living civ.
 * - Domination: hold more than half of your rivals' original capitals, and your own.
 * - Economic: your exports into every rival's market beat its own domestic consumption.
 * - Score: whoever leads when the turn limit passes.
 */
import { BUILDINGS } from "./content/buildings";
import { PROJECTS } from "./content/projects";
import { govFamily, isAllied, leaningShare } from "./politics";
import { majorityReligion, nationalReligion } from "./religion";
import { RELIGION_BY_ID } from "./content/politics";
import { citiesOf, hasTradeAgreement } from "./rules";
import { addEvent } from "./cityops";
import type { City, GameState, Player } from "./types";

export type VictoryKind = "science" | "culture" | "religious" | "domination" | "economic";
export const VICTORY_KINDS: VictoryKind[] = ["science", "culture", "religious", "domination", "economic"];

export const VICTORY_INFO: Record<VictoryKind, { name: string; tip: string }> = {
  science: { name: "Science", tip: "Build a Launch Complex, finish the six space projects, and win when the colony ship arrives." },
  culture: { name: "Culture", tip: "Win when your visiting tourists in every rival outnumber that rival's own domestic tourists." },
  religious: { name: "Religious", tip: "Win when your religion is the majority in more than half the cities of every living civ." },
  domination: { name: "Domination", tip: "Win by holding more than half of your rivals' original capitals while keeping your own." },
  economic: { name: "Economic", tip: "Like tourism: your civilian goods build presence in every civ you meet. Win when your presence in every rival beats its home market." },
};

/** One row of a victory meter: against one rival, or one step. */
export interface VictoryLine {
  /** Rival (or civ) this line is about, or -1 for a step. */
  pid: number;
  label: string;
  value: number;
  target: number;
  ok: boolean;
}

export interface VictoryTrack {
  kind: VictoryKind;
  /** 0..1 */
  progress: number;
  won: boolean;
  summary: string;
  lines: VictoryLine[];
}

const living = (state: GameState) => state.players.filter((p) => p.alive && citiesOf(state, p.id).length > 0);
const ratio = (v: number, t: number) => (t <= 0 ? (v > 0 ? 1 : 0) : Math.min(1, v / t));
const meanOf = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// ---------- Science ----------

export function scienceTrack(state: GameState, pid: number): VictoryTrack {
  const p = state.players[pid];
  const travel = state.balance.victory.science.travelTurns;
  const lines: VictoryLine[] = PROJECTS.map((pr) => ({ pid: -1, label: pr.name, value: p.projects.includes(pr.id) ? 1 : 0, target: 1, ok: p.projects.includes(pr.id) }));
  let travelled = 0;
  if (p.shipArrives >= 0) travelled = Math.min(travel, travel - (p.shipArrives - state.turn));
  lines.push({ pid: -1, label: "Colony ship arrives", value: travelled, target: travel, ok: p.shipArrives >= 0 && state.turn >= p.shipArrives });
  const done = p.projects.length + (p.shipArrives >= 0 ? travelled / travel : 0);
  const won = p.shipArrives >= 0 && state.turn >= p.shipArrives;
  const summary =
    p.shipArrives >= 0 ? (won ? "The colony ship has arrived" : `Ship arrives in ${p.shipArrives - state.turn} turns`) : `${p.projects.length} of ${PROJECTS.length} projects`;
  return { kind: "science", progress: Math.min(1, done / (PROJECTS.length + 1)), won, summary, lines };
}

// ---------- Culture ----------

export function cityTourism(state: GameState, city: City): number {
  const cb = state.balance.victory.culture;
  let t = 0;
  for (const b of city.buildings) {
    const def = BUILDINGS[b];
    if (!def) continue;
    t += (def.tourism ?? 0) + (def.wonder ? cb.tourismPerWonder : 0);
  }
  if (state.players[city.owner].tech.known[cb.lateTech]) t += city.last.yields.culture * cb.lateCultureShare;
  return t;
}

export function tourismOutput(state: GameState, pid: number): number {
  return citiesOf(state, pid).reduce((s, c) => s + cityTourism(state, c), 0);
}

/** Multiplier on tourism from one civ into another, with its reasons. */
export function tourismMultiplier(state: GameState, from: number, to: number): { mult: number; parts: string[] } {
  const cb = state.balance.victory.culture;
  const a = state.players[from];
  const b = state.players[to];
  let mult = 1;
  const parts: string[] = [];
  if (b.openBordersTo.includes(from)) {
    mult += cb.openBordersBonus;
    parts.push(`open borders +${Math.round(cb.openBordersBonus * 100)}%`);
  }
  if (hasTradeAgreement(state, from, to)) {
    mult += cb.tradeBonus;
    parts.push(`trade +${Math.round(cb.tradeBonus * 100)}%`);
  }
  if (a.religion && nationalReligion(state, to) === a.religion) {
    mult += cb.sameReligionBonus;
    parts.push(`follows your religion +${Math.round(cb.sameReligionBonus * 100)}%`);
  }
  return { mult, parts };
}

export function domesticTourists(state: GameState, pid: number): number {
  return Math.floor(state.players[pid].lifetimeCulture / state.balance.victory.culture.culturePerDomestic);
}

export function visitingTourists(state: GameState, from: number, to: number): number {
  return Math.floor((state.players[from].tourismIn[to] ?? 0) / state.balance.victory.culture.tourismPerVisitor);
}

/** Once per world turn: bank lifetime culture and send tourism to every met rival. */
export function processTourism(state: GameState): void {
  for (const p of state.players) {
    if (!p.alive) continue;
    p.lifetimeCulture += p.stats.yields.culture;
    const t = tourismOutput(state, p.id);
    p.stats.tourism = t;
    if (t <= 0) continue;
    for (const q of state.players) {
      if (q.id === p.id || !q.alive || !p.met.includes(q.id)) continue;
      p.tourismIn[q.id] = (p.tourismIn[q.id] ?? 0) + t * tourismMultiplier(state, p.id, q.id).mult;
    }
  }
}

export function cultureTrack(state: GameState, pid: number): VictoryTrack {
  const rivals = living(state).filter((q) => q.id !== pid);
  const lines = rivals.map((q) => {
    const v = visitingTourists(state, pid, q.id);
    const t = domesticTourists(state, q.id);
    return { pid: q.id, label: q.name, value: v, target: t, ok: v > t && v > 0 };
  });
  const beaten = lines.filter((l) => l.ok).length;
  return {
    kind: "culture",
    progress: meanOf(lines.map((l) => (l.ok ? 1 : ratio(l.value, l.target + 1)))),
    won: rivals.length > 0 && beaten === rivals.length,
    summary: `Your tourists outnumber the home tourists of ${beaten} of ${rivals.length} rivals`,
    lines,
  };
}

// ---------- Religious ----------

export function religiousTrack(state: GameState, pid: number): VictoryTrack {
  const p = state.players[pid];
  const civs = living(state);
  if (!p.religion) return { kind: "religious", progress: 0, won: false, summary: "No religion founded", lines: [] };
  const share = state.balance.victory.religious.cityShare;
  const lines = civs.map((q) => {
    const cities = citiesOf(state, q.id);
    const following = cities.filter((c) => majorityReligion(state, c) === p.religion).length;
    const target = Math.floor(cities.length * share) + 1;
    return { pid: q.id, label: q.name, value: following, target, ok: following >= target };
  });
  const converted = lines.filter((l) => l.ok).length;
  const name = RELIGION_BY_ID[p.religion]?.name ?? "Your religion";
  return {
    kind: "religious",
    progress: meanOf(lines.map((l) => ratio(l.value, l.target))),
    won: civs.length >= 2 && converted === civs.length,
    summary: `${name} leads in ${converted} of ${civs.length} civs`,
    lines,
  };
}

// ---------- Domination ----------

/** The city that was a civ's first capital (cannot be razed), or undefined if never founded. */
export function originalCapital(state: GameState, pid: number): City | undefined {
  return state.cities.find((c) => c.isOriginalCapital && c.originalOwner === pid);
}

export function dominationTrack(state: GameState, pid: number): VictoryTrack {
  const db = state.balance.victory.domination;
  const rivals = state.players.filter((q) => q.id !== pid);
  const lines = rivals.map((q) => {
    const cap = originalCapital(state, q.id);
    const holder = cap ? state.players[cap.owner].name : "nobody";
    return { pid: q.id, label: `${q.name}'s capital (held by ${cap?.owner === q.id ? "its founder" : holder})`, value: cap?.owner === pid ? 1 : 0, target: 1, ok: cap?.owner === pid };
  });
  const own = originalCapital(state, pid);
  const holdsOwn = !db.needOwnCapital || own?.owner === pid;
  const held = lines.filter((l) => l.ok).length;
  const need = Math.floor(rivals.length * db.capitalShare) + 1;
  if (db.needOwnCapital) lines.unshift({ pid, label: "Your own capital", value: holdsOwn ? 1 : 0, target: 1, ok: holdsOwn });
  return {
    kind: "domination",
    progress: Math.min(1, held / need) * (holdsOwn ? 1 : 0.5),
    won: rivals.length > 0 && holdsOwn && held >= need,
    summary: `Hold ${held} of ${need} rival capitals needed`,
    lines,
  };
}

// ---------- Economic ----------

/** Multiplier on the goods presence one civ builds in another (like tourism), with its reasons. */
export function exportMultiplier(state: GameState, from: number, to: number): { mult: number; parts: string[] } {
  const eb = state.balance.victory.economic;
  const a = state.players[from];
  const b = state.players[to];
  let mult = 1;
  const parts: string[] = [];
  if (hasTradeAgreement(state, from, to)) {
    mult += eb.tradeBonus;
    parts.push(`trade +${Math.round(eb.tradeBonus * 100)}%`);
  }
  if (isAllied(state, from, to)) {
    mult += eb.allianceBonus;
    parts.push(`alliance +${Math.round(eb.allianceBonus * 100)}%`);
  }
  if (b.openBordersTo.includes(from)) {
    mult += eb.openBordersBonus;
    parts.push(`open borders +${Math.round(eb.openBordersBonus * 100)}%`);
  }
  const fam = govFamily(a);
  if (fam !== "none") {
    const share = leaningShare(state, to, fam);
    const bonus = share * eb.leaningBonus;
    if (bonus >= 0.01) {
      mult += bonus;
      parts.push(`${Math.round(share * 100)}% of citizens lean to your government +${Math.round(bonus * 100)}%`);
    }
  }
  return { mult, parts };
}

/** Goods value a civ makes per turn: quantity × quality. */
export function goodsPower(p: Player): number {
  return p.stats.goodsProduced * p.stats.goodsQuality;
}

/**
 * Once per world turn, after the market: grow each civ's home market by its production, and send its goods
 * presence to every met rival, like tourism.
 */
export function processGoodsPresence(state: GameState): void {
  for (const p of state.players) {
    if (!p.alive) continue;
    p.domesticTotal += Math.max(0, p.stats.yields.production) * state.balance.victory.economic.homeProductionWeight;
    const g = goodsPower(p);
    if (g <= 0) continue;
    for (const q of state.players) {
      if (q.id === p.id || !q.alive || !p.met.includes(q.id)) continue;
      p.exportTotals[q.id] = (p.exportTotals[q.id] ?? 0) + g * exportMultiplier(state, p.id, q.id).mult;
    }
  }
}

export function economicTrack(state: GameState, pid: number): VictoryTrack {
  const eb = state.balance.victory.economic;
  const p = state.players[pid];
  const rivals = living(state).filter((q) => q.id !== pid);
  const lines = rivals.map((q) => {
    const v = p.exportTotals[q.id] ?? 0;
    const t = Math.max(eb.minExport + eb.minExportPerTurn * state.turn, q.domesticTotal * eb.threshold);
    return { pid: q.id, label: q.name, value: Math.round(v), target: Math.round(t), ok: v > t };
  });
  const beaten = lines.filter((l) => l.ok).length;
  return {
    kind: "economic",
    progress: meanOf(lines.map((l) => (l.ok ? 1 : ratio(l.value, l.target)))),
    won: rivals.length > 0 && beaten === rivals.length,
    summary: `Your goods lead the market in ${beaten} of ${rivals.length} rivals`,
    lines,
  };
}

// ---------- All ----------

const TRACKS: Record<VictoryKind, (s: GameState, pid: number) => VictoryTrack> = {
  science: scienceTrack,
  culture: cultureTrack,
  religious: religiousTrack,
  domination: dominationTrack,
  economic: economicTrack,
};

export function enabledVictories(state: GameState): VictoryKind[] {
  return VICTORY_KINDS.filter((k) => state.settings.victories.includes(k));
}

export function victoryTrack(state: GameState, pid: number, kind: VictoryKind): VictoryTrack {
  return TRACKS[kind](state, pid);
}

/** Every enabled victory meter for one player. */
export function victoryTracks(state: GameState, pid: number): VictoryTrack[] {
  return enabledVictories(state).map((k) => TRACKS[k](state, pid));
}

/** Highest progress among a player's enabled victories (used by the AI to spot a rival close to winning). */
export function closestVictory(state: GameState, pid: number): VictoryTrack | null {
  let best: VictoryTrack | null = null;
  for (const t of victoryTracks(state, pid)) if (!best || t.progress > best.progress) best = t;
  return best;
}

/**
 * End of each world turn: if any living civ meets a victory, the game ends.
 * Several at once: the one with the higher score wins.
 */
export function checkVictories(state: GameState): void {
  if (state.winner) return;
  const winners: { pid: number; kind: VictoryKind }[] = [];
  for (const p of state.players) {
    if (!p.alive) continue;
    for (const t of victoryTracks(state, p.id)) if (t.won) winners.push({ pid: p.id, kind: t.kind });
  }
  if (!winners.length) return;
  winners.sort((a, b) => state.players[b.pid].stats.score - state.players[a.pid].stats.score);
  const w = winners[0];
  state.winner = { player: w.pid, kind: w.kind, turn: state.turn };
  for (const p of state.players) addEvent(state, p.id, "victory", `${state.players[w.pid].name} won a ${VICTORY_INFO[w.kind].name} victory`);
}
