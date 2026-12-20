/**
 * One online game (milestone 8): lobby seats, the authoritative state, the ordered op log, the turn
 * timer and reconnects. No sockets here: a connection is anything with send(), and time comes from
 * a clock, so the whole room can be tested without a network.
 */
import { randomBytes } from "node:crypto";
import { CIV_BY_ID, createGame, loadGame, saveGame, stateHash, type Command, type GameState, type NewGameOptions } from "@epoch/engine";
import { applyOp } from "./ops";
import type { OnlineGameOptions, Op, SeatInfo, ServerMsg } from "./protocol";

export interface Conn {
  send(msg: ServerMsg): void;
}

export interface RoomConfig {
  /** A disconnected player's turn ends this long after every connected player has ended theirs. */
  graceMs: number;
  maxChat: number;
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = { graceMs: 30_000, maxChat: 50 };

interface Seat {
  name: string;
  civ: string;
  token: string;
  conn: Conn | null;
  ai: boolean;
  /** When the seat's connection dropped (ms), or null while connected or empty. */
  droppedAt: number | null;
}

interface ChatLine {
  seat: number;
  name: string;
  text: string;
  at: number;
}

/** Everything needed to restore a room after a server restart. */
export interface RoomSnapshot {
  code: string;
  options: OnlineGameOptions;
  seats: { name: string; civ: string; token: string; ai: boolean }[];
  start: NewGameOptions | null;
  log: Op[];
  state: string | null;
  deadline: number | null;
  chat: ChatLine[];
  /** Last time anyone joined, acted or chatted (ms). */
  lastActive?: number;
}

export type Joined = { ok: true; seat: number; token: string } | { ok: false; error: string };

export class Room {
  readonly code: string;
  readonly options: OnlineGameOptions;
  state: GameState | null = null;
  /** The options createGame was called with; with the log, they rebuild the game. */
  start: NewGameOptions | null = null;
  log: Op[] = [];
  deadline: number | null = null;
  /** Last time anyone joined, acted or chatted (ms); the server forgets long-idle rooms. */
  lastActive: number;
  private seats: Seat[];
  private chat: ChatLine[] = [];
  /** Lobby watchers and seated players by connection. */
  private conns = new Map<Conn, number>();
  /** Called whenever the room changed in a way worth saving. */
  onChange: () => void = () => {};

  constructor(
    code: string,
    options: OnlineGameOptions,
    private now: () => number = Date.now,
    private config: RoomConfig = DEFAULT_ROOM_CONFIG,
  ) {
    this.code = code;
    this.lastActive = now();
    const numPlayers = Math.max(2, Math.min(8, Math.floor(options.numPlayers)));
    const humanSeats = Math.max(1, Math.min(numPlayers, Math.floor(options.humanSeats)));
    this.options = { ...options, numPlayers, humanSeats, turnSeconds: Math.max(0, Math.floor(options.turnSeconds ?? 0)) };
    this.seats = Array.from({ length: humanSeats }, () => ({ name: "", civ: "", token: "", conn: null, ai: false, droppedAt: null }));
  }

  get started(): boolean {
    return this.state !== null;
  }

  /** Take the first free seat (the creator gets seat 0, the host). */
  join(conn: Conn, name: string): Joined {
    if (this.started) {
      // After the start, joining with your seat's name takes the seat back if it is not connected
      // (a new browser, device or server address has no stored seat token).
      const want = cleanName(name, -1).toLowerCase();
      const seat = this.seats.findIndex((s) => s.token && !s.ai && s.name.toLowerCase() === want);
      if (seat < 0) return { ok: false, error: "This game has already started. Join with the same name you used before to take your seat back." };
      if (this.seats[seat].conn) return { ok: false, error: "That player is connected right now." };
      this.attach(conn, seat);
      return { ok: true, seat, token: this.seats[seat].token };
    }
    const seat = this.seats.findIndex((s) => !s.token);
    if (seat < 0) return { ok: false, error: "The game is full." };
    const s = this.seats[seat];
    // Names are unique within a game, so a name can identify a seat later.
    let n = cleanName(name, seat);
    const base = n;
    for (let k = 2; this.seats.some((x, i) => i !== seat && x.token && x.name.toLowerCase() === n.toLowerCase()); k++) n = `${base} ${k}`;
    s.name = n;
    s.token = randomBytes(16).toString("hex");
    this.attach(conn, seat);
    return { ok: true, seat, token: s.token };
  }

  /** Come back to a seat with its token (after a reload, a dropped connection or a server restart). */
  rejoin(conn: Conn, token: string): Joined {
    const seat = this.seats.findIndex((s) => s.token && s.token === token);
    if (seat < 0) return { ok: false, error: "That seat token is not valid for this game." };
    this.attach(conn, seat);
    return { ok: true, seat, token };
  }

  private attach(conn: Conn, seat: number): void {
    const s = this.seats[seat];
    if (s.conn && s.conn !== conn) {
      s.conn.send({ t: "error", error: "This seat was opened somewhere else." });
      this.conns.delete(s.conn);
    }
    s.conn = conn;
    s.droppedAt = null;
    this.lastActive = this.now();
    this.conns.set(conn, seat);
    conn.send({ t: "welcome", code: this.code, seat, token: s.token, host: seat === 0 });
    for (const c of this.chat) conn.send({ t: "chat", ...c });
    if (this.state) this.sendState(conn);
    this.broadcastLobby();
    this.onChange();
  }

  /** The connection closed. */
  detach(conn: Conn): void {
    const seat = this.conns.get(conn);
    this.conns.delete(conn);
    if (seat === undefined) return;
    const s = this.seats[seat];
    if (s.conn !== conn) return;
    s.conn = null;
    s.droppedAt = this.now();
    // In the lobby, a player who leaves frees the seat.
    if (!this.started && seat !== 0) {
      s.name = "";
      s.civ = "";
      s.token = "";
      s.droppedAt = null;
    }
    this.broadcastLobby();
  }

  seatOf(conn: Conn): number | undefined {
    return this.conns.get(conn);
  }

  pick(seat: number, civ: string): string | null {
    if (this.started) return "The game has started.";
    if (civ && !CIV_BY_ID[civ]) return "No such civ.";
    if (civ && this.seats.some((s, i) => i !== seat && s.civ === civ)) return "Another player picked that civ.";
    this.seats[seat].civ = civ;
    this.broadcastLobby();
    return null;
  }

  /** The host starts the game. Seats nobody took are played by the AI. */
  begin(seat: number): string | null {
    if (seat !== 0) return "Only the host can start the game.";
    if (this.started) return "The game has already started.";
    const humans = this.seats.map((s, i) => (s.token ? i : -1)).filter((i) => i >= 0);
    this.start = {
      seed: this.options.seed ?? Math.floor(Math.random() * 1e9),
      mapSize: this.options.mapSize ?? "small",
      numPlayers: this.options.numPlayers,
      civs: this.seats.map((s) => s.civ),
      humans,
      victories: this.options.victories,
    };
    this.state = createGame(this.start);
    this.log = [];
    this.resetDeadline();
    for (const conn of this.conns.keys()) this.sendState(conn);
    this.broadcastLobby();
    this.onChange();
    return null;
  }

  /** A player's command. The seat, not the message, decides who it is for. */
  command(seat: number, id: number, cmd: Command): void {
    const conn = this.seats[seat]?.conn;
    if (!this.state) return conn?.send({ t: "reject", id, error: "The game has not started." });
    if (this.seats[seat].ai) return conn?.send({ t: "reject", id, error: "Your seat is played by the AI." });
    const res = this.apply({ k: "cmd", cmd: { ...cmd, player: seat } as Command }, seat, id);
    if (!res.ok) conn?.send({ t: "reject", id, error: res.error ?? "Not allowed" });
  }

  /** Hand a seat to the AI for good (the player left). */
  leave(seat: number): void {
    if (!this.state || this.seats[seat].ai) return;
    this.seats[seat].ai = true;
    this.apply({ k: "seat", seat, human: false }, seat);
    this.broadcastLobby();
  }

  say(seat: number, text: string): void {
    const t = text.replace(/\s+/g, " ").trim().slice(0, 300);
    if (!t) return;
    const line = { seat, name: this.seats[seat].name, text: t, at: this.now() };
    this.lastActive = line.at;
    this.chat.push(line);
    if (this.chat.length > this.config.maxChat) this.chat.shift();
    this.broadcast({ t: "chat", ...line });
  }

  sendState(conn: Conn): void {
    if (!this.state) return;
    conn.send({ t: "state", state: saveGame(this.state), seq: this.log.length, hash: stateHash(this.state), msLeft: this.msLeft() });
  }

  /**
   * Time passing: end the turns of players who ran out of time, and of disconnected players once
   * everyone connected has ended theirs. Call about once a second.
   */
  tick(): void {
    const st = this.state;
    if (!st || st.winner) return;
    const now = this.now();
    const waiting = () => this.seats.map((_, i) => i).filter((i) => st.players[i].alive && st.players[i].isHuman && !st.players[i].endedTurn);
    if (this.deadline !== null && now >= this.deadline) {
      const turn = st.turn;
      for (const i of waiting()) {
        if (st.turn !== turn) break;
        this.apply({ k: "cmd", cmd: { type: "endTurn", player: i } }, i);
      }
      return;
    }
    const left = waiting();
    if (!left.length) return;
    const connectedWaiting = left.filter((i) => this.seats[i].conn);
    const anyoneHere = this.seats.some((s) => s.conn);
    if (connectedWaiting.length || !anyoneHere) return;
    if (left.every((i) => (this.seats[i].droppedAt ?? now) + this.config.graceMs <= now)) {
      const turn = st.turn;
      for (const i of left) {
        if (st.turn !== turn) break;
        this.apply({ k: "cmd", cmd: { type: "endTurn", player: i } }, i);
      }
    }
  }

  private apply(op: Op, by: number, id?: number) {
    const st = this.state!;
    const turn = st.turn;
    const res = applyOp(st, op);
    if (!res.ok) return res;
    this.log.push(op);
    const roundOver = st.turn !== turn;
    if (roundOver) this.resetDeadline();
    const hash = stateHash(st);
    for (const [conn, seat] of this.conns) {
      conn.send({ t: "op", seq: this.log.length, by, op, hash, msLeft: this.msLeft(), ...(seat === by && id !== undefined ? { id, result: res } : {}) });
    }
    this.lastActive = this.now();
    // Every op is saved (the server batches the writes), so a restart mid-turn loses nothing.
    this.onChange();
    return res;
  }

  /** Time left on the turn timer; clocks differ, so clients get a duration, not a time. */
  msLeft(): number | null {
    return this.deadline === null ? null : Math.max(0, this.deadline - this.now());
  }

  private resetDeadline(): void {
    const s = this.options.turnSeconds ?? 0;
    this.deadline = s > 0 && this.state && !this.state.winner ? this.now() + s * 1000 : null;
  }

  lobby(): ServerMsg {
    const seats: SeatInfo[] = this.seats.map((s, i) => ({ seat: i, name: s.name, civ: s.civ, connected: !!s.conn, ai: s.ai }));
    return {
      t: "lobby",
      code: this.code,
      started: this.started,
      numPlayers: this.options.numPlayers,
      humanSeats: this.options.humanSeats,
      turnSeconds: this.options.turnSeconds ?? 0,
      seats,
    };
  }

  private broadcastLobby(): void {
    this.broadcast(this.lobby());
  }

  private broadcast(msg: ServerMsg): void {
    for (const conn of this.conns.keys()) conn.send(msg);
  }

  /** Whether the game has ended. */
  get finished(): boolean {
    return !!this.state?.winner;
  }

  /** Nobody is connected (the server may unload or forget the room). */
  get empty(): boolean {
    return this.conns.size === 0;
  }

  snapshot(): RoomSnapshot {
    return {
      code: this.code,
      options: this.options,
      seats: this.seats.map((s) => ({ name: s.name, civ: s.civ, token: s.token, ai: s.ai })),
      start: this.start,
      log: this.log,
      state: this.state ? saveGame(this.state) : null,
      deadline: this.deadline,
      chat: this.chat,
      lastActive: this.lastActive,
    };
  }

  static restore(snap: RoomSnapshot, now: () => number = Date.now, config: RoomConfig = DEFAULT_ROOM_CONFIG): Room {
    const r = new Room(snap.code, snap.options, now, config);
    r.seats = snap.seats.map((s) => ({ ...s, conn: null, droppedAt: s.token ? now() : null }));
    r.start = snap.start;
    r.log = snap.log;
    r.state = snap.state ? loadGame(snap.state) : null;
    r.chat = snap.chat ?? [];
    r.lastActive = snap.lastActive ?? now();
    // A restart gives everyone a fresh timer.
    r.deadline = null;
    if (r.state) r.resetDeadline();
    return r;
  }
}

function cleanName(name: string, seat: number): string {
  const n = String(name ?? "").replace(/[^\p{L}\p{N} _.'-]/gu, "").trim().slice(0, 24);
  return n || `Player ${seat + 1}`;
}
