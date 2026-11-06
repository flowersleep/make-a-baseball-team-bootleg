import {expect,it} from 'vitest';
import {createUSCashLedger,recordUSCashAdjustments,recordUSCashSettlement,roundUSCashAdjustment,usCashBalance,validateUSCashLedger} from '../src/leagues/us/cash-ledger';
import {seasonEconomy} from '../src/leagues/us/economy';
it('posts exact-share evidence once and nets the same payment out of annual settlement',()=>{
 let book=createUSCashLedger(Object.fromEntries(['a','b','c'].map(id=>[id,{date:'2026-01-01',usd:1000,receiptId:'capital',basis:'approvedInitialCapital' as const}])));
 const rows=[{id:'tax',clubId:'a',date:'2027-07-04',kind:'draftPoolTax' as const,exactUSD:-7.5,usd:-8,receiptId:'pool-2026'},...['b','c'].map(id=>({id:'share-'+id,clubId:id,date:'2027-07-04',kind:'draftPoolDistribution' as const,exactUSD:3.75,usd:4,receiptId:'pool-2026'}))];
 book=recordUSCashAdjustments(book,rows);expect([usCashBalance(book,'a'),usCashBalance(book,'b')]).toEqual([992,1004]);
 for(const club of ['a','b','c']){
  const own=rows.filter(r=>r.clubId===club);
  const net=own.reduce((n,r)=>n+r.usd,0);
  book=recordUSCashSettlement(book,{id:'year-'+club,clubId:club,year:2027,date:'2027-12-31',netUSD:net,includedPaymentIds:[],includedAdjustmentIds:own.map(r=>r.id),receiptId:'annual',basis:'observed-season'});
 }
 expect([usCashBalance(book,'a'),usCashBalance(book,'b'),usCashBalance(book,'c')]).toEqual([992,1004,1004]);
 validateUSCashLedger(JSON.parse(JSON.stringify(book)));
 expect(book.adjustments![0]!.exactUSD).toBe(-7.5);
 expect(()=>recordUSCashAdjustments(book,[{...rows[0]!,id:'late'}])).toThrow();
 const corrupt=structuredClone(book);corrupt.settlements[0]!.includedAdjustmentIds=[];expect(()=>validateUSCashLedger(corrupt)).toThrow();
 expect(roundUSCashAdjustment(-7.5)).toBe(-8);expect(roundUSCashAdjustment(7.5)).toBe(8);
});
it('separates pool receipts from commercial revenue and CBT without changing F1',()=>{
 const base={profile:'standard' as const,homeGames:81,attendance:1620000,payroll:125000000,minorPayroll:12000000,signingBonuses:0,tax:0,construction:0,postseasonNet:0};
 const before=seasonEconomy(base),after=seasonEconomy({...base,draftPoolTaxUSD:750000,draftPoolDistributionUSD:100000});
 expect(after.net-before.net).toBe(-650000);expect(after.expenses.tax).toBe(0);expect(after.expenses.draftPoolTax).toBe(750000);expect(after.revenue.draftPoolDistribution).toBe(100000);
 expect(after.revenue.gate).toBe(before.revenue.gate);expect(after.support).toBe(before.support);
});
