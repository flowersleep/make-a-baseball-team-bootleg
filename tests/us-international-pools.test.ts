import {it,expect} from 'vitest';
import {allocateUSInternationalPools,usQOInternationalPeriod} from '../src/leagues/us/international-pools';
import {chargeUSInternationalPool,remainingUSInternationalPool} from '../src/leagues/us/amateur-rules';
import type {USQOSigningReceipt} from '../src/leagues/us/qualifying-offers';
const clubs=Array.from({length:32},(_,i)=>({id:`club${i}`,previousCB:i%2?'A' as const:'B' as const,firstYear:i>=30}));
const signing=(id:string,date:string,toClub='club0'):USQOSigningReceipt=>({id,playerId:id,date,fromClub:'club9',toClub,kind:'major',guaranteeUSD:50000000,compensation:{draftYear:2026,awardBand:'afterCBB',penalty:{selectionRanks:[2],internationalUSD:500000}}});
it('keeps the DI1 baseline and redistributes simulated penalties without rounding away authority or cash creation',()=>{
 const a=allocateUSInternationalPools({year:2026,clubs,signings:[signing('a','2025-12-01'),signing('b','2026-01-14'),signing('later','2026-01-15')]});
 expect(a.penaltyReceiptIds).toEqual(['a','b']);expect(a.clubs.club0!.deductedUSD).toBe(1000000);
 expect(a.clubs.club30!.baseUSD).toBe(6679200);expect(a.clubs.club1!.baseUSD).toBe(7357100);
 expect(a.clubs.club1!.redistribution).toEqual({totalUSD:1000000,recipients:31});
 const sum=Object.values(a.clubs).reduce((n,c)=>n+c.pool.initialUSD,0),base=Object.values(a.clubs).reduce((n,c)=>n+c.baseUSD,0);expect(sum).toBeCloseTo(base,5);
 const p=a.clubs.club1!.pool,paid=chargeUSInternationalPool(p,Math.floor(p.initialUSD));expect(remainingUSInternationalPool(paid)).toBeGreaterThanOrEqual(0);expect(remainingUSInternationalPool(paid)).toBeLessThan(1);
 expect(()=>chargeUSInternationalPool(p,Math.ceil(p.initialUSD))).toThrow();
});
it('carries uncollectable penalties into later periods and anchors January15 to the next period',()=>{
 expect(usQOInternationalPeriod('2026-01-14')).toBe(2026);expect(usQOInternationalPeriod('2026-01-15')).toBe(2027);
 const a=allocateUSInternationalPools({year:2026,clubs,signings:[],priorCarry:{club0:10000000}});expect(a.clubs.club0!.pool.initialUSD).toBe(0);expect(a.clubs.club0!.carryUSD).toBe(1965100);
 const b=allocateUSInternationalPools({year:2027,clubs,signings:[],priorCarry:{club0:a.clubs.club0!.carryUSD}});expect(b.clubs.club0!.carryUSD).toBe(0);
});
