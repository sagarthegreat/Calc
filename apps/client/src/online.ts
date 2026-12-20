/**
 * Online play (milestone 8): one WebSocket to the game server. The server orders and checks every
 * command; this client applies the same ops to its own copy of the state with the same engine, and
 * asks for the full state if its hash ever differs. No game rules live here.
 */
import { loadGame, stateHash, type Command, type CommandResult, type GameState } from "@epoch/engine";
import { applyOp } from "@epoch/server/ops";
import type { ClientMsg, Op, ServerMsg } from "@epoch/server/protocol";

export type LobbyMsg = Extract<ServerMsg, { t: "lobby" }>;
export type ChatMsg = Extract<ServerMsg, { t: "chat" }>;

export interface OnlineHandlers {
  welcome(): void;
  lobby(l: LobbyMsg): void;
  /** A full state arrived (first one: the game starts or resumes). */
  state(first: boolean): void;
  /** Someone's op was applied; turnBefore tells whether it ended the round. */
  op(by: number, op: Op, turnBefore: number): void;
  chat(c: ChatMsg): void;
  error(msg: string): void;
  /** Connection lost; the client keeps retrying while it has a seat. */
  status(connected: boolean): void;
}

const SESSION_KEY = "epoch-online-session";

export interface Session {
  url: string;
  code: string;
  token: string;
}

export function savedSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as Session | null;
    return s && s.url && s.code && s.token ? s : null;
  } catch {
    return null;
  }
}

export function forgetSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage may be unavailable */
  }
}

/** The page's own server when it was served by one, otherwise a local server. */
export function defaultServerUrl(): string {
  if (servedByGameServer()) return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`;
  return "ws://localhost:8787";
}

/** True when this page came from a game server (so that server is the one to talk to). */
export function servedByGameServer(): boolean {
  return (location.protocol === "http:" || location.protocol === "https:") && !/claude\.ai$|claudeusercontent\.com$/.test(location.hostname);
}

/** Accept "host:port", "http://…" or "ws://…". */
export function normalizeUrl(input: string): string {
  const s = input.trim().replace(/\/+$/, "");
  if (/^wss?:\/\//.test(s)) return s;
  if (/^https:\/\//.test(s)) return "wss://" + s.slice(8);
  if (/^http:\/\//.test(s)) return "ws://" + s.slice(7);
  return "ws://" + s;
}

export class Online {
  code = "";
  seat = -1;
  token = "";
  host = false;
  state: GameState | null = null;
  seq = 0;
  /** Local time the turn timer runs out, or null without a timer. */
  deadline: number | null = null;
  lobby: LobbyMsg | null = null;
  chat: ChatMsg[] = [];
  unread = 0;
  connected = false;
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, (r: CommandResult) => void>();
  private closedByUser = false;
  private retry = 0;

  constructor(
    public url: string,
    private h: OnlineHandlers,
  ) {}

  /** Open the socket and send the first message (create, join or rejoin). */
  open(first: ClientMsg): void {
    this.closedByUser = false;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.h.error(`Cannot reach ${this.url}.`);
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.retry = 0;
      this.h.status(true);
      ws.send(JSON.stringify(first));
    };
    ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)) as ServerMsg);
    ws.onerror = () => {
      if (!this.code) this.h.error(`Cannot reach the game server at ${this.url}. Is it running?`);
    };
    ws.onclose = () => {
      this.connected = false;
      this.ws = null;
      if (this.closedByUser) return;
      this.h.status(false);
      // Keep the seat: come back with the token.
      if (this.token) {
        const wait = Math.min(10_000, 1000 * 2 ** this.retry++);
        setTimeout(() => !this.closedByUser && this.open({ t: "rejoin", code: this.code, token: this.token }), wait);
      }
    };
  }

  send(m: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** Send a command; done runs once the server has accepted or refused it. */
  command(cmd: Command, done: (r: CommandResult) => void): void {
    if (!this.connected) {
      done({ ok: false, error: "Not connected to the game server. Reconnecting…" });
      return;
    }
    const id = this.nextId++;
    this.pending.set(id, done);
    this.send({ t: "cmd", id, cmd });
  }

  /** Seconds left on the turn timer, or null without one. */
  secondsLeft(): number | null {
    return this.deadline === null ? null : Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
  }

  close(leave: boolean): void {
    this.closedByUser = true;
    if (leave) this.send({ t: "leave" });
    forgetSession();
    this.ws?.close();
  }

  private setDeadline(msLeft: number | null): void {
    this.deadline = msLeft === null ? null : Date.now() + msLeft;
  }

  private receive(m: ServerMsg): void {
    switch (m.t) {
      case "welcome":
        this.code = m.code;
        this.seat = m.seat;
        this.token = m.token;
        this.host = m.host;
        try {
          localStorage.setItem(SESSION_KEY, JSON.stringify({ url: this.url, code: this.code, token: this.token }));
        } catch {
          /* storage may be unavailable */
        }
        this.h.welcome();
        return;
      case "lobby":
        this.lobby = m;
        this.h.lobby(m);
        return;
      case "state": {
        const first = !this.state;
        this.state = loadGame(m.state);
        this.seq = m.seq;
        this.setDeadline(m.msLeft);
        this.h.state(first);
        return;
      }
      case "op": {
        if (!this.state) return;
        if (m.seq !== this.seq + 1) {
          // Missed something (a reconnect raced an op): fetch the whole state.
          this.send({ t: "sync" });
          return;
        }
        const before = this.state.turn;
        applyOp(this.state, m.op);
        this.seq = m.seq;
        this.setDeadline(m.msLeft);
        if (stateHash(this.state) !== m.hash) this.send({ t: "sync" });
        if (m.id !== undefined) {
          const done = this.pending.get(m.id);
          this.pending.delete(m.id);
          done?.(m.result ?? { ok: true });
        }
        this.h.op(m.by, m.op, before);
        return;
      }
      case "reject": {
        const done = this.pending.get(m.id);
        this.pending.delete(m.id);
        done?.({ ok: false, error: m.error });
        return;
      }
      case "chat":
        this.chat.push(m);
        if (this.chat.length > 100) this.chat.shift();
        if (m.seat !== this.seat) this.unread++;
        this.h.chat(m);
        return;
      case "error":
        if (/token is not valid|No game with that code/.test(m.error) && this.token) {
          // The saved seat is gone (the server lost the room): stop retrying.
          this.closedByUser = true;
          forgetSession();
          this.token = "";
        }
        this.h.error(m.error);
        return;
    }
  }
}
