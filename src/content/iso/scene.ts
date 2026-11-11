/* The detailed 3D map (club-content foundation): campus and city drawn as isometric scenes with Canvas 2D — terrain
   (grass, roads with lane marks, a river, plazas, parking, rails), buildings with walls, windows and roofs, a ballpark
   with its field, bowl, light towers and scoreboard, trees, and a sky with distant hills and a skyline, in daylight,
   at dusk or at night.

   Still light (iso.ts says why there is no WebGL): one draw is a few thousand path operations, a few milliseconds on a
   phone, no GPU context, no textures. The sky and hills are drawn once per size and time into a cached canvas; the
   rest only when something changes. Every random-looking detail comes from a hash of its position, so the same map
   always looks the same (and draws no game random numbers).

   Coordinates are the map's cells (x east, y south); everything is turned with iso.ts `turn` before projection, so the
   four views work for every shape. */
import { pick as pickCell, project, turn, type IsoView } from './iso';
import type { Glyph, Signature } from './signatures';

export type Time = 'day' | 'dusk' | 'night';
export type Terrain = 'grass' | 'lot' | 'sale' | 'city' | 'road' | 'walk' | 'water' | 'plaza' | 'parking' | 'rail' | 'sand' | 'void';

export type Look = 'ballpark' | 'hall' | 'block' | 'tower' | 'field' | 'diamond' | 'track' | 'pool' | 'house' | 'garage' | 'part'
  | 'apartment' | 'shop' | 'glass' | 'station' | 'stall' | 'fountain';

export interface Item {
  id: string;
  look: Look | 'tree' | 'lamp';
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  color?: string;
  mark?: 'selected' | 'synergy' | 'building' | 'landmark';
  label?: string;
  /** Ballpark parts built (premium, scoreboard, turf, concessions, remodel) and its home-plate corner (0–3). */
  parts?: Record<string, number>;
  facing?: number;
  small?: boolean;
  /** A campus building's own look (signatures.ts): walls, roof, details and a pictogram badge. */
  sig?: Signature;
}

export interface World {
  w: number;
  d: number;
  terrain: (x: number, y: number) => Terrain;
  items: Item[];
  time: Time;
  /** A city skyline behind the hills. */
  skyline?: boolean;
  seed: number;
}

interface Palette { skyTop: string; skyLow: string; land: [string, string]; hillFar: string; hillNear: string; light: number; window: string; lit: number; lamp: string; t: Record<Terrain, string>; line: string; text: string; tag: string }

const PAL: Record<Time, Palette> = {
  day: { skyTop: '#7DB7E2', skyLow: '#DCEFF6', land: ['#9DBF86', '#7FA76A'], hillFar: '#A9C3BB', hillNear: '#8FB09C', light: 1, window: '#6E8DA6', lit: 0.04, lamp: '#FFF2C4', line: 'rgba(30,40,35,.35)', text: '#14211A', tag: 'rgba(255,255,255,.92)',
    t: { grass: '#8CBF68', lot: '#9ECB7B', sale: '#D8C7A0', city: '#C8CDD3', road: '#5D646C', walk: '#C9CBC3', water: '#4E9BCB', plaza: '#DCD5C6', parking: '#6A7078', rail: '#8B8075', sand: '#D9C390', void: '#8CBF68' } },
  dusk: { skyTop: '#5B5486', skyLow: '#F6B57A', land: ['#7D8467', '#5B6650'], hillFar: '#8D7C93', hillNear: '#6F6A7E', light: 0.78, window: '#59607A', lit: 0.35, lamp: '#FFD98A', line: 'rgba(25,20,30,.4)', text: '#1B1520', tag: 'rgba(255,248,240,.92)',
    t: { grass: '#6E9459', lot: '#7CA165', sale: '#B5A07F', city: '#A4A3AE', road: '#4A4D58', walk: '#A8A6A6', water: '#5E7FA8', plaza: '#BDB2A6', parking: '#545864', rail: '#71655E', sand: '#B89E77', void: '#6E9459' } },
  night: { skyTop: '#0B1630', skyLow: '#26395E', land: ['#1C2B2A', '#111B1B'], hillFar: '#1C2940', hillNear: '#152033', light: 0.42, window: '#2B3448', lit: 0.62, lamp: '#FFE7A3', line: 'rgba(0,0,0,.45)', text: '#F2F4F7', tag: 'rgba(20,28,40,.9)',
    t: { grass: '#2F4A36', lot: '#36553E', sale: '#4E4635', city: '#3A3F4A', road: '#262A31', walk: '#4A4D52', water: '#1F3A5C', plaza: '#4C4A48', parking: '#2C3036', rail: '#3B3530', sand: '#4F4734', void: '#2F4A36' } },
};

const hash = (a: number, b: number, s = 0) => {
  let h = Math.imul(a * 374761393 + b * 668265263 + s * 2246822519, 3266489917) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const css = (c: [number, number, number], a = 1) => (a >= 1 ? `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})` : `rgba(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')},${a})`);
const tone = (hex: string, k: number, pal?: Palette) => {
  const [r, g, b] = rgb(hex);
  const L = pal ? pal.light : 1;
  // Night and dusk pull colours toward the sky's blue as well as darkening them.
  const sky: [number, number, number] = pal ? rgb(pal.skyLow) : [r, g, b];
  const m = 1 - L;
  return css([(r * (1 - m * 0.35) + sky[0] * m * 0.35) * k * (0.55 + 0.45 * L), (g * (1 - m * 0.35) + sky[1] * m * 0.35) * k * (0.55 + 0.45 * L), (b * (1 - m * 0.35) + sky[2] * m * 0.35) * k * (0.6 + 0.4 * L)]);
};

type Pt = [number, number];
function path(g: CanvasRenderingContext2D, pts: Pt[]) {
  g.beginPath();
  for (let i = 0; i < pts.length; i++) (i ? g.lineTo : g.moveTo).call(g, pts[i]![0], pts[i]![1]);
  g.closePath();
}
function fill(g: CanvasRenderingContext2D, pts: Pt[], color: string, stroke?: string) {
  path(g, pts);
  g.fillStyle = color;
  g.fill();
  if (stroke) { g.strokeStyle = stroke; g.stroke(); }
}

/** A drawing context for one scene in one view: world points → screen. */
class Pen {
  readonly tw: number;
  readonly td: number;
  constructor(readonly g: CanvasRenderingContext2D, readonly world: World, readonly v: IsoView, readonly pal: Palette) {
    const odd = v.rot % 2 === 1;
    this.tw = odd ? world.d : world.w;
    this.td = odd ? world.w : world.d;
  }
  /** World point → turned point. */
  t(x: number, y: number): Pt { return turn(x, y, this.world.w, this.world.d, this.v.rot); }
  /** Turned point → screen. */
  s(x: number, y: number, z: number): Pt { return project(x, y, z, this.tw, this.td, this.v); }
  /** World point → screen. */
  p(x: number, y: number, z = 0): Pt { const [a, b] = this.t(x, y); return this.s(a, b, z); }
  /** A world rectangle → its turned rectangle. */
  rect(x: number, y: number, w: number, d: number) {
    const [x1, y1] = this.t(x, y), [x2, y2] = this.t(x + w, y + d);
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), d: Math.abs(y2 - y1) };
  }
  /** A flat polygon on the ground (world points). */
  ground(pts: Pt[], color: string, z = 0, stroke?: string) { fill(this.g, pts.map(([x, y]) => this.p(x, y, z)), color, stroke); }
}

// ---------- background ----------

const bgCache = new Map<string, HTMLCanvasElement | OffscreenCanvas>();

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return null;
}

/** Sky, clouds or stars, two ranges of hills and (for a city) a skyline; cached per size, time and seed. */
function background(g: CanvasRenderingContext2D, w: number, h: number, world: World, pal: Palette) {
  const key = `${Math.round(w)}x${Math.round(h)}|${world.time}|${world.seed}|${world.skyline ? 1 : 0}`;
  let cached = bgCache.get(key);
  if (!cached) {
    const c = makeCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    const b = (c?.getContext('2d') ?? null) as CanvasRenderingContext2D | null;
    const target = b ?? g;
    paintBackground(target, w, h, world, pal);
    if (!c || !b) return;
    if (bgCache.size > 8) bgCache.delete(bgCache.keys().next().value!);
    bgCache.set(key, c);
    cached = c;
  }
  g.drawImage(cached as CanvasImageSource, 0, 0, w, h);
}

function paintBackground(g: CanvasRenderingContext2D, w: number, h: number, world: World, pal: Palette) {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(0.62, pal.skyLow);
  sky.addColorStop(1, pal.skyLow);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const s = world.seed;
  if (world.time === 'night') {
    g.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 70; i++) { const x = hash(i, 1, s) * w, y = hash(i, 2, s) * h * 0.5; g.fillRect(x, y, hash(i, 3, s) > 0.85 ? 2 : 1, 1); }
  } else {
    g.fillStyle = world.time === 'day' ? 'rgba(255,255,255,.75)' : 'rgba(255,214,190,.55)';
    for (let i = 0; i < 6; i++) {
      const cx = hash(i, 4, s) * w, cy = 20 + hash(i, 5, s) * h * 0.25, r = 14 + hash(i, 6, s) * 22;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(cx + (k - 1.5) * r * 0.7, cy + (k % 2) * 4, r * (0.6 + 0.2 * (k % 3)), r * 0.45, 0, 0, Math.PI * 2); g.fill(); }
    }
  }
  const ridge = (base: number, amp: number, color: string, salt: number) => {
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 20; x += 20) {
      const y = base - amp * (0.5 + 0.5 * Math.sin(x / 90 + salt) * Math.cos(x / 37 + salt * 2)) - amp * 0.4 * hash(Math.floor(x / 20), salt, s);
      g.lineTo(x, y);
    }
    g.lineTo(w, h);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  ridge(h * 0.36, h * 0.12, pal.hillFar, 1.3);
  if (world.skyline) {
    for (let x = 0; x < w; x += 9) {
      const bh = h * (0.04 + 0.11 * hash(Math.floor(x / 9), 9, s));
      g.fillStyle = pal.hillNear;
      g.fillRect(x, h * 0.4 - bh, 8, bh + 4);
      if (world.time !== 'day') { g.fillStyle = 'rgba(255,220,140,.55)'; for (let k = 0; k < bh / 6; k++) if (hash(x, k, s) < pal.lit) g.fillRect(x + 2, h * 0.4 - bh + k * 6 + 2, 2, 2); }
    }
  }
  ridge(h * 0.44, h * 0.08, pal.hillNear, 4.1);
  // Open country between the hills and the map, with fields and a few distant tree lines.
  const land = g.createLinearGradient(0, h * 0.44, 0, h);
  land.addColorStop(0, pal.land[0]);
  land.addColorStop(1, pal.land[1]);
  g.fillStyle = land;
  g.fillRect(0, h * 0.44, w, h * 0.56);
  for (let i = 0; i < 26; i++) {
    const y = h * (0.47 + 0.5 * hash(i, 21, s)), x = hash(i, 22, s) * w, len = 30 + hash(i, 23, s) * 90;
    g.fillStyle = i % 3 ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.06)';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + len * 0.5); g.lineTo(x + len * 0.6, y + len * 0.5 + 8); g.lineTo(x - len * 0.4, y + 8); g.closePath(); g.fill();
  }
  const haze = g.createLinearGradient(0, h * 0.3, 0, h * 0.5);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(1, world.time === 'night' ? 'rgba(40,60,90,.35)' : 'rgba(255,255,255,.35)');
  g.fillStyle = haze;
  g.fillRect(0, h * 0.3, w, h * 0.25);
}

// ---------- ground ----------

function drawGround(pen: Pen) {
  const { world, pal, g } = pen;
  for (let y = 0; y < world.d; y++) for (let x = 0; x < world.w; x++) {
    const t = world.terrain(x, y);
    if (t === 'void') continue;
    const n = hash(x, y, world.seed);
    const base = pal.t[t];
    const k = t === 'grass' || t === 'lot' ? 0.94 + n * 0.1 : t === 'water' ? 0.96 + n * 0.06 : 0.98 + n * 0.04;
    const cell: Pt[] = [pen.p(x, y), pen.p(x + 1, y), pen.p(x + 1, y + 1), pen.p(x, y + 1)];
    fill(g, cell, tone(base, k));
    if (t === 'lot' || t === 'sale' || t === 'city') { g.strokeStyle = t === 'lot' ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.4)'; path(g, cell); g.stroke(); }
    if (t === 'sale' && (x + y) % 3 === 0) {
      // A for-sale sign.
      const [sx, sy] = pen.p(x + 0.5, y + 0.5);
      g.strokeStyle = pal.line; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, sy - 9); g.stroke();
      g.fillStyle = '#E8B04A'; g.fillRect(sx - 5, sy - 15, 10, 6);
    }
  }
  // Road marks, water glints, parking bays, rail sleepers (a second pass, so they sit on top of every cell).
  for (let y = 0; y < world.d; y++) for (let x = 0; x < world.w; x++) {
    const t = world.terrain(x, y);
    if (t === 'road') {
      const ew = world.terrain(x - 1, y) === 'road' || world.terrain(x + 1, y) === 'road';
      const ns = world.terrain(x, y - 1) === 'road' || world.terrain(x, y + 1) === 'road';
      g.strokeStyle = world.time === 'night' ? 'rgba(255,220,120,.55)' : 'rgba(255,255,255,.7)';
      g.setLineDash([3, 4]);
      g.beginPath();
      if (ew && !ns) { const a = pen.p(x, y + 0.5), b = pen.p(x + 1, y + 0.5); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      if (ns && !ew) { const a = pen.p(x + 0.5, y), b = pen.p(x + 0.5, y + 1); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      g.stroke();
      g.setLineDash([]);
      if (ew && ns) { // a crossing: zebra marks
        g.fillStyle = 'rgba(255,255,255,.5)';
        for (let k = 0; k < 4; k++) pen.ground([[x + 0.15 + k * 0.2, y + 0.05], [x + 0.25 + k * 0.2, y + 0.05], [x + 0.25 + k * 0.2, y + 0.2], [x + 0.15 + k * 0.2, y + 0.2]], 'rgba(255,255,255,.45)');
      }
    } else if (t === 'water') {
      g.strokeStyle = world.time === 'night' ? 'rgba(255,230,160,.25)' : 'rgba(255,255,255,.45)';
      const a = pen.p(x + 0.2 + hash(x, y, 7) * 0.4, y + 0.5), b = pen.p(x + 0.45 + hash(x, y, 7) * 0.4, y + 0.5);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    } else if (t === 'parking') {
      g.strokeStyle = 'rgba(255,255,255,.55)';
      for (let k = 1; k < 4; k++) { const a = pen.p(x + k * 0.25, y + 0.1), b = pen.p(x + k * 0.25, y + 0.45); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      if (hash(x, y, 11) > 0.35) car(pen, x + 0.3, y + 0.3, hash(x, y, 12));
      if (hash(x, y, 13) > 0.5) car(pen, x + 0.55, y + 0.3, hash(x, y, 14));
    } else if (t === 'rail') {
      g.strokeStyle = 'rgba(40,30,25,.7)';
      for (let k = 0; k < 5; k++) { const a = pen.p(x + k * 0.2 + 0.1, y + 0.25), b = pen.p(x + k * 0.2 + 0.1, y + 0.75); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      g.strokeStyle = 'rgba(200,200,210,.8)';
      for (const off of [0.35, 0.65]) { const a = pen.p(x, y + off), b = pen.p(x + 1, y + off); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    }
  }
}

function car(pen: Pen, x: number, y: number, h: number) {
  const colors = ['#D9534F', '#F0F0F0', '#3B6FB6', '#2E2E2E', '#E3B341'];
  box(pen, x, y, 0.18, 0.12, 0.07, colors[Math.floor(h * colors.length)]!, { windows: false, roof: 'flat', lineless: true });
}

// ---------- shapes ----------

interface BoxOpts { windows?: boolean | 'band' | 'tall'; roof?: 'flat' | 'gable' | 'glass' | 'canopy'; roofColor?: string; floors?: number; edge?: string; lineless?: boolean; sign?: string; accent?: string; lit?: number; units?: boolean }

type Rect = { x: number; y: number; w: number; d: number };

/** A box on world rectangle (x, y, w, d) from z0 to z0+h, with windows and a roof. */
function box(pen: Pen, x: number, y: number, w: number, d: number, h: number, color: string, o: BoxOpts = {}, z0 = 0) {
  boxR(pen, pen.rect(x, y, w, d), h, color, o, z0);
}

/** The same on a turned rectangle (signature details place boxes in turned coordinates). */
function boxR(pen: Pen, r: Rect, h: number, color: string, o: BoxOpts = {}, z0 = 0) {
  const { g, pal } = pen;
  const z1 = z0 + h;
  const S = (a: number, b: number, z: number) => pen.s(a, b, z);
  const edge = o.lineless ? undefined : o.edge ?? pal.line;
  // Ground shadow toward the screen's right (a low sun at the left).
  if (z0 === 0 && h > 0.15) {
    const sh = Math.min(1.6, h * 0.55);
    fill(g, [S(r.x + r.w, r.y, 0), S(r.x + r.w + sh, r.y - sh * 0.15, 0), S(r.x + r.w + sh, r.y + r.d - sh * 0.15, 0), S(r.x + r.w, r.y + r.d, 0)], 'rgba(0,0,0,.16)');
  }
  const right: Pt[] = [S(r.x + r.w, r.y, z0), S(r.x + r.w, r.y + r.d, z0), S(r.x + r.w, r.y + r.d, z1), S(r.x + r.w, r.y, z1)];
  const left: Pt[] = [S(r.x, r.y + r.d, z0), S(r.x + r.w, r.y + r.d, z0), S(r.x + r.w, r.y + r.d, z1), S(r.x, r.y + r.d, z1)];
  fill(g, right, tone(color, 0.74, pal), edge);
  fill(g, left, tone(color, 0.9, pal), edge);
  if (o.windows === 'band' && h >= 0.3) {
    // One glass band per floor along both faces.
    const floors = o.floors ?? Math.max(1, Math.round(h / 0.36));
    const fh = h / floors;
    for (let f = 0; f < floors; f++) {
      const za = z0 + f * fh + fh * 0.32, zb = z0 + f * fh + fh * 0.72;
      const lit = hash(f, Math.round(r.x * 7 + r.y * 3), pen.world.seed) < (o.lit ?? pal.lit) * 1.4;
      fill(g, [S(r.x + 0.04, r.y + r.d, za), S(r.x + r.w - 0.04, r.y + r.d, za), S(r.x + r.w - 0.04, r.y + r.d, zb), S(r.x + 0.04, r.y + r.d, zb)], lit ? pal.lamp : tone(pal.window, 1, pal));
      fill(g, [S(r.x + r.w, r.y + 0.04, za), S(r.x + r.w, r.y + r.d - 0.04, za), S(r.x + r.w, r.y + r.d - 0.04, zb), S(r.x + r.w, r.y + 0.04, zb)], lit ? pal.lamp : tone(pal.window, 0.85, pal));
    }
  } else if (o.windows === 'tall' && h >= 0.3) {
    // Shop-front glass on the front face, floor to near the top.
    const lit = pen.world.time !== 'day';
    const cols = Math.max(2, Math.round(r.w / 0.2));
    for (let c = 0; c < cols; c++) {
      const a = r.x + (c + 0.1) * (r.w / cols), b = r.x + (c + 0.9) * (r.w / cols);
      fill(g, [S(a, r.y + r.d, z0 + 0.03), S(b, r.y + r.d, z0 + 0.03), S(b, r.y + r.d, z0 + h * 0.8), S(a, r.y + r.d, z0 + h * 0.8)], lit ? pal.lamp : tone('#9CC3D9', 1, pal));
    }
  } else if (o.windows !== false && h >= 0.45) {
    const floors = o.floors ?? Math.max(1, Math.round(h / 0.32));
    const fh = h / floors;
    const winFace = (u0: number, u1: number, fixed: number, alongX: boolean, salt: number) => {
      const len = u1 - u0;
      const cols = Math.max(1, Math.round(len / 0.22));
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
        const a = u0 + (c + 0.22) * (len / cols), b = u0 + (c + 0.78) * (len / cols);
        const za = z0 + f * fh + fh * 0.3, zb = z0 + f * fh + fh * 0.78;
        const lit = hash(Math.round(a * 10 + salt), f + Math.round(fixed * 7), pen.world.seed) < (o.lit ?? pal.lit);
        const col = lit ? pal.lamp : pal.window;
        const quad: Pt[] = alongX ? [S(a, fixed, za), S(b, fixed, za), S(b, fixed, zb), S(a, fixed, zb)] : [S(fixed, a, za), S(fixed, b, za), S(fixed, b, zb), S(fixed, a, zb)];
        fill(g, quad, lit ? col : tone(col, alongX ? 1 : 0.85, pal));
      }
    };
    winFace(r.x, r.x + r.w, r.y + r.d, true, 1);
    winFace(r.y, r.y + r.d, r.x + r.w, false, 2);
  }
  if (o.sign) {
    const [sx, sy] = S(r.x + r.w * 0.5, r.y + r.d, z1 - Math.min(0.25, h * 0.3));
    g.fillStyle = o.accent ?? '#C0392B';
    g.fillRect(sx - 12, sy - 5, 24, 7);
  }
  const top: Pt[] = [S(r.x, r.y, z1), S(r.x + r.w, r.y, z1), S(r.x + r.w, r.y + r.d, z1), S(r.x, r.y + r.d, z1)];
  if (o.roof === 'gable') {
    const rh = Math.min(0.5, Math.max(r.w, r.d) * 0.28);
    const rc = o.roofColor ?? '#9C5A3C';
    const roof = tone(rc, 1, pal);
    if (r.w >= r.d) {
      const m = r.y + r.d / 2;
      fill(g, [S(r.x, r.y, z1), S(r.x + r.w, r.y, z1), S(r.x + r.w, m, z1 + rh), S(r.x, m, z1 + rh)], tone(rc, 0.8, pal), edge);
      fill(g, [S(r.x + r.w, r.y, z1), S(r.x + r.w, r.y + r.d, z1), S(r.x + r.w, m, z1 + rh)], tone(color, 0.74, pal), edge);
      fill(g, [S(r.x, r.y + r.d, z1), S(r.x + r.w, r.y + r.d, z1), S(r.x + r.w, m, z1 + rh), S(r.x, m, z1 + rh)], roof, edge);
    } else {
      const m = r.x + r.w / 2;
      fill(g, [S(r.x, r.y, z1), S(r.x, r.y + r.d, z1), S(m, r.y + r.d, z1 + rh), S(m, r.y, z1 + rh)], tone(rc, 0.85, pal), edge);
      fill(g, [S(r.x, r.y + r.d, z1), S(r.x + r.w, r.y + r.d, z1), S(m, r.y + r.d, z1 + rh)], tone(color, 0.9, pal), edge);
      fill(g, [S(r.x + r.w, r.y, z1), S(r.x + r.w, r.y + r.d, z1), S(m, r.y + r.d, z1 + rh), S(m, r.y, z1 + rh)], tone(rc, 0.72, pal), edge);
    }
    return;
  }
  fill(g, top, o.roof === 'glass' ? tone('#A9D3E6', 1, pal) : tone(o.roofColor ?? color, 1.06, pal), edge);
  if (o.roof === 'glass') { g.strokeStyle = 'rgba(255,255,255,.5)'; for (let k = 1; k < 4; k++) { const a = S(r.x + (r.w * k) / 4, r.y, z1), b = S(r.x + (r.w * k) / 4, r.y + r.d, z1); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } }
  if (o.units && r.w * r.d >= 0.8) {
    // Rooftop plant and a parapet line.
    boxR(pen, { x: r.x + r.w * 0.2, y: r.y + r.d * 0.25, w: Math.min(0.35, r.w * 0.3), d: Math.min(0.3, r.d * 0.3) }, 0.12, '#B8BCC0', { windows: false, lineless: false }, z1);
  }
  if (o.roof === 'canopy') fill(g, [S(r.x - 0.1, r.y - 0.1, z1 + 0.05), S(r.x + r.w + 0.1, r.y - 0.1, z1 + 0.05), S(r.x + r.w + 0.1, r.y + r.d + 0.1, z1 + 0.05), S(r.x - 0.1, r.y + r.d + 0.1, z1 + 0.05)], tone('#E9E4D8', 1, pal), edge);
}

function tree(pen: Pen, x: number, y: number, size: number, salt: number) {
  const { g, pal } = pen;
  const [bx, by] = pen.p(x, y, 0);
  const half = pen.v.tile / 2;
  const r = half * (0.22 + size * 0.18);
  g.fillStyle = 'rgba(0,0,0,.15)';
  g.beginPath(); g.ellipse(bx + r * 0.5, by + 1, r * 0.9, r * 0.35, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = tone('#5B4532', 1, pal); g.lineWidth = Math.max(1, half * 0.05);
  g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by - r * 0.9); g.stroke(); g.lineWidth = 1;
  const greens = ['#3E7D45', '#4F8F4A', '#5E9A50', '#36703F'];
  const c = greens[Math.floor(hash(salt, 3) * greens.length)]!;
  g.fillStyle = tone(c, 0.9, pal); g.beginPath(); g.ellipse(bx, by - r * 1.5, r, r * 1.05, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = tone(c, 1.15, pal); g.beginPath(); g.ellipse(bx - r * 0.3, by - r * 1.75, r * 0.55, r * 0.5, 0, 0, Math.PI * 2); g.fill();
}

function lamp(pen: Pen, x: number, y: number, hgt: number) {
  const { g, pal } = pen;
  const a = pen.p(x, y, 0), b = pen.p(x, y, hgt);
  g.strokeStyle = tone('#6C7178', 1, pal); g.lineWidth = Math.max(1.2, pen.v.tile * 0.04);
  g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.lineWidth = 1;
  const w = pen.v.tile * 0.28;
  g.fillStyle = pen.world.time === 'day' ? '#E6E8EA' : pal.lamp;
  g.fillRect(b[0] - w / 2, b[1] - w * 0.35, w, w * 0.45);
  if (pen.world.time !== 'day') {
    const glow = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], pen.v.tile * 1.3);
    glow.addColorStop(0, 'rgba(255,240,190,.32)');
    glow.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = glow;
    g.fillRect(b[0] - pen.v.tile * 1.3, b[1] - pen.v.tile * 1.3, pen.v.tile * 2.6, pen.v.tile * 2.6);
  }
}

/** A ballpark on a square footprint: field, infield, fence, the bowl behind home, baseline stands, bleachers, light
    towers, the scoreboard and (built parts) premium boxes and a canopy. Home plate sits at corner `facing`. */
function ballpark(pen: Pen, it: Item) {
  const { g, pal } = pen;
  const size = Math.min(it.w, it.d);
  const parts = it.parts ?? {};
  // Local (a, b) in [0,1]² from home's corner → world, turned by `facing`.
  const f = ((it.facing ?? 0) % 4 + 4) % 4;
  const L = (a: number, b: number): Pt => {
    const [u, v] = f === 0 ? [a, b] : f === 1 ? [1 - b, a] : f === 2 ? [1 - a, 1 - b] : [b, 1 - a];
    return [it.x + u * it.w, it.y + v * it.d];
  };
  const H = 0.27, R = 0.66;
  const polar = (r: number, deg: number): Pt => { const t = (deg * Math.PI) / 180; return L(H + r * Math.cos(t), H + r * Math.sin(t)); };
  const arc = (r: number, d0: number, d1: number, n = 16) => Array.from({ length: n + 1 }, (_, i) => polar(r, d0 + ((d1 - d0) * i) / n));
  // Concourse and field.
  pen.ground([L(0, 0), L(1, 0), L(1, 1), L(0, 1)], tone('#CFC8BA', 1, pal), 0, pal.line);
  const grass = tone(parts.turf ? '#4FA64A' : '#5E9E4E', 1, pal);
  pen.ground([L(H, H), ...arc(R, 0, 90, 20)], grass);
  for (let k = 1; k < 6; k++) { // mowing bands
    if (k % 2) continue;
    pen.ground([...arc(R * (k / 6), 0, 90, 12), ...arc(R * ((k + 1) / 6), 90, 0, 12)], tone(parts.turf ? '#5AB653' : '#68A957', 1, pal));
  }
  const dirt = tone('#B98552', 1, pal);
  pen.ground([L(H - 0.02, H - 0.02), polar(0.25, 0), polar(0.32, 45), polar(0.25, 90)], dirt);
  pen.ground([polar(0.07, 10), polar(0.2, 8), polar(0.2, 82), polar(0.07, 80)], grass);
  for (const [r, d] of [[0.15, 0], [0.21, 45], [0.15, 90], [0, 0]] as [number, number][]) { const [bx, by] = r ? polar(r, d) : L(H, H); pen.ground([[bx - 0.02, by - 0.02], [bx + 0.02, by - 0.02], [bx + 0.02, by + 0.02], [bx - 0.02, by + 0.02]], '#F4F4F0'); }
  { const [mx, my] = polar(0.105, 45); pen.ground(Array.from({ length: 10 }, (_, i) => [mx + 0.035 * Math.cos(i * 0.63), my + 0.035 * Math.sin(i * 0.63)] as Pt), dirt); }
  // Foul lines.
  g.strokeStyle = 'rgba(255,255,255,.85)';
  for (const d of [0, 90]) { const a = pen.p(...L(H, H)), b = pen.p(...polar(R, d)); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  // Everything that stands up, sorted back to front by its turned centre.
  type Part = { depth: number; draw: () => void };
  const stand: Part[] = [];
  const prism = (pts: Pt[], z0: number, z1: number, color: string) => {
    const tp = pts.map(([x, y]) => pen.t(x, y));
    const cx = tp.reduce((t, p) => t + p[0], 0) / tp.length, cy = tp.reduce((t, p) => t + p[1], 0) / tp.length;
    stand.push({ depth: cx + cy, draw: () => {
      for (let i = 0; i < tp.length; i++) {
        const a = tp[i]!, b = tp[(i + 1) % tp.length]!;
        let nx = b[1] - a[1], ny = -(b[0] - a[0]);
        if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
        if (nx + ny <= 0) continue;
        const k = 0.7 + 0.2 * (ny / (Math.abs(nx) + Math.abs(ny) || 1));
        fill(g, [pen.s(a[0], a[1], z0), pen.s(b[0], b[1], z0), pen.s(b[0], b[1], z1), pen.s(a[0], a[1], z1)], tone(color, k, pal), pal.line);
      }
      fill(g, tp.map(([x, y]) => pen.s(x, y, z1)), tone(color, 1.05, pal), pal.line);
    } });
  };
  const seat = '#5F7FA3', seat2 = '#8099B8';
  const hBowl = (0.55 + (parts.remodel ?? 0) * 0.12) * size * 0.32;
  // The bowl behind home, in segments rising outward (two tiers).
  for (let d = 95; d < 355; d += 20) {
    const d1 = d + 20;
    prism([polar(0.1, d), polar(0.18, d), polar(0.18, d1), polar(0.1, d1)], 0, hBowl * 0.55, seat);
    prism([polar(0.18, d), polar(0.26, d), polar(0.26, d1), polar(0.18, d1)], 0, hBowl, seat2);
  }
  // Baseline stands along each foul line.
  for (const side of [0, 1]) {
    for (let k = 0; k < 3; k++) {
      const a0 = 0.2 + k * 0.13, a1 = a0 + 0.12;
      const q: Pt[] = side === 0 ? [L(H + a0, H - 0.05), L(H + a1, H - 0.05), L(H + a1, H - 0.2), L(H + a0, H - 0.2)] : [L(H - 0.05, H + a0), L(H - 0.05, H + a1), L(H - 0.2, H + a1), L(H - 0.2, H + a0)];
      prism(q, 0, hBowl * (0.7 - k * 0.12), k % 2 ? seat : seat2);
    }
  }
  // Outfield bleachers and the wall.
  for (let d = 12; d < 78; d += 13) prism([polar(R + 0.015, d), polar(R + 0.07, d), polar(R + 0.07, d + 12), polar(R + 0.015, d + 12)], 0, hBowl * 0.35, '#7A8E6A');
  // Premium boxes (a glass band) and a canopy over the main stand.
  if (parts.premium) for (let d = 175; d < 275; d += 20) prism([polar(0.26, d), polar(0.29, d), polar(0.29, d + 20), polar(0.26, d + 20)], hBowl * 0.6, hBowl * (1.05 + 0.15 * parts.premium), '#A7D0E3');
  if (parts.remodel) for (let d = 155; d < 295; d += 20) prism([polar(0.12, d), polar(0.29, d), polar(0.29, d + 20), polar(0.12, d + 20)], hBowl * 1.25, hBowl * 1.3, '#E7E2D6');
  // Scoreboard beyond centre field.
  const sbw = parts.scoreboard ? 0.1 : 0.06;
  {
    // Square to the line from home, so it faces the plate.
    const rr = R + 0.14, c45 = Math.SQRT1_2;
    const [cx, cy] = L(H + rr * c45, H + rr * c45), [ax, ay] = L(H + rr * c45 - 0.1 * c45, H + rr * c45 + 0.1 * c45), [hx, hy] = L(H, H);
    const tx = (ax - cx) / Math.hypot(ax - cx, ay - cy), ty = (ay - cy) / Math.hypot(ax - cx, ay - cy);
    const nx = (cx - hx) / Math.hypot(cx - hx, cy - hy), ny = (cy - hy) / Math.hypot(cx - hx, cy - hy);
    const half = sbw * 0.6, thick = 0.025;
    const q: Pt[] = [[cx - tx * half, cy - ty * half], [cx + tx * half, cy + ty * half], [cx + tx * half + nx * thick, cy + ty * half + ny * thick], [cx - tx * half + nx * thick, cy - ty * half + ny * thick]];
    prism(q, hBowl * 0.3, hBowl * (parts.scoreboard ? 1.05 : 0.75), '#2F3540');
  }
  // Light towers.
  const towers: Pt[] = [polar(0.3, 130), polar(0.3, 315), polar(R + 0.06, 8), polar(R + 0.06, 82)];
  const tops: Pt[] = [];
  for (const [x, y] of towers) {
    const [tx, ty] = pen.t(x, y);
    stand.push({ depth: tx + ty + 0.01, draw: () => { const top = hBowl * 2.6; const a = pen.s(tx, ty, 0), b = pen.s(tx, ty, top); g.strokeStyle = tone('#7B8088', 1, pal); g.lineWidth = Math.max(1.5, pen.v.tile * 0.05); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.lineWidth = 1; const w = pen.v.tile * 0.45; g.fillStyle = pen.world.time === 'day' ? '#DADDE2' : pal.lamp; g.fillRect(b[0] - w / 2, b[1] - w * 0.4, w, w * 0.5); tops.push(b); } });
  }
  stand.sort((p, q) => p.depth - q.depth);
  for (const s of stand) s.draw();
  if (pen.world.time !== 'day') for (const b of tops) {
    const glow = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], pen.v.tile * 1.8);
    glow.addColorStop(0, 'rgba(255,248,215,.3)');
    glow.addColorStop(1, 'rgba(255,248,215,0)');
    g.fillStyle = glow;
    g.fillRect(b[0] - pen.v.tile * 1.8, b[1] - pen.v.tile * 1.8, pen.v.tile * 3.6, pen.v.tile * 3.6);
  }
  if (it.mark === 'selected' || it.mark === 'synergy') outline(pen, it);
}

/** A practice diamond (or a small field): grass, an infield, a backstop and two benches. */
function diamond(pen: Pen, it: Item) {
  const { pal } = pen;
  pen.ground([[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.d], [it.x, it.y + it.d]], tone('#6FAE58', 1, pal), 0, pal.line);
  const hx = it.x + it.w * 0.2, hy = it.y + it.d * 0.2;
  pen.ground([[hx, hy], [hx + it.w * 0.45, hy], [hx + it.w * 0.45, hy + it.d * 0.45], [hx, hy + it.d * 0.45]], tone('#B98552', 1, pal));
  pen.ground([[hx + it.w * 0.08, hy + it.d * 0.08], [hx + it.w * 0.37, hy + it.d * 0.08], [hx + it.w * 0.37, hy + it.d * 0.37], [hx + it.w * 0.08, hy + it.d * 0.37]], tone('#6FAE58', 1, pal));
  box(pen, it.x + 0.05, it.y + 0.05, it.w * 0.12, 0.06, 0.35, '#8A9096', { windows: false });
  box(pen, it.x + it.w * 0.65, it.y + 0.1, 0.3, 0.12, 0.12, '#3F6E8C', { windows: false });
}

function track(pen: Pen, it: Item) {
  const { pal } = pen;
  pen.ground([[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.d], [it.x, it.y + it.d]], tone('#6FAE58', 1, pal), 0, pal.line);
  const oval = (inset: number) => Array.from({ length: 24 }, (_, i) => { const t = (i / 24) * Math.PI * 2; return [it.x + it.w / 2 + Math.cos(t) * (it.w / 2 - inset), it.y + it.d / 2 + Math.sin(t) * (it.d / 2 - inset)] as Pt; });
  pen.ground(oval(0.06), tone('#B5543C', 1, pal));
  pen.ground(oval(0.22), tone('#6FAE58', 1, pal));
}

function outline(pen: Pen, it: Item) {
  const { g } = pen;
  const r = pen.rect(it.x, it.y, it.w, it.d);
  g.save();
  g.lineWidth = 2.5;
  g.strokeStyle = it.mark === 'selected' ? '#FFFFFF' : '#7CF0A4';
  g.setLineDash(it.mark === 'synergy' ? [5, 4] : []);
  path(g, [pen.s(r.x, r.y, 0.02), pen.s(r.x + r.w, r.y, 0.02), pen.s(r.x + r.w, r.y + r.d, 0.02), pen.s(r.x, r.y + r.d, 0.02)]);
  g.stroke();
  g.restore();
}

function scaffold(pen: Pen, it: Item) {
  const { g } = pen;
  const r = pen.rect(it.x, it.y, it.w, it.d);
  const h = Math.max(0.5, it.h);
  g.save();
  g.strokeStyle = '#E2A23B';
  g.lineWidth = 1.2;
  for (let z = 0.2; z <= h + 0.01; z += 0.25) {
    const a = pen.s(r.x, r.y + r.d, z), b = pen.s(r.x + r.w, r.y + r.d, z), c = pen.s(r.x + r.w, r.y, z);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.stroke();
  }
  // A crane.
  const base = pen.s(r.x + r.w * 0.8, r.y + r.d * 0.2, 0), top = pen.s(r.x + r.w * 0.8, r.y + r.d * 0.2, h + 1.2);
  g.strokeStyle = '#E2A23B'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(base[0], base[1]); g.lineTo(top[0], top[1]); g.lineTo(top[0] - pen.v.tile * 1.2, top[1] + pen.v.tile * 0.1); g.stroke();
  g.restore();
}

// ---------- building signatures (signatures.ts) ----------

/** A line between two screen points. */
function seg(g: CanvasRenderingContext2D, a: Pt, b: Pt) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }

/** A flat circle (a polygon) on the plane z of the turned map. */
function disc(pen: Pen, cx: number, cy: number, rad: number, z: number, color: string, n = 12, stroke?: string) {
  fill(pen.g, Array.from({ length: n }, (_, i) => pen.s(cx + Math.cos((i / n) * Math.PI * 2) * rad, cy + Math.sin((i / n) * Math.PI * 2) * rad, z)), color, stroke);
}

/** A building drawn by its signature: body and roof, then the details that say what it is. */
function building(pen: Pen, it: Item, sig: Signature) {
  const { g, pal } = pen;
  const night = pen.world.time !== 'day';
  const full = pen.rect(it.x, it.y, it.w, it.d);
  const inset = 0.07;
  let r: Rect = { x: full.x + inset, y: full.y + inset, w: full.w - inset * 2, d: full.d - inset * 2 };
  const S = (a: number, b: number, z: number) => pen.s(a, b, z);
  const acc = tone(sig.accent, 1, pal);
  const h = Math.max(0.3, it.h);

  if (sig.field) return field(pen, it, sig);
  if (it.look === 'track') return track(pen, it);

  // Some keep a strip in front of the body: the practice strip, the bus bays, the open decks.
  if (sig.deco.includes('field') || sig.deco.includes('buses')) {
    const front: Rect = { x: r.x, y: r.y + r.d * 0.58, w: r.w, d: r.d * 0.42 };
    if (sig.deco.includes('field')) {
      fill(g, [S(front.x, front.y, 0), S(front.x + front.w, front.y, 0), S(front.x + front.w, front.y + front.d, 0), S(front.x, front.y + front.d, 0)], tone('#5FA34E', 1, pal), pal.line);
      g.strokeStyle = 'rgba(255,255,255,.75)';
      for (let k = 1; k < 4; k++) seg(g, S(front.x + (front.w * k) / 4, front.y + 0.05, 0), S(front.x + (front.w * k) / 4, front.y + front.d - 0.05, 0));
    } else {
      fill(g, [S(front.x, front.y, 0), S(front.x + front.w, front.y, 0), S(front.x + front.w, front.y + front.d, 0), S(front.x, front.y + front.d, 0)], tone('#6A7078', 1, pal));
      const n = Math.max(1, Math.floor(front.w / 0.7));
      for (let k = 0; k < n; k++) {
        const bx = front.x + 0.08 + k * (front.w / n);
        boxR(pen, { x: bx, y: front.y + 0.08, w: front.w / n - 0.18, d: 0.2 }, 0.2, sig.accent, { windows: false });
        // The window band along the bus.
        fill(g, [S(bx + 0.03, front.y + 0.28, 0.1), S(bx + front.w / n - 0.21, front.y + 0.28, 0.1), S(bx + front.w / n - 0.21, front.y + 0.28, 0.16), S(bx + 0.03, front.y + 0.28, 0.16)], night ? pal.lamp : 'rgba(230,240,250,.9)');
      }
    }
    r = { x: r.x, y: r.y, w: r.w, d: r.d * 0.56 };
  }

  // Open decks and sheds: a floor, maybe posts and a half roof, and what stands on it.
  if (sig.roof === 'open') {
    fill(g, [S(r.x, r.y, 0.06), S(r.x + r.w, r.y, 0.06), S(r.x + r.w, r.y + r.d, 0.06), S(r.x, r.y + r.d, 0.06)], tone(sig.body, 1, pal), pal.line);
    if (sig.deco.includes('umbrellas')) {
      g.strokeStyle = 'rgba(0,0,0,.18)';
      for (let k = 1; k < 8; k++) seg(g, S(r.x + (r.w * k) / 8, r.y, 0.06), S(r.x + (r.w * k) / 8, r.y + r.d, 0.06));
      const cols = ['#E8553F', '#F4F1EA', '#2E86C1', '#F4D03F'];
      const n = Math.max(2, Math.round(r.w / 0.55));
      for (let k = 0; k < n; k++) {
        const cx = r.x + ((k + 0.5) * r.w) / n, cy = r.y + r.d * (k % 2 ? 0.35 : 0.62);
        g.strokeStyle = tone('#5D6D7E', 1, pal); seg(g, S(cx, cy, 0.06), S(cx, cy, 0.42));
        disc(pen, cx, cy, 0.17, 0.42, tone(cols[k % cols.length]!, 1, pal), 8, pal.line);
      }
      // The grill and its smoke.
      boxR(pen, { x: r.x + r.w - 0.22, y: r.y + 0.05, w: 0.16, d: 0.1 }, 0.14, '#2C2C2C', { windows: false }, 0.06);
      smoke(pen, r.x + r.w - 0.14, r.y + 0.1, 0.25);
    }
    if (sig.deco.includes('mounds')) {
      const n = Math.max(2, Math.round(r.w / 0.34));
      for (let k = 0; k < n; k++) {
        const cx = r.x + ((k + 0.5) * r.w) / n, cy = r.y + r.d * 0.6;
        disc(pen, cx, cy, 0.11, 0.07, tone('#B98552', 1, pal), 10);
        fill(g, [S(cx - 0.03, cy - 0.01, 0.08), S(cx + 0.03, cy - 0.01, 0.08), S(cx + 0.03, cy + 0.01, 0.08), S(cx - 0.03, cy + 0.01, 0.08)], '#FFFFFF');
      }
      // Posts and a lean-to roof over the back half.
      g.strokeStyle = tone('#5D6D7E', 1, pal); g.lineWidth = Math.max(1.2, pen.v.tile * 0.04);
      for (const [a, b] of [[r.x, r.y + r.d * 0.5], [r.x + r.w, r.y + r.d * 0.5], [r.x + r.w, r.y]] as Pt[]) seg(g, S(a, b, 0.06), S(a, b, h));
      g.lineWidth = 1;
      fill(g, [S(r.x, r.y, h + 0.08), S(r.x + r.w, r.y, h + 0.08), S(r.x + r.w, r.y + r.d * 0.52, h), S(r.x, r.y + r.d * 0.52, h)], tone(sig.roofColor ?? sig.accent, 1, pal), pal.line);
    }
    return;
  }

  // The body.
  const bodyH = sig.roof === 'vault' ? h * 0.55 : sig.roof === 'net' ? h * 0.35 : sig.roof === 'sawtooth' ? h * 0.75 : h;
  const winOpt: BoxOpts['windows'] = sig.windows === 'none' ? false : sig.windows === 'band' ? 'band' : sig.windows === 'tall' ? 'tall' : true;
  boxR(pen, r, bodyH, sig.body, { windows: winOpt, roof: sig.roof === 'gable' ? 'gable' : sig.roof === 'glass' ? 'glass' : 'flat', roofColor: sig.roofColor, units: sig.roof === 'flat' && h > 1.3 && !sig.deco.includes('helipad') && !sig.deco.includes('roofPool') });
  const z1 = bodyH;
  const Y = r.y + r.d + 0.002, X = r.x + r.w + 0.002;

  // Roofs other than the box's own.
  if (sig.roof === 'vault') {
    const rh = Math.min(0.6, Math.min(r.w, r.d) * 0.45), n = 8;
    const rc = sig.roofColor ?? sig.body;
    const along = r.w >= r.d;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, z0 = z1 + rh * Math.sin(Math.PI * t0), za = z1 + rh * Math.sin(Math.PI * t1);
      const k = 1.08 - 0.32 * t1;
      const q: Pt[] = along
        ? [S(r.x, r.y + r.d * t0, z0), S(r.x + r.w, r.y + r.d * t0, z0), S(r.x + r.w, r.y + r.d * t1, za), S(r.x, r.y + r.d * t1, za)]
        : [S(r.x + r.w * t0, r.y, z0), S(r.x + r.w * t0, r.y + r.d, z0), S(r.x + r.w * t1, r.y + r.d, za), S(r.x + r.w * t1, r.y, za)];
      fill(g, q, tone(rc, k, pal), pal.line);
    }
    const cap: Pt[] = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, z = z1 + rh * Math.sin(Math.PI * t); return along ? S(r.x + r.w, r.y + r.d * t, z) : S(r.x + r.w * t, r.y + r.d, z); });
    fill(g, cap, tone(rc, 0.8, pal), pal.line);
    // Ribs.
    g.strokeStyle = 'rgba(0,0,0,.12)';
    for (let k = 1; k < 5; k++) {
      const u = k / 5;
      const pts = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, z = z1 + rh * Math.sin(Math.PI * t); return along ? S(r.x + r.w * u, r.y + r.d * t, z) : S(r.x + r.w * t, r.y + r.d * u, z); });
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
    }
  } else if (sig.roof === 'sawtooth') {
    const n = Math.max(2, Math.round(r.w / 0.4)), rt = Math.min(0.3, h * 0.3);
    for (let i = 0; i < n; i++) {
      const xa = r.x + (r.w * i) / n, xb = r.x + (r.w * (i + 1)) / n;
      fill(g, [S(xa, r.y, z1), S(xb, r.y, z1 + rt), S(xb, r.y + r.d, z1 + rt), S(xa, r.y + r.d, z1)], tone(sig.roofColor ?? sig.body, 1, pal), pal.line);
      fill(g, [S(xa, Y, z1), S(xb, Y, z1), S(xb, Y, z1 + rt)], tone(sig.roofColor ?? sig.body, 0.85, pal), pal.line);
      fill(g, [S(xb, r.y, z1), S(xb, r.y + r.d, z1), S(xb, r.y + r.d, z1 + rt), S(xb, r.y, z1 + rt)], night ? pal.lamp : tone('#A9D3E6', 1, pal), pal.line);
    }
  } else if (sig.roof === 'net') {
    // Batting tunnels: a netted frame over low walls, one tunnel per half cell.
    const top = h;
    const faceR: Pt[] = [S(X, r.y, z1), S(X, r.y + r.d, z1), S(X, r.y + r.d, top), S(X, r.y, top)];
    const faceL: Pt[] = [S(r.x, Y, z1), S(r.x + r.w, Y, z1), S(r.x + r.w, Y, top), S(r.x, Y, top)];
    const net = tone(sig.roofColor ?? '#3C6E47', 1, pal);
    fill(g, [S(r.x, r.y, top), S(r.x + r.w, r.y, top), S(r.x + r.w, r.y + r.d, top), S(r.x, r.y + r.d, top)], 'rgba(60,110,71,.35)');
    fill(g, faceR, 'rgba(60,110,71,.28)'); fill(g, faceL, 'rgba(60,110,71,.22)');
    g.strokeStyle = net;
    for (let k = 0; k <= 8; k++) { const u = r.x + (r.w * k) / 8; seg(g, S(u, Y, z1), S(u, Y, top)); seg(g, S(u, r.y, top), S(u, r.y + r.d, top)); }
    for (let k = 0; k <= 4; k++) { const zz = z1 + ((top - z1) * k) / 4; seg(g, S(r.x, Y, zz), S(r.x + r.w, Y, zz)); seg(g, S(X, r.y, zz), S(X, r.y + r.d, zz)); }
    // Tunnel lanes and a yellow pitching machine at each.
    const lanes = Math.max(2, Math.round(r.d / 0.3));
    for (let k = 0; k < lanes; k++) { const yy = r.y + ((k + 0.5) * r.d) / lanes; boxR(pen, { x: r.x + 0.05, y: yy - 0.04, w: 0.08, d: 0.08 }, 0.08, sig.accent, { windows: false, lineless: true }, z1); }
  }

  // Front details.
  if (sig.deco.includes('columns')) {
    const n = Math.max(4, Math.round(r.w / 0.22));
    const stone = tone('#FAF6EC', 1, pal);
    fill(g, [S(r.x - 0.03, Y, 0), S(r.x + r.w + 0.03, Y, 0), S(r.x + r.w + 0.03, Y + 0.12, 0), S(r.x - 0.03, Y + 0.12, 0)], tone('#D8CCB0', 1, pal), pal.line);
    for (let i = 0; i < n; i++) {
      const u = r.x + ((i + 0.5) * r.w) / n;
      fill(g, [S(u - 0.035, Y + 0.06, 0), S(u + 0.035, Y + 0.06, 0), S(u + 0.035, Y + 0.06, z1 * 0.86), S(u - 0.035, Y + 0.06, z1 * 0.86)], stone, pal.line);
    }
    fill(g, [S(r.x - 0.03, Y + 0.06, z1 * 0.86), S(r.x + r.w + 0.03, Y + 0.06, z1 * 0.86), S(r.x + r.w + 0.03, Y + 0.06, z1), S(r.x - 0.03, Y + 0.06, z1)], stone, pal.line);
    fill(g, [S(r.x - 0.03, Y + 0.06, z1), S(r.x + r.w + 0.03, Y + 0.06, z1), S(r.x + r.w / 2, Y + 0.06, z1 + 0.32)], tone('#F3ECDB', 1, pal), pal.line);
    { const c = S(r.x + r.w / 2, Y + 0.06, z1 + 0.12); g.fillStyle = acc; g.beginPath(); g.arc(c[0], c[1], Math.max(2, pen.v.tile * 0.06), 0, Math.PI * 2); g.fill(); }
  }
  if (sig.deco.includes('cross')) {
    const c = r.x + r.w / 2, zc = z1 * 0.62, s = Math.min(0.14, r.w * 0.15);
    fill(g, [S(c - s, Y, zc - s), S(c + s, Y, zc - s), S(c + s, Y, zc + s), S(c - s, Y, zc + s)], '#FFFFFF', pal.line);
    const t = s * 0.32;
    fill(g, [S(c - t, Y, zc - s * 0.8), S(c + t, Y, zc - s * 0.8), S(c + t, Y, zc + s * 0.8), S(c - t, Y, zc + s * 0.8)], acc);
    fill(g, [S(c - s * 0.8, Y, zc - t), S(c + s * 0.8, Y, zc - t), S(c + s * 0.8, Y, zc + t), S(c - s * 0.8, Y, zc + t)], acc);
  }
  if (sig.deco.includes('awning')) {
    const za = Math.min(z1 * 0.5, 0.36), n = Math.max(4, Math.round(r.w / 0.09));
    for (let i = 0; i < n; i++) {
      const u0 = r.x + (r.w * i) / n, u1 = r.x + (r.w * (i + 1)) / n;
      fill(g, [S(u0, Y, za), S(u1, Y, za), S(u1, Y + 0.17, za - 0.1), S(u0, Y + 0.17, za - 0.1)], i % 2 ? '#FFFFFF' : acc);
    }
  }
  if (sig.deco.includes('screen')) {
    const za = z1 * 0.3, zb = z1 * 0.88, u0 = r.x + r.w * 0.12, u1 = r.x + r.w * 0.88;
    fill(g, [S(u0, Y, za), S(u1, Y, za), S(u1, Y, zb), S(u0, Y, zb)], '#1B1F24', pal.line);
    const lit = night ? 1 : 0.85;
    fill(g, [S(u0 + 0.03, Y, za + 0.03), S(u1 - 0.03, Y, za + 0.03), S(u1 - 0.03, Y, zb - 0.03), S(u0 + 0.03, Y, zb - 0.03)], tone(sig.accent, lit, night ? undefined : pal));
    // A little chart on the screen.
    g.fillStyle = 'rgba(255,255,255,.7)';
    for (let k = 0; k < 4; k++) { const u = u0 + 0.06 + k * ((u1 - u0 - 0.12) / 4), hh = (zb - za) * (0.2 + 0.15 * ((k * 7) % 4)); fill(g, [S(u, Y, za + 0.05), S(u + 0.04, Y, za + 0.05), S(u + 0.04, Y, za + 0.05 + hh), S(u, Y, za + 0.05 + hh)], 'rgba(255,255,255,.75)'); }
  }
  if (sig.deco.includes('bigWindows')) {
    const n = Math.max(2, Math.round(r.w / 0.26));
    for (let i = 0; i < n; i++) {
      const u0 = r.x + ((i + 0.12) * r.w) / n, u1 = r.x + ((i + 0.88) * r.w) / n;
      fill(g, [S(u0, Y, 0.08), S(u1, Y, 0.08), S(u1, Y, z1 * 0.82), S(u0, Y, z1 * 0.82)], night ? pal.lamp : tone('#8FB8D0', 1, pal));
    }
    fill(g, [S(r.x, Y, z1 * 0.86), S(r.x + r.w, Y, z1 * 0.86), S(r.x + r.w, Y, z1 * 0.96), S(r.x, Y, z1 * 0.96)], acc);
  }
  if (sig.deco.includes('stripes')) {
    for (const [za, zb] of [[z1 * 0.08, z1 * 0.16], [z1 * 0.86, z1 * 0.96]]) {
      fill(g, [S(r.x, Y, za!), S(r.x + r.w, Y, za!), S(r.x + r.w, Y, zb!), S(r.x, Y, zb!)], acc);
      fill(g, [S(X, r.y, za!), S(X, r.y + r.d, za!), S(X, r.y + r.d, zb!), S(X, r.y, zb!)], tone(sig.accent, 0.8, pal));
    }
  }
  if (sig.deco.includes('glowBand')) {
    const za = z1 * 0.38, zb = z1 * 0.62;
    fill(g, [S(r.x + 0.03, Y, za), S(r.x + r.w - 0.03, Y, za), S(r.x + r.w - 0.03, Y, zb), S(r.x + 0.03, Y, zb)], tone(sig.accent, night ? 1.25 : 1, night ? undefined : pal));
    fill(g, [S(X, r.y + 0.03, za), S(X, r.y + r.d - 0.03, za), S(X, r.y + r.d - 0.03, zb), S(X, r.y + 0.03, zb)], tone(sig.accent, night ? 1.05 : 0.8, night ? undefined : pal));
  }
  if (sig.deco.includes('leds')) {
    g.save(); g.lineWidth = Math.max(1.5, pen.v.tile * 0.05); g.strokeStyle = night ? sig.accent : tone(sig.accent, 0.95, pal);
    for (const f of [0.3, 0.6, 0.9]) { seg(g, S(r.x + 0.04, Y, z1 * f), S(r.x + r.w - 0.04, Y, z1 * f)); seg(g, S(X, r.y + 0.04, z1 * f), S(X, r.y + r.d - 0.04, z1 * f)); }
    g.restore();
    const n = Math.max(2, Math.round(r.w / 0.3));
    for (let k = 0; k < n; k++) {
      const ux = r.x + 0.06 + (k * (r.w - 0.12)) / n;
      boxR(pen, { x: ux, y: r.y + r.d * 0.3, w: (r.w - 0.12) / n - 0.05, d: r.d * 0.4 }, 0.1, '#AEB6BF', { windows: false }, z1);
      disc(pen, ux + ((r.w - 0.12) / n - 0.05) / 2, r.y + r.d * 0.5, Math.min(0.06, r.d * 0.12), z1 + 0.101, '#4D5656', 8);
    }
  }
  if (sig.deco.includes('balconies')) {
    const floors = Math.max(2, Math.round(z1 / 0.32));
    g.strokeStyle = tone(sig.accent, 1, pal);
    for (let f = 1; f < floors; f++) {
      const zz = (z1 * f) / floors;
      seg(g, S(r.x, Y + 0.04, zz), S(r.x + r.w, Y + 0.04, zz));
      seg(g, S(X + 0.04, r.y, zz), S(X + 0.04, r.y + r.d, zz));
    }
  }
  if (sig.deco.includes('emblem')) {
    const c = S(r.x + r.w / 2, Y, z1 * 0.85), rad = Math.max(3, pen.v.tile * 0.13);
    g.fillStyle = acc; g.beginPath(); g.arc(c[0], c[1], rad, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.2; g.beginPath(); g.arc(c[0], c[1], rad * 0.65, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1;
  }
  if (sig.deco.includes('flags')) {
    const cols = [sig.accent, '#C0392B', '#F4D03F', '#2E86C1'];
    const n = Math.min(4, Math.max(2, Math.round(r.w / 0.3)));
    for (let k = 0; k < n; k++) {
      const u = r.x + ((k + 0.5) * r.w) / n, yy = Y + 0.16;
      g.strokeStyle = tone('#B3B6B7', 1, pal); seg(g, S(u, yy, 0), S(u, yy, 0.85));
      fill(g, [S(u, yy, 0.85), S(u + 0.16, yy, 0.82), S(u + 0.16, yy, 0.7), S(u, yy, 0.72)], tone(cols[k % cols.length]!, 1, pal));
    }
  }

  // Roof details.
  const cx = r.x + r.w / 2, cy = r.y + r.d / 2;
  const roofZ = sig.roof === 'gable' ? z1 + Math.min(0.5, Math.max(r.w, r.d) * 0.28) : z1;
  if (sig.deco.includes('dish') || sig.deco.includes('radar')) {
    const small = sig.deco.includes('radar');
    const bx = r.x + r.w * 0.32, by = r.y + r.d * 0.4, mh = small ? 0.16 : 0.32;
    g.strokeStyle = tone('#7B8088', 1, pal); g.lineWidth = 1.5; seg(g, S(bx, by, z1), S(bx, by, z1 + mh)); g.lineWidth = 1;
    const top = S(bx, by, z1 + mh), rad = pen.v.tile * (small ? 0.12 : 0.2);
    g.fillStyle = tone('#F4F6F7', 1, pal); g.beginPath(); g.ellipse(top[0], top[1], rad, rad * 0.55, -0.6, 0, Math.PI * 2); g.fill(); g.strokeStyle = pal.line; g.stroke();
    g.fillStyle = acc; g.beginPath(); g.arc(top[0] - rad * 0.2, top[1] - rad * 0.15, Math.max(1.5, rad * 0.16), 0, Math.PI * 2); g.fill();
    if (!small) { g.strokeStyle = tone('#7B8088', 1, pal); const m = r.x + r.w * 0.75; seg(g, S(m, cy, z1), S(m, cy, z1 + 0.6)); g.fillStyle = '#E74C3C'; const tip = S(m, cy, z1 + 0.6); g.fillRect(tip[0] - 1.5, tip[1] - 1.5, 3, 3); }
  }
  if (sig.deco.includes('antenna')) {
    g.strokeStyle = tone('#7B8088', 1, pal); g.lineWidth = 1.4; const m = r.x + r.w * 0.7; seg(g, S(m, cy, z1), S(m, cy, z1 + 0.75)); g.lineWidth = 1;
    const tip = S(m, cy, z1 + 0.75); g.fillStyle = '#E74C3C'; g.fillRect(tip[0] - 1.5, tip[1] - 1.5, 3, 3);
    for (const zz of [0.3, 0.5]) seg(g, S(m - 0.08, cy, z1 + zz), S(m + 0.08, cy, z1 + zz));
  }
  if (sig.deco.includes('helipad')) {
    const rad = Math.min(r.w, r.d) * 0.36;
    disc(pen, cx, cy, rad, z1 + 0.003, tone('#5D6D7E', 1, pal), 16);
    g.save(); g.strokeStyle = '#FFFFFF'; g.lineWidth = Math.max(1.2, pen.v.tile * 0.04);
    const a = rad * 0.45;
    seg(g, S(cx - a, cy - a, z1), S(cx - a, cy + a, z1)); seg(g, S(cx + a, cy - a, z1), S(cx + a, cy + a, z1)); seg(g, S(cx - a, cy, z1), S(cx + a, cy, z1));
    g.restore();
  }
  if (sig.deco.includes('poolTop') || sig.deco.includes('roofPool')) {
    const pr: Rect = sig.deco.includes('roofPool') ? { x: r.x + r.w * 0.15, y: r.y + r.d * 0.15, w: r.w * 0.5, d: r.d * 0.45 } : { x: r.x + 0.06, y: r.y + 0.06, w: r.w - 0.12, d: r.d - 0.12 };
    fill(g, [S(pr.x, pr.y, z1 + 0.002), S(pr.x + pr.w, pr.y, z1 + 0.002), S(pr.x + pr.w, pr.y + pr.d, z1 + 0.002), S(pr.x, pr.y + pr.d, z1 + 0.002)], tone('#48A9E6', 1, pal));
    g.strokeStyle = 'rgba(255,255,255,.7)';
    for (let k = 1; k < 4; k++) seg(g, S(pr.x + 0.03, pr.y + (pr.d * k) / 4, z1), S(pr.x + pr.w - 0.03, pr.y + (pr.d * k) / 4, z1));
    if (sig.deco.includes('roofPool')) {
      // A sign board on the roof's front edge.
      const u0 = r.x + r.w * 0.25, u1 = r.x + r.w * 0.75;
      fill(g, [S(u0, Y - 0.05, z1), S(u1, Y - 0.05, z1), S(u1, Y - 0.05, z1 + 0.32), S(u0, Y - 0.05, z1 + 0.32)], acc, pal.line);
    }
  }
  if (sig.deco.includes('cameras')) {
    const pts: Pt[] = [[r.x, r.y], [cx, r.y], [r.x + r.w, r.y], [r.x + r.w, cy], [r.x + r.w, r.y + r.d], [cx, r.y + r.d], [r.x, r.y + r.d], [r.x, cy]];
    g.strokeStyle = tone('#95A5A6', 1, pal);
    for (const [a, b] of pts) { const p0 = S(a, b, z1), p1 = S(a, b, z1 + 0.16); seg(g, p0, p1); g.fillStyle = sig.accent; g.fillRect(p1[0] - 2, p1[1] - 2, 4, 3); }
  }
  if (sig.deco.includes('clock')) {
    const tw = Math.min(0.32, r.w * 0.3);
    const tr: Rect = { x: cx - tw / 2, y: r.y + r.d - tw - 0.02, w: tw, d: tw };
    boxR(pen, tr, 0.5, sig.body, { windows: false }, z1);
    fill(g, [S(tr.x, tr.y, z1 + 0.5), S(tr.x + tr.w, tr.y, z1 + 0.5), S(tr.x + tr.w / 2, tr.y + tr.d / 2, z1 + 0.78)], tone('#7B241C', 0.8, pal), pal.line);
    fill(g, [S(tr.x + tr.w, tr.y, z1 + 0.5), S(tr.x + tr.w, tr.y + tr.d, z1 + 0.5), S(tr.x + tr.w / 2, tr.y + tr.d / 2, z1 + 0.78)], tone('#7B241C', 0.7, pal), pal.line);
    fill(g, [S(tr.x, tr.y + tr.d, z1 + 0.5), S(tr.x + tr.w, tr.y + tr.d, z1 + 0.5), S(tr.x + tr.w / 2, tr.y + tr.d / 2, z1 + 0.78)], tone('#7B241C', 1, pal), pal.line);
    const c = S(tr.x + tr.w / 2, tr.y + tr.d + 0.002, z1 + 0.3), rad = Math.max(2.5, pen.v.tile * 0.08);
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(c[0], c[1], rad, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#333'; g.stroke();
    seg(g, c, [c[0], c[1] - rad * 0.7]); seg(g, c, [c[0] + rad * 0.5, c[1]]);
  }
  if (sig.deco.includes('bell')) {
    const b = S(cx, cy, roofZ + 0.02), w = Math.max(3, pen.v.tile * 0.08);
    g.fillStyle = tone('#FDFEFE', 1, pal); g.fillRect(b[0] - w, b[1] - w * 2.6, w * 2, w * 2.6); g.strokeStyle = pal.line; g.strokeRect(b[0] - w, b[1] - w * 2.6, w * 2, w * 2.6);
    g.fillStyle = '#C9A227'; g.beginPath(); g.arc(b[0], b[1] - w * 1.2, w * 0.6, 0, Math.PI * 2); g.fill();
  }
  if (sig.deco.includes('chimney')) {
    boxR(pen, { x: r.x + r.w * 0.65, y: r.y + r.d * 0.2, w: 0.12, d: 0.12 }, 0.32, '#8E4B3A', { windows: false }, roofZ);
    smoke(pen, r.x + r.w * 0.71, r.y + r.d * 0.26, roofZ + 0.36);
  }
  if (sig.deco.includes('giantBall')) {
    const c = S(cx, cy, z1 + 0.3), rad = Math.max(5, pen.v.tile * Math.min(0.45, Math.min(r.w, r.d) * 0.42));
    const sh = S(cx, cy, z1); g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(sh[0], sh[1], rad * 0.9, rad * 0.35, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = tone('#FBFBF8', 1.02, pal); g.beginPath(); g.arc(c[0], c[1] - rad * 0.6, rad, 0, Math.PI * 2); g.fill(); g.strokeStyle = pal.line; g.stroke();
    g.strokeStyle = '#C0392B'; g.lineWidth = Math.max(1, rad * 0.1);
    g.beginPath(); g.arc(c[0] - rad * 1.25, c[1] - rad * 0.6, rad * 0.95, -0.7, 0.7); g.stroke();
    g.beginPath(); g.arc(c[0] + rad * 1.25, c[1] - rad * 0.6, rad * 0.95, Math.PI - 0.7, Math.PI + 0.7); g.stroke();
    g.lineWidth = 1;
  }
}

/** Kids zone gets its own small set instead of a building (drawn after the ground). */
function playground(pen: Pen, it: Item, sig: Signature) {
  const { g, pal } = pen;
  const r = pen.rect(it.x, it.y, it.w, it.d);
  const S = (a: number, b: number, z: number) => pen.s(a, b, z);
  fill(g, [S(r.x + 0.04, r.y + 0.04, 0.01), S(r.x + r.w - 0.04, r.y + 0.04, 0.01), S(r.x + r.w - 0.04, r.y + r.d - 0.04, 0.01), S(r.x + 0.04, r.y + r.d - 0.04, 0.01)], tone('#4DB6AC', 1, pal), pal.line);
  // A blue dome climber.
  const dc = S(r.x + r.w * 0.72, r.y + r.d * 0.3, 0), rad = pen.v.tile * Math.min(0.22, r.w * 0.22);
  g.fillStyle = tone('#3E87C8', 1, pal); g.beginPath(); g.ellipse(dc[0], dc[1], rad, rad * 0.95, 0, Math.PI, 0); g.fill(); g.strokeStyle = pal.line; g.stroke();
  // The tower and slide.
  const tr: Rect = { x: r.x + r.w * 0.18, y: r.y + r.d * 0.18, w: r.w * 0.26, d: r.d * 0.26 };
  boxR(pen, tr, 0.42, sig.accent, { windows: false });
  fill(g, [S(tr.x + tr.w * 0.2, tr.y + tr.d, 0.36), S(tr.x + tr.w * 0.8, tr.y + tr.d, 0.36), S(tr.x + tr.w * 0.8, r.y + r.d - 0.08, 0.02), S(tr.x + tr.w * 0.2, r.y + r.d - 0.08, 0.02)], tone('#F2C94C', 1, pal), pal.line);
  fill(g, [S(tr.x - 0.03, tr.y - 0.03, 0.42), S(tr.x + tr.w + 0.03, tr.y - 0.03, 0.42), S(tr.x + tr.w / 2, tr.y + tr.d / 2, 0.62)], tone('#F2C94C', 0.85, pal), pal.line);
  fill(g, [S(tr.x + tr.w + 0.03, tr.y - 0.03, 0.42), S(tr.x + tr.w + 0.03, tr.y + tr.d + 0.03, 0.42), S(tr.x + tr.w / 2, tr.y + tr.d / 2, 0.62)], tone('#F2C94C', 0.7, pal), pal.line);
  fill(g, [S(tr.x - 0.03, tr.y + tr.d + 0.03, 0.42), S(tr.x + tr.w + 0.03, tr.y + tr.d + 0.03, 0.42), S(tr.x + tr.w / 2, tr.y + tr.d / 2, 0.62)], tone('#F2C94C', 1, pal), pal.line);
  // A swing frame.
  g.strokeStyle = tone('#5D6D7E', 1, pal); g.lineWidth = 1.4;
  const a = r.x + r.w * 0.55, b = r.x + r.w * 0.9, yy = r.y + r.d * 0.75;
  seg(g, S(a, yy, 0), S(a, yy, 0.38)); seg(g, S(b, yy, 0), S(b, yy, 0.38)); seg(g, S(a, yy, 0.38), S(b, yy, 0.38));
  g.lineWidth = 1;
  for (const u of [0.66, 0.8]) { const x = r.x + r.w * u; seg(g, S(x, yy, 0.38), S(x, yy, 0.12)); }
}

function smoke(pen: Pen, x: number, y: number, z: number) {
  const { g } = pen;
  g.fillStyle = pen.world.time === 'night' ? 'rgba(200,200,210,.25)' : 'rgba(255,255,255,.6)';
  for (let k = 0; k < 3; k++) { const p = pen.s(x + k * 0.05, y - k * 0.03, z + 0.1 + k * 0.14); g.beginPath(); g.arc(p[0], p[1], Math.max(2, pen.v.tile * (0.06 + k * 0.025)), 0, Math.PI * 2); g.fill(); }
}

/** Practice and community fields, each with its own look: the defence field's half infield and fungo screens, the
    youth field's small diamond and coloured fence, the amateur field's lights and dugouts. */
function field(pen: Pen, it: Item, sig: Signature) {
  const { g, pal } = pen;
  const r = pen.rect(it.x, it.y, it.w, it.d);
  const S = (a: number, b: number, z: number) => pen.s(a, b, z);
  const grass = tone(sig.field === 'youth' ? '#7DBB5E' : '#6FAE58', 1, pal), dirt = tone('#B98552', 1, pal);
  fill(g, [S(r.x, r.y, 0), S(r.x + r.w, r.y, 0), S(r.x + r.w, r.y + r.d, 0), S(r.x, r.y + r.d, 0)], grass, pal.line);
  // Home at the back corner (turned), the infield toward the front.
  const hx = r.x + 0.15, hy = r.y + 0.15, k = sig.field === 'youth' ? 0.55 : 0.75;
  const L = (a: number, b: number) => S(hx + a * (r.w - 0.3), hy + b * (r.d - 0.3), 0);
  if (sig.field === 'defense') {
    fill(g, [L(0, 0), L(0.62, 0), L(0.62, 0.62), L(0, 0.62)], dirt);
    fill(g, [L(0.12, 0.12), L(0.5, 0.12), L(0.5, 0.5), L(0.12, 0.5)], grass);
    // Fungo screens and cones.
    g.strokeStyle = 'rgba(255,255,255,.9)';
    for (const [a, b] of [[0.8, 0.25], [0.25, 0.8], [0.85, 0.85]] as Pt[]) { const p = L(a, b), q = S(hx + a * (r.w - 0.3), hy + b * (r.d - 0.3), 0.28); seg(g, p, q); fill(g, [q, [q[0] + 7, q[1] - 3], [q[0] + 7, q[1] + 6], [p[0], p[1]]], 'rgba(240,240,240,.55)'); }
    g.fillStyle = '#E67E22';
    for (let i = 0; i < 5; i++) { const p = L(0.7 + (i % 2) * 0.1, 0.1 + i * 0.14); g.beginPath(); g.moveTo(p[0], p[1] - 4); g.lineTo(p[0] + 2.5, p[1]); g.lineTo(p[0] - 2.5, p[1]); g.closePath(); g.fill(); }
  } else {
    fill(g, [L(0, 0), L(k * 0.6, 0), L(k * 0.75, k * 0.75), L(0, k * 0.6)], dirt);
    fill(g, [L(k * 0.1, k * 0.1), L(k * 0.45, k * 0.1), L(k * 0.5, k * 0.5), L(k * 0.1, k * 0.45)], grass);
    // Outfield fence.
    const n = 10;
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * (Math.PI / 2), t1 = ((i + 1) / n) * (Math.PI / 2), R = 0.95;
      const a = [hx + Math.cos(t0) * R * (r.w - 0.3), hy + Math.sin(t0) * R * (r.d - 0.3)] as Pt, b = [hx + Math.cos(t1) * R * (r.w - 0.3), hy + Math.sin(t1) * R * (r.d - 0.3)] as Pt;
      const col = sig.field === 'youth' ? ['#E74C3C', '#F1C40F', '#3498DB', '#2ECC71'][i % 4]! : '#2E4053';
      fill(g, [S(a[0], a[1], 0), S(b[0], b[1], 0), S(b[0], b[1], 0.12), S(a[0], a[1], 0.12)], tone(col, 1, pal));
    }
  }
  // Backstop and benches.
  g.strokeStyle = tone('#95A5A6', 1, pal);
  for (let i = 0; i <= 4; i++) { const p = S(r.x + 0.05 + i * 0.06, r.y + 0.05, 0); seg(g, p, [p[0], p[1] - pen.v.tile * 0.35]); }
  boxR(pen, { x: r.x + r.w * 0.55, y: r.y + 0.05, w: 0.35, d: 0.12 }, 0.14, sig.accent, { windows: false });
  boxR(pen, { x: r.x + 0.05, y: r.y + r.d * 0.55, w: 0.12, d: 0.35 }, 0.14, sig.accent, { windows: false });
  if (sig.field === 'amateur') for (const [a, b] of [[it.x + it.w - 0.12, it.y + 0.12], [it.x + 0.12, it.y + it.d - 0.12]] as Pt[]) lamp(pen, a, b, 1.1);
}

/** The badge's colour: the accent, or the wall colour where the accent is white. */
export const badgeColor = (sig: Signature) => sig.badge ?? (sig.accent === '#FFFFFF' || sig.accent === '#F5F5F5' ? sig.body : sig.accent);

/** Where a building's badge sits on screen: above its roof and whatever stands on it. */
function badgeAt(pen: Pen, it: Item, sig: Signature) {
  const r = pen.rect(it.x, it.y, it.w, it.d);
  const lift = sig.field || it.look === 'track' ? 0.5 : sig.deco.includes('giantBall') ? Math.max(0.3, it.h) + 0.9 : sig.deco.includes('clock') ? it.h + 0.95 : Math.max(0.3, it.h) + (sig.roof === 'vault' ? 0.55 : sig.roof === 'gable' ? 0.5 : 0.3);
  const [x, y] = pen.s(r.x + r.w / 2, r.y + r.d / 2, lift);
  return { x, y, rad: Math.max(7, Math.min(11, pen.v.tile * 0.28)) };
}

/** A pictogram badge over a building (always shown, so the user can tell buildings apart without labels). */
function badge(pen: Pen, it: Item, sig: Signature) {
  if (!sig.icon) return;
  const { g } = pen;
  const r = pen.rect(it.x, it.y, it.w, it.d);
  const { x, y, rad } = badgeAt(pen, it, sig);
  g.save();
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(x + 1, y + 1.5, rad, 0, Math.PI * 2); g.fill();
  const bg = badgeColor(sig);
  g.fillStyle = bg;
  g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.5; g.stroke();
  glyph(g, sig.icon, x, y, rad * 0.62, bg);
  g.restore();
}

/** White pictograms on a badge, drawn in a box of half-size s around (x, y). */
export function glyph(g: CanvasRenderingContext2D, kind: Glyph, x: number, y: number, s: number, bg = '#333') {
  g.save();
  g.strokeStyle = '#FFFFFF'; g.fillStyle = '#FFFFFF';
  g.lineWidth = Math.max(1.2, s * 0.22); g.lineCap = 'round'; g.lineJoin = 'round';
  const P = (a: number, b: number): Pt => [x + a * s, y + b * s];
  const line = (...pts: [number, number][]) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(x + a * s, y + b * s) : g.moveTo(x + a * s, y + b * s))); g.stroke(); };
  const circ = (a: number, b: number, rr: number, filled = false) => { g.beginPath(); g.arc(x + a * s, y + b * s, rr * s, 0, Math.PI * 2); filled ? g.fill() : g.stroke(); };
  const rect = (a: number, b: number, w: number, h: number, filled = false) => { filled ? g.fillRect(x + a * s, y + b * s, w * s, h * s) : g.strokeRect(x + a * s, y + b * s, w * s, h * s); };
  switch (kind) {
    case 'net': for (const k of [-0.6, 0, 0.6]) { line([k, -0.8], [k, 0.8]); line([-0.8, k], [0.8, k]); } break;
    case 'bat': g.lineWidth = s * 0.34; line([-0.7, 0.7], [0.6, -0.6]); g.lineWidth = s * 0.18; line([-0.85, 0.85], [-0.6, 0.6]); break;
    case 'zone': rect(-0.6, -0.75, 1.2, 1.5); line([-0.2, -0.75], [-0.2, 0.75]); line([0.2, -0.75], [0.2, 0.75]); line([-0.6, -0.25], [0.6, -0.25]); line([-0.6, 0.25], [0.6, 0.25]); break;
    case 'mound': g.beginPath(); g.ellipse(x, y + s * 0.3, s * 0.9, s * 0.4, 0, Math.PI, 0); g.fill(); rect(-0.25, -0.35, 0.5, 0.18, true); break;
    case 'runner': line([-0.9, -0.6], [-0.3, 0], [-0.9, 0.6]); line([-0.1, -0.6], [0.5, 0], [-0.1, 0.6]); break;
    case 'glove': g.beginPath(); g.moveTo(x - s * 0.7, y + s * 0.8); g.lineTo(x - s * 0.8, y - s * 0.2); g.quadraticCurveTo(x - s * 0.6, y - s * 0.9, x, y - s * 0.85); g.quadraticCurveTo(x + s * 0.8, y - s * 0.8, x + s * 0.75, y); g.lineTo(x + s * 0.4, y + s * 0.8); g.closePath(); g.fill(); break;
    case 'people': circ(-0.4, -0.35, 0.28, true); circ(0.4, -0.35, 0.28, true); g.beginPath(); g.ellipse(x - s * 0.4, y + s * 0.55, s * 0.4, s * 0.35, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(x + s * 0.4, y + s * 0.55, s * 0.4, s * 0.35, 0, Math.PI, 0); g.fill(); break;
    case 'ball': circ(0, 0, 0.8); g.beginPath(); g.arc(x - s * 1.05, y, s * 0.75, -0.75, 0.75); g.stroke(); g.beginPath(); g.arc(x + s * 1.05, y, s * 0.75, Math.PI - 0.75, Math.PI + 0.75); g.stroke(); break;
    case 'kid': circ(0, 0, 0.8); circ(-0.3, -0.15, 0.1, true); circ(0.3, -0.15, 0.1, true); g.beginPath(); g.arc(x, y + s * 0.1, s * 0.4, 0.3, Math.PI - 0.3); g.stroke(); break;
    case 'trophy': g.beginPath(); g.moveTo(x - s * 0.55, y - s * 0.8); g.lineTo(x + s * 0.55, y - s * 0.8); g.quadraticCurveTo(x + s * 0.55, y + s * 0.15, x, y + s * 0.2); g.quadraticCurveTo(x - s * 0.55, y + s * 0.15, x - s * 0.55, y - s * 0.8); g.fill(); line([0, 0.2], [0, 0.6]); line([-0.45, 0.75], [0.45, 0.75]); break;
    case 'heart': g.beginPath(); g.moveTo(x, y + s * 0.8); g.bezierCurveTo(x - s * 1.2, y - s * 0.1, x - s * 0.5, y - s * 1, x, y - s * 0.35); g.bezierCurveTo(x + s * 0.5, y - s * 1, x + s * 1.2, y - s * 0.1, x, y + s * 0.8); g.fill(); break;
    case 'mic': rect(-0.28, -0.85, 0.56, 1.0, true); g.beginPath(); g.arc(x, y - s * 0.1, s * 0.5, 0, Math.PI); g.stroke(); line([0, 0.4], [0, 0.8]); line([-0.35, 0.8], [0.35, 0.8]); break;
    case 'bag': rect(-0.65, -0.3, 1.3, 1.1, true); g.beginPath(); g.arc(x, y - s * 0.3, s * 0.35, Math.PI, 0); g.stroke(); break;
    case 'flame': g.beginPath(); g.moveTo(x, y - s * 0.9); g.quadraticCurveTo(x + s * 0.8, y, x + s * 0.4, y + s * 0.8); g.lineTo(x - s * 0.4, y + s * 0.8); g.quadraticCurveTo(x - s * 0.8, y, x, y - s * 0.9); g.fill(); break;
    case 'cup': rect(-0.6, -0.3, 0.9, 0.9, true); g.beginPath(); g.arc(x + s * 0.35, y + s * 0.12, s * 0.28, -Math.PI / 2, Math.PI / 2); g.stroke(); line([-0.35, -0.55], [-0.35, -0.85]); line([0.05, -0.55], [0.05, -0.85]); break;
    case 'key': circ(-0.4, -0.3, 0.35); line([-0.15, -0.05], [0.75, 0.8]); line([0.45, 0.5], [0.7, 0.3]); break;
    case 'cross': g.fillRect(x - s * 0.25, y - s * 0.8, s * 0.5, s * 1.6); g.fillRect(x - s * 0.8, y - s * 0.25, s * 1.6, s * 0.5); break;
    case 'bandage': g.save(); g.translate(x, y); g.rotate(-Math.PI / 4); g.fillRect(-s * 0.95, -s * 0.35, s * 1.9, s * 0.7); g.restore(); circ(0, 0, 0.12); break;
    case 'wave': for (const b of [-0.35, 0.25]) { g.beginPath(); g.moveTo(x - s * 0.85, y + b * s); g.quadraticCurveTo(x - s * 0.42, y + (b - 0.35) * s, x, y + b * s); g.quadraticCurveTo(x + s * 0.42, y + (b + 0.35) * s, x + s * 0.85, y + b * s); g.stroke(); } break;
    case 'moon': circ(0, 0, 0.8, true); g.fillStyle = bg; circ(0.42, -0.25, 0.62, true); break;
    case 'fork': line([-0.4, -0.85], [-0.4, 0.85]); line([-0.65, -0.85], [-0.65, -0.3], [-0.15, -0.3], [-0.15, -0.85]); g.beginPath(); g.ellipse(x + s * 0.45, y - s * 0.4, s * 0.22, s * 0.45, 0, 0, Math.PI * 2); g.fill(); line([0.45, 0], [0.45, 0.85]); break;
    case 'dumbbell': line([-0.55, 0], [0.55, 0]); rect(-0.85, -0.5, 0.3, 1, true); rect(0.55, -0.5, 0.3, 1, true); break;
    case 'figure': circ(0.15, -0.7, 0.2, true); line([0.1, -0.45], [-0.1, 0.2], [-0.5, 0.85]); line([-0.1, 0.2], [0.4, 0.85]); line([-0.6, -0.35], [0.05, -0.25], [0.75, -0.6]); break;
    case 'eye': g.beginPath(); g.moveTo(x - s * 0.9, y); g.quadraticCurveTo(x, y - s * 0.8, x + s * 0.9, y); g.quadraticCurveTo(x, y + s * 0.8, x - s * 0.9, y); g.stroke(); circ(0, 0, 0.28, true); break;
    case 'server': for (const b of [-0.8, -0.2, 0.4]) { rect(-0.7, b, 1.4, 0.45); circ(0.4, b + 0.22, 0.07, true); } break;
    case 'magnifier': circ(-0.15, -0.15, 0.5); g.lineWidth = s * 0.3; line([0.22, 0.22], [0.75, 0.75]); break;
    case 'whistle': circ(-0.25, 0.15, 0.5, true); rect(-0.1, -0.35, 0.95, 0.4, true); line([-0.6, -0.35], [-0.85, -0.75]); break;
    case 'book': g.beginPath(); g.moveTo(x, y - s * 0.55); g.lineTo(x - s * 0.85, y - s * 0.75); g.lineTo(x - s * 0.85, y + s * 0.6); g.lineTo(x, y + s * 0.8); g.lineTo(x + s * 0.85, y + s * 0.6); g.lineTo(x + s * 0.85, y - s * 0.75); g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,.35)'; line([0, -0.55], [0, 0.8]); break;
    case 'chat': g.beginPath(); g.ellipse(x, y - s * 0.1, s * 0.85, s * 0.6, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(x - s * 0.4, y + s * 0.35); g.lineTo(x - s * 0.65, y + s * 0.9); g.lineTo(x, y + s * 0.45); g.fill(); break;
    case 'globe': circ(0, 0, 0.8); g.beginPath(); g.ellipse(x, y, s * 0.35, s * 0.8, 0, 0, Math.PI * 2); g.stroke(); line([-0.8, 0], [0.8, 0]); break;
    case 'briefcase': rect(-0.85, -0.35, 1.7, 1.1, true); rect(-0.3, -0.7, 0.6, 0.35); break;
    case 'bus': rect(-0.85, -0.65, 1.7, 1.1, true); g.fillStyle = 'rgba(0,0,0,.35)'; rect(-0.65, -0.45, 1.3, 0.4, true); g.fillStyle = '#FFFFFF'; circ(-0.45, 0.6, 0.18, true); circ(0.45, 0.6, 0.18, true); break;
    case 'bed': rect(-0.85, 0, 1.7, 0.45, true); rect(-0.85, -0.35, 0.5, 0.35, true); line([-0.85, -0.6], [-0.85, 0.8]); line([0.85, 0], [0.85, 0.8]); break;
    case 'clipboard': rect(-0.6, -0.65, 1.2, 1.5); rect(-0.25, -0.85, 0.5, 0.3, true); line([-0.35, -0.2], [0.35, -0.2]); line([-0.35, 0.15], [0.35, 0.15]); line([-0.35, 0.5], [0.15, 0.5]); break;
  }
  g.restore();
}

function drawItem(pen: Pen, it: Item) {
  const c = it.color ?? '#C9C4BA';
  if (it.sig && it.look !== 'ballpark' && it.look !== 'part') {
    if (it.sig.deco.includes('playground')) playground(pen, it, it.sig);
    else building(pen, it, it.sig);
    if (it.mark === 'building') scaffold(pen, it);
    if (it.mark === 'selected' || it.mark === 'synergy') outline(pen, it);
    return;
  }
  switch (it.look) {
    case 'ballpark': return ballpark(pen, it);
    case 'diamond': case 'field': diamond(pen, it); break;
    case 'track': track(pen, it); break;
    case 'tree': return tree(pen, it.x, it.y, it.h, Math.round(it.x * 13 + it.y * 7));
    case 'lamp': return lamp(pen, it.x, it.y, it.h);
    case 'hall': box(pen, it.x + 0.06, it.y + 0.06, it.w - 0.12, it.d - 0.12, it.h, c, { roof: 'glass', floors: 1 }); break;
    case 'pool': box(pen, it.x + 0.06, it.y + 0.06, it.w - 0.12, it.d - 0.12, it.h, c, { roof: 'glass', windows: false }); break;
    case 'house': box(pen, it.x + 0.12, it.y + 0.12, it.w - 0.24, it.d - 0.24, it.h, c, { roof: 'gable', floors: 1 }); break;
    case 'garage': {
      box(pen, it.x + 0.06, it.y + 0.06, it.w - 0.12, it.d * 0.55, it.h, c, { windows: false, roof: 'flat' });
      for (let k = 0; k < 3; k++) box(pen, it.x + 0.15 + k * 0.6, it.y + it.d * 0.68, 0.45, 0.2, 0.18, '#E3B341', { windows: false, lineless: true });
      break;
    }
    case 'tower': case 'glass': box(pen, it.x + 0.08, it.y + 0.08, it.w - 0.16, it.d - 0.16, it.h, it.look === 'glass' ? '#7FA6C4' : c, { units: true }); break;
    case 'apartment': box(pen, it.x + 0.1, it.y + 0.15, it.w - 0.2, it.d - 0.3, it.h, c, { units: true }); break;
    case 'shop': box(pen, it.x + 0.08, it.y + 0.08, it.w - 0.16, it.d - 0.16, it.h, c, { floors: 1, sign: 'shop', accent: ['#C0392B', '#2E86C1', '#D4AC0D', '#7D3C98'][Math.floor(hash(it.x, it.y) * 4)] }); break;
    case 'station': box(pen, it.x + 0.05, it.y + 0.2, it.w - 0.1, it.d - 0.4, it.h, c, { roof: 'canopy', floors: 1 }); break;
    case 'stall': box(pen, it.x + 0.2, it.y + 0.2, it.w - 0.4, it.d - 0.4, it.h, c, { windows: false, roof: 'canopy' }); break;
    case 'fountain': {
      pen.ground(Array.from({ length: 12 }, (_, i) => [it.x + it.w / 2 + Math.cos(i * 0.52) * it.w * 0.35, it.y + it.d / 2 + Math.sin(i * 0.52) * it.d * 0.35] as Pt), tone('#5DA9D6', 1, pen.pal), 0, pen.pal.line);
      lamp(pen, it.x + it.w / 2, it.y + it.d / 2, 0.25);
      break;
    }
    case 'part': return;
    default: box(pen, it.x + 0.06, it.y + 0.06, it.w - 0.12, it.d - 0.12, it.h, c, { units: it.h > 1 });
  }
  if (it.mark === 'building') scaffold(pen, it);
  if (it.mark === 'selected' || it.mark === 'synergy' || it.mark === 'landmark') outline(pen, { ...it, mark: it.mark === 'landmark' ? 'synergy' : it.mark });
}

/** The game's text faces (presentation/fonts.css); Japanese first in Japanese, so kanji take Japanese shapes. */
const LABEL_FONT = () =>
  typeof document !== 'undefined' && document.documentElement.lang === 'ja'
    ? '"Noto Sans JP", "IBM Plex Sans", "Pretendard JP", system-ui, sans-serif'
    : '"IBM Plex Sans KR", "IBM Plex Sans", "Pretendard", system-ui, sans-serif';

function tag(pen: Pen, it: Item, taken: { x: number; y: number; w: number }[]) {
  if (!it.label) return;
  const { g, pal } = pen;
  const r = pen.rect(it.x, it.y, it.w, it.d);
  let [x, y] = pen.s(r.x + r.w / 2, r.y + r.d / 2, Math.max(0.3, it.h) + (it.look === 'ballpark' ? 1.2 : 0.35));
  // A building with a badge carries its label just above the badge.
  if (it.sig?.icon) { const b = badgeAt(pen, it, it.sig); x = b.x; y = b.y - b.rad - 2; }
  g.font = `600 ${Math.max(10, Math.min(13, pen.v.tile * 0.34))}px ${LABEL_FONT()}`;
  const w = g.measureText(it.label).width + 10;
  // Skip a label that would cover one already drawn (the selected building's goes first).
  if (taken.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 && Math.abs(t.y - y) < 18)) return;
  taken.push({ x, y, w });
  g.fillStyle = pal.tag;
  g.beginPath();
  const rr = (g as unknown as { roundRect?: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect;
  if (rr) rr.call(g, x - w / 2, y - 18, w, 17, 4); else g.rect(x - w / 2, y - 18, w, 17);
  g.fill();
  g.fillStyle = pal.text;
  g.textAlign = 'center';
  g.fillText(it.label, x, y - 5);
}

/** Draws the whole scene: background, ground, items back to front, then labels (selected and, zoomed in, all). */
export function drawScene(g: CanvasRenderingContext2D, world: World, view: IsoView, size: { w: number; h: number }, labels: 'selected' | 'all' = 'selected', icons = true) {
  const pal = PAL[world.time];
  background(g, size.w, size.h, world, pal);
  const pen = new Pen(g, world, view, pal);
  drawGround(pen);
  const order = world.items
    .map((it) => { const r = pen.rect(it.x, it.y, it.w || 0.3, it.d || 0.3); return { it, k: r.x + r.w + r.y + r.d, x: r.x }; })
    .sort((a, b) => a.k - b.k || a.x - b.x);
  for (const { it } of order) drawItem(pen, it);
  // Pictogram badges over every building with a signature, on top of everything (so a tall one never hides them).
  if (icons) for (const { it } of order) if (it.sig) badge(pen, it, it.sig);
  const taken: { x: number; y: number; w: number }[] = [];
  for (const { it } of order) if (it.mark === 'selected') tag(pen, it, taken);
  if (labels === 'all') for (const { it } of [...order].reverse()) if (it.mark !== 'selected' && it.label && it.look !== 'tree' && it.look !== 'lamp') tag(pen, it, taken);
}

export { PAL };

/** A canvas that draws a scene on demand (one draw per frame however many changes), sized to its box at up to 2× the
    pixel ratio, and that says which map cell is under a point. `destroy` lets the canvas memory go. */
export function createSceneCanvas(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D unavailable');
  let last: { world: World; view: Omit<IsoView, 'cx' | 'cy'> & { dy?: number }; labels: 'selected' | 'all'; done?: (ms: number) => void } | null = null;
  let frame = 0;
  const viewOf = (v: NonNullable<typeof last>['view']): IsoView => ({ rot: v.rot, tile: v.tile, cx: canvas.clientWidth / 2, cy: canvas.clientHeight / 2 + (v.dy ?? 0) });
  const paint = () => {
    frame = 0;
    if (!last || !canvas.clientWidth) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScene(g, last.world, viewOf(last.view), { w, h }, last.labels);
    last.done?.((typeof performance !== 'undefined' ? performance.now() : 0) - t0);
  };
  return {
    draw(world: World, view: Omit<IsoView, 'cx' | 'cy'> & { dy?: number }, labels: 'selected' | 'all' = 'selected', done?: (ms: number) => void) {
      last = { world, view, labels, done };
      if (!frame) frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(paint) : (paint(), 0);
    },
    pick(sx: number, sy: number) { return last ? pickCell(sx, sy, last.world, viewOf(last.view)) : null; },
    /** Hit visible roofs/walls and badges, not the ground behind a tall building. */
    pickItem(sx: number, sy: number, selectable?: ReadonlySet<string>): string | null {
      if (!last) return null;
      const pen = new Pen(g!, last.world, viewOf(last.view), PAL[last.world.time]);
      const items = last.world.items.filter(it => selectable ? selectable.has(it.id) : it.sig || it.look === 'ballpark').map(it => {
        const r = pen.rect(it.x, it.y, it.w, it.d);
        return { it, r, depth: r.x + r.w + r.y + r.d };
      }).sort((a, b) => b.depth - a.depth || b.r.x - a.r.x);
      for (const { it } of items) {
        if (!it.sig) continue;
        const badge = badgeAt(pen, it, it.sig!);
        if (Math.hypot(sx - badge.x, sy - badge.y) <= badge.rad + 3) return it.id;
      }
      const inside = (polygon: Pt[]) => {
        let hit = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
          const [xi, yi] = polygon[i]!, [xj, yj] = polygon[j]!;
          if ((yi > sy) !== (yj > sy) && sx < (xj - xi) * (sy - yi) / (yj - yi) + xi) hit = !hit;
        }
        return hit;
      };
      for (const { it, r } of items) {
        const P = (x: number, y: number, z: number) => pen.s(x, y, z);
        const h = Math.max(0.06, it.h), x = r.x, y = r.y, X = x + r.w, Y = y + r.d;
        if (inside([P(x,y,h),P(X,y,h),P(X,Y,h),P(x,Y,h)]) ||
            inside([P(X,y,0),P(X,Y,0),P(X,Y,h),P(X,y,h)]) ||
            inside([P(x,Y,0),P(X,Y,0),P(X,Y,h),P(x,Y,h)])) return it.id;
      }
      return null;
    },
    destroy() { if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame); frame = 0; last = null; canvas.width = canvas.height = 0; },
  };
}
