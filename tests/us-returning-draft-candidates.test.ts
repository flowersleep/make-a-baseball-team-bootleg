import {expect,it} from 'vitest';
import {assessUSReturningDraftCandidates} from '../src/leagues/us/returning-draft-candidates';
import type {USRecruitmentCalendar} from '../src/leagues/us/recruitment-calendar';
import type {USAmateurProspect} from '../src/leagues/us/draft-session';
import type {USAcademicRecord} from '../src/leagues/us/academic-records';

// Minimal read-only archive projection: no fixture is used as a playable save.
function archive():USRecruitmentCalendar {
 const ids=['college','junior','graduate','signed','released','missing','still-rights'];
 const prospects=Object.fromEntries(ids.map(id=>[id,{player:{id,birthday:'2008-01-01'},eligibility:{version:1,basis:'fictional-R95-Q1',residency:'draftRegion',academic:'highSchoolNoFourYearCollege',assessedOn:'2026-07-11'},signingDeadline:id==='still-rights'?'2027-07-15':'2026-07-27'} as USAmateurProspect]));
 const academics=Object.fromEntries(ids.filter(id=>id!=='missing').map(id=>[id,{version:1,basis:'fictional-Q-rem',playerId:id,createdYear:2026,initialYearsRemaining:id==='graduate'?0:id==='junior'?2:4,initialQualification:id==='graduate'?'fourYearJuniorCompleted':id==='junior'?'juniorCollegeOneYear':'highSchoolNoFourYearCollege',intendsCollege:id==='college'||id==='junior',enrollment:id==='college'||id==='junior'?{date:'2026-09-01',basis:'Q-rem-Sept1'}:null} as USAcademicRecord]));
 return {version:1,years:{2026:{year:2026,draft:{prospects,talks:{signed:{status:'signed',signedOn:'2026-07-15'},'still-rights':{status:'refused'}}},evidence:{academics}}}} as unknown as USRecruitmentCalendar;
}
it('reviews unsigned students from actual Q-rem enrollment and excludes prior signings without mutating the archive',()=>{
 const source=archive(),before=JSON.stringify(source),rows=assessUSReturningDraftCandidates(source,'2027-07-11',new Set(['released']));
 const byId=Object.fromEntries(rows.map(r=>[r.playerId,r]));
 expect(byId.college).toMatchObject({status:'notEligible',yearsRemaining:3,eligibility:{academic:'fourYearEnrolled'}});
 expect(byId.junior).toMatchObject({status:'eligible',yearsRemaining:1});
 expect(byId.graduate).toMatchObject({status:'eligible',yearsRemaining:0});
 expect(byId.signed!.status).toBe('signed');expect(byId.released!.status).toBe('signed');
 expect(byId.missing!.status).toBe('missingAcademicRecord');expect(byId['still-rights']!.status).toBe('rightsActive');
 expect(JSON.stringify(source)).toBe(before);expect(assessUSReturningDraftCandidates(JSON.parse(before),'2027-07-11',new Set(['released']))).toEqual(rows);
});
it('uses completed school years and original birthdays instead of granting annual reentry automatically',()=>{
 const source=archive();
 expect(assessUSReturningDraftCandidates(source,'2029-07-11',new Set()).find(r=>r.playerId==='college')).toMatchObject({status:'eligible',yearsRemaining:1,eligibility:{academic:'fourYearJuniorCompleted'}});
});
