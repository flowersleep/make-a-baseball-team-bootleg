import {expect,it} from 'vitest';
import {usSalaryCutCompensation} from '../src/leagues/us/live-compensation';
import {competitiveBalanceTax} from '../src/leagues/us/contracts';
import {usReserveSalaryFloors} from '../src/leagues/us/annual-contracts';
import type {USDContract} from '../src/leagues/us/personnel';
const contract=(salaries:number[],bonus=0):USDContract=>({clubId:'club',kind:'major',signedYear:2026,signedOn:'2025-11-10',majorSalaryGuaranteed:true,signingBonusUSD:bonus,noTrade:false,waivedExpansionProtection:false,salaries:salaries.map((majorUSD,n)=>({year:2026+n,majorUSD,minorWeeklyUSD:0,minorAnnualUSD:127100}))});
it('records adjusted salary-cut compensation separately from paid cash, with prorated signing bonuses',()=>{
 const facts={actualBaseballEarningsUSD:900000,salaryDeductionsRestoredUSD:100000};
 expect(usSalaryCutCompensation(contract([1000000],200000),2026,facts)).toMatchObject({majorUSD:1200000,minorAnnualUSD:1000000,basis:'CBA-VI(B)'});
 expect(usSalaryCutCompensation(contract([1000000,1200000],300000),2027,facts)).toMatchObject({majorUSD:1350000,minorAnnualUSD:1000000});
 const row=usSalaryCutCompensation(contract([1000000,1000000,1000000],1),2026,facts);expect(row.majorUSD).toBeCloseTo(1000000+1/3);expect(usReserveSalaryFloors({previousMajorUSD:row.majorUSD,twoYearsPriorMajorUSD:null,previousMinorUSD:row.minorAnnualUSD}).majorUSD).toBe(800001);
});
it('uses AAV for an impermissibly declining multi-year rate and does not inflate a high minor rate with bonuses',()=>{
 const c=contract([10000000,1000000],400000),facts={actualBaseballEarningsUSD:4000000,salaryDeductionsRestoredUSD:0};
 expect(usSalaryCutCompensation(c,2027,facts).majorUSD).toBe(5700000);
 c.salaries[1]!.minorAnnualUSD=800000;expect(usSalaryCutCompensation(c,2027,facts).minorAnnualUSD).toBe(800000);
 expect(()=>usSalaryCutCompensation(c,2027,{...facts,actualBaseballEarningsUSD:-1})).toThrow();
});
it('gives the second surcharge discount only to first-time CBT payors, even if last year was below that surcharge',()=>{
 expect(competitiveBalanceTax(290000000,0,0).surcharge).toBe(2400000+2550000);
 expect(competitiveBalanceTax(290000000,1,0).surcharge).toBe(2400000+2700000);
});
