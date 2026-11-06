import {expect,it} from 'vitest';
import {createUSCashLedger,recordUSCashPayment,recordUSCashSettlement,recordUSCashTransfer,usCashBalance,validateUSCashLedger} from '../src/leagues/us/cash-ledger';
import {seasonEconomy} from '../src/leagues/us/economy';
import {createUSWinterCalendar,checkUSWinterCalendar,usWinterPayrollSlices} from '../src/leagues/us/winter-calendar';
import {createUSFixedFinancialPolicy} from '../src/leagues/us/financial-policy';
it('charges a cash bonus once across the year settlement, without hiding a forecast deficit',()=>{
 const initial=createUSCashLedger({club:{date:'2026-01-01',usd:70_000_000,receiptId:'approved-standard',basis:'approvedInitialCapital'}});
 const paid=recordUSCashPayment(initial,{id:'rookie-bonus',clubId:'club',date:'2026-07-11',usd:2_000_000,kind:'signingBonus',receiptId:'signed-contract',mandatory:false});
 expect(usCashBalance(paid,'club')).toBe(68_000_000);expect(usCashBalance(initial,'club')).toBe(70_000_000);
 const closed=recordUSCashSettlement(paid,{id:'settle-2026',clubId:'club',year:2026,date:'2026-12-31',netUSD:-75_000_000,includedPaymentIds:['rookie-bonus'],receiptId:'F-est-2026',basis:'F-est-budget-forecast'});
 expect(usCashBalance(closed,'club')).toBe(-5_000_000);validateUSCashLedger(JSON.parse(JSON.stringify(closed)));
 expect(()=>recordUSCashPayment(closed,{id:'extra',clubId:'club',date:'2027-01-15',usd:1,kind:'signingBonus',receiptId:'new-contract',mandatory:false})).toThrow();
 expect(()=>recordUSCashSettlement(closed,{...closed.settlements[0]!,id:'second-settlement'})).toThrow();
 const corrupted=structuredClone(closed);corrupted.settlements[0]!.deltaUSD-=2_000_000;expect(()=>validateUSCashLedger(corrupted)).toThrow();
});
it('continues the real 84-day source market across January and observes only outgoing employment before a signing',()=>{
 const actual=createUSWinterCalendar(2026,{kind:'observed',worldSeriesEndedOn:'2026-10-28'});
 expect(actual.marketOpens).toBe('2026-11-03');expect(actual.quietPeriodEnds).toBe('2026-11-02');expect(actual.roundDates).toHaveLength(16);expect(actual.marketCloses).toBe('2027-01-26');
 expect(checkUSWinterCalendar(actual)).toBe(true);expect(checkUSWinterCalendar({...actual,marketOpens:'2026-11-09'})).toBe(false);
 const quick=createUSWinterCalendar(2000,{kind:'bootstrap'});expect(quick.worldSeriesEndedOn).toBeNull();expect(quick.marketOpens).toBe('2000-11-09');
 expect(usWinterPayrollSlices('2026-12-29','2027-01-04')).toEqual([{year:2026,from:'2026-12-29',through:'2026-12-31'},{year:2027,from:'2027-01-01',through:'2027-01-03'}]);
 expect(usWinterPayrollSlices('2027-01-04','2027-01-04')).toEqual([]);
});
it('keeps B-fixed tax valuation separate from actual cash and never compounds by simulated year',()=>{
 const a=createUSFixedFinancialPolicy(1995,30),b=createUSFixedFinancialPolicy(2065,30),c=createUSFixedFinancialPolicy(2065,32);
 expect(a.benefits.extendedTotalUSD).toBe(b.benefits.extendedTotalUSD);expect(b.benefitsBasis).toBe('B-fixed-game-estimate');
 expect(b.benefits.benefitsPerClubUSD+b.benefits.preArbitrationPerClubUSD).toBeCloseTo(19367615.215,2);
 expect(c.benefits.benefitsPerClubUSD+c.benefits.preArbitrationPerClubUSD).toBeCloseTo(18157139.264,2);
});
it('transfers a Rule5 fee between clubs once and reconciles both annual accounts without making new cash',()=>{
 let cash=createUSCashLedger(Object.fromEntries(['a','b'].map(id=>[id,{date:'2026-01-01',usd:1000000,receiptId:id,basis:'approvedInitialCapital' as const}])));
 const t={id:'rule5-p',date:'2026-12-09',fromClub:'a',toClub:'b',usd:100000,kind:'rule5Major' as const,receiptId:'draft-p'};
 cash=recordUSCashTransfer(cash,t);expect(usCashBalance(cash,'a')).toBe(900000);expect(usCashBalance(cash,'b')).toBe(1100000);
 expect(()=>recordUSCashTransfer(cash,t)).toThrow();expect(()=>recordUSCashTransfer(cash,{...t,id:'overdraft',usd:900001})).toThrow();
 for(const club of ['a','b'])cash=recordUSCashSettlement(cash,{id:'year-'+club,clubId:club,year:2026,date:'2026-12-31',netUSD:club==='a'?-100000:100000,includedPaymentIds:[],includedTransferIds:[t.id],receiptId:'year-'+club,basis:'observed-season'});
 expect(usCashBalance(cash,'a')).toBe(900000);expect(usCashBalance(cash,'b')).toBe(1100000);validateUSCashLedger(JSON.parse(JSON.stringify(cash)));
 expect(()=>recordUSCashTransfer(cash,{...t,id:'late'})).toThrow();
 const base={profile:'standard' as const,homeGames:0,attendance:0,payroll:0,minorPayroll:0,signingBonuses:0,tax:0,construction:0,postseasonNet:0,phase:'preparation' as const};
 expect(seasonEconomy({...base,playerTransferIncomeUSD:100000,playerTransferExpenseUSD:24000}).net-seasonEconomy(base).net).toBe(76000);
});
