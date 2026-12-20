import "./style.css";
import {
  BUILDINGS,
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
  canFoundCityAt,
  cityProjection,
  createGame,
  diffusionDiscount,
  findPath,
  growthNeeded,
  knows,
  loadGame,
  moodBand,
  playerEra,
  previewExportShare,
  previewTrade,
  purchaseCost,
  researchBaseCost,
  researchCost,
  saveGame,
  spareTradeCapacity,
  submit,
  techCount,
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
} from "@epoch/engine";
import { createMap, type MapView } from "./map";

// ---------------- helpers ----------------
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const n1 = (x: number) => (Math.abs(x) >= 100 ? Math.round(x).toString() : (Math.round(x * 10) / 10).toString());
const sign = (x: number) => (x >= 0 ? "+" : "") + n1(x);
const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
const SAVE_KEY = "epoch-4x-save-v2";


// ---------------- app state ----------------
interface Sel {
  unit?: number;
  tile?: number;
  path?: number[];
  /** Tile of a planned attack (second tap confirms). */
  attack?: number;
}
const ui = {
  game: null as GameState | null,
  viewer: 0,
  sel: {} as Sel,
  panel: null as null | { kind: string; id?: number },
  map: null as MapView | null,
  seenEventsUpTo: 0,
  toast: "" as string,
};

function g(): GameState {
  return ui.game!;
}
function me(): Player {
  return g().players[ui.viewer];
}

// ---------------- start screen ----------------
function showStart(): void {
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
          <label>Human players (hotseat) <select id="ng-h">${[1, 2, 3, 4].map((k) => `<option>${k}</option>`).join("")}</select></label>
          <label>Seed <input id="ng-seed" type="number" inputmode="numeric" value="${Math.floor(Math.random() * 99999)}"></label>
        </div>
        <button class="primary" type="submit">Start game</button>
      </form>
      <div class="start-actions">
        ${hasSave ? `<button data-action="load">Continue saved game</button>` : ""}
        <button data-action="import">Import a save</button>
      </div>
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
    });
    void begin(game);
  });
}

async function begin(game: GameState): Promise<void> {
  ui.game = game;
  ui.viewer = game.players.findIndex((p) => p.isHuman && p.alive && !p.endedTurn);
  if (ui.viewer < 0) ui.viewer = 0;
  ui.sel = {};
  ui.panel = null;
  $("#start").hidden = true;
  $("#game").hidden = false;
  if (!ui.map) {
    ui.map = await createMap($("#map"));
    ui.map.onTap = onTap;
  }
  focusHome();
  if (humans().length > 1) showHandoff();
  render();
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
function run(cmd: Command): boolean {
  const res = submit(g(), cmd);
  if (!res.ok) flash(res.error ?? "Not allowed");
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
  try {
    localStorage.setItem(SAVE_KEY, saveGame(g()));
  } catch {
    /* storage may be unavailable */
  }
}

function endTurn(): void {
  const before = g().turn;
  const viewer = ui.viewer;
  run({ type: "endTurn", player: ui.viewer });
  if (g().turn !== before) {
    // Tell the player what others did to them during the round.
    const important = g().events.filter(
      (e) => e.player === viewer && e.turn === before && ["war", "peace", "battle", "combat", "conquest", "flip", "eliminated"].includes(e.kind) && !/^(Your army|You )/.test(e.text),
    );
    if (important.length) flash(important.slice(-2).map((e) => e.text).join(" · ") + (important.length > 2 ? ` (+${important.length - 2} more in Log)` : ""));
  }
  ui.sel = {};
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

function focusHomeIfIdle(): void {
  /* keep the camera where the player left it */
}

function showHandoff(): void {
  const p = me();
  const el = $("#handoff");
  el.innerHTML = `<div class="start-card"><h2 style="color:${hex(p.color)}">${esc(p.name)}</h2><p>Turn ${g().turn}. Pass the device to ${esc(p.name)}'s player.</p><button class="primary" data-action="handoff-go">Start turn</button></div>`;
  el.hidden = false;
}

function showWinner(): void {
  const w = g().winner!;
  const p = g().players[w.player];
  openPanel("rivals");
  flash(`${p.name} wins by ${w.kind}!`);
}

// ---------------- map taps ----------------
function onTap(tile: number): void {
  const game = g();
  const sel = ui.sel;
  const unitsHere = game.units.filter((u) => u.tile === tile && u.owner === ui.viewer);
  const city = game.cities.find((c) => c.tile === tile);
  const selected = sel.unit !== undefined ? game.units.find((u) => u.id === sel.unit) : undefined;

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
  ui.map!.redraw(g(), ui.viewer, ui.sel);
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
      <span title="Gold (change last turn)">Gold <b>${Math.round(p.gold)}</b></span>
      <span title="Science per turn, including trade">Sci <b>${n1(s.yields.science)}</b></span>
      <span title="Culture per turn">Cul <b>${n1(s.yields.culture)}</b></span>
      <span title="Faith">Faith <b>${Math.round(p.faith)}</b></span>
      <span title="National mood sets a flat amenity bonus in every city and the base morale of armies">Mood <b>${esc(band.name)}</b></span>
      ${p.atWarWith.length ? `<span class="bad" title="At war with ${esc(p.atWarWith.map((x) => g().players[x].name).join(", "))}. War weariness ${Math.round(p.warWeariness)} lowers national mood by ${n1(-wearinessMood(g(), p))}.">At war</span>` : p.warWeariness > 0 ? `<span title="War weariness fades in peace">Weariness ${Math.round(p.warWeariness)}</span>` : ""}
    </div>
    <div class="hud-research">
      <button data-action="open:research" class="${tech ? "" : "attn"}"><span class="bar" style="width:${techPct}%"></span>${tech ? esc(tech.name) + ` · ${turnsToResearch(g(), p.id, tech.id, "tech")}t` : "Choose research"}</button>
      <button data-action="open:civics" class="${civic ? "" : "attn"}"><span class="bar civic" style="width:${civicPct}%"></span>${civic ? esc(civic.name) + ` · ${turnsToResearch(g(), p.id, civic.id, "civic")}t` : "Choose civic"}</button>
      <button data-action="next-unit" class="${idleUnits().length ? "attn" : ""}" title="Select the next unit that has moves left">Units ${idleUnits().length || ""}</button>
    </div>
    <nav class="hud-nav">
      <button data-action="open:trade">Trade${pending ? ` <span class="badge">${pending}</span>` : ""}</button>
      <button data-action="open:economy">Economy</button>
      <button data-action="open:government">Government</button>
      <button data-action="open:rivals">Rivals${g().peaceProposals.some((x) => x.to === p.id) ? ` <span class="badge">!</span>` : ""}</button>
      <button data-action="open:log">Log</button>
      <button data-action="open:menu">Menu</button>
    </nav>
    <button class="end-turn primary" data-action="end-turn">End turn</button>`;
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
  const mark = game.events[game.events.length - 1];
  if (run({ type: "attack", player: ui.viewer, unit, tile, raze })) {
    const from = mark ? game.events.lastIndexOf(mark) + 1 : 0;
    const news = game.events.slice(from).filter((e) => e.player === ui.viewer).map((e) => e.text);
    flash(news.slice(-2).join(" · ") || "Attacked.");
    const still = game.units.find((x) => x.id === unit);
    ui.sel = still ? { unit, tile: still.tile } : {};
  } else if (u) ui.sel = { unit, tile: u.tile };
}

function pct(x: number): string {
  return (x >= 0 ? "+" : "") + Math.round(x * 100) + "%";
}

function strengthLines(s: Strength): string {
  const mods = s.mods.filter((m) => m.pct !== 0).map((m) => `${esc(m.label)} ${pct(m.pct)}`);
  mods.push(`morale ${Math.round(s.morale)} → ×${s.moraleMult.toFixed(2)}`);
  return `<b>${n1(s.total)}</b> <span class="muted">(base ${n1(s.base)}; ${mods.join(", ")})</span>`;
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
  const target = pv.target === "city" ? game.cities.find((c) => c.tile === tile)!.name : pv.target === "army" ? `${game.players[pv.targetOwner].name} army` : "civilians";
  if (pv.target === "civilian") {
    return `<div class="preview"><p>Capture ${esc(game.players[pv.targetOwner].name)} civilians here.</p><div class="acts"><button class="primary" data-action="attack:${u.id}:${tile}:0">Capture</button></div></div>`;
  }
  const city = game.cities.find((c) => c.tile === tile);
  const lines = [
    `<p><b>${pv.mode === "melee" ? "Melee" : "Ranged"} attack on ${esc(target)}</b>${pv.ambush ? ` <span class="good">Ambush!</span>` : ""}</p>`,
    `<p>You: ${strengthLines(pv.attacker)}</p>`,
    `<p>They: ${pv.defender ? strengthLines(pv.defender) : "–"}</p>`,
    `<p>Expected damage: deal <b class="good">${Math.round(pv.damageToDefender)}</b>${pv.wallDamage ? ` (+${Math.round(pv.wallDamage)} to walls)` : ""}, take <b class="${pv.damageToAttacker > 40 ? "bad" : ""}">${Math.round(pv.damageToAttacker)}</b> (±20%).</p>`,
  ];
  if (pv.capture) lines.push(`<p class="good">This attack takes the city.</p>`);
  let acts = `<button class="primary" data-action="attack:${u.id}:${tile}:0">${pv.capture ? "Attack and keep" : "Attack"}</button>`;
  if (pv.capture && city && canRaze(city)) acts += `<button data-action="attack:${u.id}:${tile}:1">Attack and raze</button>`;
  return `<div class="preview">${lines.join("")}<div class="acts">${acts}</div></div>`;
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
  return `<h3>${esc(lead.name)} army <span class="muted">${a.members.length}/${armyCap(game, u)}</span></h3>
    <div class="kv"><span>Health</span><b>${u.hp}/100</b><span>Morale</span><b title="Morale scales combat strength: 0 means the army cannot fight">${Math.round(a.morale)} (strength ×${moraleMultiplier(game, a.morale).toFixed(2)})</b><span>Moves</span><b>${n1(u.moves)}/${Math.min(...a.members.map((m) => UNITS[m].moves))}</b></div>
    ${status.length ? `<p>${status.join(" · ")}</p>` : ""}
    ${preview}
    <div class="acts">${acts.join("")}</div>
    <p class="hint">Tap a tile to plan a move; tap an enemy within ${lead.ranged ? 2 : 1} to preview an attack, tap again to strike.</p>
    <ul class="members">${members}</ul>
    <p class="muted">${a.general ? `Led by ${esc(a.general)} (+10 morale, morale losses −40%).` : "No general: holds 2 units."} ${a.xp} xp${vet ? ` · veteran ${vet}` : ""}${a.promotions.length ? " · " + a.promotions.map((k) => PROMOTIONS[k].name).join(", ") : ""}</p>
    ${tileInfo(u.tile)}`;
}

function foreignUnitCard(u: Unit): string {
  const game = g();
  const owner = game.players[u.owner];
  if (!u.army) return `<h3>${esc(owner.name)} ${esc(UNITS[u.type].name)}</h3>${tileInfo(u.tile)}`;
  const list = u.army.members.map((m) => UNITS[m].name).join(", ");
  const sel = game.units.find((x) => x.id === ui.sel.unit && x.owner === ui.viewer);
  return `<h3 style="color:${hex(owner.color)}">${esc(owner.name)} army</h3><p>${esc(list)}${u.army.general ? " · general" : ""}</p>
    <div class="kv"><span>Health</span><b>${u.hp}/100</b><span>Morale</span><b>${Math.round(u.army.morale)}</b><span>Relation</span><b class="${atWar(game, ui.viewer, u.owner) ? "bad" : ""}">${atWar(game, ui.viewer, u.owner) ? "At war" : "At peace"}</b></div>
    ${sel?.army ? attackPreviewHtml(sel, u.tile) : ""}${tileInfo(u.tile)}`;
}

function tileInfo(tile: number): string {
  const t = g().map.tiles[tile];
  if (!me().explored[tile]) return `<p class="muted">Unexplored.</p>`;
  const y = tileYields(g(), tile, me());
  const parts = [TERRAIN[t.terrain].name + (t.hills ? " hills" : "") + (t.mountain ? " (mountain)" : "")];
  if (t.feature) parts.push(FEATURES[t.feature].name);
  if (t.river) parts.push("River");
  if (t.resource) parts.push(RESOURCES[t.resource].name + ` (${RESOURCES[t.resource].cls})`);
  if (t.improvement) parts.push(t.improvement === "district" ? DISTRICTS[t.district!]?.name ?? "District" : t.improvement);
  const owner = t.owner >= 0 ? g().players[t.owner].name : "Unclaimed";
  const yl = (["food", "production", "gold", "science", "culture", "faith"] as const).filter((k) => y[k]).map((k) => `${y[k]} ${k}`).join(", ") || "no yield";
  return `<p><b>${esc(parts.join(" · "))}</b></p><p class="muted">${esc(yl)} · ${esc(owner)}</p>`;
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
  if (u && u.owner === ui.viewer) {
    const def = UNITS[u.type];
    const acts: string[] = [];
    if (def.role === "settler") {
      const ok = canFoundCityAt(game, u.tile, u.owner);
      acts.push(`<button class="primary" data-action="found:${u.id}" ${ok ? "" : "disabled"} title="Cities must be 4+ tiles apart, on land you or nobody owns">Found city</button>`);
    }
    if (def.role === "builder") {
      const imp = bestImprovementFor(game, u.tile, me());
      acts.push(`<button data-action="improve:${u.id}" ${imp && game.map.tiles[u.tile].owner === u.owner ? "" : "disabled"}>Build ${imp ?? "improvement"}</button>`);
      acts.push(`<button data-action="automate:${u.id}">${u.automated ? "Stop automation" : "Automate"}</button>`);
    }
    if (ui.sel.path && ui.sel.tile !== u.tile) acts.push(`<button class="primary" data-action="move:${u.id}:${ui.sel.tile}">Move here (${ui.sel.path.length} tiles)</button>`);
    acts.push(`<button data-action="disband:${u.id}">Disband</button>`);
    el.innerHTML = `<h3>${esc(def.name)}</h3><p class="muted">${esc(def.tooltip)} Moves ${n1(u.moves)}/${def.moves}${def.role === "builder" ? ` · ${u.charges} charges` : ""}</p>
      <p class="hint">Tap a tile to plan a move, tap it again (or press Move) to go.</p><div class="acts">${acts.join("")}</div>${tileInfo(u.tile)}`;
    el.hidden = false;
  } else if (ui.sel.tile !== undefined) {
    const foreign = game.units.find((x) => x.tile === ui.sel.tile && x.owner !== ui.viewer && unitVisibleTo(game, ui.viewer, x));
    const fc = game.cities.find((c) => c.tile === ui.sel.tile && c.owner !== ui.viewer);
    if (foreign) el.innerHTML = foreignUnitCard(foreign);
    else if (fc && me().explored[fc.tile]) {
      const o = game.players[fc.owner];
      el.innerHTML = `<h3 style="color:${hex(o.color)}">${esc(fc.name)}</h3><p>${esc(o.name)} · pop ${fc.pop}</p><div class="kv"><span>Health</span><b>${fc.hp}/${game.balance.combat.city.hp}</b><span>Walls</span><b>${maxWallHp(fc) ? `${fc.wallHp}/${maxWallHp(fc)}` : "none"}</b></div>${tileInfo(fc.tile)}`;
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
    return;
  }
  const k = ui.panel.kind;
  let html = "";
  if (k === "city") html = cityPanel(ui.panel.id!);
  else if (k === "research") html = researchPanel("tech");
  else if (k === "civics") html = researchPanel("civic");
  else if (k === "trade") html = tradePanel();
  else if (k === "economy") html = economyPanel();
  else if (k === "government") html = governmentPanel();
  else if (k === "rivals") html = rivalsPanel();
  else if (k === "log") html = logPanel();
  else if (k === "menu") html = menuPanel();
  el.innerHTML = `<button class="close" data-action="close" aria-label="Close">×</button>${html}`;
  el.hidden = false;
}

// ---------------- city ----------------
function itemName(item: BuildItem): string {
  return item.kind === "unit" ? UNITS[item.id].name : item.kind === "building" ? BUILDINGS[item.id].name : DISTRICTS[item.id].name;
}
function itemTip(item: BuildItem): string {
  if (item.kind === "unit" && UNITS[item.id].role === "military") {
    const d = UNITS[item.id];
    return `${d.cls}, strength ${d.strength}${d.ranged ? `, ranged ${d.ranged}` : ""}, ${d.moves} moves. ${d.tooltip}`;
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
  const current = c.queue[0];
  const opts = buildOptions(game, c);
  const goodsNow = proj.goods || (cityProjection(game, { ...c, queue: [] }).goods);
  const row = (it: BuildItem) => {
    const turns = turnsToBuild(game, c, it);
    const gold = it.kind === "district" ? null : purchaseCost(game, c.owner, it, "gold");
    const active = current && current.kind === it.kind && current.id === it.id;
    return `<div class="opt ${active ? "active" : ""}">
      <button class="opt-main" data-action="build:${c.id}:${it.kind}:${it.id}"><b>${esc(itemName(it))}</b><span class="muted">${esc(itemTip(it))}</span></button>
      <span class="opt-meta">${turns}t</span>
      ${gold !== null ? `<button class="buy" data-action="buy:${c.id}:${it.kind}:${it.id}" ${me().gold >= gold ? "" : "disabled"} title="Buy now with gold">${gold}g</button>` : ""}
    </div>`;
  };
  const loyaltyNote =
    c.pop <= 1 && c.loyalty < game.balance.loyalty.max
      ? `<p class="warn">At 1 population this city is open to loyalty pressure: loyalty ${Math.round(c.loyalty)}/100. If it reaches 0 the city joins the neighbor pressing hardest.</p>`
      : "";
  return `
    <h2>${esc(c.name)} <span class="muted">pop ${c.pop}</span></h2>
    <div class="yields">
      ${(["food", "production", "gold", "science", "culture", "faith"] as const).map((k) => `<span class="y y-${k}"><b>${n1(y[k])}</b> ${k}</span>`).join("")}
    </div>
    <p class="explain">Each citizen works a tile and adds ${Math.round(game.balance.city.popYieldBonusPerCitizen * 100)}% to every yield here.</p>
    <div class="kv">
      <span>Growth</span><b>${surplus > 0 ? `${Math.round(c.food)}/${need} food · ${growTurns === Infinity ? "–" : growTurns + " turns"}` : surplus < 0 ? "Starving" : "Stagnant"}</b>
      <span>Housing</span><b>${c.pop}/${housing}${c.pop >= housing ? " (full: growth stops)" : ""}</b>
      <span>Amenities</span><b class="${am.amenityBalance < 0 ? "bad" : "good"}">${last ? `${n1(am.amenitySupply)} supply − ${n1(am.amenityDemand)} demand = ${sign(am.amenityBalance)}` : "counted at the end of the turn"}</b>
      <span>Attraction</span><b>${last ? n1(am.attraction) : "–"}</b>
      <span>Defense</span><b>${c.hp}/${game.balance.combat.city.hp} health${maxWallHp(c) ? ` · walls ${c.wallHp}/${maxWallHp(c)}` : " · no walls"}</b>
    </div>
    <p class="explain">Demand per citizen grows faster than population. A deficit stops growth and slowly empties the city down to 1; higher attraction than nearby cities pulls migrants in.</p>
    ${loyaltyNote}
    <h3>Production</h3>
    <div class="opt ${!current ? "active" : ""}">
      <button class="opt-main" data-action="goods:${c.id}"><b>Civilian goods</b><span class="muted">Build nothing: turn ${n1(y.production)} production into ~${n1(goodsNow)} goods per turn for the empire pool (amenities at home, gold abroad).</span></button>
    </div>
    ${current ? `<p>Building <b>${esc(itemName(current))}</b>: ${Math.round(c.productionStored)} stored · ${turnsToBuild(game, c, current)} turns.</p>` : ""}
    ${opts.map(row).join("")}
  `;
}

// ---------------- research ----------------
function researchPanel(kind: "tech" | "civic"): string {
  const p = me();
  const rs = kind === "tech" ? p.tech : p.civics;
  const opts = availableResearch(p, kind);
  const known = Object.keys(rs.known).length;
  const rows = opts
    .sort((a, b) => a.column - b.column)
    .map((d) => {
      const base = researchBaseCost(g(), d, kind);
      const cost = researchCost(g(), p.id, d.id, kind);
      const disc = diffusionDiscount(g(), p.id, d.id, kind);
      const unlocks = unlocksOf(d.id, kind);
      return `<div class="opt ${rs.current === d.id ? "active" : ""}"><button class="opt-main" data-action="${kind === "tech" ? "research" : "civic"}:${d.id}">
        <b>${esc(d.name)}</b><span class="muted">${esc(ERAS[d.era].name)}${unlocks ? " · " + esc(unlocks) : ""}${d.note ? " · " + esc(d.note) : ""}</span></button>
        <span class="opt-meta">${cost}${disc > 0 ? ` <s>${base}</s>` : ""} · ${turnsToResearch(g(), p.id, d.id, kind)}t</span></div>`;
    })
    .join("");
  return `<h2>${kind === "tech" ? "Research" : "Civics"} <span class="muted">${known} known</span></h2>
    <p class="explain">Costs drop ${Math.round(g().balance.trade[kind === "tech" ? "techDiffusionPerPartner" : "civicDiffusionPerPartner"] * 100)}% for each trade partner who already knows it (up to ${Math.round(g().balance.trade[kind === "tech" ? "techDiffusionMax" : "civicDiffusionMax"] * 100)}%). Struck-through numbers are full price.</p>
    ${rows || "<p>Nothing left to research.</p>"}`;
}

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
      const action = proposed
        ? `<button class="primary" data-action="trade-accept:${q.id}">Accept</button><button data-action="trade-decline:${q.id}">Decline</button>`
        : has
          ? `<button data-action="trade-cancel:${q.id}">End agreement</button>`
          : sent
            ? `<span class="muted">Proposal sent</span>`
            : `<button data-action="trade-propose:${q.id}" ${spareTradeCapacity(game, p.id) > 0 && !atWar ? "" : "disabled"}>Propose agreement</button>`;
      return `<div class="civ-row" style="--c:${hex(q.color)}">
        <div class="civ-head"><span class="chip"></span><b>${esc(q.name)}</b><span class="muted">goods quality ${n1(q.stats.goodsQuality)} · science ${n1(q.stats.yields.science)} · ${techCount(q)} techs</span></div>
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
  return `<h2>Trade agreements <span class="muted">${partners.length}/${cap} used</span></h2>
    <p class="explain">An agreement trades goods both ways and gives each side science scaled by the other's output. The weaker side also gets cheaper techs (diffusion). Citizens start comparing your goods with the partner's. Either side can end it at any time.</p>
    ${rows || "<p>You haven't met anyone yet. Explore with your scout.</p>"}`;
}

// ---------------- economy ----------------
function economyPanel(): string {
  const p = me();
  const s = p.stats;
  const pct = Math.round(p.exportShare * 100);
  const pv = previewExportShare(g(), p.id, p.exportShare);
  const totals = Object.entries(p.exportTotals)
    .map(([j, v]) => ({ q: g().players[Number(j)], v }))
    .filter((x) => x.q);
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
    <p class="explain">Goods are pooled empire-wide. What you keep becomes amenities at home (first goods count most); what you export earns gold, more when your goods beat the buyer's.</p>
    <h3>Market share</h3>
    <p class="explain">Economic victory: your exports into every rival must exceed what that rival consumes of its own goods.</p>
    ${g().players.filter((q) => q.id !== p.id && q.alive).map((q) => {
      const mine = p.exportTotals[q.id] ?? 0;
      const theirs = q.domesticTotal || 1;
      const ratio = Math.min(1, mine / theirs);
      return `<div class="meter"><span>${esc(q.name)}</span><span class="track"><span style="width:${ratio * 100}%;background:${hex(p.color)}"></span></span><span class="muted">${Math.round(ratio * 100)}%</span></div>`;
    }).join("")}
    ${totals.length ? "" : `<p class="muted">No exports yet.</p>`}`;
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

// ---------------- rivals & log ----------------
function rivalsPanel(): string {
  const game = g();
  const p = me();
  const rows = [...game.players]
    .sort((a, b) => b.stats.score - a.stats.score)
    .map((q) => {
      const metOrMe = q.id === ui.viewer || p.met.includes(q.id);
      return `<tr style="--c:${hex(q.color)}"><td><span class="chip"></span>${metOrMe ? esc(q.name) : "Unmet civ"}${q.alive ? "" : " (gone)"}</td><td>${q.stats.score}</td><td>${techCount(q)}</td><td>${q.stats.totalPop}</td><td>${q.stats.cities}</td><td>${metOrMe ? q.stats.militaryPower : "?"}</td><td>${metOrMe ? esc(GOVERNMENTS[q.government].name) : "?"}</td></tr>`;
    })
    .join("");
  const winner = game.winner ? `<p class="good">${esc(game.players[game.winner.player].name)} won (${esc(game.winner.kind)}).</p>` : `<p class="muted">The game ends at turn ${game.settings.maxTurns}; the highest score wins until the other victories arrive.</p>`;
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
      const effects = [
        trading ? "your trade agreement ends (and its science, gold and goods)" : null,
        p.openBordersTo.includes(q.id) || q.openBordersTo.includes(p.id) ? "open borders close" : null,
        `war weariness builds by about ${game.balance.combat.weariness.perTurnAtWar}/turn plus losses, lowering mood and so every army's base morale`,
      ].filter(Boolean);
      return `<div class="proposal"><p><b>${esc(q.name)}</b> · at peace · their army ${q.stats.militaryPower} vs yours ${p.stats.militaryPower}</p>
        <p class="explain">Declaring war: ${esc(effects.join("; "))}.</p>
        <div class="acts"><button class="danger" data-action="declare-war:${q.id}">Declare war</button></div></div>`;
    })
    .join("");
  const maint = militaryMaintenance(game, p.id);
  return `<h2>Rivals</h2>${winner}${incoming}
    <div class="scroll"><table class="stack"><thead><tr><th>Civ</th><th>Score</th><th>Techs</th><th>Pop</th><th>Cities</th><th>Army</th><th>Government</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h3>War and peace</h3>
    <p class="explain">No deal binds anyone: any agreement can be broken. Army upkeep: ${maint} gold/turn. Generals: ${generalCount(game, p.id)}/${maxGenerals(game, p.id)}. War weariness: ${Math.round(p.warWeariness)} (mood ${n1(wearinessMood(game, p))}).</p>
    ${diplo || "<p class='muted'>Meet other civs to deal with them.</p>"}`;
}

function logPanel(): string {
  const ev = g().events.filter((e) => e.player === ui.viewer).slice(-60).reverse();
  return `<h2>Log</h2>${ev.map((e) => `<p class="log"><span class="muted">T${e.turn}</span> ${esc(e.text)}</p>`).join("") || "<p class='muted'>Nothing yet.</p>"}`;
}

function menuPanel(): string {
  return `<h2>Menu</h2>
    <div class="acts col">
      <button data-action="save">Save now</button>
      <button data-action="export">Copy save to clipboard</button>
      <button data-action="import">Import a save</button>
      <button data-action="new-game">New game</button>
    </div>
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
    case "handoff-go":
      $("#handoff").hidden = true;
      focusHome();
      render();
      return;
    case "research":
      run({ type: "setResearch", player: pid, tech: a });
      break;
    case "civic":
      run({ type: "setCivic", player: pid, civic: a });
      break;
    case "gov":
      run({ type: "setGovernment", player: pid, government: a });
      break;
    case "trade-propose":
      if (run({ type: "proposeTrade", player: pid, to: Number(a) })) {
        const q = g().players[Number(a)];
        if (!q.isHuman) {
          // AI partners answer right away.
          const ok = !q.ai.refuseTrade && spareTradeCapacity(g(), q.id) > 0;
          submit(g(), { type: "respondTrade", player: q.id, from: pid, accept: ok });
          flash(ok ? `${q.name} accepted.` : `${q.name} declined.`);
        }
      }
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
      if (u && run({ type: "foundCity", player: pid, unit: u.id })) {
        const city = g().cities.find((x) => x.tile === u.tile);
        ui.sel = { tile: u.tile };
        if (city) openPanel("city", city.id);
      }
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
          if (box) box.value = saveGame(g());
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
      $("#game").hidden = true;
      showStart();
      return;
  }
  render();
});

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
const boot = (d?: { save?: string }) => {
  if (d?.save) tryLoad(d.save);
  else showStart();
};
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);

// Debug handle for automated UI tests and the browser console.
(window as unknown as { epoch: typeof ui; epochRender: () => void }).epoch = ui;
(window as unknown as { epochRender: () => void }).epochRender = render;
