import {expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSProspectRanking,validateUSProspectRanking,usPPIInitialEligibility,usRookieEligibility,type USPPIEligibilityFacts} from '../src/leagues/us/prospect-ranking';
it('uses the inclusive official rookie and60-day PPI boundaries without confusing IL service with active days',()=>{
 const f:USPPIEligibilityFacts={rookie:{atBats:130,pitchingOuts:150,activeDays:45},priorServiceDays:60,internationalPoolExempt:false,extendedFreeAgent:false,preDebutMultiYearMajorContract:false,receiptId:'actual-registration'};
 expect(usPPIInitialEligibility(f)).toBe('eligible');expect(usPPIInitialEligibility({...f,priorServiceDays:61})).toBe('ineligible');
 expect(usRookieEligibility({...f.rookie,atBats:131})).toBe('ineligible');expect(usRookieEligibility({...f.rookie,pitchingOuts:151})).toBe('ineligible');expect(usRookieEligibility({...f.rookie,activeDays:46})).toBe('ineligible');
 expect(usPPIInitialEligibility({...f,rookie:{...f.rookie,activeDays:null}})).toBe('unknown');expect(usPPIInitialEligibility({...f,preDebutMultiYearMajorContract:true})).toBe('ineligible');
});
it('persists a public top100 and final draws while leaving missing career evidence unresolved',()=>{
 const raw=developmentClass('ranking',2026,0).find(p=>p.role==='SP')!,players=Object.fromEntries(Array.from({length:105},(_,i)=>{const id=`p${i}`;return [id,{...structuredClone(raw),id,status:'active' as const,teamId:'club'}]}));
 const fact:USPPIEligibilityFacts={rookie:{atBats:0,pitchingOuts:0,activeDays:0},priorServiceDays:0,internationalPoolExempt:false,extendedFreeAgent:false,preDebutMultiYearMajorContract:false,receiptId:'first-entry-known-none'};
 const facts=Object.fromEntries(Object.keys(players).map(id=>[id,structuredClone(fact)]));facts.p104!.rookie.activeDays=null;
 const input={seed:'ranking',year:2026,publishedOn:'2026-03-25',openingDate:'2026-03-26',players,facts},out=createUSProspectRanking(input);
 expect(out.rows).toHaveLength(100);expect(out.unresolved).toEqual(['p104']);validateUSProspectRanking(JSON.parse(JSON.stringify(out)));
 expect(createUSProspectRanking(JSON.parse(JSON.stringify(input)))).toEqual(out);
 for(const p of Object.values(players))p.hidden.potential={command:80};
 expect(createUSProspectRanking(input)).toEqual(out);const corrupt=structuredClone(out);corrupt.rows[0]!.draw=0;expect(()=>validateUSProspectRanking(corrupt)).toThrow();
 expect(()=>createUSProspectRanking({...input,publishedOn:'2026-03-26'})).toThrow();
});
