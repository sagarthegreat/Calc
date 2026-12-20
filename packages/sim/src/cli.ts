/**
 * Headless economy simulator.
 *   pnpm sim -- --pairs 250 --turns 250 --workers 4 --out results/m2
 * Each pair is two games on the same seed: a baseline and one where a single civ refuses all trade.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join, resolve } from "node:path";
import { runPool } from "./pool";
import { renderSummary, summarize, toCsv } from "./report";
import { makeSpecs } from "./runGame";

function arg(name: string, def: string): string {
  const k = process.argv.indexOf(`--${name}`);
  return k >= 0 && process.argv[k + 1] ? process.argv[k + 1] : def;
}

const pairs = Number(arg("pairs", "250"));
const turns = Number(arg("turns", "250"));
const minCivs = Number(arg("min-civs", "4"));
const maxCivs = Number(arg("max-civs", "8"));
const workers = Number(arg("workers", String(Math.max(1, cpus().length))));
const baseSeed = Number(arg("seed", "2026"));
const out = resolve(process.env.INIT_CWD ?? process.cwd(), arg("out", "results/latest"));
const label = arg("label", "default balance");
const balancePath = arg("balance", "");
const victories = arg("victories", "on") !== "off";
const balance = balancePath ? JSON.parse(readFileSync(balancePath, "utf8")) : undefined;

const specs = makeSpecs(pairs, turns, minCivs, maxCivs, baseSeed).map((s) => ({ ...s, balance, victories }));
console.log(`Running ${specs.length} games (${pairs} pairs, ${minCivs}-${maxCivs} civs, ${turns} turns) on ${workers} workers`);
const t0 = Date.now();
const results = await runPool(specs, workers);
console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

mkdirSync(out, { recursive: true });
const summary = summarize(results);
writeFileSync(join(out, "summary.md"), renderSummary(summary, label));
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 2));
writeFileSync(
  join(out, "players.csv"),
  toCsv(
    results.flatMap((r) =>
      r.players.map(({ progress, ...p }) => ({
        pair: r.spec.pair, seed: r.spec.seed, arm: r.spec.arm, civs: r.spec.numCivs, refuser: p.id === r.spec.refuser ? 1 : 0, ...p,
        ...Object.fromEntries(Object.entries(progress).map(([k, v]) => [`progress_${k}`, v])),
      })),
    ),
  ),
);
writeFileSync(
  join(out, "timeseries.csv"),
  toCsv(
    results.flatMap((r) =>
      r.checkpoints.flatMap((c) =>
        c.score.map((_, i) => ({ pair: r.spec.pair, arm: r.spec.arm, civs: r.spec.numCivs, turn: c.turn, player: i, score: c.score[i], techs: c.techs[i], science: c.science[i], pop: c.pop[i], gdp: c.gdp[i], alive: c.alive[i] ? 1 : 0 })),
      ),
    ),
  ),
);
writeFileSync(join(out, "games.csv"), toCsv(results.map((r) => ({ pair: r.spec.pair, seed: r.spec.seed, arm: r.spec.arm, civs: r.spec.numCivs, refuser: r.spec.refuser, victory: r.victory?.kind ?? "", winner: r.victory?.player ?? -1, victoryTurn: r.victory?.turn ?? 0, turnsPlayed: r.turnsPlayed, ...Object.fromEntries(Object.entries(r.naval ?? {}).map(([k, v]) => [`naval_${k}`, v])), flips: r.flips, crossBorderMigrants: r.crossBorderMigrants, goodsCityShare: r.goodsCityShare, avgGoodsPerCitizen: r.avgGoodsPerCitizen, avgAmenity: r.avgAmenity, ms: r.ms, ...r.split }))));
console.log(renderSummary(summary, label));
