import { BUILDINGS } from '../../src/content/campus/catalog';
import { fromFacilities } from '../../src/content/campus/legacy';
import { placeProblem } from '../../src/content/campus/layout';
import { FACILITIES, FACILITY_KINDS } from '../../src/league/facilities';

/** Explicit test assets, never a game grant: fit every building on the game's actual two sites. */
export function fullCampus() {
  const facilities = Object.fromEntries(FACILITY_KINDS.map(kind => [kind,FACILITIES[kind].levels.length]));
  const campus = fromFacilities(facilities);
  for (const site of campus.sites) for (let y=0;y<site.d;y++) for (let x=0;x<site.w;x++) {
    if (!['s','c'].includes(site.rows[y]![x]!)) continue;
    const cell = `${site.id}:${x},${y}`;
    campus.acquired.push(cell);
    if(site.rows[y]![x]==='c') (campus.leases??=[]).push({cell,from:2000});
  }
  const extra=BUILDINGS.filter(b=>!b.legacy && !['ballpark','office'].includes(b.id)).sort((a,b)=>b.w*b.d-a.w*a.d);
  for(const b of extra) {
    let found=false;
    for(const site of [...campus.sites].sort((a,b)=>a.id.localeCompare(b.id))) {
      for(let y=0;y<site.d&&!found;y++) for(let x=0;x<site.w&&!found;x++) for(const turned of [false,true]) {
        const p={building:b.id,site:site.id,x,y,turned};
        if(placeProblem(campus,p,2030,{independent:true,internationalAcademy:true})!==null) continue;
        campus.placements.push({...p,level:b.levels.length,readyIn:0});found=true;break;
      }
      if(found) break;
    }
    if(!found) throw new Error(`Full-campus test cannot fit ${b.id}`);
  }
  return {campus,facilities};
}
