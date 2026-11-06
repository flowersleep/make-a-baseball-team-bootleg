import {expect,it} from 'vitest';
import {usAmateurClosedPeriodStarts,usAmateurLastSigningDate,usDraftAndFollowWindow,mayReselectUSUnsignedProspect} from '../src/leagues/us/amateur-deadlines';
it('uses the announced ordinary deadline and excludes the next closed period start date',()=>{
 const facts={selected:true,collegeEligibilityExhausted:false,ordinaryDeadline:'2026-07-27',nextDraftDate:'2027-07-11',ineligibleFrom:null};
 expect(usAmateurClosedPeriodStarts(facts.nextDraftDate)).toBe('2027-07-04');
 expect(usAmateurLastSigningDate(facts)).toBe('2026-07-27');
 expect(usAmateurLastSigningDate({...facts,collegeEligibilityExhausted:true})).toBe('2027-07-03');
 expect(usAmateurLastSigningDate({...facts,selected:false,ineligibleFrom:'2026-09-01'})).toBe('2026-08-31');
 expect(usAmateurLastSigningDate({...facts,selected:false})).toBe('2027-07-03');
});
it('does not fabricate draft-and-follow or same-club reselection consent',()=>{
 const f={round:11,unsignedAtOrdinaryDeadline:true,attendedFallAndSpringJuniorCollege:true,seasonEndedOn:'2027-05-25',nextDraftDate:'2027-07-11'};
 expect(usDraftAndFollowWindow(f)).toEqual({from:'2027-05-26',through:'2027-07-03'});
 expect(usDraftAndFollowWindow({...f,round:10})).toBeNull();expect(usDraftAndFollowWindow({...f,attendedFallAndSpringJuniorCollege:false})).toBeNull();
 expect(mayReselectUSUnsignedProspect(['old'],'old',[])).toBe(false);expect(mayReselectUSUnsignedProspect(['old'],'new',[])).toBe(true);expect(mayReselectUSUnsignedProspect(['old'],'old',['old'])).toBe(true);
});
