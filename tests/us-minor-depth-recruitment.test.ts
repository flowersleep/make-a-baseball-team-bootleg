import {expect,it} from 'vitest';
import {usArrivalFixture} from './fixtures/us-arrival';
import {inviteUSMinorDepthCandidates} from '../src/leagues/us/minor-depth-recruitment';
import type {USMinorFAMarket} from '../src/leagues/us/minor-free-agency';
it('V-depth invites only affordable existing candidates within a real vacancy and never bids for the user',()=>{
 const {s,signing}=usArrivalFixture(),id=signing.id;
 const market={vacancyPolicy:'V-depth',seed:s.seed,year:2027,openingDate:'2026-11-06',round:16,closed:false,userClubId:'user',continuation:{policy:'FA-D',openedOn:'2027-02-03',lastRoundOn:'2027-04-30',reopened:[]},budgets:{club:{},user:{}},order:[id],talks:{[id]:{id,offers:{},interest:{},price:{level:'AAA',weeklyUSD:1200,seasons:1,bonusUSD:0,terminationGuaranteeUSD:0}}},decisions:[]} as unknown as USMinorFAMarket;
 s.personnel.rights.user=[];const source=JSON.stringify(s.personnel),scale=(t:any,c:string,k:number)=>({...t.price,weeklyUSD:Math.max(1200,Math.round(1200*k))});
 const run=(m:USMinorFAMarket,fit=true)=>inviteUSMinorDepthCandidates(s.personnel,m,scale,()=>fit,(t,c,o)=>{t.offers[c]=o});
 run(market,false);expect(market.decisions).toEqual([]);
 const restored=JSON.parse(JSON.stringify(market));run(market);run(restored);expect(restored).toEqual(market);
 expect(market.talks[id]!.offers.club).toBeDefined();expect(market.talks[id]!.offers.user).toBeUndefined();expect(market.decisions).toHaveLength(1);
 run(market);expect(market.decisions).toHaveLength(1);expect(JSON.stringify(s.personnel)).toBe(source);
 const full=JSON.parse(JSON.stringify(restored));full.talks[id].offers={};full.talks[id].interest={};full.decisions=[];s.personnel.rights.club!.push(id);run(full);expect(full.decisions).toEqual([]);
});
