import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import type { ClientMsg, ServerMsg } from "../src/protocol";
import { startServer, type GameServer } from "../src/server";

/** A real socket client that queues messages and lets a test wait for one. */
class Sock {
  ws: WebSocket;
  inbox: ServerMsg[] = [];
  private waiters: { f: (m: ServerMsg) => boolean; res: (m: ServerMsg) => void }[] = [];
  constructor(port: number) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}`);
    this.ws.on("message", (d) => {
      const m = JSON.parse(String(d)) as ServerMsg;
      const w = this.waiters.find((x) => x.f(m));
      if (w) {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        w.res(m);
      } else this.inbox.push(m);
    });
  }
  open(): Promise<void> {
    return new Promise((res, rej) => {
      this.ws.once("open", () => res());
      this.ws.once("error", rej);
    });
  }
  send(m: ClientMsg): void {
    this.ws.send(JSON.stringify(m));
  }
  wait<T extends ServerMsg["t"]>(t: T, f: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true): Promise<Extract<ServerMsg, { t: T }>> {
    const pred = (m: ServerMsg) => m.t === t && f(m as Extract<ServerMsg, { t: T }>);
    const k = this.inbox.findIndex(pred);
    if (k >= 0) return Promise.resolve(this.inbox.splice(k, 1)[0] as Extract<ServerMsg, { t: T }>);
    return new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error(`timed out waiting for ${t}`)), 10_000);
      this.waiters.push({ f: pred, res: (m) => (clearTimeout(timer), res(m as Extract<ServerMsg, { t: T }>)) });
    });
  }
  close(): void {
    this.ws.close();
  }
}

let server: GameServer | null = null;
let dir = "";
afterEach(async () => {
  await server?.close();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = "";
});

describe("game server over WebSockets", () => {
  it("hosts, joins, plays a round, serves the client and resumes after a restart", async () => {
    dir = mkdtempSync(join(tmpdir(), "epoch-srv-"));
    const page = join(dir, "index.html");
    writeFileSync(page, "<!DOCTYPE html><title>client</title>");
    const data = join(dir, "saves");
    server = await startServer({ port: 0, host: "127.0.0.1", dataDir: data, clientFile: page, tickMs: 50 });
    const port = server.port;

    const html = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
    expect(html).toContain("<title>client</title>");
    expect(await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.json())).toMatchObject({ ok: true });

    const a = new Sock(port);
    await a.open();
    a.send({ t: "create", name: "Ana", game: { seed: 4, numPlayers: 3, humanSeats: 2 } });
    const wa = await a.wait("welcome");
    expect(wa).toMatchObject({ seat: 0, host: true });

    const b = new Sock(port);
    await b.open();
    b.send({ t: "join", code: wa.code.toLowerCase(), name: "Ben" });
    const wb = await b.wait("welcome");
    expect(wb.seat).toBe(1);

    b.send({ t: "start" });
    expect((await b.wait("error")).error).toMatch(/host/);
    a.send({ t: "start" });
    const sa = await a.wait("state");
    const sb = await b.wait("state");
    expect(sa.hash).toBe(sb.hash);

    a.send({ t: "cmd", id: 1, cmd: { type: "endTurn", player: 0 } });
    expect(await a.wait("op", (m) => m.id === 1)).toMatchObject({ seq: 1, result: { ok: true } });
    b.send({ t: "cmd", id: 1, cmd: { type: "endTurn", player: 1 } });
    const op2 = await a.wait("op", (m) => m.seq === 2);
    expect(op2.by).toBe(1);
    expect(op2.id).toBeUndefined();

    a.send({ t: "chat", text: "good game" });
    expect(await b.wait("chat")).toMatchObject({ name: "Ana", text: "good game" });

    // Bad input is answered, not fatal.
    a.ws.send("not json");
    expect((await a.wait("error")).error).toMatch(/Bad message/);

    // Restart: the room comes back from disk and a player rejoins with their token.
    a.close();
    b.close();
    await server.close();
    expect(readdirSync(data)).toContain(`${wa.code}.json`);
    server = await startServer({ port: 0, host: "127.0.0.1", dataDir: data, tickMs: 50 });
    const b2 = new Sock(server.port);
    await b2.open();
    b2.send({ t: "rejoin", code: wa.code, token: wb.token });
    expect((await b2.wait("welcome")).seat).toBe(1);
    const s2 = await b2.wait("state");
    expect(s2.seq).toBe(2);
    expect(JSON.parse(s2.state).turn).toBe(2);
    b2.close();
  }, 30_000);

  it("refuses unknown codes and bad tokens", async () => {
    server = await startServer({ port: 0, host: "127.0.0.1", tickMs: 50 });
    const c = new Sock(server.port);
    await c.open();
    c.send({ t: "join", code: "ZZZZZ", name: "X" });
    expect((await c.wait("error")).error).toMatch(/No game/);
    c.send({ t: "cmd", id: 1, cmd: { type: "endTurn", player: 0 } });
    expect((await c.wait("error")).error).toMatch(/Join a game/);
    c.close();
  });

  it("needs the server password to host, if one is set", async () => {
    server = await startServer({ port: 0, host: "127.0.0.1", tickMs: 50, password: "pw" });
    const c = new Sock(server.port);
    await c.open();
    c.send({ t: "create", name: "A", game: { numPlayers: 3, humanSeats: 2 } });
    expect((await c.wait("error")).error).toMatch(/needs a password/);
    c.send({ t: "create", name: "A", game: { numPlayers: 3, humanSeats: 2 }, password: "nope" });
    expect((await c.wait("error")).error).toMatch(/Wrong/);
    c.send({ t: "create", name: "A", game: { numPlayers: 3, humanSeats: 2 }, password: "pw" });
    const w = await c.wait("welcome");
    // Joining needs only the code.
    const d = new Sock(server.port);
    await d.open();
    d.send({ t: "join", code: w.code, name: "B" });
    expect((await d.wait("welcome")).seat).toBe(1);
    c.close();
    d.close();
  });

  it("caps the number of games and forgets idle lobbies to make room", async () => {
    let t = 1_000_000;
    server = await startServer({ port: 0, host: "127.0.0.1", tickMs: 50, maxRooms: 1, lobbyTtlMs: 60_000, now: () => t });
    const a = new Sock(server.port);
    await a.open();
    a.send({ t: "create", name: "A", game: { numPlayers: 3, humanSeats: 2 } });
    await a.wait("welcome");
    a.close();
    await new Promise((r) => setTimeout(r, 100));
    const b = new Sock(server.port);
    await b.open();
    b.send({ t: "create", name: "B", game: { numPlayers: 3, humanSeats: 2 } });
    expect((await b.wait("error")).error).toMatch(/too many games/);
    t += 61_000;
    b.send({ t: "create", name: "B", game: { numPlayers: 3, humanSeats: 2 } });
    expect((await b.wait("welcome")).seat).toBe(0);
    expect(server.rooms.size).toBe(1);
    b.close();
  });

  it("drops a flood of messages", async () => {
    server = await startServer({ port: 0, host: "127.0.0.1", tickMs: 50, msgsPerSecond: 5 });
    const c = new Sock(server.port);
    await c.open();
    for (let k = 0; k < 12; k++) c.send({ t: "sync" });
    expect((await c.wait("error", (m) => /Too many/.test(m.error))).error).toMatch(/slow down/);
    c.close();
  });

  it("saves moves made in the middle of a turn", async () => {
    dir = mkdtempSync(join(tmpdir(), "epoch-srv-"));
    server = await startServer({ port: 0, host: "127.0.0.1", tickMs: 50, dataDir: dir });
    const a = new Sock(server.port);
    await a.open();
    a.send({ t: "create", name: "A", game: { seed: 2, numPlayers: 3, humanSeats: 2 } });
    const w = await a.wait("welcome");
    const b = new Sock(server.port);
    await b.open();
    b.send({ t: "join", code: w.code, name: "B" });
    await b.wait("welcome");
    a.send({ t: "start" });
    await a.wait("state");
    a.send({ t: "cmd", id: 1, cmd: { type: "endTurn", player: 0 } });
    await a.wait("op", (m) => m.id === 1);
    a.close();
    b.close();
    await server.close();
    server = await startServer({ port: 0, host: "127.0.0.1", tickMs: 50, dataDir: dir });
    const room = server.rooms.get(w.code)!;
    expect(room.log.length).toBe(1);
    expect(room.state!.turn).toBe(1);
    expect(room.state!.players[0].endedTurn).toBe(true);
  });
});

