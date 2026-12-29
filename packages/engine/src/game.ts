import { aiAnswerProposal, runAiTurn } from "./ai";
import { GOODS_PROJECT, isGoodsProject } from "./content/projects";
import { makeBalance, type Balance, type DeepPartial } from "./balance";
import { applyCommand, type Command, type CommandResult } from "./commands";
import { CIVS, CIV_BY_ID } from "./content/civs";
import { neighbors } from "./hex";
import { generateMap, isLand } from "./mapgen";
import { makeRng, random, shuffle } from "./rng";
import { emptyStats, processWorldTurn } from "./turn";
import type { GameSettings, GameState, Player } from "./types";
import { createUnit } from "./units";

export const STATE_VERSION = 6;

export interface NewGameOptions extends Partial<GameSettings> {
  seed: number;
  balance?: DeepPartial<Balance>;
}

export function createGame(opts: NewGameOptions): GameState {
  const balance = makeBalance(opts.balance);
  const settings: GameSettings = {
    seed: opts.seed,
    mapSize: opts.mapSize ?? "small",
    numPlayers: opts.numPlayers ?? 4,
    civs: opts.civs ?? [],
    humans: opts.humans ?? [],
    maxTurns: opts.maxTurns ?? balance.victory.maxTurns,
    victories: opts.victories ?? [...balance.victory.kinds],
  };
  const rng = makeRng(settings.seed);
  const { map, starts } = generateMap(balance, settings.mapSize, settings.numPlayers, rng);

  const pool = shuffle(rng, CIVS.map((c) => c.id).filter((id) => !settings.civs.includes(id)));
  const players: Player[] = [];
  for (let i = 0; i < settings.numPlayers; i++) {
    const civId = settings.civs[i] || pool.pop()!; // an empty entry means "random civ" (online lobby seats without a pick)
    const civ = CIV_BY_ID[civId];
    const jitter = () => (random(rng) - 0.5) * 0.3;
    const lean = {
      outlook: clamp(civ.ideology.outlook + jitter(), -1, 1),
      posture: clamp(civ.ideology.posture + jitter(), -1, 1),
    };
    players.push({
      id: i,
      name: civ.name,
      civId,
      color: civ.color,
      isHuman: settings.humans.includes(i),
      alive: true,
      ideology: { ...lean },
      lean,
      gold: balance.city.startingGold,
      faith: 0,
      tech: { current: null, progress: {}, known: {} },
      civics: { current: null, progress: {}, known: {} },
      government: "chiefdom",
      governmentTransition: 0,
      exportShare: balance.goods.defaultExportShare,
      mood: balance.mood.base,
      met: [],
      openBordersTo: [],
      atWarWith: [],
      endedTurn: false,
      exportTotals: {},
      domesticTotal: 0,
      capitalCityId: -1,
      originalCapitalTile: starts[i],
      stats: emptyStats(),
      explored: new Array(map.tiles.length).fill(0),
      warWeariness: 0,
      moodEffects: [],
      generalsCommissioned: 0,
      religion: null,
      influence: 0,
      grievances: {},
      policies: [],
      policyFree: true,
      tierSeen: {},
      betrayals: [],
      monopolies: [],
      tradeRefusals: {},
      navalLog: { raidsMade: 0, raidsSuffered: 0, privateerRaids: 0, blockadeTurns: 0, strikes: 0, intercepts: 0, wingsLost: 0 },
      projects: [],
      shipArrives: -1,
      lifetimeCulture: 0,
      tourismIn: {},
      ai: { refuseTrade: false, tradeWillingness: 0.85 + random(rng) * 0.15, focus: "" },
    });
  }

  const state: GameState = {
    version: STATE_VERSION,
    settings,
    balance,
    rng: rng.rng,
    turn: 1,
    map,
    players,
    cities: [],
    units: [],
    nextCityId: 1,
    nextUnitId: 1,
    trade: [],
    proposals: [],
    wars: [],
    peaceProposals: [],
    religions: [],
    alliances: [],
    allianceProposals: [],
    events: [],
    winner: null,
    wonders: {},
    seaControl: map.seas.map(() => -1),
  };
  for (const p of players) {
    const s = starts[p.id];
    createUnit(state, p.id, "settler", s);
    const n = neighbors(map, s).find((v) => isLand(map.tiles[v]) && !map.tiles[v].mountain) ?? s;
    createUnit(state, p.id, "warband", n);
    createUnit(state, p.id, "scout", n);
  }
  return state;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** True once every living human has ended their turn. */
export function allHumansDone(state: GameState): boolean {
  return state.players.every((p) => !p.alive || !p.isHuman || p.endedTurn);
}

/**
 * Apply a command; if it was the last human's endTurn, run the AI players and process the world turn.
 * This is the entry point for clients (hotseat and simultaneous turns alike).
 */
export function submit(state: GameState, cmd: Command): CommandResult {
  const p = state.players[cmd.player];
  if (p && p.endedTurn && cmd.type !== "cancelEndTurn") return { ok: false, error: "You ended your turn. Take it back to act again." };
  const res = applyCommand(state, cmd);
  if (!res.ok) return res;
  // AI civs answer a trade proposal right away, inside the engine, so every client and the server agree.
  if (cmd.type === "proposeTrade" && !state.players[cmd.to].isHuman && state.proposals.some((x) => x.from === cmd.player && x.to === cmd.to)) {
    const accepted = aiAnswerProposal(state, cmd.to, cmd.player);
    return { ok: true, answer: accepted ? "accepted" : "declined" };
  }
  if (cmd.type === "endTurn" && allHumansDone(state)) finishRound(state);
  return res;
}

/**
 * Hand a seat to the AI or back to a human (online games: a player who leaves).
 * If that leaves every remaining human done, the round finishes.
 */
export function setSeatHuman(state: GameState, pid: number, human: boolean): void {
  const p = state.players[pid];
  if (!p) return;
  p.isHuman = human;
  if (human) {
    if (!state.settings.humans.includes(pid)) state.settings.humans.push(pid);
  } else {
    state.settings.humans = state.settings.humans.filter((x) => x !== pid);
    p.endedTurn = true;
  }
  if (!human && !state.winner && allHumansDone(state)) finishRound(state);
}

/** 32-bit FNV-1a hash of the saved state: clients compare it with the server's to detect drift. */
export function stateHash(state: GameState): number {
  const s = saveGame(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Run AI players, then the world turn. */
export function finishRound(state: GameState): void {
  for (const p of state.players) {
    if (p.alive && !p.isHuman) {
      runAiTurn(state, p.id);
      p.endedTurn = true;
    }
  }
  // Proposals to humans stay pending one turn; stale ones expire.
  state.proposals = state.proposals.filter((x) => state.turn - x.turn < 2);
  state.peaceProposals = state.peaceProposals.filter((x) => state.turn - x.turn < 2);
  state.allianceProposals = state.allianceProposals.filter((x) => state.turn - x.turn < 2);
  processWorldTurn(state);
}

/** Headless step: everyone is AI. */
export function stepTurn(state: GameState): void {
  finishRound(state);
}

export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export function saveGame(state: GameState): string {
  return JSON.stringify(state);
}

export function loadGame(json: string): GameState {
  const s = JSON.parse(json) as GameState;
  if (s.version === 5) migrateV5(s);
  if (s.version !== STATE_VERSION) throw new Error(`Unsupported save version ${s.version}`);
  return s;
}

/** Version 5 kept influence counters per family; version 6 keeps citizens' shares, like religion. */
function migrateV5(s: GameState): void {
  type Old = { influence?: Record<string, number> };
  for (const c of s.cities) {
    const old = (c as unknown as Old).influence ?? {};
    const total = Object.values(old).reduce((a, b) => a + b, 0);
    c.leanings = {};
    if (total > 0) for (const [k, v] of Object.entries(old)) if (v / total >= 0.005) c.leanings[k] = v / total;
    delete (c as unknown as Old).influence;
    c.queue = c.queue.filter((q) => !isGoodsProject(q));
    c.queue.push({ kind: "project", id: GOODS_PROJECT });
    let best = "";
    let bestShare = s.balance.politics?.majorityShare ?? 0.5;
    for (const [k, v] of Object.entries(c.leanings)) if (v > bestShare) [best, bestShare] = [k, v];
    c.preferred = best;
  }
  for (const p of s.players) {
    const o = p as unknown as Record<string, unknown>;
    delete o.philosophy;
    delete o.philosophyDue;
    delete o.tenets;
    delete o.peaceTurns;
    p.ideology = { ...p.lean };
  }
  s.version = 6;
}
