/**
 * The online game server (milestone 8): serves the built client over HTTP and runs rooms over a
 * WebSocket on the same port. Rooms are saved to disk every few seconds while they change, so a
 * restart or redeploy resumes them.
 */
import { randomInt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import type { ClientMsg, ServerMsg } from "./protocol";
import { DEFAULT_ROOM_CONFIG, Room, type Conn, type RoomConfig, type RoomSnapshot } from "./room";

export interface ServerOptions {
  port: number;
  host?: string;
  /** Folder for saved rooms; omit to keep rooms in memory only. */
  dataDir?: string;
  /** The built client (apps/client/dist/index.html) to serve at "/"; omit to serve nothing. */
  clientFile?: string;
  /** If set, hosting a new game needs this password (joining only needs the game code). */
  password?: string;
  /** Most rooms kept at once; hosting is refused beyond it. */
  maxRooms?: number;
  /** Rooms nobody has touched for this long are deleted (lobbies that never started: lobbyTtlMs). */
  roomTtlMs?: number;
  lobbyTtlMs?: number;
  /** Most messages a connection may send per second before they are dropped. */
  msgsPerSecond?: number;
  /** Keepalive ping interval: hosting proxies close silent sockets, and dead ones are found this way. */
  pingMs?: number;
  /** A changed room is written at most this often. */
  saveEveryMs?: number;
  room?: Partial<RoomConfig>;
  tickMs?: number;
  now?: () => number;
}

export interface GameServer {
  port: number;
  rooms: Map<string, Room>;
  close(): Promise<void>;
}

const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DAY = 24 * 3600 * 1000;

export async function startServer(opts: ServerOptions): Promise<GameServer> {
  const now = opts.now ?? Date.now;
  const config = { ...DEFAULT_ROOM_CONFIG, ...opts.room };
  const maxRooms = opts.maxRooms ?? 100;
  const roomTtl = opts.roomTtlMs ?? 30 * DAY;
  const lobbyTtl = opts.lobbyTtlMs ?? DAY;
  const rate = opts.msgsPerSecond ?? 30;
  const saveEvery = opts.saveEveryMs ?? 2000;
  const rooms = new Map<string, Room>();
  const dirty = new Set<Room>();
  const savedAt = new Map<Room, number>();

  const watch = (room: Room) => {
    room.onChange = () => dirty.add(room);
    rooms.set(room.code, room);
  };

  if (opts.dataDir) {
    mkdirSync(opts.dataDir, { recursive: true });
    for (const f of readdirSync(opts.dataDir)) {
      if (!f.endsWith(".json")) continue;
      try {
        watch(Room.restore(JSON.parse(readFileSync(join(opts.dataDir, f), "utf8")) as RoomSnapshot, now, config));
      } catch (e) {
        console.warn(`Skipped saved room ${f}: ${(e as Error).message}`);
      }
    }
    if (rooms.size) console.log(`Restored ${rooms.size} saved game(s).`);
  }

  /** Write changed rooms; force writes everything now (shutdown). */
  const save = (force = false) => {
    if (!opts.dataDir) return dirty.clear();
    const t = now();
    for (const room of [...dirty]) {
      if (!force && t - (savedAt.get(room) ?? 0) < saveEvery) continue;
      const file = join(opts.dataDir, `${room.code}.json`);
      try {
        writeFileSync(file + ".tmp", JSON.stringify(room.snapshot()));
        renameSync(file + ".tmp", file);
        savedAt.set(room, t);
        dirty.delete(room);
      } catch (e) {
        console.error(`Could not save game ${room.code}: ${(e as Error).message}`);
      }
    }
  };

  /** Forget rooms nobody is in that have been idle too long. */
  const sweep = () => {
    const t = now();
    for (const room of [...rooms.values()]) {
      if (!room.empty) continue;
      const ttl = room.started ? roomTtl : lobbyTtl;
      if (t - room.lastActive < ttl) continue;
      rooms.delete(room.code);
      dirty.delete(room);
      savedAt.delete(room);
      if (opts.dataDir) {
        try {
          unlinkSync(join(opts.dataDir, `${room.code}.json`));
        } catch {
          /* already gone */
        }
      }
    }
  };

  const newCode = (): string => {
    for (;;) {
      const c = Array.from({ length: 5 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
      if (!rooms.has(c)) return c;
    }
  };

  const passwordOk = (given: unknown): boolean => {
    if (!opts.password) return true;
    const a = Buffer.from(String(given ?? ""));
    const b = Buffer.from(opts.password);
    return a.length === b.length && timingSafeEqual(a, b);
  };

  const http: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = (req.url ?? "/").split("?")[0];
    if (url === "/health") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    if ((url === "/" || url === "/index.html") && opts.clientFile && existsSync(opts.clientFile)) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff" });
      res.end(readFileSync(opts.clientFile));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end(opts.clientFile ? "Not found" : "Game server running. Build the client (pnpm build) to play from this address.");
  });

  const wss = new WebSocketServer({ server: http, maxPayload: 64 * 1024, perMessageDeflate: { threshold: 1024 } });
  const alive = new WeakMap<WebSocket, boolean>();

  wss.on("connection", (ws: WebSocket) => {
    const conn: Conn = {
      send: (msg: ServerMsg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    let room: Room | null = null;
    let windowStart = now();
    let inWindow = 0;
    let warned = false;
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));

    ws.on("message", (data) => {
      // Flood guard: drop messages beyond the per-second budget.
      const t = now();
      if (t - windowStart >= 1000) {
        windowStart = t;
        inWindow = 0;
        warned = false;
      }
      if (++inWindow > rate) {
        if (!warned) conn.send({ t: "error", error: "Too many messages; slow down." });
        warned = true;
        return;
      }
      let msg: ClientMsg;
      try {
        msg = JSON.parse(String(data)) as ClientMsg;
      } catch {
        return conn.send({ t: "error", error: "Bad message." });
      }
      try {
        handle(msg);
      } catch (e) {
        console.error(e);
        conn.send({ t: "error", error: `Server error: ${(e as Error).message}` });
      }
    });
    ws.on("close", () => {
      room?.detach(conn);
    });

    function handle(msg: ClientMsg): void {
      switch (msg.t) {
        case "create": {
          if (room) return conn.send({ t: "error", error: "Already in a game." });
          if (!passwordOk(msg.password)) return conn.send({ t: "error", error: opts.password && msg.password ? "Wrong server password." : "This server needs a password to host a game." });
          if (rooms.size >= maxRooms) sweep();
          if (rooms.size >= maxRooms) return conn.send({ t: "error", error: "This server has too many games right now. Try again later." });
          const game = msg.game ?? { numPlayers: 4, humanSeats: 2 };
          room = new Room(newCode(), game, now, config);
          watch(room);
          room.join(conn, msg.name);
          if (msg.civ) room.pick(0, msg.civ);
          room.onChange();
          return;
        }
        case "join":
        case "rejoin": {
          if (room) return conn.send({ t: "error", error: "Already in a game." });
          const r = rooms.get(String(msg.code ?? "").toUpperCase().trim());
          if (!r) return conn.send({ t: "error", error: "No game with that code." });
          const res = msg.t === "join" ? r.join(conn, msg.name) : r.rejoin(conn, msg.token);
          if (!res.ok) return conn.send({ t: "error", error: res.error });
          room = r;
          return;
        }
      }
      const seat = room?.seatOf(conn);
      if (!room || seat === undefined) return conn.send({ t: "error", error: "Join a game first." });
      switch (msg.t) {
        case "pick": {
          const err = room.pick(seat, String(msg.civ ?? ""));
          if (err) conn.send({ t: "error", error: err });
          return;
        }
        case "start": {
          const err = room.begin(seat);
          if (err) conn.send({ t: "error", error: err });
          return;
        }
        case "cmd":
          if (!msg.cmd || typeof msg.cmd !== "object" || typeof msg.cmd.type !== "string") return conn.send({ t: "error", error: "Bad command." });
          room.command(seat, Number(msg.id) || 0, msg.cmd);
          return;
        case "sync":
          room.sendState(conn);
          return;
        case "chat":
          room.say(seat, String(msg.text ?? ""));
          return;
        case "leave":
          room.leave(seat);
          room.detach(conn);
          room = null;
          return;
        default:
          conn.send({ t: "error", error: "Unknown message." });
      }
    }
  });

  let ticks = 0;
  const timer = setInterval(() => {
    for (const r of rooms.values()) r.tick();
    save();
    if (++ticks % 600 === 0) sweep();
  }, opts.tickMs ?? 1000);

  // Keepalive: ping every socket; one that did not answer the last ping is dead.
  const pinger = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, opts.pingMs ?? 30_000);

  await new Promise<void>((resolve) => http.listen(opts.port, opts.host ?? "0.0.0.0", resolve));
  const addr = http.address();
  const port = typeof addr === "object" && addr ? addr.port : opts.port;

  return {
    port,
    rooms,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(timer);
        clearInterval(pinger);
        save(true);
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => http.close(() => resolve()));
      }),
  };
}
