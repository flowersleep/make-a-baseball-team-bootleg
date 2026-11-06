import {it,expect} from 'vitest';
import {generateUSResidency,q1AcademicQualification,createUSEntryEligibility,entryQualificationsMet,type USEntryEligibility} from '../src/leagues/us/entry-eligibility';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
it('R95 is reproducible, separates residency from birthplace and stays independent of identity/ability RNG',()=>{
 const results=['US','CA','PR','DO'].map(country=>{
  const draws=Array.from({length:10000},(_,i)=>generateUSResidency('r95','p'+i,country));
  const domestic=draws.filter(x=>x==='draftRegion').length/10000;
  expect(domestic).toBeGreaterThan(country==='DO'?0.03:0.93);expect(domestic).toBeLessThan(country==='DO'?0.07:0.97);
  expect(new Set(draws).size).toBe(2);return draws;
 });
 expect(results[0]).toEqual(results[1]);expect(results[1]).toEqual(results[2]);
 expect(generateUSResidency('r95','p0','US')).toBe(results[0]![0]);
});
it('maps the approved source pathways and rejects lost or unknown source tags',()=>{
 expect(q1AcademicQualification('high-school',18)).toBe('highSchoolNoFourYearCollege');
 expect(q1AcademicQualification('college-two-year',20)).toBe('juniorCollegeOneYear');
 expect(q1AcademicQualification('college-graduate',22)).toBe('fourYearJuniorCompleted');
 expect(q1AcademicQualification('college-early',20)).toBe('juniorCollegeOneYear');
 expect(q1AcademicQualification('college-early',21)).toBe('fourYearEnrolled');
 for(const source of ['overseas-return','overseas','independent','study-abroad'])expect(q1AcademicQualification(source,23)).toBe('highSchoolNoFourYearCollege');
 for(const source of ['','new-path'])expect(()=>q1AcademicQualification(source,22)).toThrow();
});
it('stores minimal fictional qualifications before N1 clears the Korean biography without modifying player data',()=>{
 const pool=developmentClass('entry-audit',2025,0),p=pool.find(p=>generateUSResidency('entry-audit',p.id,createUSIdentity('entry-audit',p.id).birthCountry)==='draftRegion')!;
 const before=JSON.stringify(p),identity=createUSIdentity('entry-audit',p.id),record=createUSEntryEligibility('entry-audit',p,identity,'2026-07-15');
 expect(entryQualificationsMet(record,p.birthday)).toBe(true);expect(JSON.stringify(p)).toBe(before);
 expect(Object.keys(record).sort()).toEqual(['academic','assessedOn','basis','residency','version']);
 applyUSIdentity(p,identity);expect(p.education.school).toBe('');expect(entryQualificationsMet(JSON.parse(JSON.stringify(record)),p.birthday)).toBe(true);
 expect(()=>createUSEntryEligibility('entry-audit',p,identity,'2026-07-15')).toThrow();
});
it('checks the college age boundary and the international birthday cutoff without declaring a contract signed',()=>{
 const r:USEntryEligibility={version:1,basis:'fictional-R95-Q1',residency:'draftRegion',academic:'fourYearEnrolled',assessedOn:'2026-07-15'};
 expect(entryQualificationsMet(r,'2005-07-15')).toBe(true);expect(entryQualificationsMet(r,'2005-07-16')).toBe(false);
 const i:USEntryEligibility={...r,residency:'internationalRegion',academic:'unknown',assessedOn:'2026-01-15'};
 expect(entryQualificationsMet(i,'2009-08-31')).toBe(true);expect(entryQualificationsMet(i,'2009-09-01')).toBe(false);
 expect(entryQualificationsMet({...i,academic:'highSchoolNoFourYearCollege'},'2009-08-31')).toBe(false);
});
