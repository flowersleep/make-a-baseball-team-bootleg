import {expect,it} from 'vitest';
import {createUSPayrollLedger,createUSPayrollClubCalendar,settleUSPayroll,type USPayrollAssignment} from '../src/leagues/us/payroll-ledger';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {quoteUSRule5SalaryShare} from '../src/leagues/us/rule5-salary-evidence';
import {attachUSRule5SalaryShares} from '../src/leagues/us/rule5-salary-observation';
import type {USMarketContext} from '../src/leagues/us/market-context';
import type {USRule5Pick} from '../src/leagues/us/rule5-session';
import type {USDContract} from '../src/leagues/us/personnel';
import {emptyUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
function fixture(major=false){
 const minor=createT0MinorPayrollCalendar(2026,'2026-03-26',{AAA:{opening:'2026-04-01',lastGame:'2026-09-20'},AA:{opening:'2026-04-01',lastGame:'2026-09-20'},'High-A':{opening:'2026-04-01',lastGame:'2026-09-20'},A:{opening:'2026-04-01',lastGame:'2026-09-20'},Rookie:{opening:'2026-06-01',lastGame:'2026-08-31'}}),calendar=createUSPayrollClubCalendar('2026-03-26','2026-09-27',minor);
 const ledger=createUSPayrollLedger(2026),a:USPayrollAssignment={clubId:'original',level:'AAA',firstSignedOn:'2020-01-15',contractKind:major?'major':'minor',majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:1500,majorSalaryGuaranteed:false,employment:'development'};
 ledger.through='2026-12-31';ledger.players.p=[{...a,from:'2026-01-01',through:'2026-12-31'}];
 const pay=settleUSPayroll(ledger,{original:calendar});
 const original:USDContract={clubId:'original',kind:'minor',signedYear:2026,signedOn:'2026-01-15',salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:1500},{year:2027,majorUSD:780000,minorWeeklyUSD:1600}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,majorSalaryGuaranteed:false};
 const selected:USDContract={...original,clubId:'selector',kind:'major',salaries:[{year:2027,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:1600}]};
 const pick:USRule5Pick={id:'p',phase:'major',fromClub:'original',toClub:'selector',date:'2026-12-09',round:1,feeUSD:100000,contractAtSelection:original};
 const s={date:'2027-03-14',personnel:{contracts:{p:selected}},records:{archives:[{year:2026,payroll:ledger,payrollReceipt:pay,regular:[{level:'MLB',date:'2026-03-26'},{level:'MLB',date:'2026-09-27'}]}]}} as unknown as USMarketContext;
 return {s,pick,ledger,pay,selected,a};
}
it('distinguishes a full Minor UPC season from actual prior Major UPC earnings',()=>{
 const minor=fixture();expect(quoteUSRule5SalaryShare(minor.s,minor.pick,'return','AAA').baseline).toEqual({kind:'minorUPC',originalWeeklyUSD:1600});
 const major=fixture(true);expect(quoteUSRule5SalaryShare(major.s,major.pick,'return','AAA').baseline).toEqual({kind:'priorMajorUPC',actualBaseballSalaryUSD:major.pay.players.p!.minorSplitUSD});
 expect(major.pay.players.p!.minorSplitUSD).not.toBe(780000);
 const restored=JSON.parse(JSON.stringify(major));expect(quoteUSRule5SalaryShare(restored.s,restored.pick,'return','AAA')).toEqual(quoteUSRule5SalaryShare(major.s,major.pick,'return','AAA'));
 const full=fixture(true),old=full.s.records.archives[0]!;
 full.s.records.completedSeasons=[{year:2026,scores:old.regular,payrollReceipt:full.pay,administration:{payroll:{...full.ledger,players:{}}},financialPayroll:{ledger:full.ledger,releasedObligations:[]}} as never];full.s.records.archives=[];
 expect(quoteUSRule5SalaryShare(JSON.parse(JSON.stringify(full.s)),full.pick,'return','AAA').baseline).toEqual({kind:'priorMajorUPC',actualBaseballSalaryUSD:full.pay.players.p!.minorSplitUSD});
});
it('does not turn missing or partial prior evidence into a salary estimate',()=>{
 for(const mutate of [(f:ReturnType<typeof fixture>)=>{delete f.pick.contractAtSelection},(f:ReturnType<typeof fixture>)=>{f.pay.complete=false},(f:ReturnType<typeof fixture>)=>{f.ledger.players.p![0]!.from='2026-04-01'},(f:ReturnType<typeof fixture>)=>{f.ledger.players.p![0]!.employment='unpaid'}]){
  const f=fixture();mutate(f);expect(()=>quoteUSRule5SalaryShare(f.s,f.pick,'return','AAA')).toThrow();
 }
});
it('observes only the executed transfer and fails closed for an unallocated later contract',()=>{
 const f=fixture(),share=quoteUSRule5SalaryShare(f.s,f.pick,'return','AAA'),book=emptyUSRosterTransactionBook(),contracts={p:{...f.selected,clubId:'original'}},assignments={p:{...f.a,clubId:'original',contractKind:'major' as const}};
 book.rule5Transfers={return:{requestId:'move',date:share.from,financialReceiptId:'cash',contract:f.selected,salaryShare:share}};
 attachUSRule5SalaryShares(assignments,contracts,book,'2027-03-14');expect((assignments.p as USPayrollAssignment).rule5Share).toEqual(share);
 attachUSRule5SalaryShares(assignments,contracts,book,'2027-03-13');expect((assignments.p as USPayrollAssignment).rule5Share).toBeUndefined();
 contracts.p.salaries=[{...contracts.p.salaries[0]!,majorUSD:900000}];expect(()=>attachUSRule5SalaryShares(assignments,contracts,book,'2027-03-14')).toThrow();
});
