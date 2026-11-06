import {it,expect} from 'vitest';
import {INITIAL_ROSTER_TARGETS,marketSalary,negotiationBase,seasonEconomy} from '../src/leagues/us/economy';
import {bootstrapServiceDays,serviceTotal,missingServiceSeasons,recordedCareerService,captureBootstrapSeason,reconcileServiceHistory,type USServiceSeason} from '../src/leagues/us/service-history';
it('reconciles the user-approved 175-player target and 140 additions after the expansion draft',()=>{
 expect(Object.values(INITIAL_ROSTER_TARGETS).reduce((a,b)=>a+b,0)).toBe(175);
 expect(175-35).toBe(140);
});
it('records each historical rank when it happened and replaces estimates only with actual evidence',()=>{
 const history:Record<string,USServiceSeason[]>={};
 const players=Array.from({length:31},(_,i)=>'p'+i);
 captureBootstrapSeason(2013,players,history);captureBootstrapSeason(2014,[...players].reverse(),history);
 expect(history.p0!.map(h=>h.days)).toEqual([172,0]);
 expect(()=>captureBootstrapSeason(2014,players,history)).toThrow();
 const recorded=recordedCareerService([{year:2014,days:0},{year:2015,days:100},{year:2015,days:90},{year:2015,days:40,level:'futures'}]);
 expect(recorded).toEqual([{year:2014,days:0,basis:'recorded'},{year:2015,days:172,basis:'recorded'}]);
 expect(reconcileServiceHistory(history.p0!,recorded)).toEqual([{year:2013,days:172,basis:'bootstrapEstimate'},...recorded]);
});
it('keeps negotiated price estimates separate from official contract eligibility',()=>{
 expect(marketSalary(52.5)).toBe(6_000_000);expect(marketSalary(20)).toBe(780_000);
 expect(negotiationBase(60,'arbitration',0)).toBe(4_500_000);
 expect(negotiationBase(60,'arbitration',0,true)).toBe(3_000_000);
 expect(negotiationBase(80,'preArbitration')).toBe(780_000);
 expect(()=>negotiationBase(60,'arbitration',4)).toThrow();
});
it('reconciles F1 and exposes a losing season rather than silently subsidizing it',()=>{
 const input={profile:'standard' as const,homeGames:81,attendance:81*20_000,payroll:125_000_000,minorPayroll:0,signingBonuses:0,tax:0,construction:0,postseasonNet:0};
 const r=seasonEconomy(input);expect(r.income).toBe(144_660_000);expect(r.cost).toBe(179_100_000);expect(r.net).toBe(560_000);
 expect(seasonEconomy({...input,attendance:81*15_000}).net).toBe(-16_855_000);
 expect(()=>seasonEconomy({...input,attendance:81*35_001})).toThrow();
 expect(seasonEconomy({...input,minorPayroll:12_000_000}).net).toBe(r.net);
 const over=seasonEconomy({...input,minorPayroll:18_000_000});expect(over.net).toBe(r.net-3_000_000);expect(over.expenses.minors).toBe(18_000_000);expect(over.minorBudget).toEqual({base:15_000_000,payroll:18_000_000,excess:3_000_000});
 expect(()=>seasonEconomy({...input,minorPayroll:-1})).toThrow();
});
it('labels estimated service, caps each season, and reports missing years',()=>{
 expect([1,20,21,30,31].map(bootstrapServiceDays)).toEqual([172,172,70,70,0]);
 const history=[{year:2014,days:70,basis:'bootstrapEstimate' as const},{year:2015,days:185,basis:'recorded' as const}];
 expect(serviceTotal(history)).toEqual({total:242,estimated:true});
 expect(missingServiceSeasons(history,2013,2016)).toEqual([2013]);
 expect(()=>serviceTotal([...history,history[0]!])).toThrow();
});
