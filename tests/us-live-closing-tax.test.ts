import {expect,it} from 'vitest';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import type {USGameState} from '../src/leagues/us/state';
import type {USDContract} from '../src/leagues/us/personnel';
type Winter=Extract<USGameState,{phase:'offseason'}>;
// Financial-unit fixture only: not a playable or loadable league save.
const fixture=(c:USDContract,year=2026):Winter=>({year,clubs:[{id:'club'}],closingContracts:{p:c},closingSeason:{registration:{opening:`${year}-03-26`,closing:`${year}-09-27`}},records:{budget:{ownership:{players:{p:{events:[]}}},forecasts:[],actuals:[]},completedSeasons:[{year,payrollReceipt:{players:{p:{majorUSD:500000,minorSplitUSD:50000,minorT0USD:30000}}}}]}} as unknown as Winter);
const contract=(changes:Partial<USDContract>={}):USDContract=>({clubId:'club',kind:'major',signedYear:2026,signedOn:'2026-06-27',salaries:[2026,2027,2028].map((year,i)=>({year,majorUSD:(i+1)*10000000,minorWeeklyUSD:0,minorAnnualUSD:127100})),signingBonusUSD:5000000,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false,...changes});
it('uses only Major UPC earnings after a midseason minor-to-major selection',()=>{
 const c=contract({majorSalaryGuaranteed:false,signingBonusUSD:0}),s=fixture(c);
 expect(closingUSLiveCBT(s).club!.salaryValueUSD).toBe(550000);
});
it('retains a midseason guaranteed AAV across JSON resume and the following contract year',()=>{
 const c=contract(),s=fixture(c),before=JSON.stringify(s),first=closingUSLiveCBT(s).club!;
 expect(first.salaryValueUSD).toBe(12000000);expect(first.contractValues![0]!.valuation!.aavUSD).toBe(24000000);expect(JSON.stringify(s)).toBe(before);
 const next=fixture(c,2027);next.records.budget!.actuals=[{year:2026,cbt:{club:JSON.parse(JSON.stringify(first))}} as never];
 expect(closingUSLiveCBT(next).club!.salaryValueUSD).toBe(24000000);
 // Re-evaluating the same closing season does not increment the tax streak twice.
 const alreadySettled=fixture(c);alreadySettled.records.budget!.actuals=[{year:2026,cbt:{club:first}} as never];
 expect(closingUSLiveCBT(alreadySettled)).toEqual({club:first});
});
it('does not silently drop released salary or invent an assignment allocation from the closing roster',()=>{
 const missing=fixture(contract());delete missing.closingContracts.p;expect(()=>closingUSLiveCBT(missing)).toThrow();
 const moved=fixture(contract());moved.records.budget!.ownership.players.p!.events=[{date:'2026-07-01',fromClub:'old',toClub:'club'} as never];expect(()=>closingUSLiveCBT(moved)).toThrow();
 const unknownPrior=fixture(contract(),2027);expect(()=>closingUSLiveCBT(unknownPrior)).toThrow();
});
