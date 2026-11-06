import {expect,it} from 'vitest';
import {usRule5Date,usRule5Eligibility,usRule5Participants,usRule5ActiveRestriction,validateUSRule5Protection} from '../src/leagues/us/rule5-rules';
const facts={birthday:'2003-06-10',firstSignedOn:'2022-07-15',meeting:usRule5Date(2026),firstSeasonEndedOn:'2022-09-28',previouslyEligible:false,outrighted:false,sameClubResignedWithinYear:false,voluntarilyExposed:false};
it('uses the preceding June5 age, not age on signing, and counts selection meetings',()=>{
 expect(usRule5Date(2026)).toBe('2026-12-09');expect(usRule5Date(2027)).toBe('2027-12-08');
 expect(usRule5Eligibility(facts)).toMatchObject({eligible:true,ageOnJune5:18,requiredMeetings:5,earliestEligibleYear:2026});
 expect(usRule5Eligibility({...facts,meeting:usRule5Date(2025)}).eligible).toBe(false);
 expect(usRule5Eligibility({...facts,birthday:'2003-06-05',meeting:usRule5Date(2025)})).toMatchObject({eligible:true,ageOnJune5:19,requiredMeetings:4});
 expect(usRule5Eligibility({...facts,firstSignedOn:'2022-01-15'}).ageOnJune5).toBe(17);
});
it('defers first contracts after all seasons and exposes missing evidence only at the boundary',()=>{
 expect(usRule5Eligibility({...facts,firstSignedOn:'2022-11-18'})).toMatchObject({eligible:false,earliestEligibleYear:2027});
 expect(usRule5Eligibility({...facts,firstSeasonEndedOn:undefined})).toMatchObject({eligible:'unknown',reason:'firstSeasonEvidence',earliestEligibleYear:2026,latestEligibleYear:2027});
 expect(usRule5Eligibility({...facts,firstSeasonEndedOn:undefined,meeting:usRule5Date(2027)}).eligible).toBe(true);
 expect(usRule5Eligibility({...facts,firstSignedOn:'2022-12-20'})).toMatchObject({eligible:false,earliestEligibleYear:2027,latestEligibleYear:2027});
 for(const key of ['previouslyEligible','outrighted','sameClubResignedWithinYear','voluntarilyExposed'] as const)expect(usRule5Eligibility({...facts,meeting:usRule5Date(2023),[key]:true}).eligible).toBe(true);
});
it('keeps38-player protection distinct from active affiliates and applies approved expansion entry',()=>{
 const owned=Array.from({length:80},(_,i)=>`p${i}`),p={major:owned.slice(0,40),minor:owned.slice(40,78)};
 expect(()=>validateUSRule5Protection(p,owned)).not.toThrow();expect(()=>validateUSRule5Protection({...p,minor:[...p.minor,'p78']},owned)).toThrow();expect(()=>validateUSRule5Protection({...p,minor:['p0']},owned)).toThrow();
 expect(usRule5Participants(['old','user','cpu'],['user','cpu'],2026,'afterMinors',2026)).toEqual(['old']);
 expect(usRule5Participants(['old','user','cpu'],['user','cpu'],2026,'afterMinors',2027)).toEqual(['old','user','cpu']);
 expect(usRule5Participants(['old','user','cpu'],['user','cpu'],2026,'immediate',2026)).toHaveLength(3);
});
it('requires the full first season and actual90 active days, carrying injury-shortened years forward',()=>{
 const input={selectedOn:usRule5Date(2026),date:'2027-08-01',firstMajorSeasonClosing:'2027-09-27',activeDays:{2027:100}};
 expect(usRule5ActiveRestriction(input)).toBe(true);expect(usRule5ActiveRestriction({...input,date:'2027-09-28'})).toBe(false);
 expect(usRule5ActiveRestriction({...input,date:'2028-05-01',activeDays:{2027:40,2028:49}})).toBe(true);expect(usRule5ActiveRestriction({...input,date:'2028-05-02',activeDays:{2027:40,2028:50}})).toBe(false);
});
