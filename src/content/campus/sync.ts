import type { UserClub } from '../../league/state';
import { buildingDef } from './catalog';
import { DEFAULT_SPOTS, fromFacilities } from './legacy';
import { cellsOf, type CampusState, type Placement } from './layout';

/** Facility levels/works remain canonical. Preserve player-selected coordinates on every sync. */
export function syncLegacyCampus(user: Pick<UserClub, 'campus' | 'facilities' | 'facilityWorks'>, season = -Infinity): CampusState {
  // Completed work is not re-applied after a later storm reduces that facility's level.
  const original = fromFacilities(user.facilities ?? {}, (user.facilityWorks ?? []).filter(w => w.opens > season));
  if (!user.campus) return original;
  const campus = user.campus;
  return { ...campus, parts: original.parts, partWork: original.partWork,
    placements: [...campus.placements.filter(p => !buildingDef(p.building).legacy),
      ...original.placements.filter(p => buildingDef(p.building).legacy).map(p => {
        const old = campus.placements.find(q => q.building === p.building);
        return old ? { ...p, site: old.site, x: old.x, y: old.y, turned: old.turned } : p;
      })] };
}

/** Empty legacy plots stay available so a new optional building cannot block an old facility action. */
export function coversLegacyPlot(campus: CampusState, placement: Pick<Placement,'building'|'site'|'x'|'y'|'turned'>): boolean {
  return Object.entries(DEFAULT_SPOTS).some(([building, spot]) => {
    if (placement.building === building || placement.site !== spot.site || campus.placements.some(p => p.building === building)) return false;
    const protectedCells = new Set(cellsOf({ building, ...spot, turned: false }).map(([x,y]) => `${x},${y}`));
    return cellsOf(placement).some(([x,y]) => protectedCells.has(`${x},${y}`));
  });
}
