import {it,expect} from 'vitest';
import {initialMajorOffer,initialVeteranYears} from '../src/leagues/us/initial-contracts';
import {developmentClass} from '../src/leagues/us/player-supply';
import type {USProfessionalRecord} from '../src/leagues/us/personnel';
const player=developmentClass('offer',2020,0)[0]!;
const history=(days:number[]):USProfessionalRecord=>({signedAge:20,professionalSeasons:[],majorContractStartYears:[],service:days.map((days,n)=>({year:2020+n,days,basis:'recorded'})),hasMajorExperience:true,continuousClubSince:2020});
it('uses the source age boundaries for all six-service-year initial veterans',()=>{
 expect([30,31,32,33,34,35,36,40].map(initialVeteranYears)).toEqual([4,4,3,3,2,2,1,1]);
 for(const age of [31,32,34,36]){
  const p={...player,birthday:`${2026-age}-01-01`,proSince:2020,scouting:{...player.scouting,current:60}};
  const r=initialMajorOffer(p,history([172,172,172,172,172,172]),2026,null);
  expect(r.years).toBe(initialVeteranYears(age));expect(r.salaries).toEqual(Array.from({length:r.years},(_,n)=>({year:2026+n,majorUSD:15_000_000})));
 }
});
it('requires evidence of arbitration history and applies the approved price bands',()=>{
 const p={...player,proSince:2020,scouting:{...player.scouting,current:60}},career=history([172,172,172,0,0,0]);
 expect(()=>initialMajorOffer(p,career,2026,null)).toThrow();
 expect(initialMajorOffer(p,career,2026,{yearIndex:0,superTwo:false}).salaries).toEqual([{year:2026,majorUSD:4_500_000}]);
 expect(initialMajorOffer(p,career,2026,{yearIndex:1,superTwo:true}).salaries[0]!.majorUSD).toBe(6_000_000);
 expect(initialMajorOffer(p,history([0,0,0,0,0,172]),2026,null)).toMatchObject({kind:'preArbitration',years:1,salaries:[{year:2026,majorUSD:780000}]});
});
it('retains the estimate label and rejects missing seasons rather than assuming zero service',()=>{
 const p={...player,proSince:2020},career=history([172,172,172,172,172,172]);career.service[0]!.basis='bootstrapEstimate';
 expect(initialMajorOffer(p,career,2026,null).estimatedService).toBe(true);
 career.service.pop();expect(()=>initialMajorOffer(p,career,2026,null)).toThrow();
});
