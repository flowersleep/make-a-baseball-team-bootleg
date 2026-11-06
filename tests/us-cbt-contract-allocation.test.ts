import {expect,it} from 'vitest';
import {reconcileUSCBTAssignor,usCBTSeasonFraction,valueUSAssignedGuaranteedCBT,valueUSNewGuaranteedCBT} from '../src/leagues/us/cbt-contract-allocation';
import type {USDContract} from '../src/leagues/us/personnel';
const window={opening:'2026-03-26',closing:'2026-09-27'};
const contract=(bonus=5000000):USDContract=>({clubId:'old',kind:'major',signedYear:2026,signedOn:'2026-06-27',majorSalaryGuaranteed:true,signingBonusUSD:bonus,noTrade:false,waivedExpansionProtection:false,salaries:[10000000,20000000,30000000].map((majorUSD,i)=>({year:2026+i,majorUSD,minorWeeklyUSD:0,minorAnnualUSD:127100}))});
it('uses the actual first paid championship fraction for a late guaranteed contract in every covered year',()=>{
 const c=contract(),before=structuredClone(c),v=valueUSNewGuaranteedCBT(c,window,'2026-06-27');
 expect(usCBTSeasonFraction(window,'2026-06-27','2026-09-27')).toBe(0.5);
 expect(v).toMatchObject({guaranteedYears:2.5,baseUSD:55000000,signingBonusUSD:5000000,aavUSD:24000000,salaryByYear:{2026:12000000,2027:24000000,2028:24000000}});
 expect(Object.values(v.salaryByYear).reduce((n,x)=>n+x,0)).toBe(60000000);expect(c).toEqual(before);
 expect(valueUSNewGuaranteedCBT(JSON.parse(JSON.stringify(c)),window,'2026-06-27')).toEqual(v);
});
it('starts the assignee on the next calendar day and recalculates remaining AAV without paying the old bonus twice',()=>{
 const c={...contract(6000000),signedOn:'2026-01-01'},v=valueUSAssignedGuaranteedCBT(c,'2026-06-26',window)!;
 expect(v).toMatchObject({scope:'assignment',guaranteedYears:2.5,signingBonusUSD:0,aavUSD:22000000,salaryByYear:{2026:11000000,2027:22000000,2028:22000000}});
 expect(valueUSAssignedGuaranteedCBT(c,'2026-12-31',window)).toMatchObject({guaranteedYears:2,aavUSD:25000000,salaryByYear:{2027:25000000,2028:25000000}});
 expect(valueUSAssignedGuaranteedCBT({...c,salaries:[c.salaries[0]!] },'2026-09-27',window)).toBeNull();
 expect(valueUSAssignedGuaranteedCBT(c,'2026-03-01',window)!.salaryByYear).toEqual({2026:20000000,2027:20000000,2028:20000000});
});
it('splits an assignor undercharge across remaining guaranteed fractions, preserving cash as separate evidence',()=>{
 const f={paidUSD:15000000,allocatedUSD:5000000,priorYearWeights:{2026:0.5},remainingYearWeights:{2026:0.5,2027:1,2028:1},receiptId:'actual-compensation-and-tax'},before=structuredClone(f),r=reconcileUSCBTAssignor(f);
 expect(r).toMatchObject({kind:'undercharge',netPaidMinusAllocatedUSD:10000000,salaryAdjustmentsByYear:{2026:2000000,2027:4000000,2028:4000000}});expect(f).toEqual(before);
});
it('returns prior-year salary-base corrections instead of mislabelling an overcharge as a cash refund',()=>{
 const r=reconcileUSCBTAssignor({paidUSD:10000000,allocatedUSD:16000000,priorYearWeights:{2025:1,2026:0.5},remainingYearWeights:{2026:0.5,2027:1},receiptId:'paid-v-allocated'});
 expect(r).toMatchObject({kind:'overcharge',salaryAdjustmentsByYear:{2025:-4000000,2026:-2000000}});
 expect('taxRefundUSD'in r).toBe(false);expect('cashUSD'in r).toBe(false);
});
it('requires dated paid coverage and complete allocation evidence instead of filling historical gaps',()=>{
 expect(()=>valueUSNewGuaranteedCBT(contract(),window,'2026-06-26')).toThrow();
 expect(()=>valueUSNewGuaranteedCBT(contract(),window,'2026-10-01')).toThrow();
 expect(()=>valueUSAssignedGuaranteedCBT({...contract(),majorSalaryGuaranteed:false},'2026-07-01',window)).toThrow();
 expect(()=>reconcileUSCBTAssignor({paidUSD:1,allocatedUSD:0,priorYearWeights:{},remainingYearWeights:{},receiptId:'missing-years'})).toThrow();
 expect(()=>reconcileUSCBTAssignor({paidUSD:NaN,allocatedUSD:0,priorYearWeights:{},remainingYearWeights:{},receiptId:'missing-cash'})).toThrow();
});
