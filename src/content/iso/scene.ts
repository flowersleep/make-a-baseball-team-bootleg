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

interface BoxOpts { windows?: boolean; roof?: 'flat' | 'gable' | 'glass' | 'canopy'; floors?: number; edge?: string; lineless?: boolean; sign?: string; accent?: string; lit?: number; units?: boolean }

/** A box on world rectangle (x, y, w, d) from z0 to z0+h, with windows and a roof. */
function box(pen: Pen, x: number, y: number, w: number, d: number, h: number, color: string, o: BoxOpts = {}, z0 = 0) {
  const { g, pal } = pen;
  const r = pen.rect(x, y, w, d);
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
  if (o.windows !== false && h >= 0.45) {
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
    const roof = tone('#9C5A3C', 1, pal);
    if (r.w >= r.d) {
      const m = r.y + r.d / 2;
      fill(g, [S(r.x, r.y, z1), S(r.x + r.w, r.y, z1), S(r.x + r.w, m, z1 + rh), S(r.x, m, z1 + rh)], tone('#9C5A3C', 0.8, pal), edge);
      fill(g, [S(r.x + r.w, r.y, z1), S(r.x + r.w, r.y + r.d, z1), S(r.x + r.w, m, z1 + rh)], tone(color, 0.74, pal), edge);
      fill(g, [S(r.x, r.y + r.d, z1), S(r.x + r.w, r.y + r.d, z1), S(r.x + r.w, m, z1 + rh), S(r.x, m, z1 + rh)], roof, edge);
    } else {
      const m = r.x + r.w / 2;
      fill(g, [S(r.x, r.y, z1), S(r.x, r.y + r.d, z1), S(m, r.y + r.d, z1 + rh), S(m, r.y, z1 + rh)], tone('#9C5A3C', 0.85, pal), edge);
      fill(g, [S(r.x, r.y + r.d, z1), S(r.x + r.w, r.y + r.d, z1), S(m, r.y + r.d, z1 + rh)], tone(color, 0.9, pal), edge);
      fill(g, [S(r.x + r.w, r.y, z1), S(r.x + r.w, r.y + r.d, z1), S(m, r.y + r.d, z1 + rh), S(m, r.y, z1 + rh)], tone('#9C5A3C', 0.72, pal), edge);
    }
    return;
  }
  fill(g, top, o.roof === 'glass' ? tone('#A9D3E6', 1, pal) : tone(color, 1.06, pal), edge);
  if (o.roof === 'glass') { g.strokeStyle = 'rgba(255,255,255,.5)'; for (let k = 1; k < 4; k++) { const a = S(r.x + (r.w * k) / 4, r.y, z1), b = S(r.x + (r.w * k) / 4, r.y + r.d, z1); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } }
  if (o.units && r.w * r.d >= 0.8) {
    // Rooftop plant and a parapet line.
    box(pen, x + w * 0.2, y + d * 0.25, Math.min(0.35, w * 0.3), Math.min(0.3, d * 0.3), 0.12, '#B8BCC0', { windows: false, lineless: false }, z1);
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

function drawItem(pen: Pen, it: Item) {
  const c = it.color ?? '#C9C4BA';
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

function tag(pen: Pen, it: Item, taken: { x: number; y: number; w: number }[]) {
  if (!it.label) return;
  const { g, pal } = pen;
  const r = pen.rect(it.x, it.y, it.w, it.d);
  const [x, y] = pen.s(r.x + r.w / 2, r.y + r.d / 2, Math.max(0.3, it.h) + (it.look === 'ballpark' ? 1.2 : 0.35));
  g.font = `600 ${Math.max(10, Math.min(13, pen.v.tile * 0.34))}px "IBM Plex Sans KR", system-ui, sans-serif`;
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
export function drawScene(g: CanvasRenderingContext2D, world: World, view: IsoView, size: { w: number; h: number }, labels: 'selected' | 'all' = 'selected') {
  const pal = PAL[world.time];
  background(g, size.w, size.h, world, pal);
  const pen = new Pen(g, world, view, pal);
  drawGround(pen);
  const order = world.items
    .map((it) => { const r = pen.rect(it.x, it.y, it.w || 0.3, it.d || 0.3); return { it, k: r.x + r.w + r.y + r.d, x: r.x }; })
    .sort((a, b) => a.k - b.k || a.x - b.x);
  for (const { it } of order) drawItem(pen, it);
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
    destroy() { if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame); frame = 0; last = null; canvas.width = canvas.height = 0; },
  };
}
