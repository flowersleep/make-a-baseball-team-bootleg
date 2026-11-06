import {expect,it} from 'vitest';
import {assessUSDraftPool} from '../src/leagues/us/amateur-rules';
import {accountUSDraftPool,allocateUSForfeitureRights,usDraftPoolAccountingDates} from '../src/leagues/us/draft-pool-accounting';
const assessment=(bonus:number)=>assessUSDraftPool([{id:'first',round:1,slotUSD:1000,outcome:'signed',bonusUSD:bonus}]);
const base=()=>({seed:'pool',sourceYear:2026,ordinaryDeadline:'2026-07-27',nextDraftDate:'2027-07-11',clubs:[{id:'excess',wins:50,losses:112,commercialRevenueUSD:100,payee:false,assessment:assessment(1080)},{id:'a',wins:60,losses:102,commercialRevenueUSD:100,payee:true,assessment:assessment(1000)},{id:'b',wins:90,losses:72,commercialRevenueUSD:200,payee:true,assessment:assessment(1000)},{id:'new',wins:null,losses:null,commercialRevenueUSD:null,payee:true,assessment:assessment(1000)}]});
it('saves the first Wednesday draw then revokes a later over-budget recipient in the next closed period',()=>{
 const i=base(),dates=usDraftPoolAccountingDates(i.ordinaryDeadline,i.nextDraftDate);expect(dates).toEqual({initial:'2026-07-29',final:'2027-07-04'});
 const initial=accountUSDraftPool({...i,date:dates.initial,stage:'initial'}),winner=initial.rights[0]!.toClub;
 i.clubs.find(c=>c.id===winner)!.assessment=assessment(1010);
 const final=accountUSDraftPool({...i,date:dates.final,stage:'final',initial:JSON.parse(JSON.stringify(initial))});
 expect(final.revoked).toEqual([initial.rights[0]!.id]);expect(final.rights[0]!.toClub).not.toBe(winner);expect(final.tax!.totalTaxCents).toBe(6750);expect(final.tax!.recipients).not.toContain(winner);
 expect(accountUSDraftPool({...i,date:dates.final,stage:'final',initial})).toEqual(final);
 expect(()=>accountUSDraftPool({...i,date:'2027-07-03',stage:'final',initial})).toThrow();
});
it('carries overlapping future first-round losses without losing either award',()=>{
 const i=base();i.clubs[0]!.assessment=assessment(1200);
 const first=accountUSDraftPool({...i,date:'2026-07-29',stage:'initial'}),final=accountUSDraftPool({...i,date:'2027-07-04',stage:'final',initial:first});
 const j={...base(),sourceYear:2027,ordinaryDeadline:'2027-07-27',nextDraftDate:'2028-07-11'};
 const next=accountUSDraftPool({...j,date:usDraftPoolAccountingDates(j.ordinaryDeadline,j.nextDraftDate).initial,stage:'initial'}),last=accountUSDraftPool({...j,date:'2028-07-04',stage:'final',initial:next});
 expect(allocateUSForfeitureRights([last,final]).map(r=>[r.sourceYear,r.draftYear,r.round])).toEqual([[2026,2027,1],[2026,2028,1],[2027,2029,1]]);
});
