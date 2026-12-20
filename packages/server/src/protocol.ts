/**
 * Wire protocol for online games (milestone 8). JSON text frames over one WebSocket.
 *
 * The server owns the game: it validates every command with the engine, puts all of them in one
 * order, and broadcasts each accepted one as an "op". Clients apply the same ops to their copy of
 * the state with the same deterministic engine, then compare the server's state hash and ask for
 * a full state if they drifted. Everyone plays the turn at the same time (simultaneous turns).
 */
import type { Command, CommandResult } from "@epoch/engine";

/** Options the host picks for a new online game. */
export interface OnlineGameOptions {
  seed?: number;
  mapSize?: string;
  /** Total civs, humans and AI. */
  numPlayers: number;
  /** Seats for humans (the host takes seat 0); the rest are AI. */
  humanSeats: number;
  victories?: string[];
  /** Turn timer in seconds; 0 means no timer. */
  turnSeconds?: number;
}

/** One entry of the room's ordered log. Replaying the log on the start options rebuilds the game exactly. */
export type Op =
  | { k: "cmd"; cmd: Command }
  /** A seat handed to the AI (the player left) or back to a human. */
  | { k: "seat"; seat: number; human: boolean };

export interface SeatInfo {
  seat: number;
  name: string;
  /** Civ the player picked in the lobby; "" means random. */
  civ: string;
  connected: boolean;
  /** Seat played by the AI after its player left. */
  ai: boolean;
}

export type ClientMsg =
  /** password: only needed when the server was started with one. */
  | { t: "create"; name: string; game: OnlineGameOptions; civ?: string; password?: string }
  | { t: "join"; code: string; name: string }
  | { t: "rejoin"; code: string; token: string }
  | { t: "pick"; civ: string }
  | { t: "start" }
  /** id is the client's own number for the command, echoed back with the result. */
  | { t: "cmd"; id: number; cmd: Command }
  | { t: "sync" }
  | { t: "chat"; text: string }
  /** Hand my seat to the AI and leave the game. */
  | { t: "leave" };

export type ServerMsg =
  | { t: "welcome"; code: string; seat: number; token: string; host: boolean }
  | { t: "lobby"; code: string; started: boolean; numPlayers: number; humanSeats: number; turnSeconds: number; seats: SeatInfo[] }
  /** Full state, sent on joining, on request and after drift. seq = ops applied so far; msLeft = turn timer. */
  | { t: "state"; state: string; seq: number; hash: number; msLeft: number | null }
  /** One accepted op, in order. id and result are only filled in for the sender. */
  | { t: "op"; seq: number; by: number; op: Op; hash: number; msLeft: number | null; id?: number; result?: CommandResult }
  /** A command the engine refused; only the sender gets it. */
  | { t: "reject"; id: number; error: string }
  | { t: "chat"; seat: number; name: string; text: string; at: number }
  | { t: "error"; error: string };
