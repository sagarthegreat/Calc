import { describe, expect, it } from "vitest";
import { createGame, saveGame, setSeatHuman, stateHash, submit, loadGame } from "../src/game";
import { CIVS } from "../src/content/civs";
import { availableResearch } from "../src/rules";

/** Engine rules that online play (milestone 8) relies on. */
describe("simultaneous turns", () => {
  it("a round finishes only when every human has ended their turn", () => {
    const g = createGame({ seed: 5, numPlayers: 4, humans: [0, 1] });
    expect(submit(g, { type: "endTurn", player: 1 }).ok).toBe(true);
    expect(g.turn).toBe(1);
    submit(g, { type: "endTurn", player: 0 });
    expect(g.turn).toBe(2);
    expect(g.players[0].endedTurn).toBe(false);
  });

  it("a player who ended their turn cannot act until they take it back", () => {
    const g = createGame({ seed: 5, numPlayers: 3, humans: [0, 1] });
    submit(g, { type: "endTurn", player: 0 });
    const tech = availableResearch(g.players[0], "tech")[0].id;
    const r = submit(g, { type: "setResearch", player: 0, tech });
    expect(r.ok).toBe(false);
    expect(submit(g, { type: "cancelEndTurn", player: 0 }).ok).toBe(true);
    expect(submit(g, { type: "setResearch", player: 0, tech }).ok).toBe(true);
    expect(g.players[0].endedTurn).toBe(false);
  });

  it("handing the last waiting seat to the AI finishes the round", () => {
    const g = createGame({ seed: 5, numPlayers: 3, humans: [0, 1] });
    submit(g, { type: "endTurn", player: 0 });
    setSeatHuman(g, 1, false);
    expect(g.turn).toBe(2);
    expect(g.players[1].isHuman).toBe(false);
    expect(g.settings.humans).toEqual([0]);
  });

  it("an empty civ entry means a random civ", () => {
    const pick = CIVS[3].id;
    const g = createGame({ seed: 5, numPlayers: 3, humans: [0, 1], civs: ["", pick] });
    expect(g.players[1].civId).toBe(pick);
    expect(g.players[0].civId).not.toBe("");
    expect(new Set(g.players.map((p) => p.civId)).size).toBe(3);
  });
});

describe("AI answers to trade proposals", () => {
  it("are decided inside the engine, deterministically", () => {
    const answers: (string | undefined)[] = [];
    for (let k = 0; k < 2; k++) {
      const g = createGame({ seed: 9, numPlayers: 3, humans: [0] });
      g.players[0].met.push(1);
      g.players[1].met.push(0);
      const r = submit(g, { type: "proposeTrade", player: 0, to: 1 });
      expect(r.ok).toBe(true);
      expect(r.answer === "accepted" || r.answer === "declined").toBe(true);
      expect(g.proposals.length).toBe(0);
      expect(g.trade.length).toBe(r.answer === "accepted" ? 1 : 0);
      answers.push(r.answer);
    }
    expect(answers[0]).toBe(answers[1]);
  });

  it("a refusing AI always declines", () => {
    const g = createGame({ seed: 9, numPlayers: 3, humans: [0] });
    g.players[0].met.push(1);
    g.players[1].met.push(0);
    g.players[1].ai.refuseTrade = true;
    expect(submit(g, { type: "proposeTrade", player: 0, to: 1 }).answer).toBe("declined");
  });
});

describe("state hash", () => {
  it("is equal for equal states and changes when the state changes", () => {
    const a = createGame({ seed: 3, numPlayers: 3, humans: [0] });
    const b = loadGame(saveGame(a));
    expect(stateHash(a)).toBe(stateHash(b));
    submit(b, { type: "endTurn", player: 0 });
    expect(stateHash(a)).not.toBe(stateHash(b));
  });
});
