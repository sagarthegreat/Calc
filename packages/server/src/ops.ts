/**
 * Applying room ops to a game state. Pure and deterministic: the server and every client run exactly
 * this, in the server's order, so their states stay identical (checked with stateHash).
 */
import { createGame, setSeatHuman, submit, type CommandResult, type GameState, type NewGameOptions } from "@epoch/engine";
import type { Op } from "./protocol";

export function applyOp(state: GameState, op: Op): CommandResult {
  if (op.k === "cmd") return submit(state, op.cmd);
  setSeatHuman(state, op.seat, op.human);
  return { ok: true };
}

/** Rebuild a game from its start options and op log (replays, and checking a room's history). */
export function replay(start: NewGameOptions, log: Op[]): GameState {
  const state = createGame(start);
  for (const op of log) applyOp(state, op);
  return state;
}
