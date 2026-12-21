/**
 * PixiJS hex map renderer. Draws only what the viewing player has explored; dims what is out of sight.
 * No game rules here: it reads state and reports taps.
 */
import "pixi.js/unsafe-eval";
import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  RESOURCES,
  UNITS,
  neighborDir,
  resourceVisible,
  tileToPixel,
  tileYields,
  YIELD_TYPES,
  leadType,
  maxWallHp,
  unitVisibleTo,
  visibleTiles,
  type GameState,
  type Unit,
} from "@epoch/engine";

export const HEX = 30;
const W = Math.sqrt(3) * HEX;

const TERRAIN_COLOR: Record<string, number> = {
  grassland: 0x7ea648,
  plains: 0xc2ad5c,
  desert: 0xe6d29a,
  tundra: 0x9fa892,
  snow: 0xeef3f4,
  coast: 0x3d8fb8,
  ocean: 0x1b4a72,
  lake: 0x58a8cf,
};

const RES_COLOR = { bonus: 0x2f7d32, strategic: 0xb23a2a, luxury: 0x7b3fa0 } as const;

function hexPoints(x: number, y: number, s: number): number[] {
  const pts: number[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 30);
    pts.push(x + s * Math.cos(a), y + s * Math.sin(a));
  }
  return pts;
}

/** Corner pair for the edge facing neighbor direction k (0 = east, counter-clockwise in the engine's order). */
const EDGE_CORNERS: [number, number][] = [
  [0, 1], // east: corners at -30 and 30 degrees
  [5, 0], // north-east (engine dir 1 is up-right): corners -90 and -30
  [4, 5], // north-west
  [3, 4], // west
  [2, 3], // south-west
  [1, 2], // south-east
];

export interface MapOptions {
  /** Show sea regions, their names and who controls each. */
  seas?: boolean;
  /** Highlight tiles within r of a tile (an air wing's range). */
  range?: { tile: number; r: number };
  /** Draw yield icons on every explored tile. */
  yields?: boolean;
  /** Settling lens: tiles where a city cannot go (red) and the best nearby sites (gold stars). */
  settle?: { bad: number[]; best: number[] };
}

/** Yield icon colors, shared with the HTML legend. */
export const YIELD_COLOR: Record<string, number> = {
  food: 0x7ed957,
  production: 0xf08a35,
  gold: 0xf7cf3c,
  science: 0x4fb3ff,
  culture: 0xc77dff,
  faith: 0xf2f2f2,
};

/** One small yield icon: each yield has its own shape so it reads without color too. */
export function drawYieldIcon(g: Graphics, kind: string, x: number, y: number, r: number): void {
  const color = YIELD_COLOR[kind];
  const line = { width: 1, color: 0x10161c, alpha: 0.9 };
  if (kind === "food") g.circle(x, y, r).fill(color).stroke(line);
  else if (kind === "production") g.rect(x - r, y - r, r * 2, r * 2).fill(color).stroke(line);
  else if (kind === "gold") {
    g.circle(x, y, r).fill(color).stroke(line);
    g.circle(x, y, r * 0.45).fill(0xb88a12);
  } else if (kind === "science") g.poly([x, y - r * 1.25, x + r * 1.1, y, x, y + r * 1.25, x - r * 1.1, y]).fill(color).stroke(line);
  else if (kind === "culture") g.star(x, y, 5, r * 1.3, r * 0.6).fill(color).stroke(line);
  else g.poly([x, y - r * 1.2, x + r * 1.1, y + r, x - r * 1.1, y + r]).fill(color).stroke(line);
}

export interface MapView {
  app: Application;
  redraw(state: GameState, viewer: number, selected: { unit?: number; tile?: number; path?: number[]; attack?: number }, opts?: MapOptions): void;
  centerOn(state: GameState, tile: number): void;
  zoomBy(f: number): void;
  onTap: (tile: number) => void;
  destroy(): void;
}

export async function createMap(host: HTMLElement): Promise<MapView> {
  const app = new Application();
  await app.init({ resizeTo: host, background: 0x0a1a28, antialias: true, resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true });
  host.appendChild(app.canvas);
  const world = new Container();
  app.stage.addChild(world);
  const terrain = new Graphics();
  const detail = new Graphics();
  const fog = new Graphics();
  const borders = new Graphics();
  const marks = new Graphics();
  const seaLayer = new Graphics();
  const seaLabels = new Container();
  const labels = new Container();
  const units = new Container();
  const yieldLayer = new Graphics();
  const lens = new Graphics();
  world.addChild(terrain, detail, seaLayer, borders, lens, marks, fog, labels, yieldLayer, seaLabels, units);

  let scale = 1;
  world.scale.set(scale);
  const view: MapView = {
    app,
    onTap: () => {},
    redraw: () => {},
    centerOn: () => {},
    zoomBy: () => {},
    destroy: () => app.destroy(true),
  };

  // ---- camera: drag to pan, wheel / pinch / buttons to zoom ----
  const pointers = new Map<number, { x: number; y: number }>();
  let dragDist = 0;
  let pinchStart = 0;
  let pinchScale = 1;
  const canvas = app.canvas;
  canvas.style.touchAction = "none";
  const setScale = (s: number, cx: number, cy: number) => {
    const ns = Math.max(0.35, Math.min(2.5, s));
    const wx = (cx - world.x) / scale;
    const wy = (cy - world.y) / scale;
    scale = ns;
    world.scale.set(scale);
    world.x = cx - wx * scale;
    world.y = cy - wy * scale;
  };
  view.zoomBy = (f) => setScale(scale * f, app.screen.width / 2, app.screen.height / 2);
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragDist = 0;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
      pinchScale = scale;
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 1) {
      world.x += dx;
      world.y += dy;
      dragDist += Math.abs(dx) + Math.abs(dy);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = canvas.getBoundingClientRect();
      setScale(pinchScale * (d / Math.max(1, pinchStart)), (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
      dragDist = 999;
    }
  });
  const up = (e: PointerEvent) => {
    const had = pointers.has(e.pointerId);
    pointers.delete(e.pointerId);
    if (had && pointers.size === 0 && dragDist < 8) {
      const rect = canvas.getBoundingClientRect();
      const tile = pickTile((e.clientX - rect.left - world.x) / scale, (e.clientY - rect.top - world.y) / scale);
      if (tile >= 0) view.onTap(tile);
    }
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", (e) => pointers.delete(e.pointerId));
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      setScale(scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX - rect.left, e.clientY - rect.top);
    },
    { passive: false },
  );

  let dims = { width: 0, height: 0, wrapX: false };
  function pickTile(px: number, py: number): number {
    // Invert tileToPixel: remove offsets, convert to axial, round in cube space.
    const x = px - W / 2;
    const y = py - HEX;
    const q = ((Math.sqrt(3) / 3) * x - (1 / 3) * y) / HEX;
    const r = ((2 / 3) * y) / HEX;
    let rx = Math.round(q);
    let rz = Math.round(r);
    let ry = Math.round(-q - r);
    const dx = Math.abs(rx - q);
    const dz = Math.abs(rz - r);
    const dy = Math.abs(ry + q + r);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    const row = rz;
    const col = rx + (row - (row & 1)) / 2;
    if (row < 0 || row >= dims.height || col < 0 || col >= dims.width) return -1;
    return row * dims.width + col;
  }

  view.centerOn = (state, tile) => {
    const p = tileToPixel(state.map, tile, HEX);
    world.x = app.screen.width / 2 - p.x * scale;
    // On narrow screens the bottom sheet covers the lower part of the map: aim higher.
    const frac = app.screen.width <= 720 ? 0.3 : 0.5;
    world.y = app.screen.height * frac - p.y * scale;
  };

  const nameStyle = new TextStyle({ fontFamily: "Alegreya Sans, system-ui, sans-serif", fontSize: 13, fontWeight: "700", fill: 0xffffff });
  const glyphStyle = new TextStyle({ fontFamily: "Alegreya Sans, system-ui, sans-serif", fontSize: 12, fontWeight: "800", fill: 0xffffff });
  const resStyle = new TextStyle({ fontFamily: "Alegreya Sans, system-ui, sans-serif", fontSize: 9, fontWeight: "800", fill: 0xffffff });

  let terrainKey = "";
  let yieldKey = "";
  view.redraw = (state, viewer, sel, opts = {}) => {
    dims = state.map;
    const me = state.players[viewer];
    const explored = me.explored;
    const visible = visibleTiles(state, viewer);
    const tiles = state.map.tiles;

    // Terrain and features only change when exploration or improvements change.
    const key = `${state.turn}:${viewer}:${explored.reduce((a, b) => a + b, 0)}:${state.cities.length}:${tiles.filter((t) => t.improvement).length}`;
    if (key !== terrainKey) {
      terrainKey = key;
      terrain.clear();
      detail.clear();
      labels.removeChildren().forEach((c) => c.destroy());
      for (let i = 0; i < tiles.length; i++) {
        if (!explored[i]) continue;
        const t = tiles[i];
        const { x, y } = tileToPixel(state.map, i, HEX);
        terrain.poly(hexPoints(x, y, HEX + 0.6)).fill(TERRAIN_COLOR[t.terrain]);
        if (t.hills) {
          detail.moveTo(x - 14, y + 8).quadraticCurveTo(x - 6, y - 4, x + 2, y + 8).stroke({ width: 2.5, color: 0x000000, alpha: 0.22 });
          detail.moveTo(x - 2, y + 4).quadraticCurveTo(x + 6, y - 8, x + 14, y + 4).stroke({ width: 2.5, color: 0x000000, alpha: 0.22 });
        }
        if (t.mountain) {
          detail.poly([x - 16, y + 12, x - 3, y - 14, x + 10, y + 12]).fill(0x6e6a66);
          detail.poly([x - 3, y - 14, x + 10, y + 12, x + 2, y + 12]).fill(0x55514d);
          detail.poly([x - 8, y - 4, x - 3, y - 14, x + 2, y - 4]).fill(0xf4f6f7);
          detail.poly([x + 2, y + 12, x + 11, y - 6, x + 19, y + 12]).fill(0x7c7873);
        }
        if (t.feature === "forest") {
          for (const [ox, oy] of [[-10, 4], [0, -6], [9, 5], [-2, 10]]) {
            detail.poly([x + ox - 5, y + oy + 5, x + ox, y + oy - 7, x + ox + 5, y + oy + 5]).fill(0x2f5a2a);
          }
        } else if (t.feature === "jungle") {
          for (const [ox, oy] of [[-9, 3], [1, -7], [9, 4], [0, 9]]) detail.circle(x + ox, y + oy, 5.5).fill(0x1f4d23);
        } else if (t.feature === "marsh") {
          for (const oy of [-6, 1, 8]) detail.moveTo(x - 10, y + oy).lineTo(x + 10, y + oy).stroke({ width: 1.6, color: 0x2e6d6a, alpha: 0.8 });
        } else if (t.feature === "floodplain") {
          for (const oy of [-5, 3]) detail.moveTo(x - 12, y + oy).lineTo(x + 12, y + oy).stroke({ width: 2, color: 0x8f9a3c, alpha: 0.6 });
        } else if (t.feature === "oasis") {
          detail.ellipse(x, y + 3, 9, 5).fill(0x4aa3c9);
          detail.poly([x - 1, y + 2, x + 1, y - 10, x + 2, y + 2]).fill(0x6b4f2a);
          detail.circle(x + 1, y - 11, 5).fill(0x3e7d34);
        } else if (t.feature === "reef") {
          for (const [ox, oy] of [[-8, -4], [6, 2], [-2, 8]]) detail.circle(x + ox, y + oy, 2.5).fill(0xf08a8a);
        }
        if (t.river) {
          // Draw the channel: from each upstream neighbor's edge to the center, then on to the downstream edge.
          const seg = (nb: number) => {
            const q = tileToPixel(state.map, nb, HEX);
            const mx = (x + q.x) / 2;
            const my = (y + q.y) / 2;
            detail.moveTo(x, y).quadraticCurveTo(x + (my - y) * 0.3, y - (mx - x) * 0.3, mx, my).stroke({ width: 3.6, color: 0x3a8fd0, alpha: 0.95 });
          };
          if (t.riverFlow >= 0) seg(t.riverFlow);
          for (let k = 0; k < 6; k++) {
            const nb = neighborDir(state.map, i, k);
            if (nb >= 0 && tiles[nb].river && tiles[nb].riverFlow === i) seg(nb);
          }
          if (t.riverFlow < 0) detail.circle(x, y, 3.5).fill(0x3a8fd0);
        }
        if (t.improvement === "farm") {
          for (const ox of [-8, 0, 8]) detail.moveTo(x + ox, y - 9).lineTo(x + ox - 2, y + 9).stroke({ width: 1.8, color: 0xe8d36a, alpha: 0.9 });
        } else if (t.improvement === "mine" || t.improvement === "quarry") {
          detail.poly([x - 7, y + 10, x, y + 1, x + 7, y + 10]).fill(0x4a3b2c);
        } else if (t.improvement && t.improvement !== "district") {
          detail.rect(x - 5, y + 4, 10, 6).fill(0x8a6a3c);
        }
        if (t.district) {
          detail.poly(hexPoints(x, y, HEX * 0.62)).fill({ color: 0x2b2b38, alpha: 0.85 }).stroke({ width: 1.5, color: 0xffffff, alpha: 0.6 });
          const tx = new Text({ text: districtGlyph(t.district), style: glyphStyle });
          tx.anchor.set(0.5);
          tx.position.set(x, y);
          labels.addChild(tx);
        }
        if (t.resource && resourceVisible(me, t.resource)) {
          const def = RESOURCES[t.resource];
          const rx = x + 12;
          const ry = y - 12;
          detail.circle(rx, ry, 7).fill(RES_COLOR[def.cls]).stroke({ width: 1.2, color: 0xffffff });
          const tx = new Text({ text: def.name.slice(0, 2), style: resStyle });
          tx.anchor.set(0.5);
          tx.position.set(rx, ry);
          labels.addChild(tx);
        }
      }
      // Faint grid.
      for (let i = 0; i < tiles.length; i++) {
        if (!explored[i]) continue;
        const { x, y } = tileToPixel(state.map, i, HEX);
        terrain.poly(hexPoints(x, y, HEX)).stroke({ width: 0.6, color: 0x000000, alpha: 0.12 });
      }
    }

    // Yield icons: up to four per yield, in a row under the tile's center.
    const showYields = !!(opts.yields || opts.settle);
    const yk = showYields ? terrainKey + ":" + Object.keys(me.tech.known).length : "";
    if (yk !== yieldKey) {
      yieldKey = yk;
      yieldLayer.clear();
      if (showYields) {
        for (let i = 0; i < tiles.length; i++) {
          if (!explored[i]) continue;
          const t = tiles[i];
          if (t.mountain || t.cityId >= 0) continue;
          const y = tileYields(state, i, me);
          const groups = YIELD_TYPES.map((k) => [k, Math.min(4, Math.round(y[k]))] as const).filter(([, n]) => n > 0);
          const pips = groups.reduce((a, [, n]) => a + n, 0);
          if (!pips) continue;
          const r = 3.6;
          const step = 7.4;
          const gap = 2.5;
          const width = pips * step + (groups.length - 1) * gap;
          const f = Math.min(1, 46 / width);
          const p = tileToPixel(state.map, i, HEX);
          yieldLayer.roundRect(p.x - (width * f) / 2 - 3, p.y + 9 - r - 2.5, width * f + 6, r * 2 + 5, 4).fill({ color: 0x0b1118, alpha: 0.55 });
          let x = p.x - (width * f) / 2 + (step * f) / 2;
          for (const [k, n] of groups) {
            for (let j = 0; j < n; j++) {
              drawYieldIcon(yieldLayer, k, x, p.y + 9, r * f);
              x += step * f;
            }
            x += gap * f;
          }
        }
      }
    }

    // Settling lens.
    lens.clear();
    if (opts.settle) {
      for (const i of opts.settle.bad) {
        if (!explored[i]) continue;
        const { x, y } = tileToPixel(state.map, i, HEX);
        lens.poly(hexPoints(x, y, HEX)).fill({ color: 0xff3b30, alpha: 0.2 });
      }
      for (const i of opts.settle.best) {
        const { x, y } = tileToPixel(state.map, i, HEX);
        lens.poly(hexPoints(x, y, HEX - 2)).fill({ color: 0x66e08a, alpha: 0.22 }).stroke({ width: 2.5, color: 0xffd84a });
        lens.star(x, y - 12, 5, 7, 3.2).fill(0xffd84a).stroke({ width: 1, color: 0x000000, alpha: 0.6 });
      }
    }

    // Fog over explored-but-unseen tiles.
    fog.clear();
    for (let i = 0; i < tiles.length; i++) {
      if (!explored[i] || visible.has(i)) continue;
      const { x, y } = tileToPixel(state.map, i, HEX);
      fog.poly(hexPoints(x, y, HEX + 0.6)).fill({ color: 0x0a1420, alpha: 0.42 });
    }

    // Borders: an edge where ownership changes.
    borders.clear();
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t.owner < 0 || !explored[i]) continue;
      const color = state.players[t.owner].color;
      const { x, y } = tileToPixel(state.map, i, HEX);
      const pts = hexPoints(x, y, HEX - 2.2);
      for (let k = 0; k < 6; k++) {
        const n = neighborDir(state.map, i, k);
        if (n >= 0 && tiles[n].owner === t.owner) continue;
        const [a, b] = EDGE_CORNERS[k];
        borders.moveTo(pts[a * 2], pts[a * 2 + 1]).lineTo(pts[b * 2], pts[b * 2 + 1]).stroke({ width: 3.5, color, alpha: 0.95 });
      }
      borders.poly(hexPoints(x, y, HEX)).fill({ color, alpha: 0.08 });
    }

    // Sea regions: boundaries, controller tint and names.
    seaLayer.clear();
    seaLabels.removeChildren().forEach((c) => c.destroy());
    if (opts.seas) {
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        if (t.sea < 0 || !explored[i]) continue;
        const { x, y } = tileToPixel(state.map, i, HEX);
        const ctl = state.seaControl[t.sea] ?? -1;
        if (ctl >= 0) seaLayer.poly(hexPoints(x, y, HEX)).fill({ color: state.players[ctl].color, alpha: 0.28 });
        const pts = hexPoints(x, y, HEX);
        for (let k = 0; k < 6; k++) {
          const n = neighborDir(state.map, i, k);
          if (n < 0 || tiles[n].sea === t.sea || tiles[n].sea < 0) continue;
          const [a, b] = EDGE_CORNERS[k];
          seaLayer.moveTo(pts[a * 2], pts[a * 2 + 1]).lineTo(pts[b * 2], pts[b * 2 + 1]).stroke({ width: 1.6, color: 0xe8f4ff, alpha: 0.7 });
        }
      }
      for (const r of state.map.seas) {
        if (!explored[r.center]) continue;
        const { x, y } = tileToPixel(state.map, r.center, HEX);
        const ctl = state.seaControl[r.id] ?? -1;
        const tx = new Text({ text: r.name + (ctl >= 0 ? `\n${state.players[ctl].name}` : ""), style: seaStyle });
        tx.anchor.set(0.5);
        tx.position.set(x, y);
        seaLabels.addChild(tx);
      }
    }

    // Selection and path.
    marks.clear();
    if (opts.range) {
      const c = tileToPixel(state.map, opts.range.tile, HEX);
      for (let i = 0; i < tiles.length; i++) {
        if (!explored[i]) continue;
        const { x, y } = tileToPixel(state.map, i, HEX);
        if (Math.hypot(x - c.x, y - c.y) > (opts.range.r + 0.5) * W) continue;
        marks.poly(hexPoints(x, y, HEX - 3)).fill({ color: 0x9fd3ff, alpha: 0.12 });
      }
    }
    if (sel.tile !== undefined && sel.tile >= 0) {
      const { x, y } = tileToPixel(state.map, sel.tile, HEX);
      marks.poly(hexPoints(x, y, HEX - 1)).stroke({ width: 3, color: 0xffffff, alpha: 0.95 });
    }
    if (sel.path?.length) {
      for (const i of sel.path) {
        const { x, y } = tileToPixel(state.map, i, HEX);
        marks.circle(x, y, 4).fill({ color: 0xffffff, alpha: 0.85 });
      }
    }
    if (sel.attack !== undefined && sel.attack >= 0) {
      const { x, y } = tileToPixel(state.map, sel.attack, HEX);
      marks.poly(hexPoints(x, y, HEX - 2)).stroke({ width: 4, color: 0xff4d3d, alpha: 0.95 });
    }

    // Cities and units (only where visible).
    units.removeChildren().forEach((c) => c.destroy({ children: true }));
    for (const c of state.cities) {
      if (!explored[c.tile]) continue;
      const owner = state.players[c.owner];
      const { x, y } = tileToPixel(state.map, c.tile, HEX);
      const g = new Graphics();
      // City: walls and roofs.
      g.poly(hexPoints(x, y, HEX * 0.7)).fill(0x3a3530).stroke({ width: 2, color: owner.color });
      g.rect(x - 11, y - 6, 9, 12).fill(0xd9cbb0);
      g.poly([x - 13, y - 6, x - 6.5, y - 13, x, y - 6]).fill(0xa8442f);
      g.rect(x + 1, y - 2, 10, 9).fill(0xe3d6bc);
      g.poly([x - 1, y - 2, x + 6, y - 9, x + 13, y - 2]).fill(0xb85a3a);
      if (c.buildings.includes("palace")) g.star(x + 10, y - 13, 5, 4, 2).fill(0xffd84a);
      // Blockaded port: a red ring in the blockader's color.
      if (c.blockadedBy >= 0) {
        g.poly(hexPoints(x, y, HEX * 0.82)).stroke({ width: 3, color: 0xff3b30, alpha: 0.95 });
        g.circle(x - 13, y - 13, 6).fill(state.players[c.blockadedBy].color).stroke({ width: 1.5, color: 0xff3b30 });
      }
      units.addChild(g);
      const label = `${c.pop}  ${c.name}`;
      const tx = new Text({ text: label, style: nameStyle });
      const bw = tx.width + 12;
      const banner = new Graphics();
      banner.roundRect(x - bw / 2, y + HEX * 0.55, bw, 18, 5).fill({ color: owner.color }).stroke({ width: 1, color: 0x000000, alpha: 0.4 });
      units.addChild(banner);
      tx.anchor.set(0.5, 0);
      tx.position.set(x, y + HEX * 0.55 + 1);
      if (isLight(owner.color)) tx.style = { ...nameStyle, fill: 0x111111 } as TextStyle;
      units.addChild(tx);
      // Health and walls, once the city has walls or has been damaged.
      const maxHp = state.balance.combat.city.hp;
      const walls = maxWallHp(c);
      if (c.hp < maxHp || walls > 0) {
        const bar = new Graphics();
        const bx = x - 22;
        const by = y + HEX * 0.55 + 21;
        bar.rect(bx, by, 44, 4).fill({ color: 0x000000, alpha: 0.6 });
        bar.rect(bx, by, (44 * c.hp) / maxHp, 4).fill(c.hp > maxHp / 2 ? 0x66e08a : 0xff7a45);
        if (walls > 0) {
          bar.rect(bx, by + 5, 44, 3).fill({ color: 0x000000, alpha: 0.6 });
          bar.rect(bx, by + 5, (44 * c.wallHp) / walls, 3).fill(0xc8d2dc);
        }
        units.addChild(bar);
      }
    }
    const stackCount = new Map<number, number>();
    // Armies first (they stand in front), then civilians.
    const ordered = [...state.units].sort((a, b) => (a.army ? 0 : 1) - (b.army ? 0 : 1));
    for (const u of ordered) {
      if (!unitVisibleTo(state, viewer, u, visible)) continue;
      const k = stackCount.get(u.tile) ?? 0;
      stackCount.set(u.tile, k + 1);
      const owner = state.players[u.owner];
      const { x, y } = tileToPixel(state.map, u.tile, HEX);
      if (u.army) {
        drawArmy(state, u, x, y, owner.color, u.id === sel.unit, units, viewer);
        continue;
      }
      const ux = x - 10 + k * 7;
      const uy = y - 10 + k * 4;
      const g = new Graphics();
      if (u.id === sel.unit) g.circle(ux, uy, 13).fill({ color: 0xffffff, alpha: 0.9 });
      g.circle(ux + 1.5, uy + 2, 10).fill({ color: 0x000000, alpha: 0.3 });
      g.circle(ux, uy, 10).fill(owner.color).stroke({ width: 2, color: 0xffffff });
      units.addChild(g);
      const tx = new Text({ text: unitGlyph(u.type), style: glyphStyle });
      if (isLight(owner.color)) tx.style = { ...glyphStyle, fill: 0x111111 } as TextStyle;
      tx.anchor.set(0.5);
      tx.position.set(ux, uy);
      units.addChild(tx);
      if (u.automated || u.targetCity !== undefined) {
        const a = new Graphics();
        a.circle(ux + 8, uy - 8, 3).fill(0x66e08a);
        units.addChild(a);
      }
    }
  };
  return view;
}

function isLight(color: number): boolean {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

function unitGlyph(type: string): string {
  const role = UNITS[type]?.role;
  return role === "settler"
    ? "St"
    : role === "builder"
      ? "Bd"
      : role === "scout"
        ? "Sc"
        : role === "general"
          ? "Gn"
          : role === "messenger"
            ? "Ms"
            : role === "religious"
              ? "Pr"
              : role === "air"
                ? "✈"
                : "W";
}

const armyStyle = new TextStyle({ fontFamily: "system-ui, sans-serif", fontSize: 14, fontWeight: "800", fill: 0xffffff });
const countStyle = new TextStyle({ fontFamily: "Alegreya Sans, system-ui, sans-serif", fontSize: 10, fontWeight: "800", fill: 0xffffff });

const CLASS_GLYPH: Record<string, string> = { infantry: "⚔", ranged: "➶", cavalry: "♞", siege: "✹", fleet: "⚓", raider: "☠", escort: "◈", carrier: "▣" };
const seaStyle = new TextStyle({ fontFamily: "Alegreya Sans, system-ui, sans-serif", fontSize: 12, fontStyle: "italic", fontWeight: "700", fill: 0xe8f4ff, align: "center", stroke: { color: 0x0a1a28, width: 3 } });

/** An army token: a shield in the owner's color with its lead class, size, health and morale. */
function drawArmy(state: GameState, u: Unit, x: number, y: number, color: number, selected: boolean, layer: Container, viewer: number): void {
  const a = u.army!;
  const ax = x + 6;
  const ay = y - 8;
  const g = new Graphics();
  // Fleets are round tokens; embarked armies ride a dark hull.
  const sea = UNITS[u.type]?.domain === "sea";
  const r = sea ? 12 : 6;
  if (selected) g.roundRect(ax - 15, ay - 15, 30, 30, sea ? 15 : 8).fill({ color: 0xffffff, alpha: 0.95 });
  if (!sea && state.map.tiles[u.tile].sea >= 0) g.poly([ax - 16, ay + 6, ax + 16, ay + 6, ax + 11, ay + 14, ax - 11, ay + 14]).fill(0x3b2a1a).stroke({ width: 1, color: 0x000000, alpha: 0.6 });
  g.roundRect(ax - 12 + 1.5, ay - 12 + 2, 24, 24, r).fill({ color: 0x000000, alpha: 0.35 });
  g.roundRect(ax - 12, ay - 12, 24, 24, r).fill(color).stroke({ width: 2, color: u.owner === viewer ? 0xffffff : 0xff4d3d });
  // Health (green) and morale (gold) bars under the token.
  const hp = u.hp / state.balance.units.maxHp;
  g.rect(ax - 12, ay + 14, 24, 3).fill({ color: 0x000000, alpha: 0.7 });
  g.rect(ax - 12, ay + 14, 24 * hp, 3).fill(hp > 0.5 ? 0x66e08a : hp > 0.25 ? 0xffc145 : 0xff5a36);
  g.rect(ax - 12, ay + 18, 24, 3).fill({ color: 0x000000, alpha: 0.7 });
  g.rect(ax - 12, ay + 18, (24 * a.morale) / 100, 3).fill(0xffd166);
  if (a.general) g.star(ax + 11, ay - 11, 5, 5, 2.2).fill(0xffd84a).stroke({ width: 1, color: 0x000000, alpha: 0.5 });
  if (a.members.length > 1) {
    g.circle(ax - 11, ay - 11, 6).fill(0x0d2231).stroke({ width: 1, color: 0xffffff });
  }
  layer.addChild(g);
  const lead = leadType(u);
  const tx = new Text({ text: CLASS_GLYPH[UNITS[lead]?.cls ?? "infantry"] ?? "⚔", style: armyStyle });
  if (isLight(color)) tx.style = { ...armyStyle, fill: 0x111111 } as TextStyle;
  tx.anchor.set(0.5);
  tx.position.set(ax, ay);
  layer.addChild(tx);
  if (a.members.length > 1) {
    const n = new Text({ text: String(a.members.length), style: countStyle });
    n.anchor.set(0.5);
    n.position.set(ax - 11, ay - 11);
    layer.addChild(n);
  }
}

function districtGlyph(id: string): string {
  return (
    { academy: "Ac", shrine: "Sh", arts: "Ar", market: "Mk", harbor: "Hb", workshop: "Wk", gardens: "Gd", waterworks: "Ww", residential: "Rs" } as Record<string, string>
  )[id] ?? "D";
}
