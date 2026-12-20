import { parentPort } from "node:worker_threads";
import { runGame, type GameSpec } from "./runGame";

parentPort!.on("message", (spec: GameSpec) => {
  parentPort!.postMessage(runGame(spec));
});
