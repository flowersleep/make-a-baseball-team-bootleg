/* Builds the campus and the city as scenes for scene.ts (club-content foundation). Pure: the same inputs give the
   same world. The campus site sits in a ring of surroundings (streets, a river, a car park, neighbours' houses and
   trees, for the farm fields and a rail line); the city is three by three districts of four by four cells with streets
   between them, each district filled by its kind, and the club's projects drawn as landmarks. */
import { k } from '../../i18n/index';
import { BUILDINGS, type CampusZone } from '../campus/catalog';
import type { DistrictKind } from '../city/districts';
import type { Item, Terrain, Time, World } from './scene';
import { SIGNATURES } from './signatures';

const hash = (a: number, b: number, s = 0) => {
  let h = Math.imul(a * 374761393 + b * 668265263 + s * 2246822519, 3266489917) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Wall colours by zone: concrete for the park, brick for training, render for the farm, stone for offices, warm for
    the community. */
export const ZONE_COLOR: Record<CampusZone, string> = {
  stadium: '#D3D6D2',
  training: '#D7A37A',
  development: '#B9D0DE',
  operations: '#C9C6C0',
  community: '#E9D392',
};

export interface CampusInput {
  site: { id: string; kind: 'stadium' | 'farm'; w: number; d: number; rows: string[] };
  placements: { building: string; x: number; y: number; turned?: boolean; work?: boolean }[];
  parts?: Record<string, number>;
  selected?: string | null;
  synergy?: Set<string>;
  time: Time;
  seed?: number;
  /** Display text for a label (the game passes i18n displayText; labels are canonical Korean, k()). */
  text?: (ko: string) => string;
}

/** Cells of surroundings on each side of a site. */
export const CAMPUS_MARGIN = 3;

export function campusWorld(c: CampusInput): World {
  const m = CAMPUS_MARGIN;
  const W = c.site.w + m * 2, D = c.site.d + m * 2;
  const seed = c.seed ?? (c.site.kind === 'farm' ? 7 : 3);
  const farm = c.site.kind === 'farm';
  const terrain = (x: number, y: number): Terrain => {
    if (x < 0 || y < 0 || x >= W || y >= D) return 'void';
    const sx = x - m, sy = y - m;
    if (sx >= 0 && sy >= 0 && sx < c.site.w && sy < c.site.d) {
      const k = c.site.rows[sy]?.[sx] ?? 'x';
      return k === 'o' ? 'lot' : k === 's' ? 'sale' : k === 'c' ? 'city' : 'walk';
    }
    // The ring: a street around the site, a river at the far edge (the stadium) or a rail line (the farm), a car park.
    if (sy === -1 || sy === c.site.d || sx === -1 || sx === c.site.w) return 'road';
    if (!farm && y === 0) return 'water';
    if (!farm && y === 1) return 'walk';
    if (farm && y === D - 1) return 'rail';
    if (!farm && sx >= c.site.w + 1 && sy >= 1 && sy <= 4) return 'parking';
    if (farm && (sx < -1 || sx > c.site.w)) return hash(x, y, seed) > 0.4 ? 'sand' : 'grass';
    return 'grass';
  };
  const items: Item[] = [];
  for (const p of c.placements) {
    const def = BUILDINGS.find((b) => b.id === p.building);
    if (!def || def.attach) continue;
    const w = p.turned ? def.d : def.w, d = p.turned ? def.w : def.d;
    items.push({
      id: def.id, look: def.look, x: p.x + m, y: p.y + m, w, d, h: def.h,
      color: ZONE_COLOR[def.zone], label: def.label,
      mark: def.id === c.selected ? 'selected' : c.synergy?.has(def.id) ? 'synergy' : p.work ? 'building' : undefined,
      parts: def.look === 'ballpark' && !farm ? c.parts : def.look === 'ballpark' ? { turf: 0 } : undefined,
      facing: def.look === 'ballpark' ? 0 : undefined,
      sig: SIGNATURES[def.id],
    });
  }
  // Trees and street lamps in the ring, houses beyond the street.
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const t = terrain(x, y);
    if (t !== 'grass' && t !== 'sand') continue;
    const r = hash(x, y, seed + 1);
    if (r < 0.3) items.push({ id: `t${x},${y}`, look: 'tree', x: x + 0.5, y: y + 0.5, w: 0, d: 0, h: hash(x, y, 9) });
    else if (!farm && r > 0.86 && (x < 2 || x > W - 3 || y > D - 3)) items.push({ id: `n${x},${y}`, look: hash(x, y, 4) > 0.5 ? 'house' : 'apartment', x, y, w: 1, d: 1, h: 0.6 + hash(x, y, 5) * 1.6, color: '#E4DED2' });
  }
  for (let k = 0; k < c.site.w; k += 3) items.push({ id: `l${k}`, look: 'lamp', x: m + k + 0.5, y: m - 0.6, w: 0, d: 0, h: 0.9 });
  if (c.text) for (const it of items) if (it.label) it.label = c.text(it.label);
  return { w: W, d: D, terrain, items, time: c.time, seed };
}

/** A cell of the map → the site's own cell (or null in the surroundings), for picking. */
export const campusCell = ([x, y]: [number, number], site: { w: number; d: number }): [number, number] | null => {
  const sx = x - CAMPUS_MARGIN, sy = y - CAMPUS_MARGIN;
  return sx >= 0 && sy >= 0 && sx < site.w && sy < site.d ? [sx, sy] : null;
};

export interface CityInput {
  districts: { kind: DistrictKind; x: number; y: number }[];
  /** Projects built (city/districts.ts ids) and the club's city investments so far (spending.ts cityCount). */
  built: Set<string>;
  investments: number;
  open: boolean;
  time: Time;
  seed: number;
  selected?: string | null;
  /** Display text for a label (the game passes i18n displayText; labels are canonical Korean, k()). */
  text?: (ko: string) => string;
}

const BLOCK = 5; // four cells and a street
export const CITY_MARGIN = 2;

export function cityWorld(c: CityInput): World {
  const m = CITY_MARGIN;
  const N = BLOCK * 3 - 1 + m * 2;
  const kindAt = (x: number, y: number) => c.districts.find((d) => d.x === Math.floor((x - m) / BLOCK) && d.y === Math.floor((y - m) / BLOCK))?.kind;
  const terrain = (x: number, y: number): Terrain => {
    if (x < 0 || y < 0 || x >= N || y >= N) return 'void';
    if (y >= N - 1) return 'water';
    const ix = x - m, iy = y - m;
    if (ix < 0 || iy < 0 || ix >= BLOCK * 3 - 1 || iy >= BLOCK * 3 - 1) return ix === -1 || iy === -1 || ix === BLOCK * 3 - 1 || iy === BLOCK * 3 - 1 ? 'road' : 'grass';
    if (ix % BLOCK === BLOCK - 1 || iy % BLOCK === BLOCK - 1) return 'road';
    const k = kindAt(x, y);
    const lx = ix % BLOCK, ly = iy % BLOCK;
    if (k === 'park') return (lx === 1 || lx === 2) && (ly === 1 || ly === 2) ? 'water' : 'grass';
    if (k === 'transit') return ly === 3 ? 'rail' : lx === 3 ? 'parking' : 'plaza';
    if (k === 'commercial' || k === 'tourism') return 'plaza';
    if (k === 'ballpark') return 'walk';
    return k === 'residential' ? 'grass' : 'walk';
  };
  const items: Item[] = [];
  const add = (it: Item) => items.push(it);
  for (const d of c.districts) {
    const bx = m + d.x * BLOCK, by = m + d.y * BLOCK;
    const r = (i: number, j: number) => hash(bx + i, by + j, c.seed);
    switch (d.kind) {
      case 'ballpark':
        add({ id: 'park', look: 'ballpark', x: bx, y: by, w: 4, d: 4, h: 2, label: k('port.content.building.ballpark'), facing: 0, parts: { premium: 1, scoreboard: 1 } });
        break;
      case 'business':
        for (const [i, j] of [[0, 0], [2, 0], [0, 2], [2, 2]] as [number, number][]) add({ id: `b${bx}${i}${j}`, look: 'glass', x: bx + i, y: by + j, w: 2, d: 2, h: 2.4 + r(i, j) * 3 });
        break;
      case 'commercial':
        for (let i = 0; i < 4; i++) add({ id: `c${bx}${i}`, look: 'shop', x: bx + i, y: by, w: 1, d: 1, h: 0.5 + r(i, 0) * 0.4, color: '#EBDCC4' });
        for (let i = 0; i < 4; i += 2) add({ id: `c2${bx}${i}`, look: 'block', x: bx + i, y: by + 2, w: 2, d: 2, h: 0.9 + r(i, 2) * 0.8, color: '#E2D2C0' });
        break;
      case 'residential':
        add({ id: `r${bx}a`, look: 'apartment', x: bx, y: by, w: 4, d: 1, h: 2.4 + r(0, 0) * 0.8, color: '#EEEAE2' });
        add({ id: `r${bx}b`, look: 'apartment', x: bx, y: by + 2, w: 3, d: 1, h: 2 + r(0, 2) * 0.8, color: '#E8E3DA' });
        for (let i = 0; i < 4; i++) add({ id: `rh${bx}${i}`, look: 'house', x: bx + i, y: by + 3, w: 1, d: 1, h: 0.45, color: '#F1E6D2' });
        break;
      case 'tourism':
        add({ id: `h${bx}`, look: 'tower', x: bx, y: by, w: 2, d: 2, h: 3.2 + r(0, 0), color: '#E6DED0' });
        for (let i = 2; i < 4; i++) for (let j = 2; j < 4; j++) add({ id: `s${bx}${i}${j}`, look: 'stall', x: bx + i, y: by + j, w: 1, d: 1, h: 0.35, color: ['#D35454', '#3E87C8', '#E5B53B'][(i + j) % 3] });
        break;
      case 'transit':
        add({ id: `st${bx}`, look: 'station', x: bx, y: by + 1, w: 3, d: 2, h: 0.8, color: '#D9DADB', label: k('port.content.map.station') });
        break;
      case 'park':
        for (let k = 0; k < 9; k++) add({ id: `pt${bx}${k}`, look: 'tree', x: bx + 0.4 + (k % 3) * 1.4 + r(k, 1) * 0.3, y: by + 0.3 + Math.floor(k / 3) * 1.5 + r(k, 2) * 0.3, w: 0, d: 0, h: r(k, 3) });
        break;
    }
  }
  // The club's investments grow the city a little (more housing and taller offices), its projects stand out.
  const LANDMARK: Record<string, (bx: number, by: number) => Item> = {
    plaza: (bx, by) => ({ id: 'plaza', look: 'fountain', x: bx + 1, y: by + 1, w: 2, d: 1, h: 0.2, mark: 'landmark', label: k('port.content.map.plaza') }),
    mall: (bx, by) => ({ id: 'mall', look: 'block', x: bx, y: by + 2, w: 4, d: 2, h: 1.6, color: '#F0C987', mark: 'landmark', label: k('port.content.map.mall') }),
    station: (bx, by) => ({ id: 'station', look: 'station', x: bx, y: by + 1, w: 4, d: 2, h: 1.1, color: '#BFD7E6', mark: 'landmark', label: k('port.content.map.newStation') }),
    shuttle: (bx, by) => ({ id: 'shuttle', look: 'garage', x: bx + 3, y: by, w: 1, d: 1, h: 0.4, color: '#C9CCD0', mark: 'landmark' }),
    housing: (bx, by) => ({ id: 'housing', look: 'apartment', x: bx, y: by + 1, w: 4, d: 1, h: 3.4, color: '#DCE8F0', mark: 'landmark', label: k('port.content.map.housing') }),
    youthTown: (bx, by) => ({ id: 'youthTown', look: 'diamond', x: bx + 2, y: by + 2, w: 2, d: 2, h: 0, mark: 'landmark', label: k('port.content.map.youthTown') }),
    hotel: (bx, by) => ({ id: 'hotel', look: 'tower', x: bx, y: by, w: 2, d: 2, h: 5, color: '#F3E3C3', mark: 'landmark', label: k('port.content.map.hotel') }),
    festival: (bx, by) => ({ id: 'festival', look: 'stall', x: bx + 2, y: by, w: 2, d: 1, h: 0.4, color: '#E86A5C', mark: 'landmark', label: k('port.content.map.festival') }),
    office: (bx, by) => ({ id: 'office', look: 'glass', x: bx + 2, y: by + 2, w: 2, d: 2, h: 6.5, mark: 'landmark', label: k('port.content.map.office') }),
    river: (bx, by) => ({ id: 'river', look: 'fountain', x: bx, y: by + 3, w: 2, d: 1, h: 0.2, mark: 'landmark', label: k('port.content.map.river') }),
  };
  const DISTRICT_OF: Record<string, DistrictKind> = { plaza: 'commercial', mall: 'commercial', station: 'transit', shuttle: 'transit', housing: 'residential', youthTown: 'residential', hotel: 'tourism', festival: 'tourism', office: 'business', river: 'park' };
  for (const id of c.built) {
    const d = c.districts.find((x) => x.kind === DISTRICT_OF[id]);
    const make = LANDMARK[id];
    if (!d || !make) continue;
    const it = make(m + d.x * BLOCK, m + d.y * BLOCK);
    // A landmark replaces what stood under it.
    for (let k = items.length - 1; k >= 0; k--) { const o = items[k]!; if (o.look !== 'tree' && o.x < it.x + it.w && it.x < o.x + o.w && o.y < it.y + it.d && it.y < o.y + o.d) items.splice(k, 1); }
    items.push(it);
  }
  for (const it of items) if (it.look === 'glass' || it.look === 'apartment') it.h *= 1 + Math.min(0.3, c.investments * 0.08);
  // Trees in the margins and street lamps along the ring road.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (terrain(x, y) === 'grass' && !kindAt(x, y) && hash(x, y, c.seed + 5) < 0.35) items.push({ id: `mt${x},${y}`, look: 'tree', x: x + 0.5, y: y + 0.5, w: 0, d: 0, h: hash(x, y, 2) });
  for (let k = 0; k < N; k += 4) items.push({ id: `cl${k}`, look: 'lamp', x: k + 0.5, y: m - 0.5, w: 0, d: 0, h: 0.8 });
  for (const it of items) if (it.id === c.selected) it.mark = 'selected';
  if (c.text) for (const it of items) if (it.label) it.label = c.text(it.label);
  return { w: N, d: N, terrain, items, time: c.time, seed: c.seed, skyline: true };
}
