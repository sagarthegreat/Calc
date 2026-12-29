import "./style.css";
import {
  type CommandResult,
  isAir,
  isEmbarked,
  unitDomain,
  previewStrike,
  rebaseTargets,
  wingRange,
  wingReady,
  routePath,
  routeOpen,
  routeRaiders,
  seaName,
  type StrikeTarget,
  BUILDINGS,
  PROJECT_BY_ID,
  GOODS_PROJECT_INFO,
  isGoodsProject,
  makingGoods,
  VICTORY_INFO,
  victoryTracks,
  victoryTrack,
  enabledVictories,
  isPurchasable,
  tourismMultiplier,
  exportMultiplier,
  goodsPower,
  cityTourism,
  type VictoryTrack,
  CIVIC_BY_ID,
  CIVS,
  CIV_BY_ID,
  DISTRICTS,
  ERAS,
  GOVERNMENTS,
  TECH_BY_ID,
  UNITS,
  availableResearch,
  buildOptions,
  cityProjection,
  createGame,
  findPath,
  growthNeeded,
  knows,
  loadGame,
  moodBand,
  playerEra,
  previewExportShare,
  previewTrade,
  purchaseCost,
  researchCost,
  saveGame,
  spareTradeCapacity,
  submit,
  techCount,
  citiesOf,
  tradeCapacity,
  tradePartners,
  turnsToBuild,
  turnsToResearch,
  type BuildItem,
  type Command,
  type GameState,
  type Player,
  bestImprovementFor,
  RESOURCES,
  resourceVisible,
  TERRAIN,
  FEATURES,
  tileYields,
  PROMOTIONS,
  armyCap,
  atWar,
  canMakePeace,
  canRaze,
  findWar,
  maxGenerals,
  generalCount,
  maxWallHp,
  militaryMaintenance,
  moraleMultiplier,
  previewAttack,
  promotionsAvailable,
  unitVisibleTo,
  upgradeCost,
  veteranLevel,
  wearinessMood,
  leadType,
  distance,
  type AttackPreview,
  type Strength,
  type Unit,
  type City,
  moodBreakdown,
  computeIdeology,
  stance,
  policySlots,
  availablePolicies,
  policiesFit,
  policySwapCost,
  suggestPolicies,
  POLICY_BY_ID,
  RELIGION_BY_ID,
  BELIEF_BY_ID,
  beliefsLeft,
  religionsLeft,
  cannotFoundReligion,
  followerCities,
  founderIncome,
  majorityReligion,
  nationalReligion,
  messengerCost,
  preacherCost,
  previewSpread,
  influenceTargetError,
  FAMILY_NAMES,
  govFamily,
  isAllied,
  isInfluenceUnit,
  prefersOwnGovernment,
  leaningShare,
  leansForeign,
  maxReligions,
  type GovFamily,
  foundCityProblem,
  sitePreview,
  siteScore,
  armyStrengths,
  strengthBreakdown,
  cityStrength,
  tradeCapacitySources,
  radius,
  isLand,
} from "@epoch/engine";
import { createMap, type MapOptions, type MapView } from "./map";
import { guidePanel, hideTip, installTooltips, q, tip, yIcon, yieldChips, YIELD_TIP } from "./help";
import { treeFocusX, treePanel } from "./tree";
import { defaultServerUrl, forgetSession, normalizeUrl, Online, savedSession, servedByGameServer, type LobbyMsg } from "./online";

// ---------------- helpers ----------------
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const n1 = (x: number) => (Math.abs(x) >= 100 ? Math.round(x).toString() : (Math.round(x * 10) / 10).toString());
const sign = (x: number) => (x >= 0 ? "+" : "") + n1(x);
const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
const SAVE_KEY = "epoch-4x-save-v5";


// ---------------- app state ----------------
interface Sel {
  unit?: number;
  tile?: number;
  path?: number[];
  /** Tile of a planned attack (second tap confirms). */
  attack?: number;
  /** Air wing: planned strike on a tile (second tap confirms), or on a trade route (index). */
  strike?: number;
  strikeRoute?: number;
}
const ui = {
  game: null as GameState | null,
  viewer: 0,
  sel: {} as Sel,
  panel: null as null | { kind: string; id?: number },
  map: null as MapView | null,
  seenEventsUpTo: 0,
  toast: "" as string,
  /** Policy cards being arranged before applying (null = showing the slotted cards). */
  policyDraft: null as string[] | null,
  /** Religion founding choices. */
  relPick: { religion: "", follower: "", founder: "" },
  /** Map overlay of sea regions and who controls them. */
  seas: false,
  /** The connection to the game server in an online game. */
  online: null as Online | null,
  /** Yield icons on every tile. */
  yields: false,
  /** Open section of the Guide. */
  guide: "start",
  /** Horizontal scroll of each tree, kept across re-renders; -1 until first shown. */
  treeScroll: { tech: -1, civic: -1 } as Record<string, number>,
};

function g(): GameState {
  return ui.game!;
}
function me(): Player {
  return g().players[ui.viewer];
}

// ---------------- start screen ----------------
function showStart(): void {
  const resume = savedSession();
  const hasSave = (() => {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  })();
  $("#start").innerHTML = `
    <div class="start-card">
      <h1>Epoch</h1>
      <p class="lede">A full-history hex strategy game where population drives every yield and happiness decides where people live.</p>
      <form id="new-game">
        <label>Your civilization
          <select id="ng-civ">${CIVS.map((c) => `<option value="${c.id}">${esc(c.name)}: ${esc(c.ability.name)}</option>`).join("")}</select>
        </label>
        <p class="civ-note" id="ng-civ-note"></p>
        <div class="row2">
          <label>Civs <select id="ng-n">${[2, 3, 4, 5, 6, 7, 8].map((k) => `<option ${k === 4 ? "selected" : ""}>${k}</option>`).join("")}</select></label>
          <label>Map <select id="ng-map"><option value="duel">Duel</option><option value="small" selected>Small</option><option value="standard">Standard</option><option value="large">Large</option></select></label>
        </div>
        <div class="row2">
          <label>Human players <select id="ng-h">${[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `<option>${k}</option>`).join("")}</select></label>
          <label>Seed <input id="ng-seed" type="number" inputmode="numeric" value="${Math.floor(Math.random() * 99999)}"></label>
        </div>
        <fieldset class="victories"><legend>Victories that can end the game</legend>
          ${(Object.keys(VICTORY_INFO) as (keyof typeof VICTORY_INFO)[]).map((k) => `<label class="check" title="${esc(VICTORY_INFO[k].tip)}"><input type="checkbox" name="ng-victory" value="${k}" checked> ${esc(VICTORY_INFO[k].name)}</label>`).join("")}
        </fieldset>
        <button class="primary" type="submit">Start game on this device</button>
        <p class="civ-note">With more than one human player, players take turns on this device (hotseat).</p>
      </form>
      <div class="start-actions">
        ${hasSave ? `<button data-action="load">Continue saved game</button>` : ""}
        <button data-action="import">Import a save</button>
      </div>
      <h2 class="online-h">Play online</h2>
      <p class="civ-note">Everyone plays each turn at the same time. One person runs the game server (<code>pnpm serve</code>); the others open its address or enter it here.</p>
      ${resume ? `<button class="primary" data-action="online-rejoin">Rejoin online game ${esc(resume.code)}</button>` : ""}
      <div class="row2">
        <label>Server <input id="ol-url" value="${esc(servedByGameServer() ? defaultServerUrl() : resume?.url ?? defaultServerUrl())}" autocomplete="off" spellcheck="false"></label>
        <label>Your name <input id="ol-name" maxlength="24" value="${esc(storedName())}" autocomplete="nickname"></label>
      </div>
      <div class="row2">
        <label>Turn timer <select id="ol-timer"><option value="0">None</option><option value="60">1 minute</option><option value="120" selected>2 minutes</option><option value="240">4 minutes</option><option value="480">8 minutes</option></select></label>
        <label>Server password <input id="ol-pass" type="password" autocomplete="off" placeholder="Only if the server has one"></label>
      </div>
      <button class="primary" data-action="online-host" title="Uses the civ, map, player and victory settings above; human players = online seats">Host online game</button>
      <div class="row2">
        <label>Game code <input id="ol-code" maxlength="5" autocomplete="off" spellcheck="false" style="text-transform:uppercase"></label>
        <label>&nbsp;<button data-action="online-join">Join game</button></label>
      </div>
      <p class="civ-note">Lost your place in a game that has started? Join with its code and the same name to take your seat back.</p>
      <p class="civ-note" id="ol-status" role="status"></p>
    </div>`;
  $("#start").hidden = false;
  const note = () => {
    const c = CIV_BY_ID[$<HTMLSelectElement>("#ng-civ").value];
    $("#ng-civ-note").textContent = `${c.leans}. ${c.ability.text}`;
  };
  $("#ng-civ").addEventListener("change", note);
  note();
  $("#new-game").addEventListener("submit", (e) => {
    e.preventDefault();
    const n = Number($<HTMLSelectElement>("#ng-n").value);
    const h = Math.min(n, Number($<HTMLSelectElement>("#ng-h").value));
    const civ = $<HTMLSelectElement>("#ng-civ").value;
    const game = createGame({
      seed: Number($<HTMLInputElement>("#ng-seed").value) || 1,
      numPlayers: n,
      mapSize: $<HTMLSelectElement>("#ng-map").value,
      civs: [civ],
      humans: Array.from({ length: h }, (_, i) => i),
      victories: [...document.querySelectorAll<HTMLInputElement>('input[name="ng-victory"]:checked')].map((x) => x.value),
    });
    void begin(game);
  });
}

async function begin(game: GameState): Promise<void> {
  ui.game = game;
  ui.viewer = ui.online ? ui.online.seat : game.players.findIndex((p) => p.isHuman && p.alive && !p.endedTurn);
  if (ui.viewer < 0) ui.viewer = 0;
  ui.sel = {};
  ui.panel = null;
  $("#start").hidden = true;
  $("#game").hidden = false;
  if (!ui.map) {
    ui.map = await createMap($("#map"));
    ui.map.onTap = onTap;
  }
  $("#handoff").hidden = true;
  focusHome();
  if (humans().length > 1 && !ui.online) showHandoff();
  render();
}

// ---------------- online lobby ----------------
function storedName(): string {
  try {
    return localStorage.getItem("epoch-player-name") ?? "";
  } catch {
    return "";
  }
}

/** Connect to a server and send the first message; the lobby or the game follows. */
function goOnline(url: string, first: import("@epoch/server/protocol").ClientMsg): void {
  ui.online?.close(false);
  const status = (t: string) => {
    const el = document.querySelector<HTMLElement>("#ol-status");
    if (el) el.textContent = t;
  };
  status(`Connecting to ${url}…`);
  const o: Online = new Online(url, {
    welcome: () => status(""),
    lobby: (l) => {
      if (!l.started) showLobby(l);
      else if (ui.game && ui.panel?.kind === "menu") render();
    },
    state: (first) => {
      if (first || ui.game !== o.state) {
        void begin(o.state!);
        if (!first) flash("Resynchronized with the server.");
      } else render();
    },
    op: (by, op, before) => {
      if (!ui.game || ui.game !== o.state) return;
      if (g().turn !== before) {
        ui.sel = {};
        roundNews(ui.viewer, before);
        if (g().winner) showWinner();
      }
      if (by !== ui.viewer || g().turn !== before || op.k === "seat") scheduleRender();
    },
    chat: (c) => {
      if (!ui.game) return;
      if (ui.panel?.kind === "chat") renderChatLog();
      else {
        if (c.seat !== ui.viewer) flash(`${c.name}: ${c.text}`);
        renderHud();
      }
    },
    error: (msg) => {
      status(msg);
      flash(msg);
    },
    status: (connected) => {
      if (ui.game) renderHud();
      if (!connected) flash("Lost the connection to the game server. Reconnecting…");
    },
  });
  ui.online = o;
  o.open(first);
}

/** Redraw for other players' actions, at most once a frame, without wiping a half-typed message. */
let renderQueued = false;
function scheduleRender(): void {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    const typing = (document.activeElement as HTMLElement | null)?.closest("#panel input, #panel textarea, #panel select");
    if (typing) {
      renderHud();
      const game = g();
      ui.map!.redraw(game, ui.viewer, { ...ui.sel, attack: ui.sel.attack ?? ui.sel.strike }, mapOptions());
    } else render();
  });
}

function renderChatLog(): void {
  const log = document.querySelector<HTMLElement>("#panel .chat-log");
  if (!log) return;
  const tmp = document.createElement("div");
  tmp.innerHTML = chatPanel();
  log.innerHTML = tmp.querySelector(".chat-log")!.innerHTML;
  log.scrollTop = log.scrollHeight;
}

function showLobby(l: LobbyMsg): void {
  const o = ui.online!;
  const taken = new Set(l.seats.filter((s) => s.seat !== o.seat).map((s) => s.civ));
  const mine = l.seats[o.seat];
  const civSelect = `<select id="lobby-civ" aria-label="Your civ"><option value="">Random civ</option>${CIVS.filter((c) => !taken.has(c.id))
    .map((c) => `<option value="${c.id}" ${mine?.civ === c.id ? "selected" : ""}>${esc(c.name)}</option>`)
    .join("")}</select>`;
  const seats = l.seats
    .map(
      (s) =>
        `<tr><td>Seat ${s.seat + 1}${s.seat === 0 ? " (host)" : ""}</td><td>${s.name ? esc(s.name) : "<span class='muted'>open: AI if nobody joins</span>"}</td><td>${s.seat === o.seat ? civSelect : s.civ ? esc(CIV_BY_ID[s.civ]?.name ?? s.civ) : "Random"}</td><td>${s.name ? (s.connected ? "here" : "away") : ""}</td></tr>`,
    )
    .join("");
  $("#game").hidden = true;
  $("#start").hidden = false;
  $("#start").innerHTML = `
    <div class="start-card">
      <h1>Game ${esc(l.code)}</h1>
      <p class="lede">Share the code <b class="code">${esc(l.code)}</b> and the server address <code>${esc(o.url.replace(/^ws/, "http"))}</code>. Friends open that address (or this page) and join with the code.</p>
      <p class="civ-note">${l.numPlayers} civs: ${l.humanSeats} human seats, the rest AI. ${l.turnSeconds ? `Turn timer: ${l.turnSeconds} seconds.` : "No turn timer."}</p>
      <div class="scroll"><table class="stack"><thead><tr><th>Seat</th><th>Player</th><th>Civ</th><th></th></tr></thead><tbody>${seats}</tbody></table></div>
      <div class="start-actions">
        ${o.host ? `<button class="primary" data-action="lobby-start">Start the game</button>` : `<p class="muted">Waiting for the host to start…</p>`}
        <button data-action="lobby-leave">Leave</button>
      </div>
    </div>`;
  $("#lobby-civ").addEventListener("change", (e) => o.send({ t: "pick", civ: (e.target as HTMLSelectElement).value }));
}

function leaveOnline(handToAi: boolean): void {
  ui.online?.close(handToAi);
  ui.online = null;
  ui.game = null;
  ui.panel = null;
  forgetSession();
  $("#game").hidden = true;
  $("#handoff").hidden = true;
  showStart();
}

function humans(): Player[] {
  return g().players.filter((p) => p.isHuman && p.alive);
}

function focusHome(): void {
  const p = me();
  const cap = g().cities.find((c) => c.id === p.capitalCityId);
  const u = g().units.find((x) => x.owner === p.id);
  const t = cap?.tile ?? u?.tile ?? p.originalCapitalTile;
  requestAnimationFrame(() => ui.map!.centerOn(g(), t));
}

// ---------------- commands ----------------
/**
 * Apply a command. Locally it runs at once and returns whether it worked. Online it goes to the
 * server and returns false; `then` runs (and the screen redraws) once the server has accepted it.
 */
function run(cmd: Command, then?: (res: CommandResult) => void): boolean {
  if (ui.online) {
    ui.online.command(cmd, (res) => {
      if (!res.ok) flash(res.error ?? "Not allowed");
      else then?.(res);
      render();
    });
    return false;
  }
  const res = submit(g(), cmd);
  if (!res.ok) flash(res.error ?? "Not allowed");
  else then?.(res);
  autosave();
  return res.ok;
}

function flash(msg: string): void {
  ui.toast = msg;
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout((flash as unknown as { t: number }).t);
  (flash as unknown as { t: number }).t = window.setTimeout(() => (el.hidden = true), 2600);
}

function autosave(): void {
  if (ui.online) return; // the server keeps online games
  try {
    localStorage.setItem(SAVE_KEY, saveGame(g()));
  } catch {
    /* storage may be unavailable */
  }
}

function endTurn(): void {
  if (ui.online) {
    run({ type: me().endedTurn ? "cancelEndTurn" : "endTurn", player: ui.viewer });
    return;
  }
  const before = g().turn;
  const viewer = ui.viewer;
  run({ type: "endTurn", player: ui.viewer });
  ui.sel = {};
  roundNews(viewer, before);
  const next = humans().find((p) => !p.endedTurn);
  if (g().turn !== before) {
    ui.viewer = humans()[0]?.id ?? 0;
    if (humans().length > 1) showHandoff();
    else focusHomeIfIdle();
  } else if (next) {
    ui.viewer = next.id;
    showHandoff();
  }
  if (g().winner) showWinner();
  render();
}

/** After a round: tell the player what others did to them during it. */
function roundNews(viewer: number, before: number): void {
  if (g().turn === before) return;
  const important = g().events.filter(
    (e) => e.player === viewer && e.turn === before && ["war", "peace", "battle", "combat", "conquest", "flip", "eliminated", "alliance", "influence", "religion", "grievance", "politics", "wonder", "space", "victory"].includes(e.kind) && !/^(Your army|You )/.test(e.text),
  );
  if (important.length) flash(important.slice(-2).map((e) => e.text).join(" · ") + (important.length > 2 ? ` (+${important.length - 2} more in Log)` : ""));
}

function focusHomeIfIdle(): void {
  /* keep the camera where the player left it */
}

function showHandoff(): void {
  const p = me();
  const el = $("#handoff");
  el.innerHTML = `<div class="start-card"><h2 style="color:${hex(p.color)}">${esc(p.name)}</h2><p>Turn ${g().turn}. Pass the device to ${esc(p.name)}'s player.</p><button class="primary" data-action="handoff-go">Start turn</button></div>`;
  el.hidden = false;
}

function victoryName(kind: string): string {
  return kind === "score" ? "Score" : VICTORY_INFO[kind as keyof typeof VICTORY_INFO]?.name ?? kind;
}

function showWinner(): void {
  const w = g().winner!;
  const p = g().players[w.player];
  const mine = ui.online ? w.player === ui.viewer : humans().some((h) => h.id === w.player);
  const how =
    w.kind === "score"
      ? `It had the highest score when the turn limit passed.`
      : `${esc(VICTORY_INFO[w.kind as keyof typeof VICTORY_INFO].tip)}`;
  const el = $("#handoff");
  el.innerHTML = `<div class="start-card winner-card"><p class="muted">Turn ${w.turn}</p><h2 style="color:${hex(p.color)}">${mine ? "Victory!" : `${esc(p.name)} wins`}</h2><p><b>${esc(p.name)}</b> won a <b>${esc(victoryName(w.kind))}</b> victory.</p><p class="explain">${how}</p><div class="acts"><button class="primary" data-action="winner-view">See every meter</button><button data-action="winner-close">Keep looking at the map</button><button data-action="new-game">New game</button></div></div>`;
  el.hidden = false;
}

// ---------------- map taps ----------------
function onTap(tile: number): void {
  const game = g();
  const sel = ui.sel;
  const unitsHere = game.units.filter((u) => u.tile === tile && u.owner === ui.viewer);
  const city = game.cities.find((c) => c.tile === tile);
  const selected = sel.unit !== undefined ? game.units.find((u) => u.id === sel.unit) : undefined;

  // An air wing: tap a target in range to preview a strike (tap again to strike), or a base to rebase.
  if (selected && isAir(selected.type) && tile !== selected.tile) {
    const base = rebaseTargets(game, selected).find((x) => x.tile === tile);
    if (base) {
      ui.sel = { unit: selected.id, tile: selected.tile, path: [tile] };
      render();
      return;
    }
    if (sel.strike === tile) {
      doStrike(selected.id, { kind: "tile", tile });
      render();
      return;
    }
    ui.sel = { unit: selected.id, tile: selected.tile, strike: tile };
    render();
    return;
  }

  // An army tapping a visible enemy (or a foreign city) in range plans an attack; a second tap strikes.
  if (selected?.army && tile !== selected.tile && hasForeignTarget(tile)) {
    const d = distance(game.map, selected.tile, tile);
    if (d <= 2) {
      if (sel.attack === tile) {
        const pv = previewAttack(game, selected, tile);
        if (pv.ok && pv.capture && pv.target === "city") {
          flash("Choose Keep or Raze in the army card.");
        } else doAttack(selected.id, tile, false);
      } else ui.sel = { unit: selected.id, tile: selected.tile, attack: tile };
      render();
      return;
    }
  }

  if (selected && tile !== selected.tile && !unitsHere.length && !(city && city.owner === ui.viewer)) {
    // Second tap on the same destination confirms the move.
    if (sel.tile === tile && sel.path) {
      run({ type: "moveUnit", player: ui.viewer, unit: selected.id, to: tile });
      ui.sel = { unit: selected.id, tile: selected.tile };
    } else {
      const path = findPath(game, ui.viewer, selected.tile, tile);
      ui.sel = { unit: selected.id, tile, path: path ?? undefined };
      if (!path) flash("Can't get there");
    }
    render();
    return;
  }
  if (city && city.owner === ui.viewer && !(unitsHere.length && sel.tile !== tile)) {
    ui.sel = { tile };
    openPanel("city", city.id);
    return;
  }
  if (unitsHere.length) {
    // Cycle through stacked units on repeated taps.
    const idx = unitsHere.findIndex((u) => u.id === sel.unit);
    const u = unitsHere[(idx + 1) % unitsHere.length];
    ui.sel = { unit: u.id, tile };
    render();
    return;
  }
  ui.sel = { tile };
  render();
}

// ---------------- rendering ----------------
function render(): void {
  if (!ui.game) return;
  renderHud();
  renderSelection();
  renderPanel();
  const game = g();
  ui.map!.redraw(game, ui.viewer, { ...ui.sel, attack: ui.sel.attack ?? ui.sel.strike }, mapOptions());
}

/** Overlays for the map: sea regions, an air wing's range, yields, and the settling lens. */
function mapOptions(): MapOptions {
  const game = g();
  const sel = ui.sel.unit !== undefined ? game.units.find((x) => x.id === ui.sel.unit) : undefined;
  const mine = sel && sel.owner === ui.viewer;
  const range = mine && isAir(sel.type) ? { tile: sel.tile, r: wingRange(sel) } : undefined;
  const settle = mine && UNITS[sel.type].role === "settler" ? settleLens(sel) : undefined;
  return { seas: ui.seas, range, yields: ui.yields, settle };
}

let lensCache: { key: string; v: { bad: number[]; best: number[] } } | null = null;
/** Red where a city can't go, stars on the three best sites the player can see near the settler. */
function settleLens(u: Unit): { bad: number[]; best: number[] } {
  const game = g();
  const key = `${game.turn}:${u.tile}:${game.cities.length}:${ui.viewer}`;
  if (lensCache?.key === key) return lensCache.v;
  const explored = me().explored;
  const bad: number[] = [];
  const scored: { t: number; s: number }[] = [];
  for (const t of radius(game.map, u.tile, 9)) {
    if (!explored[t]) continue;
    const tile = game.map.tiles[t];
    if (!isLand(tile)) continue;
    if (foundCityProblem(game, t, ui.viewer)) {
      bad.push(t);
      continue;
    }
    if (distance(game.map, u.tile, t) <= 6) scored.push({ t, s: siteScore(game, ui.viewer, t, true) });
  }
  scored.sort((a, b) => b.s - a.s);
  const best: number[] = [];
  for (const x of scored) {
    if (best.length >= 3) break;
    // Spread the suggestions out: no two closer than the minimum city distance.
    if (best.every((b) => distance(game.map, b, x.t) >= game.balance.city.minCityDistance)) best.push(x.t);
  }
  lensCache = { key, v: { bad, best } };
  return lensCache.v;
}

/** What a city founded on this tile would get, or why it can't be founded. */
function siteHtml(tile: number, label: string): string {
  const game = g();
  if (!me().explored[tile]) return "";
  const pv = sitePreview(game, tile, ui.viewer);
  if (pv.problem) return `<div class="site bad-site"><b>${esc(label)}: can't found a city here.</b><br>${esc(pv.problem)}</div>`;
  const water = pv.freshWater ? "fresh water (river or lake)" : pv.coastal ? "on the coast (no fresh water)" : "no water nearby";
  const res = pv.resources.slice(0, 6).map((r) => `<span class="rtag r-${r.cls}"${tip(`${r.name}: ${r.cls} resource${r.cls === "luxury" ? ", supplies amenities once improved" : r.cls === "strategic" ? ", needed for some units" : ", extra yields once improved"}`)}>${esc(r.name)}</span>`).join(" ");
  return `<div class="site"><b>${esc(label)}</b>
    <div class="kv"><span>Housing</span><b>${pv.housing}${q(`A city starts with housing ${game.balance.city.housingFreshWater} next to a river or lake, ${game.balance.city.housingCoastal} on the coast, ${game.balance.city.housingNone} otherwise. Population stops growing at the housing cap.`)} <span class="muted">${esc(water)}</span></b>
    <span>First ring</span><b>${yieldChips(pv.ring1)}${q("Total yields of the six tiles around the city: what it works first.")}</b>
    <span>Resources</span><b>${res || '<span class="muted">none seen within 2 tiles</span>'}</b></div>
    ${pv.foreignTiles ? `<p class="warn">${pv.foreignTiles} nearby tile${pv.foreignTiles > 1 ? "s" : ""} already belong to another civ.</p>` : ""}</div>`;
}

function doStrike(unit: number, target: StrikeTarget): void {
  const game = g();
  const mark = game.events.length;
  run({ type: "strike", player: ui.viewer, unit, target }, () => {
    const news = g().events.slice(mark).filter((e) => e.player === ui.viewer).map((e) => e.text);
    flash(news.slice(-2).join(" · ") || "Strike flown.");
    const still = g().units.find((x) => x.id === unit);
    ui.sel = still ? { unit, tile: still.tile } : {};
  });
}

function strikePreviewHtml(u: Unit, target: StrikeTarget): string {
  const game = g();
  const pv = previewStrike(game, u, target);
  if (!pv.ok) return `<div class="preview"><p class="warn">${esc(pv.error ?? "Cannot strike")}</p></div>`;
  const lines = [`<p><b>Strike: ${esc(pv.label)}</b></p>`];
  if (pv.kind === "army") lines.push(`<p>Expected damage <b class="good">${Math.round(pv.damage)}</b> (±20%), morale −${Math.round(pv.moraleLoss)}.</p>`);
  if (pv.kind === "city") lines.push(`<p>Expected damage <b class="good">${Math.round(pv.damage)}</b> to the city, <b>${Math.round(pv.wallDamage)}</b> to walls.</p>`);
  if (pv.kind === "luxury") lines.push(`<p>Wrecks the improvement: the luxury stops counting until it is repaired.</p>`);
  if (pv.kind === "route") lines.push(`<p>Cuts the route this turn: no goods, gold, science or diffusion flow along it.</p>`);
  if (pv.interceptor >= 0) {
    const f = game.units.find((x) => x.id === pv.interceptor)!;
    lines.push(`<p class="warn">${esc(game.players[f.owner].name)} ${esc(UNITS[f.type].name)} will intercept: you lose about <b>${Math.round(pv.interceptLoss)}</b> health${pv.escort >= 0 ? " (halved by your escort fighter)" : ""}.</p>`);
  } else lines.push(`<p class="muted">No enemy fighter can intercept.</p>`);
  const act = target.kind === "tile" ? `strike:${u.id}:${target.tile}` : `strike-route:${u.id}:${target.trade}`;
  return `<div class="preview">${lines.join("")}<div class="acts"><button class="primary" data-action="${act}">Strike</button></div></div>`;
}

function wingCard(u: Unit): string {
  const game = g();
  const def = UNITS[u.type];
  const carrier = u.carrier !== undefined ? game.units.find((x) => x.id === u.carrier) : undefined;
  const city = game.cities.find((c) => c.tile === u.tile);
  const where = carrier ? `on a carrier at sea` : city ? `in ${esc(city.name)}` : "–";
  const ready = wingReady(game, u);
  const acts: string[] = [];
  const preview = ui.sel.strike !== undefined ? strikePreviewHtml(u, { kind: "tile", tile: ui.sel.strike }) : "";
  if (ui.sel.path?.length && ui.sel.path[0] !== u.tile) {
    const to = ui.sel.path[0];
    const t = rebaseTargets(game, u).find((x) => x.tile === to);
    if (t) acts.push(`<button class="primary" data-action="rebase:${u.id}:${to}:${t.carrier ?? ""}">Rebase ${t.carrier !== undefined ? "onto the carrier" : `to ${esc(game.cities.find((c) => c.tile === to)?.name ?? "")}`}</button>`);
  }
  acts.push(`<button data-action="automate:${u.id}" title="Each turn, strike the best target in range automatically">${u.automated ? "Stop auto-strike" : "Auto-strike"}</button>`);
  acts.push(`<button data-action="disband:${u.id}">Disband</button>`);
  // Trade routes of enemies within range.
  const routes = game.trade
    .map((t, k) => ({ t, k }))
    .filter(({ t }) => atWar(game, ui.viewer, t.a) || atWar(game, ui.viewer, t.b))
    .filter(({ k }) => previewStrike(game, u, { kind: "route", trade: k }).ok)
    .map(({ t, k }) => `<button data-action="plan-route:${u.id}:${k}">Route ${esc(game.players[t.a].name)}–${esc(game.players[t.b].name)}</button>`);
  const routePreview = ui.sel.strikeRoute !== undefined ? strikePreviewHtml(u, { kind: "route", trade: ui.sel.strikeRoute }) : "";
  return `<h3>${esc(def.name)} <span class="muted">${where}</span></h3>
    <div class="kv"><span>Health</span><b>${u.hp}/100</b><span>Range</span><b>${def.range} tiles</b><span>Strike</span><b>${def.ranged}</b><span>Air combat</span><b>${def.strength}</b><span>This turn</span><b class="${ready ? "good" : "muted"}">${ready ? "Ready" : "Already acted"}</b></div>
    <p class="muted">${esc(def.tooltip)}</p>
    ${preview}${routePreview}
    <div class="acts">${acts.join("")}</div>
    ${routes.length && ready ? `<p class="hint">Enemy trade routes in range:</p><div class="acts">${routes.join("")}</div>` : ""}
    <p class="hint">Tap a target within ${def.range} tiles to preview a strike, tap again to strike. Tap one of your cities or carriers within ${def.range! * 2} tiles to rebase. Each wing acts once per turn: a strike, a rebase or standing ready to intercept.</p>`;
}

function renderHud(): void {
  const p = me();
  const s = p.stats;
  const band = moodBand(g(), p.mood);
  const tech = p.tech.current ? TECH_BY_ID[p.tech.current] : null;
  const civic = p.civics.current ? CIVIC_BY_ID[p.civics.current] : null;
  const pending = g().proposals.filter((x) => x.to === p.id).length;
  const techPct = tech ? Math.min(100, ((p.tech.progress[tech.id] ?? 0) / researchCost(g(), p.id, tech.id, "tech")) * 100) : 0;
  const civicPct = civic ? Math.min(100, ((p.civics.progress[civic.id] ?? 0) / researchCost(g(), p.id, civic.id, "civic")) * 100) : 0;
  $("#hud").innerHTML = `
    <div class="hud-civ" style="--c:${hex(p.color)}"><span class="chip"></span><b>${esc(p.name)}</b><span class="muted">Turn ${g().turn} · ${esc(ERAS[playerEra(p)].name)}</span></div>
    <div class="hud-stats">
      <span${tip(`Gold in the treasury (${sign(s.yields.gold)} a turn). Pays upkeep, buys items outright and upgrades armies. Debt hurts national mood.`)}>${yIcon("gold")} <b>${Math.round(p.gold)}</b> <small>${sign(s.yields.gold)}</small></span>
      <span${tip("Science per turn, including what trade partners add. Researches technologies.")}>${yIcon("science")} <b>${n1(s.yields.science)}</b></span>
      <span${tip("Culture per turn. Adopts civics and becomes influence for messengers.")}>${yIcon("culture")} <b>${n1(s.yields.culture)}</b></span>
      <span${tip(`Faith (${sign(s.yields.faith)} a turn): founds a religion and buys preachers.`)}>${yIcon("faith")} <b>${Math.round(p.faith)}</b></span>
      <span${tip(`Influence: ${Math.round(p.stats.yields.culture * g().balance.politics.cultureToInfluence * 10) / 10} a turn from culture. Buys messengers, who shift foreign citizens toward your government.`)}>Infl <b>${Math.round(p.influence)}</b></span>
      <span${tip(`National mood: ${moodTip(p)} It sets your armies' base morale and adds or removes amenities in every city.`)}>Mood <b>${esc(band.name)}</b></span>
      ${p.atWarWith.length ? `<span class="bad" title="At war with ${esc(p.atWarWith.map((x) => g().players[x].name).join(", "))}. War weariness ${Math.round(p.warWeariness)} lowers national mood by ${n1(-wearinessMood(g(), p))}.">At war</span>` : p.warWeariness > 0 ? `<span title="War weariness fades in peace">Weariness ${Math.round(p.warWeariness)}</span>` : ""}
    </div>
    <div class="hud-research">
      <button data-action="open:research" class="${tech ? "" : "attn"}"${tip("Open the technology tree")}><span class="bar" style="width:${techPct}%"></span>${tech ? esc(tech.name) + ` · ${turnsToResearch(g(), p.id, tech.id, "tech")}t` : "Choose research"}</button>
      <button data-action="open:civics" class="${civic ? "" : "attn"}"${tip("Open the civics tree")}><span class="bar civic" style="width:${civicPct}%"></span>${civic ? esc(civic.name) + ` · ${turnsToResearch(g(), p.id, civic.id, "civic")}t` : "Choose civic"}</button>
      <button data-action="next-unit" class="${idleUnits().length ? "attn" : ""}" title="Select the next unit that has moves left">Units ${idleUnits().length || ""}</button>
    </div>
    <nav class="hud-nav">
      <button data-action="open:trade">Trade${pending ? ` <span class="badge">${pending}</span>` : ""}</button>
      <button data-action="open:economy">Economy</button>
      <button data-action="open:politics">Politics${politicsAttention(p) ? ` <span class="badge">!</span>` : ""}</button>
      <button data-action="open:rivals">Rivals${g().peaceProposals.some((x) => x.to === p.id) || g().allianceProposals.some((x) => x.to === p.id) ? ` <span class="badge">!</span>` : ""}</button>
      <button data-action="open:victory">Victory${victoryThreats().length ? ` <span class="badge">!</span>` : ""}</button>
      <button data-action="yields" class="${ui.yields ? "on" : ""}" title="Show every tile's yields on the map">Yields</button>
      <button data-action="seas" class="${ui.seas ? "on" : ""}" title="Show sea regions and who controls each">Seas</button>
      <button data-action="open:log">Log</button>
      ${ui.online ? `<button data-action="open:chat">Chat${ui.online.unread ? ` <span class="badge">${ui.online.unread}</span>` : ""}</button>` : ""}
      <button data-action="open:guide" title="How the game works">Guide</button>
      <button data-action="open:menu">Menu</button>
    </nav>
    ${ui.online ? onlineEndTurn(p) : `<button class="end-turn primary" data-action="end-turn">End turn</button>`}`;
  // Panels sit below the HUD, however many rows it wraps to.
  document.documentElement.style.setProperty("--hud-h", `${$("#hud").offsetHeight}px`);
}

/** Online end-turn button: who we are waiting for, the timer, and taking an ended turn back. */
function onlineEndTurn(p: Player): string {
  const o = ui.online!;
  const waiting = g().players.filter((q) => q.alive && q.isHuman && !q.endedTurn && q.id !== p.id);
  const left = o.secondsLeft();
  const timer = left === null ? "" : `<span id="turn-timer" class="turn-timer ${left <= 15 ? "bad" : ""}">${fmtClock(left)}</span>`;
  const net = o.connected ? "" : `<span class="bad" title="Trying to reconnect to the game server">Offline</span>`;
  if (p.endedTurn)
    return `<button class="end-turn waiting" data-action="end-turn" title="Take your turn back to keep playing">${net}${timer}Waiting for ${waiting.length ? esc(waiting.map((q) => q.name).join(", ")) : "the world"} · Undo</button>`;
  return `<button class="end-turn primary" data-action="end-turn" title="${waiting.length ? `Still playing: ${esc(waiting.map((q) => q.name).join(", "))}` : "Everyone else is done"}">${net}${timer}End turn${waiting.length ? "" : " (last)"}</button>`;
}

function fmtClock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} `;
}

/** Own units that still have moves, are not automated and have no standing move order. */
function idleUnits() {
  const war = me().atWarWith.length > 0;
  return g().units.filter(
    (u) => u.owner === ui.viewer && u.moves > 0 && !u.automated && u.target < 0 && (!u.army || (war && !u.army.pinned && u.army.morale > 0)),
  );
}

/** A visible foreign army, unit or a foreign city stands on this tile. */
function hasForeignTarget(tile: number): boolean {
  const game = g();
  if (game.cities.some((c) => c.tile === tile && c.owner !== ui.viewer)) return true;
  return game.units.some((u) => u.tile === tile && u.owner !== ui.viewer && unitVisibleTo(game, ui.viewer, u));
}

function doAttack(unit: number, tile: number, raze: boolean): void {
  const game = g();
  const u = game.units.find((x) => x.id === unit);
  const target = game.cities.find((c) => c.tile === tile) ?? game.units.find((x) => x.tile === tile && x.owner !== ui.viewer);
  const owner = target ? ("pop" in target ? target.owner : target.owner) : -1;
  if (owner >= 0 && !atWar(game, ui.viewer, owner)) {
    flash(`You are at peace with ${game.players[owner].name}. Declare war in Rivals first.`);
    return;
  }
  const mark = game.events.length;
  if (u) ui.sel = { unit, tile: u.tile };
  run({ type: "attack", player: ui.viewer, unit, tile, raze }, () => {
    const news = g().events.slice(mark).filter((e) => e.player === ui.viewer).map((e) => e.text);
    flash(news.slice(-2).join(" · ") || "Attacked.");
    const still = g().units.find((x) => x.id === unit);
    ui.sel = still ? { unit, tile: still.tile } : {};
  });
}

function pct(x: number): string {
  return (x >= 0 ? "+" : "") + Math.round(x * 100) + "%";
}

/** One side of a fight: the big number, then every modifier as points that add up to it. */
function strengthSide(who: string, s: Strength, cls: string): string {
  const rows = strengthBreakdown(s).map((m) => {
    const pts = Math.round(m.points * 10) / 10;
    return `<li class="${pts >= 0 ? "good" : "bad"}"><span>${pts >= 0 ? "+" : "−"}${n1(Math.abs(pts))}</span> ${esc(m.label)}</li>`;
  });
  const mm = (s.moraleMods ?? []).filter((m) => Math.round(m.amount) !== 0);
  const moraleTip = `Morale ${Math.round(s.morale)} scales strength ×${s.moraleMult.toFixed(2)}.${mm.length ? " Includes " + mm.map((m) => `${m.label} ${sign(Math.round(m.amount))}`).join(", ") + "." : ""}`;
  return `<div class="cs-side ${cls}">
    <div class="cs-who">${esc(who)}</div>
    <div class="cs-num"${tip("Combat strength: base × (1 + modifiers) × morale")}>${Math.round(s.total)}</div>
    <ul class="cs-mods"><li><span>${n1(s.base)}</span> Base</li>${rows.join("")}</ul>
    <div class="muted cs-morale"${tip(moraleTip)}>Morale ${Math.round(s.morale)} · ×${s.moraleMult.toFixed(2)}</div>
  </div>`;
}

function hpBar(label: string, now: number, after: number, max: number): string {
  const a = Math.max(0, Math.min(max, after));
  return `<div class="hpb"><span class="hpl">${esc(label)}</span><span class="hpt"><i class="lost" style="width:${(now / max) * 100}%"></i><i class="left" style="width:${(a / max) * 100}%"></i></span><span class="hpn">${Math.round(now)} → <b>${Math.round(a)}</b></span></div>`;
}

/** Civ-style verdict from the expected damage each way. */
function outcomeLabel(pv: AttackPreview, defHp: number, atkHp: number): { text: string; cls: string } {
  if (pv.capture) return { text: "Captures the city", cls: "good" };
  if (pv.target === "army" && pv.damageToDefender >= defHp) return { text: "Decisive victory: destroys them", cls: "good" };
  if (pv.damageToAttacker >= atkHp) return { text: "Decisive defeat: your army is destroyed", cls: "bad" };
  const d = pv.damageToDefender - pv.damageToAttacker;
  if (d >= 20) return { text: "Major victory", cls: "good" };
  if (d >= 6) return { text: "Minor victory", cls: "good" };
  if (d > -6) return { text: "Stalemate", cls: "" };
  if (d > -20) return { text: "Minor defeat", cls: "bad" };
  return { text: "Major defeat", cls: "bad" };
}

function attackPreviewHtml(u: Unit, tile: number): string {
  const game = g();
  const pv: AttackPreview = previewAttack(game, u, tile);
  if (!pv.ok) {
    const city = game.cities.find((c) => c.tile === tile);
    const owner = city?.owner ?? game.units.find((x) => x.tile === tile && x.owner !== ui.viewer)?.owner;
    const peace = owner !== undefined && !atWar(game, ui.viewer, owner);
    return `<div class="preview"><p class="warn">${esc(pv.error ?? "Cannot attack")}${peace ? " — declare war in Rivals first." : ""}</p></div>`;
  }
  const tgt = game.units.find((x) => x.tile === tile && x.army);
  const target = pv.target === "city" ? game.cities.find((c) => c.tile === tile)!.name : pv.target === "army" ? `${game.players[pv.targetOwner].name} ${tgt && unitDomain(tgt.type) === "sea" ? "fleet" : "army"}` : "civilians";
  if (pv.target === "civilian") {
    return `<div class="preview"><p>Capture ${esc(game.players[pv.targetOwner].name)} civilians here.</p><div class="acts"><button class="primary" data-action="attack:${u.id}:${tile}:0">Capture</button></div></div>`;
  }
  const city = game.cities.find((c) => c.tile === tile);
  const defMax = pv.target === "city" ? game.balance.combat.city.hp : game.balance.units.maxHp;
  const defHp = pv.target === "city" ? city!.hp : tgt!.hp;
  const res = outcomeLabel(pv, defHp, u.hp);
  const bars = [hpBar("You", u.hp, u.hp - pv.damageToAttacker, game.balance.units.maxHp), hpBar(pv.target === "city" ? "City" : "Them", defHp, defHp - pv.damageToDefender, defMax)];
  if (pv.target === "city" && city && maxWallHp(city)) bars.push(hpBar("Walls", city.wallHp, city.wallHp - pv.wallDamage, maxWallHp(city)));
  let acts = `<button class="primary" data-action="attack:${u.id}:${tile}:0">${pv.capture ? "Attack and keep" : "Attack"}</button>`;
  if (pv.capture && city && canRaze(city)) acts += `<button data-action="attack:${u.id}:${tile}:1">Attack and raze</button>`;
  return `<div class="preview combat">
    <p class="cs-title"><b>${pv.mode === "melee" ? "Melee" : "Ranged"} attack on ${esc(target)}</b>${pv.ambush ? ` <span class="good">Ambush!</span>` : ""}</p>
    <div class="cs">${strengthSide("You", pv.attacker, "atk")}<div class="cs-vs">vs</div>${pv.defender ? strengthSide(pv.target === "city" ? "City" : "Them", pv.defender, "def") : ""}</div>
    <p class="cs-result ${res.cls}">${esc(res.text)}</p>
    ${bars.join("")}
    <p class="muted small">Expected damage, ±${Math.round(game.balance.combat.damageRandom * 100)}%.${pv.mode === "ranged" ? " Ranged attacks take no damage back." : ""}</p>
    <div class="acts">${acts}</div></div>`;
}

/** Attack and defense numbers for an army card, each with its breakdown on hover. */
function armyStrengthRow(u: Unit): string {
  const s = armyStrengths(g(), u);
  const cell = (label: string, icon: string, x: Strength | null, why: string) => {
    if (!x) return "";
    const parts = [`Base ${n1(x.base)}`, ...strengthBreakdown(x).map((m) => `${m.points >= 0 ? "+" : "−"}${n1(Math.abs(m.points))} ${m.label}`)];
    return `<div class="cs-cell"${tip(`${why} ${parts.join(", ")} = ${Math.round(x.total)}.`)}><span class="cs-i">${icon}</span><b>${Math.round(x.total)}</b><span class="muted">${label}</span></div>`;
  };
  return `<div class="cs-row">${cell("Attack", "⚔", s.melee, "Melee attack before situational modifiers (rivers, flanking, charge, ambush).")}${cell("Ranged", "➶", s.ranged, "Ranged attack (2 tiles) before situational modifiers.")}${cell("Defense", "⛨", s.defense, "Defense on this tile.")}</div>`;
}

function armyCard(u: Unit): string {
  const game = g();
  const a = u.army!;
  const p = me();
  const lead = UNITS[leadType(u)];
  const members = a.members
    .map((m, k) => {
      const d = UNITS[m];
      const st = d.ranged ? `${d.strength}/${d.ranged} ranged` : `${d.strength}`;
      return `<li>${esc(d.name)} <span class="muted">${d.cls} · ${st}</span>${a.members.length > 1 ? ` <button class="mini" data-action="split:${u.id}:${k}" title="Detach this unit as its own army">Split</button>` : ""}</li>`;
    })
    .join("");
  const status: string[] = [];
  if (a.pinned) status.push(`<span class="warn">Pinned: hit in melee, cannot move away this turn</span>`);
  if (a.encircled) status.push(`<span class="bad">Encircled: loses morale every turn, surrenders at 0</span>`);
  if (a.fortify >= 1) status.push(`<span class="good">Fortified +10% defense</span>`);
  if (a.morale <= 0) status.push(`<span class="bad">Morale 0: cannot fight</span>`);
  if (isEmbarked(game, u)) status.push(`<span class="warn">Embarked: defends at ${game.balance.naval.embarkedStrength} and cannot attack until it lands</span>`);
  const sea = unitDomain(u.type) === "sea";
  if (sea || isEmbarked(game, u)) {
    const r = game.map.tiles[u.tile].sea;
    const ctl = r >= 0 ? game.seaControl[r] : -1;
    status.push(`<span>${esc(seaName(game, r))}: ${ctl >= 0 ? `controlled by ${esc(game.players[ctl].name)}` : "nobody controls it"}</span>`);
  }
  const carried = game.units.filter((w) => w.carrier === u.id).length;
  if (carried) status.push(`<span>Carrying ${carried} air wing${carried > 1 ? "s" : ""}</span>`);
  const acts: string[] = [];
  const preview = ui.sel.attack !== undefined ? attackPreviewHtml(u, ui.sel.attack) : "";
  if (ui.sel.path && ui.sel.tile !== u.tile) acts.push(`<button class="primary" data-action="move:${u.id}:${ui.sel.tile}">Move here (${ui.sel.path.length} tiles)</button>`);
  // Merge with own armies on or next to this tile.
  for (const o of game.units.filter((x) => x.owner === p.id && x.id !== u.id && distance(game.map, x.tile, u.tile) <= 1)) {
    if (o.army && o.army.members.length + a.members.length <= armyCap(game, o)) acts.push(`<button data-action="merge:${u.id}:${o.id}" title="Join that army (up to ${armyCap(game, o)} units)">Merge into ${esc(UNITS[leadType(o)].name)} army</button>`);
    if (!o.army && o.type === "general" && !a.general) acts.push(`<button data-action="merge:${o.id}:${u.id}">Take General</button>`);
  }
  const cost = upgradeCost(game, u);
  if (cost > 0) acts.push(`<button data-action="upgrade:${u.id}" ${p.gold >= cost && game.map.tiles[u.tile].owner === p.id ? "" : "disabled"} title="Upgrade every unit with a newer version (inside your borders)">Upgrade (${cost}g)</button>`);
  for (const k of promotionsAvailable(game, u)) acts.push(`<button data-action="promote:${u.id}:${k}" title="${esc(PROMOTIONS[k].tooltip)}">Promote: ${esc(PROMOTIONS[k].name)}</button>`);
  acts.push(`<button data-action="disband:${u.id}">Disband</button>`);
  const vet = veteranLevel(game, u);
  return `<h3>${esc(lead.name)} ${sea ? "fleet" : "army"} <span class="muted">${a.members.length}/${armyCap(game, u)}</span></h3>
    ${preview}
    ${armyStrengthRow(u)}
    <div class="kv"><span>Health</span><b>${u.hp}/100${q(`Low health weakens an army: up to −${Math.round(game.balance.combat.hpStrengthLoss * 100)}% strength. Armies heal ${game.balance.combat.heal.own} a turn at home if they don't act.`)}</b><span>Morale</span><b>${Math.round(a.morale)} (strength ×${moraleMultiplier(game, a.morale).toFixed(2)})${q("Morale scales combat strength; 0 means the army cannot fight. It drops when you lose fights or are encircled, rises when you win, and drifts back to your national mood's level while resting at home.")}</b><span>Moves</span><b>${n1(u.moves)}/${Math.min(...a.members.map((m) => UNITS[m].moves))}</b></div>
    ${status.length ? `<p>${status.join(" · ")}</p>` : ""}
    <div class="acts">${acts.join("")}</div>
    <p class="hint">Tap a tile to plan a move; tap an enemy within ${lead.ranged ? 2 : 1} to preview an attack, tap again to strike.</p>
    <ul class="members">${members}</ul>
    <p class="muted">${a.general ? `Led by ${esc(a.general)} (+10 morale, morale losses −40%).` : "No general: holds 2 units."} ${a.xp} xp${vet ? ` · veteran ${vet}` : ""}${a.promotions.length ? " · " + a.promotions.map((k) => PROMOTIONS[k].name).join(", ") : ""}</p>
    ${tileInfo(u.tile)}`;
}

function foreignUnitCard(u: Unit): string {
  const game = g();
  const owner = game.players[u.owner];
  if (!u.army) {
    const expel = isInfluenceUnit(u.type) && game.map.tiles[u.tile].owner === ui.viewer;
    const what = u.type === "preacher" && u.religion ? ` of ${RELIGION_BY_ID[u.religion].name}` : u.type === "messenger" ? ` (${FAMILY_NAMES[govFamily(owner)]})` : "";
    return `<h3 style="color:${hex(owner.color)}">${esc(owner.name)} ${esc(UNITS[u.type].name)}${esc(what)}</h3>${
      expel ? `<p class="explain">Inside your borders. Expelling it removes it at once.</p><div class="acts"><button class="danger" data-action="expel:${u.id}">Expel</button></div>` : ""
    }${tileInfo(u.tile)}`;
  }
  const list = u.army.members.map((m) => UNITS[m].name).join(", ");
  const sel = game.units.find((x) => x.id === ui.sel.unit && x.owner === ui.viewer);
  return `<h3 style="color:${hex(owner.color)}">${esc(owner.name)} ${unitDomain(u.type) === "sea" ? "fleet" : isEmbarked(game, u) ? "army (embarked)" : "army"}</h3><p>${esc(list)}${u.army.general ? " · general" : ""}</p>
    ${armyStrengthRow(u)}
    <div class="kv"><span>Health</span><b>${u.hp}/100</b><span>Morale</span><b>${Math.round(u.army.morale)}</b><span>Relation</span><b class="${atWar(game, ui.viewer, u.owner) ? "bad" : ""}">${atWar(game, ui.viewer, u.owner) ? "At war" : "At peace"}</b></div>
    ${sel?.army ? attackPreviewHtml(sel, u.tile) : ""}${tileInfo(u.tile)}`;
}

function tileInfo(tile: number): string {
  const t = g().map.tiles[tile];
  if (!me().explored[tile]) return `<p class="muted">Unexplored.</p>`;
  const y = tileYields(g(), tile, me());
  const parts: string[] = [];
  const terrain = TERRAIN[t.terrain];
  parts.push(`<span${tip(terrain.tooltip)}>${esc(terrain.name)}${t.hills ? " hills" : ""}${t.mountain ? " (mountain)" : ""}</span>`);
  if (t.feature) parts.push(`<span${tip(FEATURES[t.feature].tooltip)}>${esc(FEATURES[t.feature].name)}</span>`);
  if (t.river) parts.push(`<span${tip("Fresh water: a city here or next to it starts with more housing. Attacking across a river is harder.")}>River</span>`);
  if (t.resource && resourceVisibleTo(t.resource)) {
    const r = RESOURCES[t.resource];
    parts.push(`<span class="rtag r-${r.cls}"${tip(`${r.cls} resource. Improve it with a ${r.improvement}${r.cls === "luxury" ? " to supply amenities to " + g().balance.amenity.luxuryCitiesPerType + " cities" : ""}.`)}>${esc(r.name)}</span>`);
  }
  if (t.improvement) parts.push(esc(t.improvement === "district" ? DISTRICTS[t.district!]?.name ?? "District" : t.improvement));
  const owner = t.owner >= 0 ? g().players[t.owner].name : "Unclaimed";
  if (t.sea >= 0) {
    const ctl = g().seaControl[t.sea] ?? -1;
    parts.push(esc(`${seaName(g(), t.sea)} (${ctl >= 0 ? `${g().players[ctl].name} controls it` : "uncontrolled"})`));
  }
  return `<p class="tile-info"><b>${parts.join(" · ")}</b></p><p>${yieldChips(y)} <span class="muted">· ${esc(owner)}</span></p>`;
}

function resourceVisibleTo(id: string): boolean {
  return resourceVisible(me(), id);
}

/** A city's defense number with its breakdown. */
function cityStrengthHtml(c: City): string {
  const s = cityStrength(g(), c);
  const parts = [`Base ${n1(s.base)}`, ...strengthBreakdown(s).map((m) => `${m.points >= 0 ? "+" : "−"}${n1(Math.abs(m.points))} ${m.label}`)];
  return `<span${tip(`City defense: ${parts.join(", ")} = ${Math.round(s.total)}. Based on the best land unit its owner can build, plus a garrison and the palace.`)}>⛨ ${Math.round(s.total)}</span>`;
}

function renderSelection(): void {
  const el = $("#selection");
  const game = g();
  const u = ui.sel.unit !== undefined ? game.units.find((x) => x.id === ui.sel.unit) : undefined;
  if (u && u.owner === ui.viewer && u.army) {
    el.innerHTML = armyCard(u);
    el.hidden = false;
    return;
  }
  if (u && u.owner === ui.viewer && isAir(u.type)) {
    el.innerHTML = wingCard(u);
    el.hidden = false;
    return;
  }
  if (u && u.owner === ui.viewer && isInfluenceUnit(u.type)) {
    el.innerHTML = influenceUnitCard(u);
    el.hidden = false;
    return;
  }
  if (u && u.owner === ui.viewer) {
    const def = UNITS[u.type];
    const acts: string[] = [];
    let site = "";
    if (def.role === "settler") {
      const problem = foundCityProblem(game, u.tile, u.owner);
      acts.push(`<button class="primary" data-action="found:${u.id}" ${problem ? "disabled" : ""}>Found city here</button>`);
      site = siteHtml(u.tile, "Here");
      if (ui.sel.path && ui.sel.tile !== undefined && ui.sel.tile !== u.tile) site += siteHtml(ui.sel.tile, "At the destination");
      site += `<p class="hint"><span class="star">★</span> Gold stars mark the best sites nearby; red tiles can't hold a city (too close to another city, foreign land, water or mountains). Yield icons show while a settler is selected.</p>`;
    }
    if (def.role === "builder") {
      const imp = bestImprovementFor(game, u.tile, me());
      acts.push(`<button data-action="improve:${u.id}" ${imp && game.map.tiles[u.tile].owner === u.owner ? "" : "disabled"}>Build ${imp ?? "improvement"}</button>`);
      acts.push(`<button data-action="automate:${u.id}">${u.automated ? "Stop automation" : "Automate"}</button>`);
    }
    if (ui.sel.path && ui.sel.tile !== u.tile) acts.push(`<button class="primary" data-action="move:${u.id}:${ui.sel.tile}">Move here (${ui.sel.path.length} tiles)</button>`);
    acts.push(`<button data-action="disband:${u.id}">Disband</button>`);
    el.innerHTML = `<h3>${esc(def.name)}</h3><p class="muted">${esc(def.tooltip)} Moves ${n1(u.moves)}/${def.moves}${def.role === "builder" ? ` · ${u.charges} charges` : ""}</p>
      <p class="hint">Tap a tile to plan a move, tap it again (or press Move) to go.</p><div class="acts">${acts.join("")}</div>${site}${def.role === "settler" ? "" : tileInfo(u.tile)}`;
    el.hidden = false;
  } else if (ui.sel.tile !== undefined) {
    const foreign = game.units.find((x) => x.tile === ui.sel.tile && x.owner !== ui.viewer && unitVisibleTo(game, ui.viewer, x));
    const fc = game.cities.find((c) => c.tile === ui.sel.tile && c.owner !== ui.viewer);
    if (foreign) el.innerHTML = foreignUnitCard(foreign);
    else if (fc && me().explored[fc.tile]) {
      const o = game.players[fc.owner];
      const rel = majorityReligion(game, fc);
      el.innerHTML = `<h3 style="color:${hex(o.color)}">${esc(fc.name)}</h3><p>${esc(o.name)} · pop ${fc.pop}</p><div class="kv"><span>Strength</span><b>${cityStrengthHtml(fc)}</b><span>Health</span><b>${fc.hp}/${game.balance.combat.city.hp}</b><span>Walls</span><b>${maxWallHp(fc) ? `${fc.wallHp}/${maxWallHp(fc)}` : "none"}</b><span>Religion</span><b>${rel ? esc(RELIGION_BY_ID[rel].name) : "none"}</b><span>Citizens prefer</span><b>${fc.preferred ? esc(FAMILY_NAMES[fc.preferred as GovFamily]) : "–"} government</b></div>${tileInfo(fc.tile)}`;
    } else el.innerHTML = tileInfo(ui.sel.tile);
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

function openPanel(kind: string, id?: number): void {
  ui.panel = { kind, id };
  render();
}

function renderPanel(): void {
  const el = $("#panel");
  if (!ui.panel) {
    el.hidden = true;
    el.classList.remove("wide");
    return;
  }
  const k = ui.panel.kind;
  let html = "";
  if (k === "city") html = cityPanel(ui.panel.id!);
  else if (k === "research") html = treePanel(g(), me(), "tech", unlocksOf);
  else if (k === "civics") html = treePanel(g(), me(), "civic", unlocksOf);
  else if (k === "guide") html = guidePanel(g(), ui.guide);
  else if (k === "trade") html = tradePanel();
  else if (k === "economy") html = economyPanel();
  else if (k === "government" || k === "politics") html = politicsPanel();
  else if (k === "rivals") html = rivalsPanel();
  else if (k === "victory") html = victoryPanel();
  else if (k === "log") html = logPanel();
  else if (k === "menu") html = menuPanel();
  else if (k === "chat") html = chatPanel();
  const tree = k === "research" || k === "civics";
  const oldTree = el.querySelector<HTMLElement>(".tree-scroll");
  if (oldTree) ui.treeScroll[oldTree.dataset.tree!] = oldTree.scrollLeft;
  hideTip();
  el.classList.toggle("wide", tree);
  el.innerHTML = `<button class="close" data-action="close" aria-label="Close">×</button>${html}`;
  el.hidden = false;
  const sc = el.querySelector<HTMLElement>(".tree-scroll");
  if (sc) {
    const kind = sc.dataset.tree!;
    sc.scrollLeft = ui.treeScroll[kind] >= 0 ? ui.treeScroll[kind] : treeFocusX(me(), kind as "tech" | "civic");
  }
}

// ---------------- city ----------------
function itemName(item: BuildItem): string {
  if (isGoodsProject(item)) return GOODS_PROJECT_INFO.name;
  if (item.kind === "project") return PROJECT_BY_ID[item.id].name;
  return item.kind === "unit" ? UNITS[item.id].name : item.kind === "building" ? BUILDINGS[item.id].name : DISTRICTS[item.id].name;
}
function itemTip(item: BuildItem): string {
  if (item.kind === "unit" && UNITS[item.id].role === "military") {
    const d = UNITS[item.id];
    return `${d.cls}, strength ${d.strength}${d.ranged ? `, ranged ${d.ranged}` : ""}, ${d.moves} moves. ${d.tooltip}`;
  }
  if (isGoodsProject(item)) return GOODS_PROJECT_INFO.tooltip;
  if (item.kind === "project") return PROJECT_BY_ID[item.id].tooltip;
  if (item.kind === "building" && BUILDINGS[item.id].wonder) {
    const b = BUILDINGS[item.id];
    return `${b.tooltip} Tourism +${(b.tourism ?? 0) + g().balance.victory.culture.tourismPerWonder}. Only one city in the world can build it: if a rival finishes first, the production carries over.`;
  }
  return item.kind === "unit" ? UNITS[item.id].tooltip : item.kind === "building" ? BUILDINGS[item.id].tooltip : DISTRICTS[item.id].tooltip;
}

function cityPanel(id: number): string {
  const game = g();
  const c = game.cities.find((x) => x.id === id);
  if (!c) return "<p>City gone.</p>";
  const proj = cityProjection(game, c);
  const last = c.last.housing ? c.last : null;
  const y = last?.yields ?? proj.yields;
  const housing = proj.housing;
  const surplus = y.food - game.balance.city.foodPerCitizen * c.pop;
  const need = growthNeeded(game, c.pop);
  const growTurns = surplus > 0 ? Math.ceil((need - c.food) / surplus) : Infinity;
  const am = last ? last : { amenitySupply: 0, amenityDemand: 0, amenityBalance: 0, attraction: 0 };
  const goods = makingGoods(c);
  const current = goods ? undefined : c.queue[0];
  const opts = buildOptions(game, c);
  const goodsNow = proj.goods || cityProjection(game, { ...c, queue: [] }).goods;
  const presence = me().met.filter((id) => game.players[id].alive).length;
  const row = (it: BuildItem) => {
    const turns = turnsToBuild(game, c, it);
    const gold = !isPurchasable(it) ? null : purchaseCost(game, c.owner, it, "gold");
    const active = current && current.kind === it.kind && current.id === it.id;
    return `<div class="opt ${active ? "active" : ""}">
      <button class="opt-main" data-action="build:${c.id}:${it.kind}:${it.id}"><b>${esc(itemName(it))}</b>${it.kind === "building" && BUILDINGS[it.id].wonder ? ' <span class="tag">wonder</span>' : it.kind === "project" ? ' <span class="tag">space</span>' : ""}<span class="muted">${esc(itemTip(it))}</span></button>
      <span class="opt-meta">${turns}t</span>
      ${gold !== null ? `<button class="buy" data-action="buy:${c.id}:${it.kind}:${it.id}" ${me().gold >= gold ? "" : "disabled"} title="Buy now with gold">${gold}g</button>` : ""}
    </div>`;
  };
  const loyaltyNote =
    c.pop <= 1 && c.loyalty < game.balance.loyalty.max
      ? `<p class="warn">At 1 population this city is open to loyalty pressure: loyalty ${Math.round(c.loyalty)}/100. If it reaches 0 the city joins the neighbor pressing hardest.</p>`
      : "";
  const blockade =
    c.blockadedBy >= 0
      ? `<p class="bad">Blockaded by ${esc(game.players[c.blockadedBy].name)}: its goods cannot be exported, −${game.balance.naval.blockadeAmenities} amenities and −${game.balance.naval.blockadeLoyalty} loyalty per turn. Break their control of the nearby sea to lift it.</p>`
      : "";
  const wingsHere = game.units.filter((w) => w.tile === c.tile && isAir(w.type) && w.carrier === undefined);
  const wingsLine = wingsHere.length
    ? `<p>Air wings: ${wingsHere.map((w) => `<button class="mini" data-action="select-unit:${w.id}">${esc(UNITS[w.type].name)}</button>`).join(" ")} <span class="muted">(${wingsHere.length}/${game.balance.naval.airSlotsPerCity} slots)</span></p>`
    : "";
  return `
    <h2>${esc(c.name)} <span class="muted">pop ${c.pop}</span></h2>
    ${blockade}${wingsLine}
    <div class="yields">
      ${(["food", "production", "gold", "science", "culture", "faith"] as const).map((k) => `<span class="y y-${k}"${tip(YIELD_TIP[k])}>${yIcon(k, 16)}<b>${n1(y[k])}</b> ${k}</span>`).join("")}
    </div>
    <p class="explain">Each citizen works a tile and adds ${Math.round(game.balance.city.popYieldBonusPerCitizen * 100)}% to every yield here.</p>
    <div class="kv">
      <span>Growth</span><b>${surplus > 0 ? `${Math.round(c.food)}/${need} food · ${growTurns === Infinity ? "–" : growTurns + " turns"}` : surplus < 0 ? "Starving" : "Stagnant"}${q(`Food left after each citizen eats ${game.balance.city.foodPerCitizen} (${sign(surplus)} a turn) fills the growth box. Growth halves one below the housing cap and stops at it.`)}</b>
      <span>Housing</span><b>${c.pop}/${housing}${c.pop >= housing ? " (full: growth stops)" : ""}${q("Housing caps population. Fresh water, the coast, the palace, some buildings and districts add housing.")}</b>
      <span>Amenities</span><b class="${am.amenityBalance < 0 ? "bad" : "good"}">${last ? `${n1(am.amenitySupply)} supply − ${n1(am.amenityDemand)} demand = ${sign(am.amenityBalance)}` : "counted at the end of the turn"}${q("Citizens want amenities, and demand per citizen rises as the city grows. Supply comes from luxuries, buildings, national mood and civilian goods. A surplus speeds growth; a deficit stops it and slowly empties the city.")}</b>
      <span>Attraction</span><b>${last ? n1(am.attraction) : "–"}${q("How appealing the city is (amenities, culture, goods). People migrate from less attractive cities nearby to more attractive ones.")}</b>
      ${cityTourism(game, c) > 0 ? `<span>Tourism</span><b>${n1(cityTourism(game, c))} per turn</b>` : ""}
      <span>Defense</span><b>${cityStrengthHtml(c)} · ${c.hp}/${game.balance.combat.city.hp} health${maxWallHp(c) ? ` · walls ${c.wallHp}/${maxWallHp(c)}` : " · no walls"}${q("Walls must be broken before the city itself takes full damage. A city with walls fires at enemy armies next to it each turn.")}</b>
    </div>
    <p class="explain">Demand per citizen grows faster than population. A deficit stops growth and slowly empties the city down to 1; higher attraction than nearby cities pulls migrants in.</p>
    ${loyaltyNote}
    ${cityPoliticsBlock(c)}
    <h3>Production</h3>
    <div class="opt goods-project ${goods ? "active" : ""}">
      <button class="opt-main" data-action="goods:${c.id}"><b>${GOODS_PROJECT_INFO.name} <span class="tag">city center</span></b><span class="muted">Turn ${n1(y.production)} production into ~${n1(goodsNow)} goods per turn. Goods keep citizens happy, sell through trade agreements, and build your market presence in ${presence ? `all ${presence} civs you have met` : "every civ you meet"}, like tourism (economic victory). Runs until you queue something else.</span></button>
      <span class="opt-meta">${goods ? "active" : "∞"}</span>
    </div>
    ${current ? `<p>Building <b>${esc(itemName(current))}</b>: ${Math.round(c.productionStored)} stored · ${turnsToBuild(game, c, current)} turns, then back to ${GOODS_PROJECT_INFO.name}.</p>` : `<p class="muted">Making civilian goods. Pick something below to build it first; the city returns to goods when it is done.</p>`}
    ${opts.map(row).join("")}
  `;
}

// ---------------- research ----------------
function unlocksOf(id: string, kind: "tech" | "civic"): string {
  const key = kind === "tech" ? "tech" : "civic";
  const out: string[] = [];
  for (const b of Object.values(BUILDINGS)) if ((b as unknown as Record<string, unknown>)[key] === id) out.push(b.name);
  for (const d of Object.values(DISTRICTS)) if ((d as unknown as Record<string, unknown>)[key] === id) out.push(d.name);
  for (const u of Object.values(UNITS)) if ((u as unknown as Record<string, unknown>)[key] === id) out.push(u.name);
  for (const gv of Object.values(GOVERNMENTS)) if (kind === "civic" && gv.civic === id) out.push(gv.name);
  return out.join(", ");
}

// ---------------- trade ----------------
function tradePanel(): string {
  const game = g();
  const p = me();
  const partners = tradePartners(game, p.id);
  const cap = tradeCapacity(game, p.id);
  const props = game.proposals.filter((x) => x.to === p.id);
  const spare = spareTradeCapacity(game, p.id);
  const rows = p.met
    .map((id) => game.players[id])
    .filter((q) => q.alive)
    .map((q) => {
      const has = partners.includes(q.id);
      const pv = previewTrade(game, p.id, q.id);
      const proposed = props.some((x) => x.from === q.id);
      const sent = game.proposals.some((x) => x.from === p.id && x.to === q.id);
      const atWar = p.atWarWith.includes(q.id);
      const ob = p.openBordersTo.includes(q.id);
      const theirSpare = spareTradeCapacity(game, q.id);
      // Why an agreement can't be made right now, shown instead of a dead button.
      const blocked = atWar
        ? `You are at war with ${q.name}.`
        : spare <= 0
          ? `All ${cap} of your trade slots are in use. End an agreement or get more slots (see above).`
          : theirSpare <= 0
            ? `${q.name} has no free trade slot.`
            : "";
      const action = has
        ? `<button data-action="trade-cancel:${q.id}" title="Ends the agreement. ${esc(q.name)} will hold a grievance against you.">End agreement</button>`
        : proposed && !blocked
          ? `<button class="primary" data-action="trade-accept:${q.id}">Accept their offer</button><button data-action="trade-decline:${q.id}" title="They will hold a grievance against you">Decline</button>`
          : proposed
            ? `<span class="warn">They offered an agreement, but you can't accept: ${esc(blocked)}</span><button data-action="trade-decline:${q.id}" title="They will hold a grievance against you">Decline</button>`
            : sent
              ? `<span class="muted">Proposal sent: waiting for ${esc(q.name)}</span>`
              : blocked
                ? `<span class="muted">${esc(blocked)}</span>`
                : `<button class="primary" data-action="trade-propose:${q.id}">Propose agreement</button>`;
      return `<div class="civ-row" style="--c:${hex(q.color)}">
        <div class="civ-head"><span class="chip"></span><b>${esc(q.name)}</b><span class="muted">goods quality ${n1(q.stats.goodsQuality)} · science ${n1(q.stats.yields.science)} · ${techCount(q)} techs</span></div>
        ${routeLine(p.id, q.id)}
        <div class="preview">
          <span>${has ? "Now" : "If you trade"}: science <b>${sign(pv.science[0])}</b>/turn</span>
          <span>gold <b>${sign(pv.gold[0])}</b>/turn</span>
          <span>diffusion: they know <b>${pv.techsToLearn[0]}</b> techs you don't</span>
          <span>goods comparison: amenities per citizen <b class="${pv.goodsAmenityDelta[0] < 0 ? "bad" : "good"}">${sign(pv.goodsAmenityDelta[0])}</b></span>
          <span class="muted">They get science ${sign(pv.science[1])}, gold ${sign(pv.gold[1])}, ${pv.techsToLearn[1]} techs to learn from you.</span>
        </div>
        <div class="acts">${action}
          <button data-action="borders:${q.id}:${ob ? 0 : 1}" title="Open borders let their units and messengers in and allow migration both ways if they open theirs too">${ob ? "Close borders" : "Open borders"}</button>
          <span class="muted">${q.openBordersTo.includes(p.id) ? "Their borders are open to you" : "Their borders are closed"}</span></div>
      </div>`;
    })
    .join("");
  const sources = tradeCapacitySources(game, p.id);
  const have = sources.filter((x) => x.n > 0);
  const next = sources.filter((x) => x.n === 0).map((x) => x.label.replace(/^(Tech|Civic): (.*)$/, "$2 ($1)").replace(/^Each /, "").replace(/^Cities \(1 per (\d+); you have (\d+)\)$/, "every $1 cities"));
  const capTable = `<div class="capbox ${spare <= 0 ? "full" : ""}">
    <p><b>Trade slots: ${partners.length}/${cap} used</b>${q("Each agreement uses one slot on both sides.")} <span class="muted">(${have.map((x) => `${esc(x.label)} +${x.n}`).join(", ")})</span></p>
    ${spare <= 0 ? `<p class="warn">All your slots are in use: end an agreement to start a new one, or get more slots.</p>` : ""}
    <p class="muted">More slots come from: ${esc(next.join(", "))}.</p></div>`;
  return `<h2>Trade agreements <span class="muted">${partners.length}/${cap} used</span></h2>
    <p class="explain">An agreement trades goods both ways and gives each side science scaled by the other's output. The weaker side also gets cheaper techs (diffusion). Citizens start comparing your goods with the partner's. Either side can end it at any time.</p>
    ${capTable}
    ${rows || "<p>You haven't met anyone yet. Explore with your scout.</p>"}`;
}

/** How goods travel to a partner, and whether anyone is raiding that path. */
function routeLine(a: number, b: number): string {
  const game = g();
  const t = game.trade.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)) ?? { a, b, sinceTurn: game.turn };
  const path = routePath(game, t);
  const how =
    path.kind === "land" ? "Overland between capitals" : path.kind === "sea" ? `By sea through ${path.regions.map((r) => seaName(game, r)).join(", ")}` : "No path an enemy can raid";
  const live = game.trade.includes(t as never);
  const raiders = routeRaiders(game, t, path);
  const status: string[] = [];
  if (live && ((t.raided && t.raided.turn === game.turn - 1) || (t.cutUntil !== undefined && t.cutUntil >= game.turn - 1))) status.push(`<b class="bad">Cut last turn</b>`);
  if (live && !routeOpen(game, t)) status.push(`<b class="bad">Cut this turn by an air strike</b>`);
  if (raiders.length) status.push(`<span class="warn">Raided by ${raiders.map((r) => esc(game.players[r.pid].name) + (r.privateer ? " privateers" : "")).join(", ")}: it carries nothing while they stay</span>`);
  return `<p class="muted">${esc(how)}${status.length ? " · " + status.join(" · ") : ""}</p>`;
}

// ---------------- economy ----------------
function economyPanel(): string {
  const p = me();
  const s = p.stats;
  const pct = Math.round(p.exportShare * 100);
  const pv = previewExportShare(g(), p.id, p.exportShare);
  const track = victoryTrack(g(), p.id, "economic");
  const goodsCities = g().cities.filter((c) => c.owner === p.id && makingGoods(c));
  return `<h2>Economy</h2>
    <div class="kv">
      <span>Goods made</span><b>${n1(s.goodsProduced)} / turn</b>
      <span>Goods quality</span><b>${n1(s.goodsQuality)} (citizens compare against ${n1(s.referenceQuality)})</b>
      <span>Goods per citizen</span><b>${n1(s.goodsPerCitizen)} → ${sign(s.goodsAmenityPerCitizen)} amenities each</b>
      <span>Imports / exports</span><b>${n1(s.goodsImported)} / ${n1(s.goodsExported)}</b>
      <span>Trade gold</span><b>${sign(s.tradeGoldEarned - s.tradeGoldPaid)} / turn</b>
      <span>GDP</span><b>${n1(s.gdp)}</b>
    </div>
    <h3>Export share: <span id="xs-val">${pct}%</span></h3>
    <input id="export-share" type="range" min="0" max="100" step="5" value="${pct}" aria-label="Export share">
    <p class="preview" id="xs-preview">${exportPreviewText(pv)}</p>
    <p class="explain">Cities running the ${GOODS_PROJECT_INFO.name} project make goods. Goods are pooled empire-wide: what you keep becomes amenities at home (first goods count most); what you export through trade agreements earns gold, more when your goods beat the buyer's.</p>
    <p class="muted">Making goods: ${goodsCities.length ? goodsCities.map((c) => esc(c.name)).join(", ") : "no cities"}.</p>
    <h3>Market presence${q("Works like tourism: every turn your goods (quantity × quality) add presence in every civ you have met, boosted by trade, open borders, alliances and their citizens leaning to your government. You win the economic victory when your presence in every rival beats its home market, which grows with all of its production.")}</h3>
    <p class="explain">Your goods value this turn: <b>${n1(goodsPower(p))}</b>. Economic victory needs every bar full.</p>
    ${track.lines
      .map((l) => {
        const m = exportMultiplier(g(), p.id, l.pid);
        const ratio = l.target > 0 ? Math.min(1, l.value / l.target) : 0;
        return `<div class="bar-row" title="${esc(`${Math.round(l.value)} of ${Math.round(l.target)} · ×${m.mult.toFixed(2)}${m.parts.length ? ": " + m.parts.join(", ") : ""}`)}"><span>${esc(l.label)}</span><span class="track"><span style="width:${ratio * 100}%;background:${hex(p.color)}"></span></span><span class="muted">${Math.round(ratio * 100)}% · ×${m.mult.toFixed(2)}</span></div>`;
      })
      .join("")}
    ${track.lines.length ? "" : `<p class="muted">Meet other civs to build presence in their markets.</p>`}`;
}

function exportPreviewText(pv: { goldPerTurn: number; goodsAmenityPerCitizen: number; exported: number }): string {
  return `At this setting: exports ${n1(pv.exported)} goods, trade gold ${sign(pv.goldPerTurn)}/turn, goods amenities ${sign(pv.goodsAmenityPerCitizen)} per citizen.`;
}

// ---------------- government ----------------
function governmentPanel(): string {
  const p = me();
  const cur = GOVERNMENTS[p.government];
  const fams = ["republican", "autocratic", "collectivist", "theocratic"] as const;
  return `<h2>Government</h2>
    <p>Current: <b>${esc(cur.name)}</b>${p.governmentTransition > 0 ? ` <span class="warn">transition: ${p.governmentTransition} turns (production, science and culture paused)</span>` : ""}</p>
    <p class="explain">Moving up to a newly unlocked tier is instant. Switching sideways within a tier pauses production, science and culture for 2/3/4 turns (tier 1/2/3).</p>
    <div class="gov-grid">${fams
      .map(
        (f) => `<div class="gov-col"><h4>${f[0].toUpperCase() + f.slice(1)}</h4>${Object.values(GOVERNMENTS)
          .filter((x) => x.family === f)
          .sort((a, b) => a.tier - b.tier)
          .map((x) => {
            const ok = knows(p, x);
            const isCur = x.id === p.government;
            const sideways = x.tier <= cur.tier && !isCur;
            const note = !ok ? `needs ${CIVIC_BY_ID[x.civic!]?.name}` : isCur ? "current" : sideways ? `${g().balance.government.transitionTurns[x.tier]}-turn transition` : "instant";
            return `<button class="gov ${isCur ? "active" : ""}" data-action="gov:${x.id}" ${ok && !isCur ? "" : "disabled"}><b>${esc(x.name)}</b><span class="muted">Tier ${x.tier} · ${esc(x.tooltip)} · ${esc(note)}</span></button>`;
          })
          .join("")}</div>`,
      )
      .join("")}</div>`;
}

// ---------------- politics ----------------
function moodTip(p: Player): string {
  const lines = moodBreakdown(g(), p).map((x) => `${x.label}: ${x.amount >= 0 && x.label !== "Base" ? "+" : ""}${Math.round(x.amount * 10) / 10}`);
  return `National mood ${Math.round(p.mood)}. Sets a flat amenity bonus in every city and every army's base morale.\n${lines.join("\n")}`;
}

function politicsAttention(p: Player): boolean {
  return !cannotFoundReligion(g(), p) || (p.policyFree && suggestPolicies(g(), p).some((x) => !p.policies.includes(x)));
}

const STANCE_TIP: Record<string, string> = {
  Conqueror: "Offensive and insular: fights for land and security, closed to foreign ideas.",
  Crusader: "Offensive and extroverted: spreads its government with messengers and is ready to fight.",
  Hermit: "Defensive and insular: walls out conversion and loyalty pressure.",
  Missionary: "Defensive and extroverted: spreads its government peacefully and defends its allies.",
};

function axis(v: number, neg: string, pos: string): string {
  const pctv = Math.round(((v + 1) / 2) * 100);
  return `<div class="axis"><span>${neg}</span><div class="axis-bar"><i style="left:${pctv}%"></i></div><span>${pos}</span><b>${v >= 0 ? "+" : ""}${v.toFixed(2)}</b></div>`;
}

function politicsPanel(): string {
  const game = g();
  const p = me();
  const b = game.balance.politics;
  const st = stance(p.ideology);
  const fam = govFamily(p);
  const mine = citiesOf(game, p.id);
  const foreign = mine.filter((c) => leansForeign(game, c));
  const homeShare = fam === "none" ? 0 : leaningShare(game, p.id, fam);
  // Your government abroad: share of each rival's citizens leaning to it, and what that does for your goods.
  const abroad =
    fam === "none"
      ? `<p class="muted">A Chiefdom has no government family to spread. Adopt a government (below) and your cities start spreading it.</p>`
      : p.met
          .map((id) => game.players[id])
          .filter((q) => q.alive)
          .map((q) => {
            const share = leaningShare(game, q.id, fam);
            const bonus = share * game.balance.victory.economic.leaningBonus;
            return `<div class="bar-row" title="${esc(`${Math.round(share * 100)}% of ${q.name}'s citizens lean ${FAMILY_NAMES[fam]}: your goods count +${Math.round(bonus * 100)}% toward market presence there`)}"><span>${esc(q.name)}</span><span class="track"><span style="width:${share * 100}%;background:${hex(p.color)}"></span></span><span class="muted">${Math.round(share * 100)}% · goods +${Math.round(bonus * 100)}%</span></div>`;
          })
          .join("") || `<p class="muted">Meet other civs to spread your government to them.</p>`;
  const mood = moodBreakdown(game, p)
    .map((x) => `<span>${esc(x.label)}</span><b class="${x.amount < 0 ? "bad" : ""}">${x.label === "Base" ? "" : x.amount >= 0 ? "+" : ""}${n1(x.amount)}</b>`)
    .join("");
  const gr = Object.entries(p.grievances)
    .filter(([, v]) => v >= 0.5)
    .map(([q, v]) => `${esc(game.players[Number(q)].name)} ${Math.round(v)}${p.atWarWith.includes(Number(q)) ? " (at war: +morale)" : ""}`)
    .join(", ");
  return `<h2>Politics</h2>
    <p class="explain">Politics works like religion. Every city spreads its owner's government family to itself and to cities within ${b.leaningRange} tiles; happy cities and the capital spread it hardest. Messengers convert citizens directly. A city leans to a family when more than half its citizens favor it.</p>
    <h3>Your cities${q(`A city leaning to a foreign government has ${b.mismatchAmenity} amenities and loses loyalty every turn. Bigger cities never drop below ${b.loyaltyFloorAbovePop1} loyalty; at 1 population the civ whose government it favors can win it over.`)}</h3>
    <div class="kv">
      <span>Government family</span><b>${esc(FAMILY_NAMES[fam])}</b>
      <span>Citizens behind it</span><b>${fam === "none" ? "–" : `${Math.round(homeShare * 100)}%`}</b>
      <span>Cities leaning foreign</span><b class="${foreign.length ? "bad" : "good"}">${foreign.length ? foreign.map((c) => `${esc(c.name)} (${esc(FAMILY_NAMES[c.preferred as GovFamily])})`).join(", ") : "none"}</b>
    </div>
    <h3>Your government abroad${q("Citizens in rival civs who lean to your government family make your civilian goods count more toward market presence there (economic victory), and make their 1-population cities easier to win over.")}</h3>
    ${abroad}
    <h3>Temperament · ${esc(st)}</h3>
    <p class="explain">${esc(STANCE_TIP[st])}</p>
    ${axis(p.ideology.outlook, "Insular", "Extroverted")}
    ${axis(p.ideology.posture, "Defensive", "Offensive")}
    <p class="explain">Your civ's fixed character. Extroverted: messengers reach further. Insular: your cities resist foreign governments, religions and loyalty pressure.</p>
    <h3>National mood ${Math.round(p.mood)}</h3>
    <div class="kv">${mood}</div>
    <p class="explain">Grievances: ${gr || "none"}. Outrage lowers mood until you fight the offender, then it becomes morale.</p>
    ${governmentPanel().replace("<h2>Government</h2>", "<h3>Government</h3>")}
    ${policyBlock()}
    ${religionBlock()}`;
}

function policyBlock(): string {
  const game = g();
  const p = me();
  const slots = policySlots(p);
  const draft = ui.policyDraft ?? p.policies;
  const changed = ui.policyDraft !== null && !(draft.length === p.policies.length && draft.every((x) => p.policies.includes(x)));
  const cost = policySwapCost(game, p);
  const card = (id: string, inDraft: boolean) => {
    const d = POLICY_BY_ID[id];
    const fits = inDraft || policiesFit(p, [...draft, id]);
    return `<div class="opt ${inDraft ? "active" : ""}"><button class="opt-main" data-action="policy:${id}" ${fits ? "" : "disabled"}><b>${esc(d.name)}</b><span class="muted">${esc(d.slot)} · ${esc(d.tooltip)}${!fits ? " (no free slot)" : ""}</span></button></div>`;
  };
  const avail = availablePolicies(p).filter((d) => !draft.includes(d.id));
  return `<h3>Policy cards</h3>
    <p class="explain">Slots: ${slots.military} military, ${slots.economic} economic, ${slots.diplomatic} diplomatic, ${slots.wildcard} wildcard (any card). ${p.policyFree ? "Changes are free now (a new civic or government)." : `Changing cards costs ${cost} gold until your next civic or government.`} Tap a card to add or remove it.</p>
    ${draft.map((id) => card(id, true)).join("") || "<p class='muted'>No cards slotted.</p>"}
    <div class="acts"><button data-action="policy-auto">Suggest cards</button>${changed ? `<button class="primary" data-action="policy-apply" ${p.gold >= cost ? "" : "disabled"}>Apply${cost ? ` (${cost} gold)` : " (free)"}</button><button data-action="policy-reset">Undo</button>` : ""}</div>
    <details><summary>Available cards (${avail.length})</summary>${avail.map((d) => card(d.id, false)).join("")}</details>`;
}

function religionBlock(): string {
  const game = g();
  const p = me();
  const r = game.balance.religion;
  if (p.religion) {
    const rel = game.religions.find((x) => x.id === p.religion)!;
    const inc = founderIncome(game, p.id);
    const n = followerCities(game, p.religion).length;
    return `<h3>Religion: ${esc(RELIGION_BY_ID[p.religion].name)}</h3>
      <p class="muted">${rel.beliefs.map((id) => `${esc(BELIEF_BY_ID[id].name)}: ${esc(BELIEF_BY_ID[id].tooltip)}`).join(" ")}</p>
      <p>${n} ${n === 1 ? "city" : "cities"} in the world ${n === 1 ? "follows" : "follow"} it. Founder income: ${Object.entries(inc).map(([k, v]) => `${n1(v ?? 0)} ${k}`).join(", ") || "none"} per turn.</p>
      <p class="explain">Buy preachers with faith in any city that follows it (city screen). They walk to any city, even without open borders, and convert citizens once per turn.</p>`;
  }
  const why = cannotFoundReligion(game, p);
  const relList = religionsLeft(game).map((id) => RELIGION_BY_ID[id]);
  const fol = beliefsLeft(game, "follower");
  const fdr = beliefsLeft(game, "founder");
  const pick = ui.relPick;
  if (!relList.find((x) => x.id === pick.religion)) pick.religion = relList[0]?.id ?? "";
  if (!fol.find((x) => x.id === pick.follower)) pick.follower = fol[0]?.id ?? "";
  if (!fdr.find((x) => x.id === pick.founder)) pick.founder = fdr[0]?.id ?? "";
  const nat = nationalReligion(game, p.id);
  const head = `<h3>Religion</h3><p class="muted">Your citizens mostly follow: ${nat ? esc(RELIGION_BY_ID[nat].name) : "no religion"}. ${game.religions.length} of ${maxReligions(game)} possible religions founded.</p>`;
  if (why && why !== `needs ${r.foundFaith} faith`) return head + `<p class="muted">Founding a religion: ${esc(why)}.</p>`;
  const sel = (name: string, items: { id: string; name: string; tooltip?: string }[], cur: string) =>
    items.map((x) => `<button class="${x.id === cur ? "active" : ""}" data-action="relpick:${name}:${x.id}" title="${esc(x.tooltip ?? "")}">${esc(x.name)}</button>`).join("");
  const rdef = RELIGION_BY_ID[pick.religion];
  return `${head}
    <p class="explain">Found a religion for ${r.foundFaith} faith (you have ${Math.round(p.faith)}). Your holy city converts at once and presses on cities nearby.</p>
    <p><b>Religion</b></p><div class="acts wrap">${sel("religion", relList.map((x) => ({ id: x.id, name: x.name })), pick.religion)}</div>
    <p><b>Follower belief</b></p><div class="acts wrap">${sel("follower", fol, pick.follower)}</div>
    <p class="muted">${esc(BELIEF_BY_ID[pick.follower]?.tooltip ?? "")}</p>
    <p><b>Founder belief</b></p><div class="acts wrap">${sel("founder", fdr, pick.founder)}</div>
    <p class="muted">${esc(BELIEF_BY_ID[pick.founder]?.tooltip ?? "")}</p>
    <div class="acts"><button class="primary" data-action="found-religion" ${why ? "disabled" : ""}>Found ${esc(rdef?.name ?? "religion")}</button></div>`;
}

function cityPoliticsBlock(c: City): string {
  const game = g();
  const p = game.players[c.owner];
  const rel = majorityReligion(game, c);
  const faiths = Object.entries(c.faiths)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, v]) => `${esc(RELIGION_BY_ID[id].name)} ${Math.round(v * 100)}%`)
    .join(" · ");
  const leanings = Object.entries(c.leanings)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([f, v]) => `${esc(FAMILY_NAMES[f as GovFamily])} ${Math.round(v * 100)}%`)
    .join(" · ");
  const ok = !c.preferred || prefersOwnGovernment(game, c);
  const mc = messengerCost(game, p);
  const pc = preacherCost(game, p);
  return `<h3>Politics</h3>
    <div class="kv">
      <span>Religion</span><b>${rel ? esc(RELIGION_BY_ID[rel].name) : "none (no majority)"}${faiths ? ` <span class="muted">(${faiths})</span>` : ""}</b>
      <span>Citizens lean</span><b class="${ok ? "good" : "bad"}">${c.preferred ? `${esc(FAMILY_NAMES[c.preferred as GovFamily])} government` : "no majority"}${ok ? "" : ` (yours is ${esc(FAMILY_NAMES[govFamily(p)])}: −loyalty, ${game.balance.politics.mismatchAmenity} amenities)`}</b>
      <span>Leanings</span><b>${leanings || "–"}</b>
      <span>Loyalty</span><b>${Math.round(c.loyalty)}/100</b>
    </div>
    <p class="explain">Governments spread like religions: from this city and every city within ${game.balance.politics.leaningRange} tiles (happy cities and capitals push hardest), and from messengers. A city leaning to a foreign government loses loyalty, but only flips at 1 population.</p>
    <div class="acts">
      <button data-action="buy-messenger:${c.id}" ${govFamily(p) !== "none" && p.influence >= mc ? "" : "disabled"} title="${govFamily(p) === "none" ? "Adopt a government family first" : "Converts citizens to your government family, at home or abroad (3 uses)"}">Messenger · ${mc} influence</button>
      <button data-action="buy-preacher:${c.id}" ${rel && p.faith >= pc ? "" : "disabled"} title="${rel ? `Spreads ${RELIGION_BY_ID[rel].name} (3 uses)` : "This city follows no religion"}">Preacher · ${pc} faith</button>
    </div>`;
}

function influenceUnitCard(u: Unit): string {
  const game = g();
  const def = UNITS[u.type];
  const target = u.targetCity !== undefined ? game.cities.find((c) => c.id === u.targetCity) : undefined;
  const here = game.cities.filter((c) => distance(game.map, u.tile, c.tile) <= 1);
  const spreadHere = here
    .map((c) => {
      const pv = previewSpread(game, u, c);
      return `<button class="primary" data-action="spread:${u.id}:${c.id}" ${pv.ok ? "" : "disabled"} title="${esc(pv.error ?? "")}">Spread in ${esc(c.name)}${pv.ok ? ` · ${spreadText(pv)}` : ` (${esc(pv.error ?? "")})`}</button>`;
    })
    .join("");
  const options = game.cities
    .filter((c) => !influenceTargetError(game, u, c))
    // Skip cities where a spread would change nothing useful.
    .filter((c) => (u.type === "preacher" ? (c.faiths[u.religion!] ?? 0) < 0.95 : (c.leanings[govFamily(me())] ?? 0) < 0.95))
    .map((c) => ({ c, d: distance(game.map, u.tile, c.tile) }))
    .filter((x) => me().explored[x.c.tile])
    .sort((a, b) => a.d - b.d)
    .slice(0, 8)
    .map(({ c, d }) => {
      const pv = previewSpread(game, { ...u, tile: c.tile, spreadTurn: -1, charges: Math.max(1, u.charges) }, c);
      const owner = game.players[c.owner];
      return `<div class="opt"><button class="opt-main" data-action="send:${u.id}:${c.id}"><b>${esc(c.name)}</b><span class="muted">${esc(owner.name)} · ${d} tiles · ${pv.ok ? esc(spreadText(pv)) : esc(pv.error ?? "")}</span></button></div>`;
    })
    .join("");
  const what = u.type === "preacher" ? `Carries ${esc(RELIGION_BY_ID[u.religion!]?.name ?? "?")}.` : `Promotes ${esc(FAMILY_NAMES[govFamily(me())])} government.`;
  return `<h3>${esc(def.name)}</h3><p class="muted">${what} ${u.charges} uses left · one per turn. ${target ? `Heading to <b>${esc(target.name)}</b>; it spreads there on arrival.` : ""}</p>
    <div class="acts">${spreadHere}</div>
    <p class="hint">Send it to a city: it walks there and spreads automatically each turn.</p>
    ${options || "<p class='muted'>No reachable target (messengers need open borders and range).</p>"}
    <div class="acts"><button data-action="disband:${u.id}">Disband</button></div>${tileInfo(u.tile)}`;
}

function spreadText(pv: ReturnType<typeof previewSpread>): string {
  if (pv.kind === "messenger") return `converts ${Math.round(pv.amount * 100)}% to ${FAMILY_NAMES[pv.family as GovFamily]} → ${pv.after === "none" ? "no majority" : `leans ${FAMILY_NAMES[pv.after as GovFamily]}`}${pv.grievance ? `; owner gains ${pv.grievance} grievance` : ""}`;
  return `converts ${Math.round(pv.amount * 100)}% → ${pv.after === "none" ? "no majority" : RELIGION_BY_ID[pv.after!]?.name ?? pv.after}${pv.grievance ? `; owner gains ${pv.grievance} grievance` : ""}`;
}

// ---------------- rivals & log ----------------
// ---------------- victory ----------------
/** Rivals (met or not) whose closest victory is past the warning line. */
function victoryThreats(): { pid: number; track: VictoryTrack }[] {
  const game = g();
  const out: { pid: number; track: VictoryTrack }[] = [];
  if (game.winner) return out;
  const line = game.balance.ai.victory.threatLevel;
  for (const q of game.players) {
    if (!q.alive || q.id === ui.viewer) continue;
    for (const t of victoryTracks(game, q.id)) if (t.progress >= line) out.push({ pid: q.id, track: t });
  }
  return out;
}

function meter(progress: number, color?: string): string {
  const w = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return `<span class="meter" title="${w}%"><span style="width:${w}%;${color ? `background:${color}` : ""}"></span></span>`;
}

function victoryPanel(): string {
  const game = g();
  const p = me();
  const kinds = enabledVictories(game);
  const civs = game.players.filter((q) => q.alive);
  const name = (q: Player) => (q.id === ui.viewer || p.met.includes(q.id) ? q.name : "Unmet civ");
  const tracks = new Map(civs.map((q) => [q.id, victoryTracks(game, q.id)]));
  const head = `<tr><th>Civ</th>${kinds.map((k) => `<th title="${esc(VICTORY_INFO[k].tip)}"><span class="long">${esc(VICTORY_INFO[k].name)}</span><span class="short">${esc(VICTORY_INFO[k].name.slice(0, 3))}</span></th>`).join("")}</tr>`;
  const rows = civs
    .map((q) => {
      const ts = tracks.get(q.id)!;
      return `<tr style="--c:${hex(q.color)}" class="${q.id === ui.viewer ? "me" : ""}"><td><span class="chip"></span>${esc(name(q))}</td>${ts
        .map((t) => `<td title="${esc(t.summary)}">${meter(t.progress, hex(q.color))}<small>${Math.round(t.progress * 100)}%</small></td>`)
        .join("")}</tr>`;
    })
    .join("");
  const threats = victoryThreats()
    .map((x) => `<li class="warn">${esc(name(game.players[x.pid]))} is close to a ${esc(VICTORY_INFO[x.track.kind].name)} victory (${Math.round(x.track.progress * 100)}%): ${esc(x.track.summary)}.</li>`)
    .join("");
  const counter: Record<string, string> = {
    science: "Counter: war on their Launch Complex cities, or out-research them.",
    culture: "Counter: build culture (domestic tourists come from lifetime culture), close your borders and end trade with them.",
    religious: "Counter: buy preachers to win your cities back, expel theirs, or found your own religion.",
    domination: "Counter: defend your capital, ally against them, and help civs that still hold their capitals.",
    economic: "Counter: end trade with them, expel their messengers, and spread your own government so your citizens stop leaning to theirs.",
  };
  const mine = tracks.get(ui.viewer) ?? [];
  const details = mine
    .map((t) => {
      const lines = t.lines
        .map((l) => {
          const who = l.pid >= 0 ? game.players[l.pid] : null;
          const label = who && l.pid !== ui.viewer && !p.met.includes(l.pid) && t.kind !== "domination" ? "Unmet civ" : l.label;
          let extra = "";
          if (who && l.pid !== ui.viewer && (t.kind === "culture" || t.kind === "economic")) {
            const m = t.kind === "culture" ? tourismMultiplier(game, ui.viewer, l.pid) : exportMultiplier(game, ui.viewer, l.pid);
            extra = m.parts.length ? ` <span class="muted">(${esc(m.parts.join(", "))})</span>` : "";
          }
          const nums = t.kind === "domination" || (t.kind === "science" && l.target === 1) ? "" : `${Math.round(l.value)} / ${Math.round(l.target)} `;
          return `<tr><td>${esc(label)}${extra}</td><td>${nums}${meter(l.target > 0 ? l.value / l.target : l.ok ? 1 : 0)}</td><td class="${l.ok ? "good" : "muted"}">${l.ok ? "✓" : ""}</td></tr>`;
        })
        .join("");
      const unit =
        t.kind === "culture"
          ? `<p class="explain">Your visiting tourists in each rival against its domestic tourists. You make ${n1(p.stats.tourism)} tourism per turn (wonders, arts buildings${p.tech.known[game.balance.victory.culture.lateTech] ? ", and part of your culture" : ""}).</p>`
          : t.kind === "economic"
            ? `<p class="explain">Your export total into each rival against its domestic total (or the floor of ${game.balance.victory.economic.minExportPerTurn} × turn, whichever is higher).</p>`
            : t.kind === "religious"
              ? `<p class="explain">Cities following your religion in each civ against the number needed (more than half).</p>`
              : "";
      return `<details ${t.progress > 0 ? "open" : ""}><summary><b>${esc(VICTORY_INFO[t.kind].name)}</b> ${meter(t.progress)} <span class="muted">${esc(t.summary)}</span></summary><p class="explain">${esc(VICTORY_INFO[t.kind].tip)}</p>${unit}${lines ? `<table class="lines">${lines}</table>` : ""}<p class="muted">${esc(counter[t.kind])}</p></details>`;
    })
    .join("");
  const winner = game.winner ? `<p class="good">${esc(game.players[game.winner.player].name)} won a ${esc(victoryName(game.winner.kind))} victory on turn ${game.winner.turn}.</p>` : "";
  return `<h2>Victory</h2>${winner}
    <p class="explain">The first civ to meet any of these wins. If nobody has by turn ${game.settings.maxTurns}, the highest score wins.</p>
    ${threats ? `<ul class="threats">${threats}</ul>` : ""}
    <div class="table-wrap"><table class="victory">${head}${rows}</table></div>
    <h3>Your paths to victory</h3>${details}`;
}

function rivalsPanel(): string {
  const game = g();
  const p = me();
  const rows = [...game.players]
    .sort((a, b) => b.stats.score - a.stats.score)
    .map((q) => {
      const metOrMe = q.id === ui.viewer || p.met.includes(q.id);
      const rel = nationalReligion(game, q.id);
      return `<tr style="--c:${hex(q.color)}"><td><span class="chip"></span>${metOrMe ? esc(q.name) : "Unmet civ"}${q.alive ? "" : " (gone)"}${isAllied(game, p.id, q.id) ? ' <span class="good">ally</span>' : ""}</td><td>${q.stats.score}</td><td>${techCount(q)}</td><td>${q.stats.totalPop}</td><td>${q.stats.cities}</td><td>${metOrMe ? q.stats.militaryPower : "?"}</td><td>${metOrMe ? esc(GOVERNMENTS[q.government].name) : "?"}</td><td>${metOrMe ? esc(stance(q.ideology)) : "?"}</td><td>${metOrMe && rel ? esc(RELIGION_BY_ID[rel].name) : "–"}</td></tr>`;
    })
    .join("");
  const winner = game.winner
    ? `<p class="good">${esc(game.players[game.winner.player].name)} won a ${esc(victoryName(game.winner.kind))} victory on turn ${game.winner.turn}.</p>`
    : `<p class="muted">Any victory ends the game (see Victory). At turn ${game.settings.maxTurns} the highest score wins.</p>`;
  const incoming = game.peaceProposals
    .filter((x) => x.to === p.id)
    .map((pr) => {
      const from = game.players[pr.from];
      const terms: string[] = [];
      if (pr.gold > 0) terms.push(`they pay you ${pr.gold} gold`);
      if (pr.gold < 0) terms.push(`you pay ${-pr.gold} gold`);
      for (const id of pr.citiesGiven) terms.push(`you receive ${game.cities.find((c) => c.id === id)?.name ?? "a city"}`);
      for (const id of pr.citiesAsked) terms.push(`you give ${game.cities.find((c) => c.id === id)?.name ?? "a city"}`);
      return `<div class="proposal"><p><b>${esc(from.name)}</b> offers peace${terms.length ? ": " + esc(terms.join(", ")) : " (white peace)"}.</p><div class="acts"><button class="primary" data-action="peace-accept:${pr.from}">Accept</button><button data-action="peace-decline:${pr.from}">Decline</button></div></div>`;
    })
    .join("");
  const allianceOffers = game.allianceProposals
    .filter((x) => x.to === p.id)
    .map(
      (pr) => `<div class="proposal"><p><b>${esc(game.players[pr.from].name)}</b> proposes an alliance: shared vision, open borders for units and messengers, better goods prices, and morale against shared enemies. Nothing binds either side.</p><div class="acts"><button class="primary" data-action="ally-accept:${pr.from}">Accept</button><button data-action="ally-decline:${pr.from}">Decline</button></div></div>`,
    )
    .join("");
  const diplo = game.players
    .filter((q) => q.alive && q.id !== p.id && p.met.includes(q.id))
    .map((q) => {
      if (atWar(game, p.id, q.id)) {
        const w = findWar(game, p.id, q.id)!;
        const side = w.a === p.id ? 0 : 1;
        const can = canMakePeace(game, p.id, q.id);
        const theirCities = game.cities.filter((c) => c.owner === q.id && !c.isOriginalCapital);
        const asks = theirCities
          .filter((c) => game.units.some((u) => u.owner === p.id && u.army && distance(game.map, u.tile, c.tile) <= 2))
          .slice(0, 2)
          .map((c) => `<button data-action="peace:${q.id}:0:${c.id}" ${can ? "" : "disabled"}>Peace for ${esc(c.name)}</button>`)
          .join("");
        return `<div class="proposal"><p><b class="bad">At war</b> with <b>${esc(q.name)}</b> since turn ${w.since}${w.aggressor === p.id ? " (you declared)" : ""}. Units lost: you ${w.unitsLost[side]}, them ${w.unitsLost[1 - side]}. Cities lost: you ${w.citiesLost[side]}, them ${w.citiesLost[1 - side]}.</p>
          <p class="explain">${can ? "Peace: armies inside each other's borders go home; cities stay where they are unless the terms move them." : `Peace can be offered after ${game.balance.combat.minWarTurnsBeforePeace} turns of war.`}</p>
          <div class="acts"><button data-action="peace:${q.id}:0" ${can ? "" : "disabled"}>Offer white peace</button><button data-action="peace:${q.id}:100" ${can && p.gold >= 100 ? "" : "disabled"}>Offer peace + 100 gold</button>${asks}</div></div>`;
      }
      const trading = game.trade.some((t) => (t.a === p.id && t.b === q.id) || (t.b === p.id && t.a === q.id));
      const allied = isAllied(game, p.id, q.id);
      const sameFam = govFamily(p) === govFamily(q) && govFamily(p) !== "none";
      const bal = game.balance.politics;
      const effects = [
        allied
          ? `you betray an ally: the alliance ends and your armies get −${bal.alliance.betrayalMorale + (sameFam ? bal.alliance.betrayalSameFamilyExtra : 0)} morale against them for at least ${bal.alliance.betrayalTurns} turns`
          : null,
        (p.grievances[q.id] ?? 0) >= 1 ? `your grievances against them (${Math.round(p.grievances[q.id])}) turn into morale` : null,
        trading ? "your trade agreement ends (and its science, gold and goods)" : null,
        p.openBordersTo.includes(q.id) || q.openBordersTo.includes(p.id) ? "open borders close" : null,
        `war weariness builds by about ${game.balance.combat.weariness.perTurnAtWar}/turn plus losses, lowering mood and so every army's base morale`,
      ].filter(Boolean);
      const theirG = Math.round(q.grievances[p.id] ?? 0);
      const allyBtn = allied
        ? `<button data-action="ally-leave:${q.id}">Leave alliance</button>`
        : `<button data-action="ally-propose:${q.id}" title="Shared vision, open borders for units and messengers, better goods prices, morale against shared enemies">Propose alliance</button>`;
      return `<div class="proposal"><p><b>${esc(q.name)}</b> · ${allied ? '<span class="good">allied</span>' : "at peace"} · ${esc(GOVERNMENTS[q.government].name)}${sameFam ? " (your family)" : ""} · their army ${q.stats.militaryPower} vs yours ${p.stats.militaryPower}${theirG ? ` · they hold ${theirG} grievance against you` : ""}</p>
        <p class="explain">Declaring war: ${esc(effects.join("; "))}.</p>
        <div class="acts">${allyBtn}<button class="danger" data-action="declare-war:${q.id}">Declare war</button></div></div>`;
    })
    .join("");
  const maint = militaryMaintenance(game, p.id);
  return `<h2>Rivals</h2>${winner}${incoming}${allianceOffers}
    <div class="scroll"><table class="stack"><thead><tr><th>Civ</th><th>Score</th><th>Techs</th><th>Pop</th><th>Cities</th><th>Army</th><th>Government</th><th>Stance</th><th>Religion</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h3>War and peace</h3>
    <p class="explain">No deal binds anyone: any agreement can be broken. Army upkeep: ${maint} gold/turn. Generals: ${generalCount(game, p.id)}/${maxGenerals(game, p.id)}. War weariness: ${Math.round(p.warWeariness)} (mood ${n1(wearinessMood(game, p))}).</p>
    ${diplo || "<p class='muted'>Meet other civs to deal with them.</p>"}`;
}

function logPanel(): string {
  const ev = g().events.filter((e) => e.player === ui.viewer).slice(-60).reverse();
  return `<h2>Log</h2>${ev.map((e) => `<p class="log"><span class="muted">T${e.turn}</span> ${esc(e.text)}</p>`).join("") || "<p class='muted'>Nothing yet.</p>"}`;
}

function chatPanel(): string {
  const o = ui.online!;
  o.unread = 0;
  const lines = o.chat
    .slice(-60)
    .map((c) => `<p class="log"><b style="color:${hex(g().players[c.seat]?.color ?? 0xffffff)}">${esc(c.name)}</b> <span class="muted">(${esc(g().players[c.seat]?.name ?? "")})</span> ${esc(c.text)}</p>`)
    .join("");
  return `<h2>Chat</h2>
    <p class="explain">Talk to the other players. Nothing said here binds anyone.</p>
    <div class="chat-log">${lines || "<p class='muted'>No messages yet.</p>"}</div>
    <form id="chat-form" class="chat-form"><input id="chat-text" maxlength="300" autocomplete="off" placeholder="Message everyone" aria-label="Message"><button class="primary" type="submit">Send</button></form>`;
}

function onlineMenu(): string {
  const o = ui.online!;
  const l = o.lobby;
  const rows = (l?.seats ?? [])
    .map((s) => {
      const q = g().players[s.seat];
      const state = s.ai ? "AI now" : !s.connected ? "away" : q?.endedTurn ? "turn ended" : "playing";
      return `<tr style="--c:${hex(q?.color ?? 0)}"><td><span class="chip"></span>${esc(q?.name ?? "")}</td><td>${esc(s.name || "(empty: AI)")}</td><td>${state}</td></tr>`;
    })
    .join("");
  return `<h3>Online game ${esc(o.code)}</h3>
    <p class="explain">Everyone plays the turn at the same time. The round ends when every player has ended their turn${l?.turnSeconds ? ` or the ${l.turnSeconds}-second timer runs out` : ""}. A player who drops out is waited for 30 seconds once everyone else is done.</p>
    <div class="scroll"><table class="stack"><thead><tr><th>Civ</th><th>Player</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="acts col"><button data-action="online-leave" title="Your civ is handed to the AI for the rest of the game">Leave the game (AI takes over)</button></div>`;
}

function menuPanel(): string {
  if (ui.online)
    return `<h2>Menu</h2>${onlineMenu()}
    <div class="acts col"><button data-action="export">Copy save to clipboard</button></div>
    <textarea id="save-box" rows="2" hidden aria-label="Save text"></textarea>`;
  return `<h2>Menu</h2>
    <div class="acts col">
      <button data-action="save">Save now</button>
      <button data-action="export">Copy save to clipboard</button>
      <button data-action="import">Import a save</button>
      <button data-action="new-game">New game</button>
    </div>
    <h3>War at sea and in the air</h3>
    <ul class="rules">
      <li>Seas are split into named regions (press Seas on the bar). Warships 1.5× stronger than anyone else's in a region control it.</li>
      <li>An enemy at war that controls every region next to a port blockades it: no goods exports, fewer amenities, falling loyalty.</li>
      <li>Land armies embark after Shipwright (ocean after Cartography) but defend weakly at sea, and cannot land from a region an enemy controls.</li>
      <li>Enemy armies or warships on a trade route's path cut it. Escorts stop raiders; control stops battle fleets. Privateers raid without war but leave a grievance.</li>
      <li>Air wings sit in a city (2 slots) or on a carrier and act once a turn: a strike in range, or standing ready to intercept.</li>
    </ul>
    <p class="explain">The game autosaves in this browser every action. Copy a save to keep it elsewhere; import it by pasting it back or choosing a .json file.</p>
    <textarea id="save-box" rows="4" placeholder="Paste a save here, then press Load pasted save" aria-label="Save text"></textarea>
    <button data-action="load-pasted">Load pasted save</button>
    <input type="file" id="save-file" accept=".json,application/json" hidden>`;
}

// ---------------- events ----------------
document.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest("[data-action]") as HTMLElement | null;
  if (!btn || (btn as HTMLButtonElement).disabled) return;
  const [act, a, b, c] = btn.dataset.action!.split(":");
  const pid = ui.viewer;
  switch (act) {
    case "end-turn":
      endTurn();
      return;
    case "open":
      openPanel(a);
      return;
    case "close":
      ui.panel = null;
      render();
      return;
    case "winner-view":
      $("#handoff").hidden = true;
      openPanel("victory");
      return;
    case "winner-close":
      $("#handoff").hidden = true;
      render();
      return;
    case "handoff-go":
      $("#handoff").hidden = true;
      focusHome();
      render();
      return;
    case "research":
      run({ type: "setResearch", player: pid, tech: a });
      break;
    case "tree": {
      const kind = a as "tech" | "civic";
      const rs = kind === "tech" ? me().tech : me().civics;
      if (rs.known[b]) return;
      const now = availableResearch(me(), kind).some((d) => d.id === b);
      if (now) run(kind === "tech" ? { type: "setResearch", player: pid, tech: b } : { type: "setCivic", player: pid, civic: b });
      else run({ type: "setResearchGoal", player: pid, kind, goal: b });
      break;
    }
    case "tree-goal-clear":
      run({ type: "setResearchGoal", player: pid, kind: a as "tech" | "civic", goal: null });
      break;
    case "guide":
      ui.guide = a;
      $("#panel").scrollTop = 0;
      break;
    case "yields":
      ui.yields = !ui.yields;
      break;
    case "civic":
      run({ type: "setCivic", player: pid, civic: a });
      break;
    case "gov":
      run({ type: "setGovernment", player: pid, government: a });
      break;
    case "trade-propose":
      run({ type: "proposeTrade", player: pid, to: Number(a) }, (res) => {
        // AI civs answer at once (decided by the engine).
        const q = g().players[Number(a)];
        if (res.answer) flash(`${q.name} ${res.answer}.`);
        else flash(`Proposal sent to ${q.name}.`);
      });
      break;
    case "trade-accept":
      run({ type: "respondTrade", player: pid, from: Number(a), accept: true });
      break;
    case "trade-decline":
      run({ type: "respondTrade", player: pid, from: Number(a), accept: false });
      break;
    case "trade-cancel":
      run({ type: "cancelTrade", player: pid, partner: Number(a) });
      break;
    case "borders":
      run({ type: "setOpenBorders", player: pid, to: Number(a), open: b === "1" });
      break;
    case "build":
      run({ type: "setProduction", player: pid, city: Number(a), queue: [{ kind: b as BuildItem["kind"], id: c }] });
      break;
    case "goods":
      run({ type: "setProduction", player: pid, city: Number(a), queue: [] });
      break;
    case "buy":
      run({ type: "purchase", player: pid, city: Number(a), item: { kind: b as BuildItem["kind"], id: c }, currency: "gold" });
      break;
    case "found": {
      const u = g().units.find((x) => x.id === Number(a));
      if (u)
        run({ type: "foundCity", player: pid, unit: u.id }, () => {
          const city = g().cities.find((x) => x.tile === u.tile);
          ui.sel = { tile: u.tile };
          if (city) ui.panel = { kind: "city", id: city.id };
        });
      break;
    }
    case "improve":
      run({ type: "improve", player: pid, unit: Number(a) });
      break;
    case "automate": {
      const u = g().units.find((x) => x.id === Number(a));
      if (u) run({ type: "automate", player: pid, unit: u.id, on: !u.automated });
      break;
    }
    case "move":
      run({ type: "moveUnit", player: pid, unit: Number(a), to: Number(b) });
      ui.sel = { unit: Number(a), tile: g().units.find((x) => x.id === Number(a))?.tile };
      break;
    case "attack":
      doAttack(Number(a), Number(b), c === "1");
      break;
    case "strike":
      doStrike(Number(a), { kind: "tile", tile: Number(b) });
      break;
    case "select-unit": {
      const w = g().units.find((x) => x.id === Number(a));
      if (w) ui.sel = { unit: w.id, tile: w.tile };
      ui.panel = null;
      break;
    }
    case "strike-route":
      doStrike(Number(a), { kind: "route", trade: Number(b) });
      break;
    case "plan-route": {
      const w = g().units.find((x) => x.id === Number(a));
      ui.sel = { unit: Number(a), tile: w?.tile, strikeRoute: Number(b) };
      break;
    }
    case "rebase":
      run({ type: "rebase", player: pid, unit: Number(a), tile: Number(b), carrier: c ? Number(c) : undefined });
      ui.sel = { unit: Number(a), tile: Number(b) };
      break;
    case "seas":
      ui.seas = !ui.seas;
      break;
    case "merge":
      run({ type: "mergeArmy", player: pid, unit: Number(a), into: Number(b) });
      ui.sel = { unit: Number(b), tile: g().units.find((x) => x.id === Number(b))?.tile };
      break;
    case "split":
      run({ type: "splitArmy", player: pid, unit: Number(a), member: Number(b) });
      break;
    case "upgrade":
      run({ type: "upgradeArmy", player: pid, unit: Number(a) });
      break;
    case "promote":
      run({ type: "promote", player: pid, unit: Number(a), promotion: b });
      break;
    case "declare-war": {
      const q = g().players[Number(a)];
      if (btn.dataset.confirm !== "1") {
        btn.dataset.confirm = "1";
        btn.textContent = `Confirm war on ${q.name}`;
        return;
      }
      run({ type: "declareWar", player: pid, target: q.id });
      break;
    }
    case "peace": {
      const q = g().players[Number(a)];
      const before = me().atWarWith.includes(q.id);
      run({ type: "proposePeace", player: pid, to: q.id, gold: Number(b) || 0, citiesAsked: c ? [Number(c)] : [] });
      if (!q.isHuman) flash(before && !me().atWarWith.includes(q.id) ? `${q.name} accepted peace.` : `${q.name} refused.`);
      break;
    }
      break;
    case "policy": {
      const draft = [...(ui.policyDraft ?? me().policies)];
      const k = draft.indexOf(a);
      if (k >= 0) draft.splice(k, 1);
      else draft.push(a);
      ui.policyDraft = draft;
      break;
    }
    case "policy-auto":
      ui.policyDraft = suggestPolicies(g(), me());
      break;
    case "policy-reset":
      ui.policyDraft = null;
      break;
    case "policy-apply":
      run({ type: "setPolicies", player: pid, policies: ui.policyDraft ?? me().policies }, () => (ui.policyDraft = null));
      break;
    case "relpick":
      (ui.relPick as Record<string, string>)[a] = b;
      break;
    case "found-religion":
      run({ type: "foundReligion", player: pid, religion: ui.relPick.religion, follower: ui.relPick.follower, founder: ui.relPick.founder });
      break;
    case "buy-messenger":
    case "buy-preacher": {
      const unit = act === "buy-messenger" ? "messenger" : "preacher";
      run({ type: "buyInfluenceUnit", player: pid, city: Number(a), unit }, () => {
        const c = g().cities.find((x) => x.id === Number(a))!;
        const u = [...g().units].reverse().find((x) => x.owner === pid && x.type === unit && x.tile === c.tile);
        if (u) {
          ui.sel = { unit: u.id, tile: u.tile };
          ui.panel = null;
        }
      });
      break;
    }
    case "send":
      run({ type: "sendInfluence", player: pid, unit: Number(a), city: Number(b) });
      break;
    case "spread":
      run({ type: "spread", player: pid, unit: Number(a), city: Number(b) });
      break;
    case "expel":
      run({ type: "expel", player: pid, unit: Number(a) });
      ui.sel = {};
      break;
    case "ally-propose": {
      const q = g().players[Number(a)];
      run({ type: "proposeAlliance", player: pid, to: q.id });
      if (!q.isHuman) flash(isAllied(g(), pid, q.id) ? `${q.name} accepted the alliance.` : `${q.name} declined.`);
      break;
    }
    case "ally-accept":
      run({ type: "respondAlliance", player: pid, from: Number(a), accept: true });
      break;
    case "ally-decline":
      run({ type: "respondAlliance", player: pid, from: Number(a), accept: false });
      break;
    case "ally-leave":
      run({ type: "leaveAlliance", player: pid, partner: Number(a) });
      break;
    case "peace-accept":
      run({ type: "respondPeace", player: pid, from: Number(a), accept: true });
      break;
    case "peace-decline":
      run({ type: "respondPeace", player: pid, from: Number(a), accept: false });
      break;
    case "disband":
      run({ type: "disband", player: pid, unit: Number(a) });
      ui.sel = {};
      break;
    case "next-unit": {
      const list = idleUnits();
      const all = list.length ? list : g().units.filter((u) => u.owner === ui.viewer);
      if (!all.length) {
        flash("No units.");
        return;
      }
      const k = all.findIndex((u) => u.id === ui.sel.unit);
      const u = all[(k + 1) % all.length];
      ui.sel = { unit: u.id, tile: u.tile };
      ui.map?.centerOn(g(), u.tile);
      break;
    }
    case "zoom-in":
      ui.map?.zoomBy(1.2);
      return;
    case "zoom-out":
      ui.map?.zoomBy(1 / 1.2);
      return;
    case "home":
      focusHome();
      return;
    case "save":
      autosave();
      flash("Saved in this browser.");
      return;
    case "export":
      navigator.clipboard.writeText(saveGame(g())).then(
        () => flash("Save copied to the clipboard."),
        () => {
          const box = $<HTMLTextAreaElement>("#save-box");
          if (box) {
            box.hidden = false;
            box.value = saveGame(g());
          }
          flash("Copy blocked: the save is in the box below.");
        },
      );
      return;
    case "import": {
      let input = $<HTMLInputElement>("#save-file");
      if (!input) {
        input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,application/json";
      }
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        tryLoad(await f.text());
      };
      input.click();
      return;
    }
    case "load-pasted":
      tryLoad($<HTMLTextAreaElement>("#save-box").value);
      return;
    case "load":
      try {
        tryLoad(localStorage.getItem(SAVE_KEY) ?? "");
      } catch {
        flash("No save found.");
      }
      return;
    case "new-game":
      if (ui.online) return leaveOnline(false);
      $("#game").hidden = true;
      showStart();
      return;
    case "online-host":
    case "online-join": {
      const url = normalizeUrl($<HTMLInputElement>("#ol-url").value || defaultServerUrl());
      const name = $<HTMLInputElement>("#ol-name").value.trim();
      try {
        localStorage.setItem("epoch-player-name", name);
      } catch {
        /* storage may be unavailable */
      }
      if (act === "online-join") {
        const code = $<HTMLInputElement>("#ol-code").value.trim().toUpperCase();
        if (code.length !== 5) {
          $("#ol-status").textContent = "Enter the 5-letter game code.";
          return;
        }
        goOnline(url, { t: "join", code, name });
        return;
      }
      const n = Number($<HTMLSelectElement>("#ng-n").value);
      goOnline(url, {
        t: "create",
        name,
        civ: $<HTMLSelectElement>("#ng-civ").value,
        password: $<HTMLInputElement>("#ol-pass").value || undefined,
        game: {
          seed: Number($<HTMLInputElement>("#ng-seed").value) || 1,
          mapSize: $<HTMLSelectElement>("#ng-map").value,
          numPlayers: n,
          humanSeats: Math.max(2, Math.min(n, Number($<HTMLSelectElement>("#ng-h").value))),
          victories: [...document.querySelectorAll<HTMLInputElement>('input[name="ng-victory"]:checked')].map((x) => x.value),
          turnSeconds: Number($<HTMLSelectElement>("#ol-timer").value),
        },
      });
      return;
    }
    case "online-rejoin": {
      // Use the address in the Server box: a tunnel or home address may have changed since last time.
      const s = savedSession();
      if (s) goOnline(normalizeUrl($<HTMLInputElement>("#ol-url").value || s.url), { t: "rejoin", code: s.code, token: s.token });
      return;
    }
    case "lobby-start":
      ui.online?.send({ t: "start" });
      return;
    case "lobby-leave":
      leaveOnline(false);
      return;
    case "online-leave":
      if (confirm("Leave this game? Your civ is handed to the AI for the rest of the game.")) leaveOnline(true);
      return;
  }
  render();
});

document.addEventListener("submit", (e) => {
  const f = e.target as HTMLElement;
  if (f.id !== "chat-form") return;
  e.preventDefault();
  const input = $<HTMLInputElement>("#chat-text");
  const text = input.value.trim();
  if (text) ui.online?.send({ t: "chat", text });
  input.value = "";
  input.focus();
});

// The turn timer counts down between server messages.
setInterval(() => {
  const el = document.querySelector<HTMLElement>("#turn-timer");
  const left = ui.online?.secondsLeft();
  if (el && left !== null && left !== undefined) {
    el.textContent = fmtClock(left);
    el.classList.toggle("bad", left <= 15);
  }
}, 1000);

document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "export-share") {
    const share = Number(t.value) / 100;
    $("#xs-val").textContent = `${t.value}%`;
    $("#xs-preview").textContent = exportPreviewText(previewExportShare(g(), ui.viewer, share)).replace(/<[^>]+>/g, "");
  }
});
document.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "export-share") {
    run({ type: "setExportShare", player: ui.viewer, share: Number(t.value) / 100 });
    render();
  }
});
document.addEventListener("keydown", (e) => {
  if (!ui.game || (e.target as HTMLElement).closest("input,textarea,select")) return;
  if (e.key === "Enter" && e.shiftKey) endTurn();
  if (e.key === "Escape") {
    ui.panel = null;
    ui.sel = {};
    render();
  }
});

function tryLoad(text: string): void {
  if (ui.online) {
    ui.online.close(false);
    ui.online = null;
  }
  try {
    const game = loadGame(text.trim());
    void begin(game);
    flash("Game loaded.");
  } catch (err) {
    flash("That save could not be loaded.");
  }
}

// Keep the game across artifact republishes, where supported.
const hot = (window as unknown as { claude?: { hot?: { snapshot(f: () => unknown): void; ready?(f: (d: { save?: string }) => void): void; data?: { save?: string } } } }).claude?.hot;
hot?.snapshot(() => (ui.game ? { save: saveGame(ui.game) } : {}));
installTooltips();
const boot = (d?: { save?: string }) => {
  if (d?.save) tryLoad(d.save);
  else showStart();
};
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);

// Debug handle for automated UI tests and the browser console.
(window as unknown as { epoch: typeof ui; epochRender: () => void }).epoch = ui;
(window as unknown as { epochRender: () => void }).epochRender = render;
