/**
 * The online game server (milestone 8): serves the built client over HTTP and runs rooms over a
 * WebSocket on the same port. Rooms are saved to disk after every round, so a restart resumes them.
 */
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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

export async function startServer(opts: ServerOptions): Promise<GameServer> {
  const now = opts.now ?? Date.now;
  const config = { ...DEFAULT_ROOM_CONFIG, ...opts.room };
  const rooms = new Map<string, Room>();
  const dirty = new Set<Room>();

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
  }

  const save = () => {
    if (!opts.dataDir) return dirty.clear();
    for (const room of dirty) {
      const file = join(opts.dataDir, `${room.code}.json`);
      writeFileSync(file + ".tmp", JSON.stringify(room.snapshot()));
      renameSync(file + ".tmp", file);
    }
    dirty.clear();
  };

  const newCode = (): string => {
    for (;;) {
      const c = Array.from({ length: 5 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
      if (!rooms.has(c)) return c;
    }
  };

  const http: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = (req.url ?? "/").split("?")[0];
    if (url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    if ((url === "/" || url === "/index.html") && opts.clientFile && existsSync(opts.clientFile)) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
      res.end(readFileSync(opts.clientFile));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end(opts.clientFile ? "Not found" : "Game server running. Build the client (pnpm build) to play from this address.");
  });

  const wss = new WebSocketServer({ server: http, maxPayload: 64 * 1024, perMessageDeflate: { threshold: 1024 } });

  wss.on("connection", (ws: WebSocket) => {
    const conn: Conn = {
      send: (msg: ServerMsg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    let room: Room | null = null;

    ws.on("message", (data) => {
      let msg: ClientMsg;
      try {
        msg = JSON.parse(String(data)) as ClientMsg;
      } catch {
        return conn.send({ t: "error", error: "Bad message." });
      }
      try {
        handle(msg);
      } catch (e) {
        conn.send({ t: "error", error: `Server error: ${(e as Error).message}` });
      }
      save();
    });
    ws.on("close", () => {
      room?.detach(conn);
      save();
    });

    function handle(msg: ClientMsg): void {
      switch (msg.t) {
        case "create": {
          if (room) return conn.send({ t: "error", error: "Already in a game." });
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

  const timer = setInterval(() => {
    for (const r of rooms.values()) r.tick();
    save();
  }, opts.tickMs ?? 1000);

  await new Promise<void>((resolve) => http.listen(opts.port, opts.host ?? "0.0.0.0", resolve));
  const addr = http.address();
  const port = typeof addr === "object" && addr ? addr.port : opts.port;

  return {
    port,
    rooms,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(timer);
        save();
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => http.close(() => resolve()));
      }),
  };
}
