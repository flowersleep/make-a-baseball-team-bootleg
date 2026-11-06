import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar,salaryT0MinorPlayer} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollLedger,createUSPayrollClubCalendar,recordUSPayrollDay,recordUSPayrollPayment,recordUSPreRosterContractPay,settleUSPayroll,payrollAssignment,offseasonUSMinorPayrollAssignment,validateUSPayrollLedger,type USPayrollAssignment,type USPayrollClubCalendar} from '../src/leagues/us/payroll-ledger';
import type {MinorLevel} from '../src/leagues/us/types';
import type {USDContract} from '../src/leagues/us/personnel';
import {recordUSWinterOnlyCompensation} from '../src/leagues/us/live-compensation';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
const dates={AAA:{opening:'2026-04-01',lastGame:'2026-09-20'},AA:{opening:'2026-04-01',lastGame:'2026-09-20'},'High-A':{opening:'2026-04-01',lastGame:'2026-09-20'},A:{opening:'2026-04-01',lastGame:'2026-09-20'},Rookie:{opening:'2026-06-01',lastGame:'2026-08-31'}};
const minor=createT0MinorPayrollCalendar(2026,'2026-03-26',dates);
const calendar:USPayrollClubCalendar={majorOpening:'2026-03-26',majorClosing:'2026-09-27',minor,minorSplitDenominatorDays:{AAA:173,AA:173,'High-A':173,A:173,Rookie:153}};
const base=(changes:Partial<USPayrollAssignment>={}):USPayrollAssignment=>({clubId:'club',level:'MLB',firstSignedOn:'2020-07-15',contractKind:'major',majorUSD:780_000,minorAnnualUSD:127100,minorWeeklyUSD:0,majorSalaryGuaranteed:false,employment:'active',...changes});
it('pays a full actual major calendar rather than truncating salaries at the 172-day service cap',()=>{
 const ledger=createUSPayrollLedger(2026);
 for(let d=ledger.opening;d<=ledger.closing;d=addCalendarDays(d,1))recordUSPayrollDay(ledger,d,{major:base(),option:base({level:'AAA'}),guaranteed:base({level:'AAA',majorUSD:15_000_000,majorSalaryGuaranteed:true}),minor:base({contractKind:'minor',level:'AA',minorAnnualUSD:0,minorWeeklyUSD:1040})});
 const receipt=settleUSPayroll(ledger,{club:calendar});
 expect(receipt.complete).toBe(true);expect(receipt.players.major!.majorUSD).toBe(780_000);expect(receipt.players.option!.minorSplitUSD).toBe(127100);expect(receipt.players.guaranteed).toMatchObject({majorUSD:15_000_000,minorSplitUSD:0,minorT0USD:0});
 expect(receipt.players.minor!.minorT0USD).toBe(salaryT0MinorPlayer(minor,'2020-07-15','AA','minor',1040).usd);
 expect(receipt.clubs.club!.minorPayrollUSD).toBe(Math.round((127100+receipt.players.minor!.minorT0USD)*100)/100);expect(receipt.clubs.club!.m2ExcessUSD).toBe(0);
 expect(ledger.players.major).toHaveLength(1);
});
it('records promotions and contract-rate changes on their real dates and survives JSON resume',()=>{
 const ledger=createUSPayrollLedger(2026);let live=ledger;
 for(let d=ledger.opening;d<=ledger.closing;d=addCalendarDays(d,1)){
  recordUSPayrollDay(live,d,{p:base({level:d<'2026-07-01'?'AA':'MLB',majorUSD:d<'2026-07-01'?780000:1_000_000})});
  if(d==='2026-06-30')live=JSON.parse(JSON.stringify(live));
 }
 const p=settleUSPayroll(live,{club:calendar}).players.p!;
 const majorDays=Math.round((Date.parse('2026-09-27')-Date.parse('2026-07-01'))/86400000)+1;
 expect(p.majorUSD).toBe(Math.round(1_000_000*majorDays/186*100)/100);expect(p.minorSplitUSD).toBe(Math.round(127100*91/173*100)/100);expect(live.players.p).toHaveLength(2);
});
it('keeps September receipts provisional and separates dated bonus, termination and postseason cash',()=>{
 const ledger=createUSPayrollLedger(2026);for(let d=ledger.opening;d<='2026-09-27';d=addCalendarDays(d,1))recordUSPayrollDay(ledger,d,{p:base()});
 recordUSPayrollPayment(ledger,{id:'bonus',playerId:'p',clubId:'club',date:'2026-07-01',kind:'signingBonus',usd:1_000_000});recordUSPayrollPayment(ledger,{id:'late',playerId:'p',clubId:'club',date:'2026-11-01',kind:'postseason',usd:2_000_000});
 const receipt=settleUSPayroll(ledger,{club:calendar});expect(receipt.complete).toBe(false);expect(receipt.players.p!.signingBonusUSD).toBe(1_000_000);expect(receipt.players.p!.postseasonUSD).toBe(0);expect(receipt.clubs.club!.economyMajorPayrollUSD).toBe(780000);
 expect(()=>recordUSPayrollPayment(ledger,{id:'bonus',playerId:'p',clubId:'club',date:'2026-07-01',kind:'signingBonus',usd:1})).toThrow();
});
it('refuses legacy unknown guarantees, missing minor denominators and duplicate day writes',()=>{
 const c:USDContract={clubId:'club',kind:'major',signedYear:2026,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:0,minorAnnualUSD:127100}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false};
 expect(()=>payrollAssignment(c,2026,'2020-07-15','AAA','active')).toThrow();c.majorSalaryGuaranteed=false;expect(payrollAssignment(c,2026,'2020-07-15','AAA','active').majorSalaryGuaranteed).toBe(false);
 const l=createUSPayrollLedger(2026);for(let d=l.opening;d<='2026-04-01';d=addCalendarDays(d,1))recordUSPayrollDay(l,d,{p:base({level:'AAA'})});
 const before=JSON.stringify(l);expect(()=>recordUSPayrollDay(l,'2026-04-01',{p:base()})).toThrow();expect(JSON.stringify(l)).toBe(before);
 expect(()=>settleUSPayroll(l,{club:{...calendar,minorSplitDenominatorDays:{} as Record<MinorLevel,number>}})).toThrow();
});
it('never pays before a real first signing date or adds T0 training to a major guarantee',()=>{
 const l=createUSPayrollLedger(2026);for(let d=l.opening;d<=l.closing;d=addCalendarDays(d,1))recordUSPayrollDay(l,d,{p:base({level:'Rookie',contractKind:'minor',firstSignedOn:'2026-07-15',minorAnnualUSD:0,minorWeeklyUSD:710})});
 const out=settleUSPayroll(l,{club:calendar});expect(out.players.p!.minorT0USD).toBe(salaryT0MinorPlayer(minor,'2026-07-15','Rookie','minor',710).usd);expect(out.players.p!.majorUSD).toBe(0);
});
it('backfills approved H1 contractual pay exactly once without claiming pre-roster active days',()=>{
 const l=createUSPayrollLedger(2026);for(let d=l.opening;d<=l.closing;d=addCalendarDays(d,1))recordUSPayrollDay(l,d,{});
 const a=base({level:'Rookie',firstSignedOn:'2026-07-15',contractKind:'minor',minorAnnualUSD:0,minorWeeklyUSD:710});
 recordUSPreRosterContractPay(l,'late',a,'2026-12-31');
 expect(l.players.late![0]).toMatchObject({from:'2026-07-15',through:'2026-12-31',employment:'contractOnly'});expect(l.preRosterPay!.late!.rationale).toBe('pre-roster-contract-pay');
 expect(settleUSPayroll(l,{club:calendar}).players.late!.minorT0USD).toBe(salaryT0MinorPlayer(minor,'2026-07-15','Rookie','minor',710).usd);
 expect(()=>recordUSPreRosterContractPay(l,'late',a,'2026-12-31')).toThrow();expect(()=>recordUSPreRosterContractPay(l,'bad',base(),'2026-12-31')).toThrow();
});
it('uses approved P-pay calendar denominators and pays E1 reserve as minor split without MLB credit',()=>{
 const c=createUSPayrollClubCalendar('2026-03-26','2026-09-27',minor);expect(c.minorSplitDenominatorDays).toEqual({AAA:173,AA:173,'High-A':173,A:173,Rookie:153});expect(c.reserveCalendar!.annualDenominatorDays).toBe(186);
 const l=createUSPayrollLedger(2026);for(let d=l.opening;d<=l.closing;d=addCalendarDays(d,1))recordUSPayrollDay(l,d,{reserve:base({level:'Reserve',employment:'development'}),guaranteed:base({level:'Reserve',employment:'development',majorSalaryGuaranteed:true})});
 const receipt=settleUSPayroll(l,{club:c});expect(receipt.players.reserve).toMatchObject({majorUSD:0,minorSplitUSD:127100,minorT0USD:0});expect(receipt.players.guaranteed).toMatchObject({majorUSD:780000,minorSplitUSD:0,minorT0USD:0});
});
it('pays current fall T0 only after a real next-season minor signing without copying future championship rates',()=>{
 const c:USDContract={clubId:'club',kind:'minor',signedOn:'2026-11-10',signedYear:2027,majorSalaryGuaranteed:false,signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,salaries:[{year:2027,majorUSD:780000,minorWeeklyUSD:1250}]};
 const a=offseasonUSMinorPayrollAssignment(c,2026,'AAA');expect(a).toMatchObject({trainingOnly:true,majorUSD:0,minorWeeklyUSD:0,firstSignedOn:'2026-11-10'});
 const l=createUSPayrollLedger(2026);for(let date=l.opening;date<=l.closing;date=addCalendarDays(date,1))recordUSPayrollDay(l,date,date>='2026-11-10'?{p:a}:{});
 const receipt=settleUSPayroll(l,{club:calendar});expect(receipt.players.p!.minorT0USD).toBeCloseTo(11*260/7,2);expect(receipt.players.p!.majorUSD).toBe(0);validateUSPayrollLedger(JSON.parse(JSON.stringify(l)));
 const book=recordUSWinterOnlyCompensation(emptyUSAnnualContractBook(),l,receipt);
 expect(book.compensation.p).toEqual([{year:2026,majorUSD:0,minorAnnualUSD:receipt.players.p!.minorT0USD,basis:'CBA-VI(B)',actualBaseballEarningsUSD:receipt.players.p!.minorT0USD,salaryDeductionsRestoredUSD:0,provisional:false}]);
 expect(recordUSWinterOnlyCompensation(JSON.parse(JSON.stringify(book)),l,receipt)).toEqual(book);
 expect(()=>recordUSWinterOnlyCompensation(book,l,{...receipt,complete:false})).toThrow();
 const bad=structuredClone(l);bad.players.p![0]!.from='2026-09-01';bad.players.p![0]!.firstSignedOn='2026-09-01';expect(()=>settleUSPayroll(bad,{club:calendar})).toThrow();
 expect(()=>offseasonUSMinorPayrollAssignment({...c,signedOn:undefined},2026,'AAA')).toThrow();
});
it('attributes actual salary and payments to former and current clubs instead of assigning everything to the closing owner',()=>{
 const ledger=createUSPayrollLedger(2026);
 for(let d=ledger.opening;d<=ledger.closing;d=addCalendarDays(d,1))recordUSPayrollDay(ledger,d,{p:base({clubId:d<'2026-07-01'?'former':'current'})});
 recordUSPayrollPayment(ledger,{id:'old-bonus',playerId:'p',clubId:'former',date:'2026-03-01',kind:'signingBonus',usd:10000});
 recordUSPayrollPayment(ledger,{id:'old-pay',playerId:'p',clubId:'former',date:'2026-08-01',kind:'termination',usd:20000});
 recordUSPayrollPayment(ledger,{id:'new-post',playerId:'p',clubId:'current',date:'2026-10-15',kind:'postseason',usd:3000});
 const before=JSON.stringify(ledger),receipt=settleUSPayroll(ledger,{former:calendar,current:calendar}),paid=receipt.playerClubs!.p!;
 expect(paid.former!.majorUSD).toBeCloseTo(780000*97/186,2);expect(paid.current!.majorUSD).toBeCloseTo(780000*89/186,2);
 expect(paid.former).toMatchObject({signingBonusUSD:10000,terminationUSD:20000,postseasonUSD:0});expect(paid.current).toMatchObject({signingBonusUSD:0,terminationUSD:0,postseasonUSD:3000});
 expect(paid.former!.totalUSD+paid.current!.totalUSD).toBeCloseTo(receipt.players.p!.totalUSD,2);
 expect(receipt.clubs.former!.totalUSD).toBe(paid.former!.totalUSD);expect(receipt.clubs.current!.totalUSD).toBe(paid.current!.totalUSD);
 expect(JSON.stringify(ledger)).toBe(before);expect(settleUSPayroll(JSON.parse(before),{former:calendar,current:calendar})).toEqual(receipt);
});
