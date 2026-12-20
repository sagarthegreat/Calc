/**
 * Start the online game server.
 *   pnpm serve                                   (port 8787, rooms saved in ./saves)
 *   pnpm serve -- --port 9000 --data ./my-saves
 * On a host such as Render, settings come from environment variables:
 *   PORT              port to listen on (set by the host)
 *   DATA_DIR          folder for saved games; put it on a persistent disk
 *   HOST_PASSWORD     if set, hosting a game needs it (joining only needs the game code)
 *   MAX_ROOMS         most games kept at once (default 100)
 *   ROOM_TTL_DAYS     games nobody has touched for this many days are deleted (default 30)
 *   CLIENT_FILE       the built client page (default apps/client/dist/index.html)
 */
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./server";

function arg(name: string, def: string): string {
  const k = process.argv.indexOf(`--${name}`);
  return k >= 0 && process.argv[k + 1] ? process.argv[k + 1] : def;
}

const here = dirname(fileURLToPath(import.meta.url));
const base = process.env.INIT_CWD ?? process.cwd();
const port = Number(arg("port", process.env.PORT ?? "8787"));
const dataDir = resolve(base, arg("data", process.env.DATA_DIR ?? "saves"));
// Works from src/ (tsx) and from dist/ (the bundled build): both sit two levels under the repo root.
const clientFile = resolve(process.env.CLIENT_FILE ?? resolve(here, "../../../apps/client/dist/index.html"));
const password = process.env.HOST_PASSWORD || undefined;
const maxRooms = Number(process.env.MAX_ROOMS ?? 100);
const roomTtlDays = Number(process.env.ROOM_TTL_DAYS ?? 30);

const server = await startServer({ port, dataDir, clientFile, password, maxRooms, roomTtlMs: roomTtlDays * 24 * 3600 * 1000 });
console.log(`Game server on port ${server.port}. Games are saved in ${dataDir}.`);
if (!existsSync(clientFile)) console.warn(`No client page at ${clientFile}: run "pnpm build" so players can open this address.`);
if (password) console.log("Hosting a game needs the server password (HOST_PASSWORD).");
if (!process.env.RENDER) {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => `http://${a!.address}:${server.port}`);
  console.log(`Play here: http://localhost:${server.port}${lan.length ? `  ·  on your network: ${lan.join(", ")}` : ""}`);
}
let closing = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (closing) return;
    closing = true;
    console.log(`${sig}: saving games and shutting down.`);
    void server.close().then(() => process.exit(0));
  });
}
