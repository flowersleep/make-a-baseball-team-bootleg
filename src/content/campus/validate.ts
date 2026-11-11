import { BUILDINGS, buildingDef } from './catalog';
import { levelsOf } from './levels';
import { cellsOf, type CampusState } from './layout';

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const integer = (x: unknown, min = 0, max = 10000): x is number => Number.isSafeInteger(x) && Number(x) >= min && Number(x) <= max;
/** Bounded validation before a loaded map can reach drawing, costs or effects. Absence is compatible. */
export function validCampus(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!object(raw) || !Array.isArray(raw.sites) || raw.sites.length !== 2 || !Array.isArray(raw.placements) ||
      raw.placements.length > BUILDINGS.length || !Array.isArray(raw.acquired) || raw.acquired.length > 256) return false;
  const siteIds = new Set<string>();
  for (const s of raw.sites) {
    if (!object(s) || typeof s.id !== 'string' || !['stadium','farm'].includes(s.id) || siteIds.has(s.id) || s.kind !== s.id ||
        !integer(s.w,1,32) || !integer(s.d,1,32) || !integer(s.cellPrice,0,1e8) || !Array.isArray(s.rows) || s.rows.length !== s.d ||
        !s.rows.every(row => typeof row === 'string' && row.length === s.w && /^[oscx]+$/.test(row))) return false;
    siteIds.add(s.id);
  }
  const campus = raw as unknown as CampusState, names = new Set<string>(), occupied = new Set<string>();
  const cellValid = (cell: unknown): cell is string => {
    if (typeof cell !== 'string') return false;
    const match = /^(stadium|farm):(\d+),(\d+)$/.exec(cell);
    if (!match) return false;
    const site = campus.sites.find(s => s.id === match[1])!;
    return ['s','c'].includes(site.rows[Number(match[3])]?.[Number(match[2])] ?? '');
  };
  if (!campus.acquired.every(cellValid) || new Set(campus.acquired).size !== campus.acquired.length) return false;
  for (const p of raw.placements) {
    if (!object(p) || typeof p.building !== 'string' || !BUILDINGS.some(b => b.id === p.building && !b.attach) || names.has(p.building) ||
        typeof p.site !== 'string' || !siteIds.has(p.site) || !integer(p.x) || !integer(p.y) || typeof p.turned !== 'boolean' ||
        !integer(p.level,1,levelsOf(buildingDef(p.building)).length) || !integer(p.readyIn)) return false;
    names.add(p.building);
    if (p.upgrade !== undefined && (!object(p.upgrade) || !integer(p.upgrade.level,p.level+1,p.level+1) ||
        p.upgrade.level > levelsOf(buildingDef(p.building)).length || !integer(p.upgrade.readyIn,p.readyIn))) return false;
  }
  if (!names.has('ballpark') || !names.has('office')) return false;
  for (const p of campus.placements) {
    const site = campus.sites.find(s => s.id === p.site)!;
    for (const [x,y] of cellsOf(p)) {
      const key = `${p.site}:${x},${y}`, rawCell = site.rows[y]?.[x];
      if (!rawCell || rawCell === 'x' || rawCell !== 'o' && !campus.acquired.includes(key) || occupied.has(key)) return false;
      occupied.add(key);
    }
  }
  if (raw.parts !== undefined) {
    if (!object(raw.parts)) return false;
    for (const [id,level] of Object.entries(raw.parts)) {
      const def = BUILDINGS.find(b => b.id === id && b.attach);
      if (!def || !integer(level,0,levelsOf(def).length)) return false;
    }
  }
  if (raw.partWork !== undefined) {
    const p = raw.partWork;
    if (!object(p) || typeof p.id !== 'string') return false;
    const def = BUILDINGS.find(b => b.id === p.id && b.attach);
    if (!def || !integer(p.level,1,levelsOf(def).length) || !integer(p.readyIn)) return false;
  }
  const active = new Set<string>();
  if (raw.leases !== undefined) {
    if (!Array.isArray(raw.leases) || raw.leases.length > 10000) return false;
    for (const l of raw.leases) {
      if (!object(l) || !cellValid(l.cell) || !integer(l.from) || l.until !== undefined && !integer(l.until,Number(l.from)-1)) return false;
      const match = /^(stadium|farm):(\d+),(\d+)$/.exec(l.cell)!;
      if (campus.sites.find(s => s.id === match[1])!.rows[Number(match[3])]![Number(match[2])] !== 'c') return false;
      if (l.until === undefined) {
        if (active.has(l.cell) || !campus.acquired.includes(l.cell)) return false;
        active.add(l.cell);
      }
    }
  }
  if (campus.acquired.some(cell => {
    const match = /^(stadium|farm):(\d+),(\d+)$/.exec(cell)!;
    return campus.sites.find(s => s.id === match[1])!.rows[Number(match[3])]![Number(match[2])] === 'c' && !active.has(cell);
  })) return false;
  return true;
}
