import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollClubCalendar,createUSPayrollLedger,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll,validateUSPayrollLedger,type USPayrollAssignment} from '../src/leagues/us/payroll-ledger';
import {splitUSRule5SalaryDay,type USRule5SalaryShare} from '../src/leagues/us/rule5-return-salary';
const dates={AAA:{opening:'2026-04-01',lastGame:'2026-09-20'},AA:{opening:'2026-04-01',lastGame:'2026-09-20'},'High-A':{opening:'2026-04-01',lastGame:'2026-09-20'},A:{opening:'2026-04-01',lastGame:'2026-09-20'},Rookie:{opening:'2026-06-01',lastGame:'2026-08-31'}};
const calendar=createUSPayrollClubCalendar('2026-03-26','2026-09-27',createT0MinorPayrollCalendar(2026,'2026-03-26',dates));
const share:USRule5SalaryShare={version:1,policy:'R-pay',noticeId:'return-p',receiptId:'allocated-p',playerId:'p',originalClub:'original',returningClub:'returning',from:'2026-04-10',through:'2026-12-31',selectedOn:'2025-12-10',sourceYear:2025,evidenceReceiptId:'observed2025',returnedLevel:'AAA',baseline:{kind:'minorUPC',originalWeeklyUSD:1000}};
const base:USPayrollAssignment={clubId:'returning',level:'MLB',firstSignedOn:'2020-07-15',contractKind:'major',majorUSD:780000,minorAnnualUSD:63600,minorWeeklyUSD:1000,majorSalaryGuaranteed:false,employment:'active'};
it('conserves actual player salary, charges only post-return excess, and preserves split payees after JSON resume',()=>{
 let ledger=createUSPayrollLedger(2026);const control=createUSPayrollLedger(2026);
 for(let date=ledger.opening;date<='2026-04-30';date=addCalendarDays(date,1)){
  const assignment:USPayrollAssignment=date<share.from?base:{...base,clubId:'original',level:'AAA',rule5Share:share};
  recordUSPayrollDay(ledger,date,{p:assignment});const {rule5Share:_share,...unshared}=assignment;recordUSPayrollDay(control,date,{p:unshared});
  if(date==='2026-04-15')ledger=JSON.parse(JSON.stringify(ledger));
 }
 for(const l of [ledger,control])recordUSPayrollPayment(l,{id:'bonus',playerId:'p',clubId:'returning',date:'2026-03-01',kind:'signingBonus',usd:5000});
 const result=settleUSPayroll(ledger,{original:calendar,returning:calendar}),plain=settleUSPayroll(control,{original:calendar,returning:calendar});
 expect(result.players).toEqual(plain.players);expect(result.playerClubs!.original).toBeUndefined();
 expect(result.playerClubs!.p!.original!.minorSplitUSD).toBe(3750); // 21 actual days at the higher AAA minimum, $1250/week.
 expect(result.playerClubs!.p!.returning!.minorSplitUSD).toBeCloseTo(63600*21/173-3750,2);
 expect(result.playerClubs!.p!.original!.majorUSD).toBe(0);expect(result.playerClubs!.p!.returning!.signingBonusUSD).toBe(5000);
 expect(ledger.players.p).toHaveLength(2);validateUSPayrollLedger(ledger);
 const bad=structuredClone(ledger);bad.players.p![1]!.rule5Share!.from='2026-04-11';expect(()=>validateUSPayrollLedger(bad)).toThrow();
});
it('uses actual prior Major+Minor earnings and the applicable paid calendar without a service-time cap',()=>{
 const s={...share,baseline:{kind:'priorMajorUPC' as const,actualBaseballSalaryUSD:34600}};
 expect(splitUSRule5SalaryDay(s,'2026-04-10',{clubId:'original',level:'AAA'},calendar,500)).toEqual({originalUSD:200,returningUSD:300});
 const major=splitUSRule5SalaryDay(s,'2026-04-10',{clubId:'original',level:'MLB'},calendar,500);
 expect(major.originalUSD).toBe(34600/186);expect(major.originalUSD+major.returningUSD).toBe(500);
 expect(splitUSRule5SalaryDay({...s,baseline:{kind:'priorMajorUPC',actualBaseballSalaryUSD:10000000}},'2026-04-10',{clubId:'original',level:'AAA'},calendar,500)).toEqual({originalUSD:500,returningUSD:0});
 expect(()=>splitUSRule5SalaryDay(s,'2026-04-09',{clubId:'original',level:'AAA'},calendar,500)).toThrow();
 expect(()=>splitUSRule5SalaryDay({...s,evidenceReceiptId:''},'2026-04-10',{clubId:'original',level:'AAA'},calendar,500)).toThrow();
});
it('clears the salary-sharing interval when actual employment becomes unpaid',()=>{
 const ledger=createUSPayrollLedger(2026);
 for(let date=ledger.opening;date<='2026-04-11';date=addCalendarDays(date,1))recordUSPayrollDay(ledger,date,date===share.from?{p:{...base,clubId:'original',level:'AAA',rule5Share:{...share,through:share.from}}}:{});
 expect(ledger.players.p!.at(-1)).toMatchObject({from:'2026-04-11',employment:'unpaid'});expect(ledger.players.p!.at(-1)!.rule5Share).toBeUndefined();validateUSPayrollLedger(ledger);
});
