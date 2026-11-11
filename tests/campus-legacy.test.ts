import { describe, expect, it } from 'vitest';
import { fromFacilities } from '../src/content/campus/legacy';
import { campusEffects } from '../src/content/campus/layout';
import { FACILITIES, FACILITY_KINDS, facilityInjury, facilityRehab, premiumShare, concessionsShare, scoreboardDemand } from '../src/league/facilities';
import type { FacilityKind, LeagueState } from '../src/league/state';
import { VERSIONS, load } from './compat/shared';

function compare(s: LeagueState) {
  const user = s.user!, before = JSON.stringify([user.facilities,user.facilityWorks]);
  const campus = fromFacilities(user.facilities ?? {}, user.facilityWorks ?? []);
  const e = campusEffects(campus,s.year,{extras:false});
  expect(-(e['injury.chance'] ?? 0) || 0).toBe(facilityInjury(s,user.teamId));
  expect(-(e['injury.length'] ?? 0) || 0).toBe(facilityRehab(s,user.teamId));
  expect(e.premiumRevenue ?? 0).toBe(premiumShare(s,user.teamId));
  expect(e.concessionRevenue ?? 0).toBe(concessionsShare(s,user.teamId));
  expect(e.attendance ?? 0).toBe(scoreboardDemand(s,user.teamId));
  expect(JSON.stringify([user.facilities,user.facilityWorks])).toBe(before);
  return {campus,e};
}
describe('legacy facility map projection', () => {
  it.each(VERSIONS)('preserves completed facility effects from save %s', version => { compare(load(version).snapshot!.state as LeagueState); }, 30_000);
  it('ignores old completed construction rows and preserves the latest open levels', () => {
    const facilities=Object.fromEntries(FACILITY_KINDS.map(kind=>[kind,FACILITIES[kind].levels.length])) as Record<FacilityKind,number>;
    const s={year:2030,user:{teamId:'user',facilities,facilityWorks:FACILITY_KINDS.map(kind=>({kind,level:1,opens:2027,cost:1}))}} as LeagueState;
    const {campus,e}=compare(s);
    expect(campus.placements.find(p=>p.building==='indoor')?.level).toBe(2);
    expect(campus.placements.every(p=>p.upgrade===undefined)).toBe(true);
    expect(campus.partWork).toBeUndefined();
    expect((e['growth.all']??0)+(e['growth.young']??0)+(e['growth.u23']??0)).toBe(.29);
  });
  it('shows an unfinished upgrade without granting its new effect early', () => {
    const campus=fromFacilities({indoor:1,premium:1},[{kind:'indoor',level:1,opens:2025},{kind:'indoor',level:2,opens:2028}]);
    expect(campusEffects(campus,2027,{extras:false})['growth.all']).toBe(.03);
    expect(campusEffects(campus,2028,{extras:false})['growth.all']).toBe(.06);
    expect(campus.placements.find(p=>p.building==='indoor')?.upgrade).toEqual({level:2,readyIn:2028});
  });
});
