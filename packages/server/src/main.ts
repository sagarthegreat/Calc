/**
 * Start the online game server:
 *   pnpm serve                      (port 8787, rooms saved in ./saves)
 *   pnpm serve -- --port 9000 --data ./my-saves
 * Friends open http://<your address>:<port> in a browser, or point the game's Online screen at it.
 */
import { resolve } from "node:path";
import { networkInterfaces } from "node:os";
import { startServer } from "./server";

function arg(name: string, def: string): string {
  const k = process.argv.indexOf(`--${name}`);
  return k >= 0 && process.argv[k + 1] ? process.argv[k + 1] : def;
}

const base = process.env.INIT_CWD ?? process.cwd();
const port = Number(arg("port", process.env.PORT ?? "8787"));
const dataDir = resolve(base, arg("data", "saves"));
const clientFile = resolve(import.meta.dirname, "../../../apps/client/dist/index.html");

const server = await startServer({ port, dataDir, clientFile });
const lan = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a && a.family === "IPv4" && !a.internal)
  .map((a) => `http://${a!.address}:${server.port}`);
console.log(`Game server on port ${server.port}. Rooms are saved in ${dataDir}.`);
console.log(`Play here: http://localhost:${server.port}${lan.length ? `  ·  on your network: ${lan.join(", ")}` : ""}`);
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    void server.close().then(() => process.exit(0));
  });
}
