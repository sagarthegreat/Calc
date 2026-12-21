/**
 * The research and civic trees, laid out by column (two columns per era) with prerequisite lines.
 * Click something available to research it now; click anything further away to make it the goal.
 */
import {
  CIVICS,
  ERAS,
  TECHS,
  diffusionDiscount,
  researchBaseCost,
  researchCost,
  researchPath,
  turnsToResearch,
  type GameState,
  type Player,
  type ResearchDef,
} from "@epoch/engine";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const NODE_W = 172;
const NODE_H = 56;
const COL_W = NODE_W + 46;
const ROW_H = NODE_H + 12;
const TOP = 30;

interface Layout {
  pos: Map<string, { x: number; y: number }>;
  width: number;
  height: number;
  cols: number;
}

const layouts = new Map<string, Layout>();

/** Place nodes column by column, ordering each column by where its prerequisites sit to keep lines short. */
function layout(kind: "tech" | "civic"): Layout {
  const hit = layouts.get(kind);
  if (hit) return hit;
  const list = kind === "tech" ? TECHS : CIVICS;
  const cols = Math.max(...list.map((d) => d.column));
  const row = new Map<string, number>();
  const pos = new Map<string, { x: number; y: number }>();
  let maxRows = 0;
  for (let c = 1; c <= cols; c++) {
    const here = list.filter((d) => d.column === c);
    const key = (d: ResearchDef) => {
      const rs = d.prereqs.map((p) => row.get(p)).filter((x): x is number => x !== undefined);
      return rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : 0;
    };
    here.sort((a, b) => key(a) - key(b) || list.indexOf(a) - list.indexOf(b));
    here.forEach((d, k) => {
      row.set(d.id, k);
      pos.set(d.id, { x: 12 + (c - 1) * COL_W, y: TOP + k * ROW_H });
    });
    maxRows = Math.max(maxRows, here.length);
  }
  const out = { pos, width: 12 + cols * COL_W, height: TOP + maxRows * ROW_H + 8, cols };
  layouts.set(kind, out);
  return out;
}

export function treePanel(state: GameState, p: Player, kind: "tech" | "civic", unlocksOf: (id: string, kind: "tech" | "civic") => string): string {
  const list = kind === "tech" ? TECHS : CIVICS;
  const rs = kind === "tech" ? p.tech : p.civics;
  const L = layout(kind);
  const path = rs.goal ? researchPath(p, kind, rs.goal) : [];
  const onPath = new Map(path.map((d, k) => [d.id, k + 1]));
  const pathTurns = path.reduce((s, d) => s + turnsToResearch(state, p.id, d.id, kind), 0);
  const avail = new Set(list.filter((d) => !rs.known[d.id] && d.prereqs.every((x) => rs.known[x])).map((d) => d.id));

  // Era bands across the top.
  const eras = ERAS.map((e, k) => {
    const x = 12 + k * 2 * COL_W - 6;
    return `<div class="tree-era" style="left:${x}px;width:${2 * COL_W - 4}px">${esc(e.name)}</div>`;
  })
    .slice(0, Math.ceil(L.cols / 2))
    .join("");

  // Prerequisite lines.
  const lines: string[] = [];
  for (const d of list) {
    const b = L.pos.get(d.id)!;
    for (const q of d.prereqs) {
      const a = L.pos.get(q);
      if (!a) continue;
      const x1 = a.x + NODE_W;
      const y1 = a.y + NODE_H / 2;
      const x2 = b.x;
      const y2 = b.y + NODE_H / 2;
      const mx = (x1 + x2) / 2;
      const cls = rs.known[q] && rs.known[d.id] ? "done" : onPath.has(d.id) && (onPath.has(q) || rs.known[q]) ? "path" : rs.known[q] ? "open" : "";
      lines.push(`<path class="${cls}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>`);
    }
  }

  const nodes = list
    .map((d) => {
      const at = L.pos.get(d.id)!;
      const known = !!rs.known[d.id];
      const state_ = known ? "known" : rs.current === d.id ? "current" : avail.has(d.id) ? "available" : "locked";
      const step = onPath.get(d.id);
      const turns = known ? 0 : turnsToResearch(state, p.id, d.id, kind);
      const cost = researchCost(state, p.id, d.id, kind);
      const base = researchBaseCost(state, d, kind);
      const disc = diffusionDiscount(state, p.id, d.id, kind);
      const unlocks = unlocksOf(d.id, kind);
      const extra = [unlocks, d.note].filter(Boolean).join(" · ");
      const prog = rs.progress[d.id] ?? 0;
      const tipText = [
        `${d.name} (${ERAS[d.era].name})`,
        known ? "Known." : `Cost ${cost}${disc > 0 ? ` (full price ${base}; ${Math.round(disc * 100)}% off from trade partners who know it)` : ""} · about ${turns} turn${turns === 1 ? "" : "s"} at your current rate.`,
        extra ? `Unlocks: ${extra}.` : "",
        d.prereqs.length ? `Needs: ${d.prereqs.map((x) => list.find((y) => y.id === x)?.name ?? x).join(", ")}.` : "",
        known ? "" : avail.has(d.id) ? "Click to research it now." : "Click to set it as your goal: each step on the way is picked for you.",
      ]
        .filter(Boolean)
        .join(" ");
      const progPct = !known && prog > 0 ? Math.min(100, (prog / cost) * 100) : 0;
      return `<button class="tnode ${state_}${step ? " onpath" : ""}${rs.goal === d.id ? " goal" : ""}" style="left:${at.x}px;top:${at.y}px;width:${NODE_W}px;height:${NODE_H}px" data-action="tree:${kind}:${d.id}" data-tip="${esc(tipText)}" ${known ? `aria-disabled="true"` : ""}>
        ${step ? `<span class="tstep">${step}</span>` : ""}
        <b>${esc(d.name)}</b>
        <span class="tmeta">${known ? "✓ known" : `${turns}t${disc > 0 ? ` · −${Math.round(disc * 100)}%` : ""}`}</span>
        <span class="tunl">${esc(extra || " ")}</span>
        ${progPct ? `<span class="tbar" style="width:${progPct}%"></span>` : ""}
      </button>`;
    })
    .join("");

  const cur = rs.current ? list.find((d) => d.id === rs.current) : null;
  const goal = rs.goal ? list.find((d) => d.id === rs.goal) : null;
  const head = `<div class="tree-head">
      <div class="tabs"><button class="${kind === "tech" ? "on" : ""}" data-action="open:research">Technologies</button><button class="${kind === "civic" ? "on" : ""}" data-action="open:civics">Civics</button></div>
      <span>${cur ? `${kind === "tech" ? "Researching" : "Adopting"} <b>${esc(cur.name)}</b> · ${turnsToResearch(state, p.id, cur.id, kind)}t` : `<b class="warn">Nothing chosen</b>: pick a highlighted box`}</span>
      ${goal ? `<span>Goal <b>${esc(goal.name)}</b>: ${path.length} step${path.length === 1 ? "" : "s"}, about ${pathTurns} turns <button class="mini" data-action="tree-goal-clear:${kind}">Clear goal</button></span>` : `<span class="muted">Click something further away to set a goal.</span>`}
    </div>
    <div class="tree-key"><span class="k known">Known</span><span class="k current">${kind === "tech" ? "Researching" : "Adopting"}</span><span class="k available">Can start now</span><span class="k onpath">On the way to your goal</span><span class="k locked">Needs earlier steps</span></div>`;

  return `${head}<div class="tree-scroll" data-tree="${kind}"><div class="tree" style="width:${L.width}px;height:${L.height}px">${eras}<svg class="tree-lines" width="${L.width}" height="${L.height}">${lines.join("")}</svg>${nodes}</div></div>`;
}

/** Horizontal position that puts the current research (or the first open column) in view. */
export function treeFocusX(p: Player, kind: "tech" | "civic"): number {
  const L = layout(kind);
  const rs = kind === "tech" ? p.tech : p.civics;
  const list = kind === "tech" ? TECHS : CIVICS;
  const id = rs.current ?? list.find((d) => !rs.known[d.id])?.id;
  return id ? Math.max(0, (L.pos.get(id)?.x ?? 0) - COL_W) : 0;
}
