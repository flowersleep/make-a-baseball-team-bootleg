import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {valueUSObservedMajorEarningsCBT,type USClosingSplitTaxFacts} from '../src/leagues/us/closing-split-tax';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import {collectUSSingleYearTerminations} from '../src/leagues/us/cbt-terminated-upc';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USGameState} from '../src/leagues/us/state';
const dates={AAA:{opening:'2026-04-01',lastGame:'2026-09-20'},AA:{opening:'2026-04-01',lastGame:'2026-09-20'},'High-A':{opening:'2026-04-01',lastGame:'2026-09-20'},A:{opening:'2026-04-01',lastGame:'2026-09-20'},Rookie:{opening:'2026-06-01',lastGame:'2026-08-31'}};
const calendar=createUSPayrollClubCalendar('2026-03-26','2026-09-27',createT0MinorPayrollCalendar(2026,'2026-03-26',dates));
const contract=(changes:Partial<USDContract>={}):USDContract=>({clubId:'old',kind:'major',signedYear:2026,signedOn:'2026-01-01',salaries:[{year:2026,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:0}],signingBonusUSD:10000,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false,...changes});
function fixture(c=contract(),releaseDate='2026-07-01',terminationUSD=100000,next?:USDContract):USClosingSplitTaxFacts {
 const ledger=createUSPayrollLedger(2026),calendars={old:calendar,next:calendar},priorPayroll:ReturnType<typeof createUSPayrollLedger>[]=[];
 const cashLedger=(date:string)=>{
  const year=Number(date.slice(0,4));if(year===2026)return ledger;
  let old=priorPayroll.find(l=>l.year===year);if(old)return old;
  old=createUSPayrollLedger(year);
  for(let day=old.opening;day<=old.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(old,day,{});recordUSPayrollContractEvidence(old,day,day,day>=c.signedOn!&&day<releaseDate?{p:c}:{});}
  priorPayroll.push(old);return old;
 };
 for(let date=ledger.opening;date<=ledger.closing;date=addCalendarDays(date,1)){
  const current=date<releaseDate?c:next&&date>=next.signedOn!?next:null;
  recordUSPayrollDay(ledger,date,current?{p:payrollAssignment(current,2026,'2020-07-15','MLB','active')}:{});
  recordUSPayrollContractEvidence(ledger,date,date,current?{p:current}:{});
 }
 if(c.signingBonusUSD)recordUSPayrollPayment(cashLedger(c.signedOn!),{id:'bonus',playerId:'p',clubId:'old',date:c.signedOn!,kind:'signingBonus',usd:c.signingBonusUSD});
 recordUSPayrollPayment(cashLedger(releaseDate),{id:'release',playerId:'p',clubId:'old',date:releaseDate,kind:'termination',usd:terminationUSD});
 return {ledger,calendars,receipt:settleUSPayroll(ledger,calendars),priorPayroll,playerIds:['p'],releasedObligations:[{id:'release',playerId:'p',clubId:'old',date:releaseDate,contract:c,settlementReceiptId:'actual-release-settlement',amountUSD:terminationUSD}]};
}
function winter(f:USClosingSplitTaxFacts,closingContracts:Record<string,USDContract>={}){
 return {year:2026,clubs:[{id:'old'},{id:'next'}],closingContracts,closingSeason:{registration:{opening:calendar.majorOpening,closing:calendar.majorClosing}},records:{archives:(f.priorPayroll??[]).map(l=>({year:l.year,payroll:l})),budget:{ownership:{players:{}},forecasts:[],actuals:[]},completedSeasons:[{year:2026,payrollReceipt:f.receipt}]}} as unknown as Extract<USGameState,{phase:'offseason'}>;
}
it('closes a released single-season guarantee using the actual salary, bonus and termination payer',()=>{
 const f=fixture(),before=JSON.stringify(f),r=closingUSLiveCBT(winter(f),f),value=r.old!.contractValues![0]!;
 expect(value.valueUSD).toBeCloseTo(780000*97/186+110000,2);
 expect(value.allocation).toMatchObject({basis:'observed-major-upc-earnings',bonusUSD:10000,terminationUSD:100000,terminatedGuaranteeReceiptIds:['release'],paymentReceiptIds:['bonus','release']});
 expect(r.next!.salaryValueUSD).toBe(0);expect(JSON.stringify(f)).toBe(before);
 expect(closingUSLiveCBT(JSON.parse(JSON.stringify(winter(f))),JSON.parse(before))).toEqual(r);
});
it('includes a later winter release even when the October closing-contract snapshot still owns that UPC',()=>{
 const c=contract(),f=fixture(c,'2026-11-01',10000),s=winter(f,{p:c});
 const r=closingUSLiveCBT(s,f);expect(r.old!.salaryValueUSD).toBe(800000);
 expect(s.closingContracts.p).toEqual(c);expect(r.old!.contractValues![0]!.allocation!.terminationUSD).toBe(10000);
});
it('retains separate payers after the released player signs a new split UPC',()=>{
 const next=contract({clubId:'next',signedOn:'2026-07-10',majorSalaryGuaranteed:false,signingBonusUSD:0}),f=fixture(contract(),'2026-07-01',100000,next);
 const r=closingUSLiveCBT(winter(f,{p:next}),f);
 expect(r.old!.salaryValueUSD).toBeCloseTo(780000*97/186+110000,2);
 expect(r.next!.salaryValueUSD).toBeCloseTo(780000*80/186,2);
 expect(r.next!.contractValues![0]!.allocation!.basis).toBe('observed-split-upc');
 expect(r.old!.contractValues![0]!.allocation!.basis).toBe('observed-major-upc-earnings');
});
it('attributes the previous winter signing bonus to the covered contract year using its actual payment',()=>{
 const f=fixture(contract({signedOn:'2025-11-20'})),before=JSON.stringify(f),r=closingUSLiveCBT(winter(f),f),a=r.old!.contractValues![0]!.allocation!;
 expect(f.receipt.players.p!.signingBonusUSD).toBe(0);expect(a.bonusUSD).toBe(10000);
 expect(a.priorYearPayments).toEqual([{id:'bonus',date:'2025-11-20',usd:10000,kind:'signingBonus'}]);
 expect(r.old!.salaryValueUSD).toBeCloseTo(780000*97/186+110000,2);expect(JSON.stringify(f)).toBe(before);
 const missing=structuredClone(f);delete missing.priorPayroll;expect(()=>valueUSObservedMajorEarningsCBT(missing)).toThrow();
});
it('recovers prepaid termination and bonus even when the player has no current-year salary row',()=>{
 const f=fixture(contract({signedOn:'2025-11-20'}),'2025-12-20',20000),before=JSON.stringify(f),s=winter(f),r=closingUSLiveCBT(s,f),a=r.old!.contractValues![0]!.allocation!;
 expect(f.receipt.players.p).toBeUndefined();expect(r.old!.salaryValueUSD).toBe(30000);
 expect(a.priorYearPayments).toEqual([{id:'bonus',date:'2025-11-20',usd:10000,kind:'signingBonus'},{id:'release',date:'2025-12-20',usd:20000,kind:'termination'}]);
 expect(closingUSLiveCBT(JSON.parse(JSON.stringify(s)),JSON.parse(before))).toEqual(r);expect(JSON.stringify(f)).toBe(before);
 const duplicate=structuredClone(f);duplicate.priorPayroll=[f.priorPayroll![0]!,f.priorPayroll![0]!];expect(()=>valueUSObservedMajorEarningsCBT(duplicate)).toThrow();
 const wrong=structuredClone(f);wrong.priorPayroll![0]!.payments.find(p=>p.id==='bonus')!.usd--;expect(()=>valueUSObservedMajorEarningsCBT(wrong)).toThrow();
});
it('preserves an explicit zero-dollar termination and does not invent unpaid guaranteed salary',()=>{
 const f=fixture(contract({signingBonusUSD:0}),'2026-03-20',0),r=closingUSLiveCBT(winter(f),f);
 expect(r.old!.salaryValueUSD).toBe(0);expect(r.old!.contractValues![0]!.allocation).toMatchObject({terminationUSD:0,terminatedGuaranteeReceiptIds:['release'],paymentReceiptIds:['release']});
});
it('does not demand a current-year payment for a prior winter zero-dollar forfeiture',()=>{
 const f=fixture(contract({signingBonusUSD:0}),'2026-03-20',0),r={...f.releasedObligations[0]!,date:'2025-12-20',contract:contract({signedOn:'2025-11-20',signingBonusUSD:0})};
 expect(collectUSSingleYearTerminations(f.ledger,[r]).size).toBe(0);
 expect(()=>collectUSSingleYearTerminations(f.ledger,[{...r,amountUSD:10000}])).toThrow();
 expect(()=>collectUSSingleYearTerminations(f.ledger,[{...r,contract:{...r.contract,signingBonusUSD:10000}}])).toThrow();
});
it('retains a proven flat UPC without inventing its unknown first-year partial-season weight',()=>{
 const c=contract({signedYear:2025,signedOn:'2025-06-01',signingBonusUSD:0,salaries:[2025,2026].map(year=>({year,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:0}))});
 const f=fixture(c,'2026-11-01',0),s=winter(f,{p:c}),r=closingUSLiveCBT(s,f),v=r.old!.contractValues![0]!;
 expect(v.valueUSD).toBe(780000);expect(v.contract).toEqual(c);expect(v.valuation).toBeUndefined();
 v.contract!.salaries[0]!.majorUSD=999999;expect(c.salaries[0]!.majorUSD).toBe(780000);
});
it('rejects an unproven termination, mismatched payment, salary continuing after release and a multi-year guarantee',()=>{
 const f=fixture(),missing=structuredClone(f);missing.releasedObligations=[];expect(()=>valueUSObservedMajorEarningsCBT(missing)).toThrow();
 const payment=structuredClone(f);payment.ledger.payments.find(p=>p.id==='release')!.usd--;payment.receipt=settleUSPayroll(payment.ledger,payment.calendars);expect(()=>valueUSObservedMajorEarningsCBT(payment)).toThrow();
 const noPayment=structuredClone(f);noPayment.ledger.payments=noPayment.ledger.payments.filter(p=>p.id!=='release');noPayment.receipt=settleUSPayroll(noPayment.ledger,noPayment.calendars);expect(()=>valueUSObservedMajorEarningsCBT(noPayment)).toThrow();
 const continued=fixture(contract(),'2026-07-01',100000,contract());expect(()=>valueUSObservedMajorEarningsCBT(continued)).toThrow();
 const multiyear=fixture(contract({salaries:[2026,2027].map(year=>({year,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:0}))}));expect(()=>valueUSObservedMajorEarningsCBT(multiyear)).toThrow();
});
