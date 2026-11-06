/* The campus map's rules (club-content foundation): where a building may go, what it touches, and what the whole map
   adds up to. Pure functions over a small serialisable state, so the same code serves the screen (iso.ts), the
   winter's building work and a save (C1 adds `campus?: CampusState` to the user's club; absent = the old list).

   Coordinates: x grows east, y grows south, cells are whole numbers. A site is the land the club holds; a plot
   inside it is owned (buildable), for sale (buy first) or the city's (lease through the city relationship). */
import { BUILDINGS, buildingDef, SYNERGIES, type EffectKey } from './catalog';

export type PlotState = 'owned' | 'forSale' | 'cityLand' | 'blocked';

export interface Site {
  id: string;
  /** stadium = around the home park; farm = the futures complex (another town in the KBO). */
  kind: 'stadium' | 'farm';
  w: number;
  d: number;
  /** One letter a cell, rows north to south: o owned, s for sale, c city land, x blocked (road, river). */
  rows: string[];
  /** Price of one for-sale cell (만 원). */
  cellPrice: number;
}

export interface Placement {
  building: string;
  site: string;
  x: number;
  y: number;
  /** Footprint turned a quarter (w and d swap). */
  turned: boolean;
  level: number;
  /** The season it is ready; work in progress before that. */
  readyIn: number;
}

export interface CampusState {
  sites: Site[];
  placements: Placement[];
  /** Cells bought or leased since the start ("site:x,y"). */
  acquired: string[];
}

const PLOT: Record<string, PlotState> = { o: 'owned', s: 'forSale', c: 'cityLand', x: 'blocked' };

export function plotAt(state: CampusState, site: Site, x: number, y: number): PlotState {
  if (x < 0 || y < 0 || x >= site.w || y >= site.d) return 'blocked';
  const raw = PLOT[site.rows[y]?.[x] ?? 'x'] ?? 'blocked';
  return raw !== 'blocked' && state.acquired.includes(`${site.id}:${x},${y}`) ? 'owned' : raw;
}

export const footprint = (p: Pick<Placement, 'building' | 'turned'>) => {
  const def = buildingDef(p.building);
  return p.turned ? { w: def.d, d: def.w } : { w: def.w, d: def.d };
};

export function cellsOf(p: Pick<Placement, 'building' | 'turned' | 'x' | 'y'>): [number, number][] {
  const { w, d } = footprint(p);
  const out: [number, number][] = [];
  for (let dy = 0; dy < d; dy++) for (let dx = 0; dx < w; dx++) out.push([p.x + dx, p.y + dy]);
  return out;
}

export type PlaceProblem = 'unknownSite' | 'offSite' | 'notOwned' | 'occupied' | 'duplicate' | 'wrongSite';

/** Why a building cannot go here (null when it can). One of each building per club. The park's buildings stand at the
    park, the farm's (development) at the farm — the dorm at either; training, operations and community at either. */
export function placeProblem(state: CampusState, p: Omit<Placement, 'level' | 'readyIn'>): PlaceProblem | null {
  const site = state.sites.find((s) => s.id === p.site);
  if (!site) return 'unknownSite';
  const def = buildingDef(p.building);
  if (def.zone === 'stadium' && site.kind !== 'stadium') return 'wrongSite';
  if (def.zone === 'development' && site.kind !== 'farm' && def.id !== 'dorm') return 'wrongSite';
  if (state.placements.some((q) => q.building === p.building)) return 'duplicate';
  const taken = new Set(state.placements.filter((q) => q.site === site.id).flatMap((q) => cellsOf(q).map(([x, y]) => `${x},${y}`)));
  for (const [x, y] of cellsOf(p)) {
    const plot = plotAt(state, site, x, y);
    if (plot === 'blocked') return 'offSite';
    if (plot !== 'owned') return 'notOwned';
    if (taken.has(`${x},${y}`)) return 'occupied';
  }
  return null;
}

/** A new state with the building placed (throws when placeProblem says no). Level 1, ready after its build time. */
export function place(state: CampusState, p: Omit<Placement, 'level' | 'readyIn'>, season: number): CampusState {
  const problem = placeProblem(state, p);
  if (problem) throw new Error(`Cannot place ${p.building}: ${problem}`);
  const build = buildingDef(p.building).levels[0]!.build;
  return { ...state, placements: [...state.placements, { ...p, level: 1, readyIn: season + build }] };
}

/** Two placements on the same site touch when their footprints share an edge (corners do not count). */
export function touches(a: Placement, b: Placement): boolean {
  if (a.site !== b.site) return false;
  const fa = footprint(a), fb = footprint(b);
  const overlapX = a.x < b.x + fb.w && b.x < a.x + fa.w;
  const overlapY = a.y < b.y + fb.d && b.y < a.y + fa.d;
  const edgeX = a.x + fa.w === b.x || b.x + fb.w === a.x;
  const edgeY = a.y + fa.d === b.y || b.y + fb.d === a.y;
  return (edgeX && overlapY) || (edgeY && overlapX);
}

const ready = (p: Placement, season: number) => p.readyIn <= season;

/** Pairs that give their synergy this season (both ready, touching). */
export function activeSynergies(state: CampusState, season: number) {
  return SYNERGIES.filter((s) => {
    const a = state.placements.find((p) => p.building === s.a);
    const b = state.placements.find((p) => p.building === s.b);
    return !!a && !!b && ready(a, season) && ready(b, season) && touches(a, b);
  });
}

/** Work next door halves a ready building's effects (dust and noise), one season at a time. */
function disturbed(state: CampusState, p: Placement, season: number) {
  return state.placements.some((q) => q !== p && !ready(q, season) && touches(p, q));
}

/** Everything the campus adds this season: each ready building's level effects, halved beside work in progress, plus
    the active synergies. The simulation reads only this sum (C1). */
export function campusEffects(state: CampusState, season: number): Partial<Record<EffectKey, number>> {
  const sum: Partial<Record<EffectKey, number>> = {};
  const add = (effects: Partial<Record<EffectKey, number>>, k = 1) => {
    for (const [key, v] of Object.entries(effects) as [EffectKey, number][]) sum[key] = (sum[key] ?? 0) + v * k;
  };
  for (const p of state.placements) {
    if (!ready(p, season)) continue;
    const level = buildingDef(p.building).levels[p.level - 1];
    if (level) add(level.effects, disturbed(state, p, season) ? 0.5 : 1);
  }
  for (const s of activeSynergies(state, season)) add(s.effects);
  return sum;
}

export const upkeepOf = (state: CampusState) =>
  state.placements.reduce((total, p) => total + (buildingDef(p.building).levels.slice(0, p.level).reduce((t, l) => t + l.upkeep, 0)), 0);

/** A starting campus for a new club: the park and the office on a 12×10 stadium site, an empty 10×8 farm site. */
export function starterCampus(): CampusState {
  const stadium: Site = {
    id: 'stadium', kind: 'stadium', w: 12, d: 10, cellPrice: 7_000,
    rows: [
      'xxxxxxxxxxxx',
      'xooooooooosx',
      'xooooooooosx',
      'xooooooooosx',
      'xooooooooosx',
      'xoooooooooox',
      'xooooooooccx',
      'xooooooooccx',
      'xssssooooccx',
      'xxxxxxxxxxxx',
    ],
  };
  const farm: Site = {
    id: 'farm', kind: 'farm', w: 10, d: 8, cellPrice: 2_000,
    rows: ['oooooooooo', 'oooooooooo', 'oooooooooo', 'oooooooooo', 'oooooossss', 'oooooossss', 'cccooossss', 'cccooossss'],
  };
  let s: CampusState = { sites: [stadium, farm], placements: [], acquired: [] };
  s = place(s, { building: 'ballpark', site: 'stadium', x: 4, y: 2, turned: false }, 0);
  s = place(s, { building: 'office', site: 'stadium', x: 1, y: 1, turned: false }, 0);
  return s;
}

/** Ids the catalog holds, for checks. */
export const BUILDING_IDS = BUILDINGS.map((b) => b.id);
