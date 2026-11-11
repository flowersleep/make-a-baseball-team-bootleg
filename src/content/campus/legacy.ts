/* A save's facilities on the campus map (club-content foundation): `fromFacilities` turns the facility list and its
   works into a campus without moving any effect (levels.ts holds the game's numbers). */
import { FACILITY_KINDS } from '../../league/facilities';
import type { FacilityKind } from '../../league/state';
import { BUILDINGS, buildingDef, buildingForFacility } from './catalog';
import { place, starterCampus, type CampusState } from './layout';

/** Where a migrated building stands on the starter campus (free owned plots that fit; the user can move none of them
    later without rebuilding, as in the game a facility is not moved). */
export const DEFAULT_SPOTS: Record<string, { site: string; x: number; y: number }> = {
  indoor: { site: 'stadium', x: 1, y: 6 },
  gym: { site: 'stadium', x: 3, y: 6 },
  rehab: { site: 'stadium', x: 3, y: 7 },
  dataCenter: { site: 'stadium', x: 1, y: 3 },
  futuresPark: { site: 'farm', x: 0, y: 0 },
  dorm: { site: 'farm', x: 4, y: 0 },
};

/** A campus from a save's facilities: the same levels, the same works in progress (with their seasons). */
export function fromFacilities(levels: Partial<Record<FacilityKind, number>>, works: { kind: FacilityKind; level: number; opens: number }[] = []): CampusState {
  let campus = starterCampus();
  const parts: Record<string, number> = {};
  let partWork: CampusState['partWork'];
  for (const kind of FACILITY_KINDS) {
    const level = levels[kind] ?? 0;
    const work = works.find((w) => w.kind === kind && w.level > level);
    if (!level && !work) continue;
    const def = buildingForFacility(kind);
    if (!def) throw new Error(`No campus building for facility ${kind}`);
    if (def.attach === 'ballpark') {
      if (level) parts[def.id] = level;
      if (work) partWork = { id: def.id, level: work.level, readyIn: work.opens };
      continue;
    }
    const spot = DEFAULT_SPOTS[def.id];
    if (!spot) throw new Error(`No default spot for ${def.id}`);
    campus = place(campus, { building: def.id, ...spot, turned: false }, 0, { ignoreBusy: true });
    const p = campus.placements[campus.placements.length - 1]!;
    p.level = Math.max(level, 1);
    p.readyIn = work && !level ? work.opens : 0;
    if (work && level) p.upgrade = { level: work.level, readyIn: work.opens };
  }
  return { ...campus, parts, partWork };
}

/** Every facility kind of the game has its building (checked by the tests). */
export const legacyCoverage = () => FACILITY_KINDS.map((k) => [k, buildingForFacility(k)?.id ?? null] as const);
export const LEGACY_BUILDINGS = BUILDINGS.filter((b) => b.legacy).map((b) => b.id);
export { buildingDef };
