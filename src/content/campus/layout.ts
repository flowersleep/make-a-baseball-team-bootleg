/* The campus map's rules (club-content foundation): where a building may go, what it touches, and what the whole map
   adds up to. Pure functions over a small serialisable state, so the same code serves the screen (iso/scene.ts), the
   winter's building work and a save (C1 adds `campus?: CampusState` to the user's club; absent = the old list, read
   through campus/legacy.ts `fromFacilities`).

   The game's rules hold here as in facilities.ts:
   - one work at a time: a new building, a level up or a ballpark part — nothing else starts while one is under way
     (`busy`, the same test as facilityOptions: a work that opens in the coming season or later);
   - paid up front, ready from `next + build − 1` (facilities.ts startFacility's `opens`);
   - the game's own facilities lose nothing: their effects are never halved (work next door disturbs only the new
     buildings) and their numbers come from facilities.ts (levels.ts);
   - a history game builds a modern building only from its year.

   Coordinates: x grows east, y grows south, cells are whole numbers. A site is the land the club holds; a plot inside
   it is owned (buildable), for sale (buy first) or the city's (leased, the city map's goodwill; C4). */
import { BUILDINGS, EFFECT_CAPS, buildingDef, SYNERGIES, type Effects, type EffectKey } from './catalog';
import { levelsOf } from './levels';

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
  /** The first season it counts (0 = always, for a migrated building). */
  readyIn: number;
  /** A level up under way. */
  upgrade?: { level: number; readyIn: number };
}

export interface CampusState {
  sites: Site[];
  placements: Placement[];
  /** Cells bought or leased ("site:x,y"). */
  acquired: string[];
  /** L5 contracts; past terms remain for rent evidence after empty land is returned. */
  leases?: import('./land').LandLease[];
  /** Levels of the ballpark's parts (premium, scoreboard, turf, concessions, remodel), and one under way. */
  parts?: Record<string, number>;
  partWork?: { id: string; level: number; readyIn: number };
}

export interface BuildOptions {
  /** A history game (era.ts playsHistory): modern buildings wait for their year. */
  history?: boolean;
  /** The club bought itself out of its owner (spending.ts `independence`). */
  independent?: boolean;
  /** The league's profile allows an international academy (C1 reads the profile). */
  internationalAcademy?: boolean;
  /** Only for migrating a save: works already started are placed as they are. */
  ignoreBusy?: boolean;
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

/** A work is under way for the coming season `next` (facilities.ts facilityOptions' `busy`). */
export function busy(state: CampusState, next: number): boolean {
  return (
    state.placements.some((p) => (p.readyIn > 0 && p.readyIn >= next) || (p.upgrade && p.upgrade.readyIn >= next)) ||
    !!(state.partWork && state.partWork.readyIn >= next)
  );
}

export type PlaceProblem = 'unknownSite' | 'offSite' | 'notOwned' | 'occupied' | 'duplicate' | 'wrongSite' | 'busy' | 'era' | 'needs' | 'part';

/** Why a building cannot go here for season `next` (null when it can). */
export function placeProblem(state: CampusState, p: Omit<Placement, 'level' | 'readyIn' | 'upgrade'>, next: number, o: BuildOptions = {}): PlaceProblem | null {
  const site = state.sites.find((s) => s.id === p.site);
  if (!site) return 'unknownSite';
  const def = buildingDef(p.building);
  if (def.attach) return 'part';
  if (def.needs === 'independent' && !o.independent) return 'needs';
  if (def.needs === 'internationalAcademy' && !o.internationalAcademy) return 'needs';
  if (o.history && def.from && next < def.from) return 'era';
  if (def.zone === 'stadium' && site.kind !== 'stadium') return 'wrongSite';
  if (def.zone === 'development' && site.kind !== 'farm' && def.id !== 'dorm') return 'wrongSite';
  if (state.placements.some((q) => q.building === p.building)) return 'duplicate';
  if (!o.ignoreBusy && busy(state, next)) return 'busy';
  const taken = new Set(state.placements.filter((q) => q.site === site.id).flatMap((q) => cellsOf(q).map(([x, y]) => `${x},${y}`)));
  for (const [x, y] of cellsOf(p)) {
    const plot = plotAt(state, site, x, y);
    if (plot === 'blocked') return 'offSite';
    if (plot !== 'owned') return 'notOwned';
    if (taken.has(`${x},${y}`)) return 'occupied';
  }
  return null;
}

const readyFrom = (next: number, build: number) => next + Math.max(build, 1) - 1;

/** A new state with the building placed (throws when placeProblem says no): level 1, ready from its season. */
export function place(state: CampusState, p: Omit<Placement, 'level' | 'readyIn' | 'upgrade'>, next: number, o: BuildOptions = {}): CampusState {
  const problem = placeProblem(state, p, next, o);
  if (problem) throw new Error(`Cannot place ${p.building}: ${problem}`);
  const build = levelsOf(buildingDef(p.building))[0]!.build;
  return { ...state, placements: [...state.placements, { ...p, level: 1, readyIn: build ? readyFrom(next, build) : 0 }] };
}

/** Starts the next level of a placed building, or of a ballpark part. */
export function upgradeProblem(state: CampusState, id: string, next: number): 'unknown' | 'max' | 'busy' | 'notReady' | null {
  const def = buildingDef(id);
  const levels = levelsOf(def);
  if (def.attach) {
    if ((state.parts?.[id] ?? 0) >= levels.length) return 'max';
    return busy(state, next) ? 'busy' : null;
  }
  const p = state.placements.find((q) => q.building === id);
  if (!p) return 'unknown';
  if (p.level >= levels.length) return 'max';
  if (p.readyIn >= next) return 'notReady';
  return busy(state, next) ? 'busy' : null;
}

export function upgrade(state: CampusState, id: string, next: number): CampusState {
  const problem = upgradeProblem(state, id, next);
  if (problem) throw new Error(`Cannot upgrade ${id}: ${problem}`);
  const def = buildingDef(id);
  if (def.attach) {
    const level = (state.parts?.[id] ?? 0) + 1;
    return { ...state, partWork: { id, level, readyIn: readyFrom(next, levelsOf(def)[level - 1]!.build) } };
  }
  return {
    ...state,
    placements: state.placements.map((p) => {
      if (p.building !== id) return p;
      return { ...p, upgrade: { level: p.level + 1, readyIn: readyFrom(next, levelsOf(def)[p.level]!.build) } };
    }),
  };
}

/** Finished works count from their season (facilities.ts openFacilities): call at the start of `season`. */
export function openWorks(state: CampusState, season: number): CampusState {
  const placements = state.placements.map((p) => (p.upgrade && p.upgrade.readyIn <= season ? { ...p, level: p.upgrade.level, upgrade: undefined } : p));
  if (state.partWork && state.partWork.readyIn <= season) {
    return { ...state, placements, parts: { ...state.parts, [state.partWork.id]: state.partWork.level }, partWork: undefined };
  }
  return { ...state, placements };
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

/** Building work next door halves a ready new building's effects (dust and noise), one season at a time. */
function disturbed(state: CampusState, p: Placement, season: number) {
  return state.placements.some((q) => q !== p && (!ready(q, season) || (q.upgrade && q.upgrade.readyIn > season)) && touches(p, q));
}

const clamp = (key: EffectKey, v: number) => {
  const cap = EFFECT_CAPS[key];
  if (cap === undefined) return v;
  return cap < 0 ? Math.max(cap, v) : Math.min(cap, v);
};

/** Everything the campus adds this season: each ready building at its level (a new one halved beside work), the
    ballpark's parts, the active synergies, each sum cut at EFFECT_CAPS. The simulation reads only this (C1). */
export function campusEffects(state: CampusState, season: number, options: { extras?: boolean } = {}): Effects {
  const sum: Effects = {};
  const add = (effects: Effects, k = 1) => {
    for (const [key, v] of Object.entries(effects) as [EffectKey, number][]) sum[key] = (sum[key] ?? 0) + v * k;
  };
  for (const p of state.placements) {
    if (!ready(p, season)) continue;
    const def = buildingDef(p.building);
    if (options.extras === false && !def.legacy) continue;
    const level = p.upgrade && p.upgrade.readyIn <= season ? p.upgrade.level : p.level;
    const effects = levelsOf(def)[level - 1]?.effects;
    if (effects) add(effects, !def.legacy && disturbed(state, p, season) ? 0.5 : 1);
  }
  for (const [id, level] of Object.entries(state.parts ?? {})) {
    const effects = level ? levelsOf(buildingDef(id))[level - 1]?.effects : undefined;
    if (effects) add(effects);
  }
  if (options.extras !== false) {
    for (const s of activeSynergies(state, season)) add(s.effects);
    for (const key of Object.keys(sum) as EffectKey[]) sum[key] = clamp(key, sum[key]!);
  }
  return sum;
}

export function upkeepOf(state: CampusState): number {
  const own = state.placements.reduce((t, p) => t + levelsOf(buildingDef(p.building)).slice(0, p.level).reduce((a, l) => a + l.upkeep, 0), 0);
  const parts = Object.entries(state.parts ?? {}).reduce((t, [id, level]) => t + levelsOf(buildingDef(id)).slice(0, level).reduce((a, l) => a + l.upkeep, 0), 0);
  return own + parts;
}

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
  let s: CampusState = { sites: [stadium, farm], placements: [], acquired: [], parts: {} };
  s = place(s, { building: 'ballpark', site: 'stadium', x: 4, y: 2, turned: false }, 0);
  s = place(s, { building: 'office', site: 'stadium', x: 1, y: 1, turned: false }, 0);
  return s;
}

export const BUILDING_IDS = BUILDINGS.map((b) => b.id);
