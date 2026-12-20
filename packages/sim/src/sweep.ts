/**
 * Compare balance variants on the same seeds.
 *   pnpm --filter @epoch/sim exec tsx src/sweep.ts --variants sweeps/trade.json --pairs 30
 * The variants file is { "name": { ...balance overrides } }.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, resolve } from "node:path";
import { runPool } from "./pool";
import { summarize, type Summary } from "./report";
import { makeSpecs } from "./runGame";

function arg(name: string, def: string): string {
  const k = process.argv.indexOf(`--${name}`);
  return k >= 0 && process.argv[k + 1] ? process.argv[k + 1] : def;
}
const variants = JSON.parse(readFileSync(resolve(arg("variants", "sweeps/default.json")), "utf8")) as Record<string, object>;
const pairs = Number(arg("pairs", "30"));
const turns = Number(arg("turns", "250"));
const workers = Number(arg("workers", String(cpus().length)));
const out = arg("out", "");

const rows: { name: string; s: Summary }[] = [];
for (const [name, balance] of Object.entries(variants)) {
  const specs = makeSpecs(pairs, turns, 4, 8, 7).map((s) => ({ ...s, balance }));
  const results = await runPool(specs, workers, false);
  const s = summarize(results);
  rows.push({ name, s });
  const last = s.lead[s.lead.length - 1];
  const l100 = s.lead.find((x) => x.turn === 100)!;
  console.log(
    `${name.padEnd(22)} sciCV100 ${l100.sciCv.toFixed(2)} sciCVend ${last.sciCv.toFixed(2)} scoreR100 ${l100.scoreRatio.toFixed(2)} scoreRend ${last.scoreRatio.toFixed(2)} grew ${(s.leadGrewShare * 100).toFixed(0)}% | refuse share+ ${(s.refusal.paysOffShare * 100).toFixed(0)}% abs+ ${(s.refusal.paysOffAbsShare * 100).toFixed(0)}% techΔ ${s.refusal.meanTechDelta.toFixed(1)} sciΔ ${(s.refusal.meanSciDelta * 100).toFixed(0)}% | strong/weak ${s.split.strongToWeak.toFixed(2)} lagDiff ${((s.split.laggardDiff / s.split.laggardBaseSci) * 100).toFixed(0)}% leadTrade ${((s.split.leaderSci / s.split.leaderBaseSci) * 100).toFixed(0)}% | techs100 ${s.pacing.techsAt100.toFixed(1)} techsEnd ${s.pacing.techsFinal.toFixed(1)} goods ${(s.pacing.goodsCityShare * 100).toFixed(0)}% | wars ${s.war.warsPerGame.toFixed(1)} len ${s.war.meanWarTurns.toFixed(0)} conq ${s.war.citiesConqueredPerGame.toFixed(1)} elim ${s.war.eliminationsPerGame.toFixed(2)} runaway ${(s.war.runawayShare * 100).toFixed(0)}% rank conq ${s.war.conquerorMeanRank.toFixed(2)} peace ${s.war.peacefulMeanRank.toFixed(2)}`,
  );
}
if (out) {
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), JSON.stringify(rows.map((r) => ({ name: r.name, ...r.s })), null, 2));
}
