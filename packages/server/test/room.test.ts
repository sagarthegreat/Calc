import { describe, expect, it } from "vitest";
import { availableResearch, CIVS, loadGame, stateHash, type GameState } from "@epoch/engine";
import { applyOp, replay } from "../src/ops";
import type { ServerMsg } from "../src/protocol";
import { Room, type Conn } from "../src/room";

/** A fake client: records messages and keeps its own copy of the state by applying ops, as the real client does. */
class Client implements Conn {
  msgs: ServerMsg[] = [];
  state: GameState | null = null;
  seq = 0;
  drift = 0;
  send(m: ServerMsg): void {
    this.msgs.push(m);
    if (m.t === "state") {
      this.state = loadGame(m.state);
      this.seq = m.seq;
    } else if (m.t === "op" && this.state) {
      applyOp(this.state, m.op);
      this.seq = m.seq;
      if (stateHash(this.state) !== m.hash) this.drift++;
    }
  }
  last<T extends ServerMsg["t"]>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    return [...this.msgs].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
  }
}

function setup(humanSeats = 2, turnSeconds = 0) {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const room = new Room("ABCDE", { seed: 7, numPlayers: 4, humanSeats, turnSeconds }, clock.now, { graceMs: 30_000, maxChat: 50 });
  const a = new Client();
  const b = new Client();
  return { room, a, b, clock };
}

describe("lobby", () => {
  it("gives the creator seat 0 as host and the next player seat 1; a full room refuses more", () => {
    const { room, a, b } = setup(2);
    const ra = room.join(a, "Ana");
    const rb = room.join(b, "Ben");
    expect(ra).toMatchObject({ ok: true, seat: 0 });
    expect(rb).toMatchObject({ ok: true, seat: 1 });
    expect(a.last("welcome")?.host).toBe(true);
    expect(b.last("welcome")?.host).toBe(false);
    expect(room.join(new Client(), "Cy")).toMatchObject({ ok: false });
    expect(a.last("lobby")?.seats.map((s) => s.name)).toEqual(["Ana", "Ben"]);
  });

  it("civ picks must be unique; only the host can start; empty seats become AI", () => {
    const { room, a, b } = setup(3);
    room.join(a, "Ana");
    room.join(b, "Ben");
    const civ = CIVS[2].id;
    expect(room.pick(0, civ)).toBeNull();
    expect(room.pick(1, civ)).not.toBeNull();
    expect(room.begin(1)).not.toBeNull();
    expect(room.begin(0)).toBeNull();
    const st = room.state!;
    expect(st.players[0].civId).toBe(civ);
    expect(st.players.map((p) => p.isHuman)).toEqual([true, true, false, false]);
    expect(a.state).not.toBeNull();
    expect(b.state).not.toBeNull();
    expect(room.join(new Client(), "Late")).toMatchObject({ ok: false });
  });

  it("a player who leaves the lobby frees the seat", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.detach(b);
    expect(room.join(new Client(), "Cy")).toMatchObject({ ok: true, seat: 1 });
  });
});

describe("simultaneous turns on the server", () => {
  it("applies commands from both players in one order, and clients stay in step", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    const ta = availableResearch(room.state!.players[0], "tech")[0].id;
    const tb = availableResearch(room.state!.players[1], "tech")[1].id;
    room.command(1, 1, { type: "setResearch", player: 1, tech: tb });
    room.command(0, 1, { type: "setResearch", player: 0, tech: ta });
    room.command(0, 2, { type: "endTurn", player: 0 });
    expect(room.state!.turn).toBe(1);
    room.command(1, 2, { type: "endTurn", player: 1 });
    expect(room.state!.turn).toBe(2);
    expect(room.log.length).toBe(4);
    expect(a.seq).toBe(4);
    expect(stateHash(a.state!)).toBe(stateHash(room.state!));
    expect(stateHash(b.state!)).toBe(stateHash(room.state!));
    expect(a.drift + b.drift).toBe(0);
    expect(room.state!.players[0].tech.current).toBe(ta);
    // Only the sender sees its own command id and result.
    const opsA = a.msgs.filter((m) => m.t === "op");
    expect(opsA.filter((m) => m.t === "op" && m.id !== undefined).length).toBe(2);
  });

  it("the seat decides who a command is for, whatever the message says", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    room.command(1, 5, { type: "endTurn", player: 0 });
    expect(room.state!.players[1].endedTurn).toBe(true);
    expect(room.state!.players[0].endedTurn).toBe(false);
  });

  it("refused commands go back to the sender only", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    room.command(0, 9, { type: "moveUnit", player: 0, unit: 99999, to: 0 });
    expect(a.last("reject")).toMatchObject({ id: 9 });
    expect(b.last("reject")).toBeUndefined();
    expect(room.log.length).toBe(0);
  });

  it("the turn timer ends every waiting turn when it runs out", () => {
    const { room, a, b, clock } = setup(2, 60);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    const d0 = room.deadline!;
    expect(d0).toBe(clock.now() + 60_000);
    room.command(0, 1, { type: "endTurn", player: 0 });
    clock.advance(59_000);
    room.tick();
    expect(room.state!.turn).toBe(1);
    clock.advance(2_000);
    room.tick();
    expect(room.state!.turn).toBe(2);
    expect(room.deadline).toBe(clock.now() + 60_000);
    expect(stateHash(b.state!)).toBe(stateHash(room.state!));
  });

  it("a disconnected player's turn ends after a grace period once everyone else is done", () => {
    const { room, a, b, clock } = setup(2);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    room.detach(b);
    room.command(0, 1, { type: "endTurn", player: 0 });
    clock.advance(10_000);
    room.tick();
    expect(room.state!.turn).toBe(1);
    clock.advance(25_000);
    room.tick();
    expect(room.state!.turn).toBe(2);
    expect(room.state!.players[1].isHuman).toBe(true);
  });

  it("a player who comes back gets the current state and keeps their seat", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    const token = (room.join(b, "Ben") as { token: string }).token;
    room.begin(0);
    room.detach(b);
    room.command(0, 1, { type: "endTurn", player: 0 });
    const b2 = new Client();
    expect(room.rejoin(b2, "nope")).toMatchObject({ ok: false });
    expect(room.rejoin(b2, token)).toMatchObject({ ok: true, seat: 1 });
    expect(stateHash(b2.state!)).toBe(stateHash(room.state!));
    room.command(1, 1, { type: "endTurn", player: 1 });
    expect(room.state!.turn).toBe(2);
  });

  it("after the start, joining with the same name takes back a disconnected seat", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    expect(room.join(new Client(), "ben")).toMatchObject({ ok: false });
    room.detach(b);
    expect(room.join(new Client(), "Cy")).toMatchObject({ ok: false });
    const b2 = new Client();
    expect(room.join(b2, " BEN ")).toMatchObject({ ok: true, seat: 1 });
    expect(b2.state).not.toBeNull();
  });

  it("names are unique within a game", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.join(b, "ana");
    expect(a.last("lobby")?.seats.map((s) => s.name)).toEqual(["Ana", "ana 2"]);
  });

  it("leaving hands the seat to the AI for good", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    room.command(0, 1, { type: "endTurn", player: 0 });
    room.leave(1);
    expect(room.state!.turn).toBe(2);
    expect(room.state!.players[1].isHuman).toBe(false);
    room.command(1, 2, { type: "endTurn", player: 1 });
    expect(b.last("reject")?.error).toMatch(/AI/);
  });

  it("chat reaches everyone and is replayed to players who join later", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    room.say(0, "  hello   there ");
    room.join(b, "Ben");
    expect(b.last("chat")).toMatchObject({ seat: 0, name: "Ana", text: "hello there" });
  });
});

describe("replays and restarts", () => {
  it("replaying the op log on the start options rebuilds the exact game", () => {
    const { room, a, b, clock } = setup(2, 30);
    room.join(a, "Ana");
    room.join(b, "Ben");
    room.begin(0);
    for (let k = 0; k < 6; k++) {
      room.command(0, k, { type: "endTurn", player: 0 });
      if (k === 3) room.leave(1);
      clock.advance(31_000);
      room.tick();
    }
    expect(room.state!.turn).toBeGreaterThan(6);
    expect(stateHash(replay(room.start!, room.log))).toBe(stateHash(room.state!));
  });

  it("a saved room restores with its seats, state and log", () => {
    const { room, a, b } = setup(2);
    room.join(a, "Ana");
    const token = (room.join(b, "Ben") as { token: string }).token;
    room.begin(0);
    room.command(0, 1, { type: "endTurn", player: 0 });
    const snap = JSON.parse(JSON.stringify(room.snapshot()));
    const r2 = Room.restore(snap, () => 5_000_000);
    expect(stateHash(r2.state!)).toBe(stateHash(room.state!));
    expect(r2.log.length).toBe(1);
    const b2 = new Client();
    expect(r2.rejoin(b2, token)).toMatchObject({ ok: true, seat: 1 });
    r2.command(1, 1, { type: "endTurn", player: 1 });
    expect(r2.state!.turn).toBe(2);
  });
});
