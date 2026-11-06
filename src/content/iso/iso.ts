/* A light 3D map for the campus and the city (club-content foundation): isometric blocks drawn with Canvas 2D.

   Why not WebGL: the match screen already holds the WebGL work (match/vendor/gl3d.js bakes the park into an image).
   A map of a few dozen buildings needs no depth buffer: painter's order by depth is exact for boxes on a grid, so a
   Canvas 2D draw costs well under a millisecond, uses no GPU context and no texture memory, and works on every
   device the game runs on. It draws only when asked (a change, a turn, a resize): no animation loop is left running.

   The map can be turned a quarter at a time (four views), zoomed, and picked (which cell is under the pointer). */

export interface IsoBlock {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
  /** Height in cells (0 = a flat field drawn on the ground). */
  h: number;
  /** Top colour; the two sides are shaded from it. */
  color: string;
  /** Hatched (work in progress), outlined (selected), glowing edge (a synergy neighbour). */
  mark?: 'building' | 'selected' | 'synergy';
  label?: string;
}

export interface IsoGround {
  w: number;
  d: number;
  /** Fill of a cell, or null for no ground there. */
  cell: (x: number, y: number) => string | null;
}

export interface IsoView {
  /** Quarter turns clockwise (0–3). */
  rot: number;
  /** Pixels per cell along the diagonal. */
  tile: number;
  /** Screen position of the map's centre. */
  cx: number;
  cy: number;
}

export interface IsoTheme {
  line: string;
  text: string;
  select: string;
  synergy: string;
  font: string;
}

/** Grid point → its position after `rot` quarter turns of a w×d map (around the map's centre). */
export function turn(x: number, y: number, w: number, d: number, rot: number): [number, number] {
  switch (((rot % 4) + 4) % 4) {
    case 1: return [d - y, x];
    case 2: return [w - x, d - y];
    case 3: return [y, w - x];
    default: return [x, y];
  }
}

/** Size of the map after turning (w and d swap on odd turns). */
const turned = (w: number, d: number, rot: number) => (rot % 2 ? { w: d, d: w } : { w, d });

/** A turned grid point at height z → screen. */
export function project(gx: number, gy: number, z: number, tw: number, td: number, view: IsoView): [number, number] {
  const half = view.tile / 2;
  const px = (gx - tw / 2) - (gy - td / 2);
  const py = (gx - tw / 2) + (gy - td / 2);
  return [view.cx + px * half, view.cy + py * half * 0.5 - z * half];
}

/** Screen → the ground cell under it (in the map's own, unturned coordinates), or null off the map. */
export function pick(sx: number, sy: number, ground: Pick<IsoGround, 'w' | 'd'>, view: IsoView): [number, number] | null {
  const { w: tw, d: td } = turned(ground.w, ground.d, view.rot);
  const half = view.tile / 2;
  const a = (sx - view.cx) / half;
  const b = (sy - view.cy) / (half * 0.5);
  const gx = (a + b) / 2 + tw / 2;
  const gy = (b - a) / 2 + td / 2;
  const cx = Math.floor(gx), cy = Math.floor(gy);
  if (cx < 0 || cy < 0 || cx >= tw || cy >= td) return null;
  // Undo the turn for the cell's centre.
  const back = (4 - (view.rot % 4)) % 4;
  const [ux, uy] = turn(cx + 0.5, cy + 0.5, tw, td, back);
  return [Math.floor(ux), Math.floor(uy)];
}

/** A block's footprint after turning: its corner with the smallest turned x and y, and its turned size. */
function turnedBlock(b: IsoBlock, w: number, d: number, rot: number) {
  const [x1, y1] = turn(b.x, b.y, w, d, rot);
  const [x2, y2] = turn(b.x + b.w, b.y + b.d, w, d, rot);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), d: Math.abs(y2 - y1) };
}

function shade(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function poly(g: CanvasRenderingContext2D, pts: [number, number][], fill: string, stroke?: string) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.strokeStyle = stroke; g.stroke(); }
}

/** Draw the whole map once. Painter's order: ground, then blocks from the back (smallest x+y of the far corner). */
export function drawMap(g: CanvasRenderingContext2D, ground: IsoGround, blocks: IsoBlock[], view: IsoView, theme: IsoTheme) {
  const { w: tw, d: td } = turned(ground.w, ground.d, view.rot);
  const P = (x: number, y: number, z: number) => project(x, y, z, tw, td, view);
  g.lineWidth = 1;
  // Ground: each cell drawn at its turned place.
  for (let y = 0; y < ground.d; y++) for (let x = 0; x < ground.w; x++) {
    const fill = ground.cell(x, y);
    if (!fill) continue;
    const c = turnedBlock({ id: '', x, y, w: 1, d: 1, h: 0, color: fill }, ground.w, ground.d, view.rot);
    poly(g, [P(c.x, c.y, 0), P(c.x + 1, c.y, 0), P(c.x + 1, c.y + 1, 0), P(c.x, c.y + 1, 0)], fill, theme.line);
  }
  const order = blocks
    .map((b) => ({ b, t: turnedBlock(b, ground.w, ground.d, view.rot) }))
    .sort((p, q) => (p.t.x + p.t.w + p.t.y + p.t.d) - (q.t.x + q.t.w + q.t.y + q.t.d) || p.t.x - q.t.x);
  for (const { b, t } of order) {
    const z = Math.max(0.06, b.h);
    const top: [number, number][] = [P(t.x, t.y, z), P(t.x + t.w, t.y, z), P(t.x + t.w, t.y + t.d, z), P(t.x, t.y + t.d, z)];
    const right: [number, number][] = [P(t.x + t.w, t.y, 0), P(t.x + t.w, t.y + t.d, 0), P(t.x + t.w, t.y + t.d, z), P(t.x + t.w, t.y, z)];
    const left: [number, number][] = [P(t.x, t.y + t.d, 0), P(t.x + t.w, t.y + t.d, 0), P(t.x + t.w, t.y + t.d, z), P(t.x, t.y + t.d, z)];
    const edge = b.mark === 'selected' ? theme.select : b.mark === 'synergy' ? theme.synergy : theme.line;
    poly(g, right, shade(b.color, 0.72), edge);
    poly(g, left, shade(b.color, 0.86), edge);
    poly(g, top, b.color, edge);
    if (b.mark === 'building') {
      g.save();
      g.beginPath();
      top.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.clip();
      g.strokeStyle = theme.line;
      const [ax, ay] = top[0]!, [bx, by] = top[2]!;
      for (let k = -1; k <= 1; k += 0.15) { g.beginPath(); g.moveTo(ax + (bx - ax) * k - 30, ay + (by - ay) * k + 30); g.lineTo(ax + (bx - ax) * k + 30, ay + (by - ay) * k - 30); g.stroke(); }
      g.restore();
    }
    if (b.mark === 'selected' || b.mark === 'synergy') { g.lineWidth = 2.5; poly(g, top, 'transparent', edge); g.lineWidth = 1; }
    if (b.label && view.tile >= 26) {
      const [lx, ly] = P(t.x + t.w / 2, t.y + t.d / 2, z);
      g.fillStyle = theme.text;
      g.font = theme.font;
      g.textAlign = 'center';
      g.fillText(b.label, lx, ly + 4);
    }
  }
}

/** A canvas that draws on demand. The caller owns the data; call `draw` after a change. `destroy` lets the canvas go. */
export function createIsoCanvas(canvas: HTMLCanvasElement, theme: () => IsoTheme) {
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D unavailable');
  let last: { ground: IsoGround; blocks: IsoBlock[]; view: IsoView } | null = null;
  let frame = 0;
  const paint = () => {
    frame = 0;
    if (!last) return;
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    drawMap(g, last.ground, last.blocks, last.view, theme());
  };
  return {
    /** Queue one draw (several calls in a frame draw once). */
    draw(ground: IsoGround, blocks: IsoBlock[], view: IsoView) {
      last = { ground, blocks, view };
      if (!frame) frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(paint) : (paint(), 0);
    },
    pick(sx: number, sy: number) { return last ? pick(sx, sy, last.ground, last.view) : null; },
    destroy() { if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame); frame = 0; last = null; canvas.width = canvas.height = 0; },
  };
}
