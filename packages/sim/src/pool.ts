import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { runGame, type GameResult, type GameSpec } from "./runGame";

/** Run game specs across worker threads; results come back sorted by pair then arm. */
export async function runPool(specs: GameSpec[], workers: number, progress = true): Promise<GameResult[]> {
  if (workers <= 1) return specs.map((s) => runGame(s));
  const here = dirname(fileURLToPath(import.meta.url));
  const queue = [...specs];
  const results: GameResult[] = [];
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, specs.length) }, () =>
      new Promise<void>((res, rej) => {
        const w = new Worker(join(here, "worker.ts"), { execArgv: ["--import", "tsx"] });
        const next = () => {
          const s = queue.shift();
          if (!s) {
            w.terminate();
            res();
            return;
          }
          w.postMessage(s);
        };
        w.on("message", (r: GameResult) => {
          results.push(r);
          done++;
          if (progress && (done % 20 === 0 || done === specs.length)) process.stdout.write(`\r${done}/${specs.length} games`);
          next();
        });
        w.on("error", rej);
        next();
      }),
    ),
  );
  if (progress) process.stdout.write("\n");
  return results.sort((a, b) => a.spec.pair - b.spec.pair || (a.spec.arm < b.spec.arm ? -1 : 1));
}
