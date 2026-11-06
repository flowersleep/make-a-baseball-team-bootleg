import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {valueUSNewGuaranteedCBT} from '../src/leagues/us/cbt-contract-allocation';
import {observeUSContinuingRelease,validateUSCBTContinuingRelease} from '../src/leagues/us/cbt-continuing-release';
import {settleUSClubCBT} from '../src/leagues/us/cbt-accounting';
import {createUSFixedFinancialPolicy} from '../src/leagues/us/financial-policy';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import {settleUSFinancialSeason} from '../src/leagues/us/financial-season';
import {validateUSHistoricalBudgetBook,type USHistoricalBudgetBook} from '../src/leagues/us/history-budget-runtime';
import {createUSCashLedger} from '../src/leagues/us/cash-ledger';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USReleasedObligation} from '../src/leagues/us/roster-transactions';
import type {USGameState} from '../src/leagues/us/state';

type Winter=Extract<USGameState,{phase:'offseason'}>;
const contract=():USDContract=>({clubId:'old',kind:'major',signedYear:2026,signedOn:'2025-11-20',salaries:[10000000,20000000,30000000].map((majorUSD,i)=>({year:2026+i,majorUSD,minorAnnualUSD:127100,minorWeeklyUSD:0})),signingBonusUSD:6000000,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false});
function calendars(year:number){
 const dates=Object.fromEntries(['AAA','AA','High-A','A','Rookie'].map(level=>[level,{opening:`${year}-04-01`,lastGame:`${year}-09-20`}])) as Parameters<typeof createT0MinorPayrollCalendar>[2];
 return {old:createUSPayrollClubCalendar(`${year}-03-26`,`${year}-09-27`,createT0MinorPayrollCalendar(year,`${year}-03-26`,dates))};
}
function fixture(c=contract(),date='2027-06-27',amountUSD=40000000){
 const year=Number(date.slice(0,4)),ledger=createUSPayrollLedger(year),cal=calendars(year),release:USReleasedObligation={id:'release',playerId:'p',clubId:'old',date,contract:c,settlementReceiptId:'paid-full-guarantee',amountUSD};
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){
  const active=day>=c.signedOn!&&day<date;
  recordUSPayrollDay(ledger,day,active&&c.salaries.some(r=>r.year===year)?{p:payrollAssignment(c,year,'2020-07-15','MLB','active')}:{});recordUSPayrollContractEvidence(ledger,day,day,active?{p:c}:{});
 }
 if(c.signingBonusUSD&&c.signedOn!.startsWith(`${year}-`))recordUSPayrollPayment(ledger,{id:'bonus',playerId:'p',clubId:'old',date:c.signedOn!,kind:'signingBonus',usd:c.signingBonusUSD});
 recordUSPayrollPayment(ledger,{id:'release',playerId:'p',clubId:'old',date,kind:'termination',usd:amountUSD});
 const receipt=settleUSPayroll(ledger,cal),first=Math.min(...c.salaries.map(r=>r.year)),valuation=first<year?valueUSNewGuaranteedCBT(c,{opening:`${first}-03-26`,closing:`${first}-09-27`},c.signedOn!>`${first}-03-26`?c.signedOn!:`${first}-03-26`):undefined;
 const prior=valuation?settleUSClubCBT({year:year-1,clubId:'old',contracts:[{id:'p',receiptId:'prior',contract:c,valuation,valueUSD:valuation.salaryByYear[year-1]!}],adjustments:[],benefits:createUSFixedFinancialPolicy(year-1,32).benefits,previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0}):undefined;
 const state={year,clubs:[{id:'old'}],closingContracts:{},closingSeason:{registration:{opening:cal.old.majorOpening,closing:cal.old.majorClosing}},records:{archives:[],budget:{ownership:{version:1,players:{}},forecasts:[],actuals:prior?[{year:year-1,cbt:{old:prior}}]:[]},completedSeasons:[{year,payrollReceipt:receipt,financialPayroll:{ledger,calendars:cal,releasedObligations:[release]}}]}} as unknown as Winter;
 const observed={ledger,receipt,calendars:cal,releasedObligations:[release]};
 return {state,observed,input:{release,ledger,receipt,calendars:cal,payrollReceiptId:`observed:${year}`,...(valuation?{priorValuation:valuation}:{})}};
}
function emptyNextYear(s:Winter,year:number){
 const ledger=createUSPayrollLedger(year),cal=calendars(year);
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{});recordUSPayrollContractEvidence(ledger,day,day,{});}
 const receipt=settleUSPayroll(ledger,cal);s.year=year;s.closingSeason.registration={...s.closingSeason.registration,opening:cal.old.majorOpening,closing:cal.old.majorClosing};
 s.records.completedSeasons!.push({year,payrollReceipt:receipt} as NonNullable<Winter['records']['completedSeasons']>[number]);return {ledger,receipt,calendars:cal,releasedObligations:[]};
}
function archiveTax(s:Winter,year:number,cbt:ReturnType<typeof closingUSLiveCBT>){
 s.records.budget!.actuals!.push({year,cbt} as NonNullable<Winter['records']['budget']>['actuals'] extends (infer T)[]|undefined?T:never);
}
it('keeps the original AAV after full prepayment without accelerating future salary into the release year',()=>{
 const f=fixture(),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed).old!,v=r.contractValues![0]!;
 expect(f.observed.receipt.players.p!.terminationUSD).toBe(40000000);expect(f.observed.receipt.players.p!.majorUSD).toBe(10000000);
 expect(r.salaryValueUSD).toBe(22000000);expect(v.continuedRelease!.payment).toEqual({id:'release',date:'2027-06-27',usd:40000000});expect(v.continuedRelease!.originalValuation!.salaryByYear).toEqual({2026:22000000,2027:22000000,2028:22000000});
 expect(JSON.stringify(f)).toBe(before);expect(closingUSLiveCBT(JSON.parse(before).state,JSON.parse(before).observed).old).toEqual(r);
});
it('retains the annual allocation after JSON reload even when the following year has no salary or roster entry',()=>{
 const f=fixture(),first=closingUSLiveCBT(f.state,f.observed),s=JSON.parse(JSON.stringify(f.state)) as Winter;
 s.records.budget!.actuals!.push({year:2027,cbt:first} as NonNullable<Winter['records']['budget']>['actuals'] extends (infer T)[]|undefined?T:never);
 for(const year of [2028,2029]){
  const ledger=createUSPayrollLedger(year),cal=calendars(year);for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{});recordUSPayrollContractEvidence(ledger,day,day,{});}
  const receipt=settleUSPayroll(ledger,cal);s.year=year;s.closingSeason.registration={...s.closingSeason.registration,opening:cal.old.majorOpening,closing:cal.old.majorClosing};s.records.completedSeasons!.push({year,payrollReceipt:receipt} as NonNullable<Winter['records']['completedSeasons']>[number]);
  const before=JSON.stringify(s),r=closingUSLiveCBT(s,{ledger,receipt,calendars:cal,releasedObligations:[]});expect(r.old!.salaryValueUSD).toBe(year===2028?22000000:0);expect(receipt.players.p).toBeUndefined();expect(JSON.stringify(s)).toBe(before);
  if(year===2028){
   const missing=structuredClone(ledger);delete missing.contractEvidence;expect(()=>closingUSLiveCBT(s,{ledger:missing,receipt,calendars:cal,releasedObligations:[]})).toThrow();
   const partial=structuredClone(ledger);partial.contractEvidence!.from='2028-02-01';expect(()=>closingUSLiveCBT(s,{ledger:partial,receipt,calendars:cal,releasedObligations:[]})).toThrow();
  }
  s.records.budget!.actuals!.push({year,cbt:r} as NonNullable<Winter['records']['budget']>['actuals'] extends (infer T)[]|undefined?T:never);
 }
});
it('handles a post-season release while the completed-season contract snapshot still has the player',()=>{
 const c=contract(),f=fixture(c,'2027-11-18',30000000);f.state.closingContracts.p=c;
 const before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed);expect(r.old!.salaryValueUSD).toBe(22000000);expect(f.observed.receipt.players.p!.majorUSD).toBe(20000000);expect(JSON.stringify(f)).toBe(before);
});
it('keeps a pre-opening zero-pay forfeiture separate from a continuing guarantee',()=>{
 const f=fixture(contract(),'2027-02-24',0),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed).old!;
 expect(f.observed.receipt.players.p!.majorUSD).toBe(0);expect(r.salaryValueUSD).toBe(0);expect(r.contractValues?.some(v=>v.continuedRelease)).not.toBe(true);expect(JSON.stringify(f)).toBe(before);
});
it('uses original multi-year AAV in the final covered season, including a zero-balance release after full salary payment',()=>{
 for(const [date,amount] of [['2028-06-27',15000000],['2028-11-18',0]] as const){
  const f=fixture(contract(),date,amount),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed);
  expect(r.old!.salaryValueUSD).toBe(22000000);expect(r.old!.continuingReleaseObligations![0]!.payment.usd).toBe(amount);
  expect(f.observed.receipt.players.p!.majorUSD+f.observed.receipt.players.p!.terminationUSD).toBe(30000000);expect(JSON.stringify(f)).toBe(before);
 }
});
const prepaidContract=():USDContract=>({...contract(),signedYear:2027,signedOn:'2026-11-20',salaries:contract().salaries.slice(1)});
it('stores a winter prepayment without current tax salary and carries its original AAV through all covered seasons',()=>{
 const f=fixture(prepaidContract(),'2026-12-20',50000000),before=JSON.stringify(f),first=closingUSLiveCBT(f.state,f.observed),initial=first.old!;
 expect(initial.salaryValueUSD).toBe(0);expect(initial.contractValues).toBeUndefined();expect(initial.continuingReleaseObligations).toHaveLength(1);
 expect(initial.continuingReleaseObligations![0]!.originalValuation!.salaryByYear).toEqual({2027:28000000,2028:28000000});expect(f.observed.receipt.players.p!.totalUSD).toBe(56000000);expect(JSON.stringify(f)).toBe(before);
 let s=JSON.parse(JSON.stringify(f.state)) as Winter;archiveTax(s,2026,first);
 for(const year of [2027,2028,2029]){
  s=JSON.parse(JSON.stringify(s));const observed=emptyNextYear(s,year),untouched=JSON.stringify(s),r=closingUSLiveCBT(s,observed);
  expect(r.old!.salaryValueUSD).toBe(year<2029?28000000:0);expect(observed.receipt.players.p).toBeUndefined();expect(JSON.stringify(s)).toBe(untouched);
  if(year<2029)expect(r.old!.contractValues![0]!.continuedRelease!.payment).toEqual({id:'release',date:'2026-12-20',usd:50000000});else expect(r.old!.continuingReleaseObligations).toBeUndefined();archiveTax(s,year,r);
 }
});
it('recovers an earlier winter payment only from the original completed financial archive',()=>{
 const f=fixture(prepaidContract(),'2026-12-20',50000000),first=closingUSLiveCBT(f.state,f.observed);delete first.old!.continuingReleaseObligations;
 const s=structuredClone(f.state);archiveTax(s,2026,first);const observed=emptyNextYear(s,2027),before=JSON.stringify(s),r=closingUSLiveCBT(s,observed);
 expect(r.old!.salaryValueUSD).toBe(28000000);expect(r.old!.continuingReleaseObligations![0]!.payrollReceiptId).toBe('completed:2026');expect(r.old!.continuingReleaseObligations![0]!.payment.usd).toBe(50000000);expect(JSON.stringify(s)).toBe(before);
 for(const mutate of [
  (copy:Winter)=>{copy.records.completedSeasons![0]!.financialPayroll!.ledger.payments=[];},
  (copy:Winter)=>{delete copy.records.completedSeasons![0]!.financialPayroll!.calendars;},
  (copy:Winter)=>{copy.records.completedSeasons![0]!.payrollReceipt.complete=false;},
  (copy:Winter)=>{copy.records.completedSeasons![0]!.financialPayroll!.ledger.contractEvidence!.from='2026-12-01';},
 ]){const copy=structuredClone(s);mutate(copy);expect(()=>closingUSLiveCBT(copy,observed)).toThrow();}
});
it('charges F1 cash once in the actual prepayment year while retaining covered-year tax payroll',()=>{
 const f=fixture(prepaidContract(),'2026-12-20',50000000),first=closingUSLiveCBT(f.state,f.observed),s=structuredClone(f.state);archiveTax(s,2026,first);
 const next=emptyNextYear(s,2027),second=closingUSLiveCBT(s,next),before=JSON.stringify({f,s,next});
 const finance=(year:number,payroll:typeof next.receipt,cbt:NonNullable<typeof first.old>)=>settleUSFinancialSeason({year,clubId:'old',profile:'standard',phase:'preparation',openingCashUSD:100000000,regularScores:[],paidAttendance:{},payroll,cbt,constructionUSD:0,receiptId:`cash:${year}`,postseason:{year,policyReceiptId:'fixture-no-postseason',gateUSD:0,leagueAssessmentUSD:0,poolContributionsUSD:0,leaguePoolGuaranteeTopUpUSD:0,poolRoundingResidualUSD:0,clubs:{},playerPools:{},games:[]}});
 const paid=finance(2026,f.observed.receipt,first.old!),covered=finance(2027,next.receipt,second.old!);
 expect(paid.input.payroll).toBe(50000000);expect(paid.input.signingBonuses).toBe(6000000);expect(covered.input.payroll).toBe(0);expect(covered.input.signingBonuses).toBe(0);expect(second.old!.salaryValueUSD).toBe(28000000);
 expect(paid.result.cost-covered.result.cost).toBe(56000000);expect(JSON.stringify({f,s,next})).toBe(before);
});
it('validates saved winter obligations at the budget load boundary, including a year with no salary row',()=>{
 const f=fixture(prepaidContract(),'2026-12-20',50000000),cbt=closingUSLiveCBT(f.state,f.observed);
 const b:USHistoricalBudgetBook={version:1,cash:createUSCashLedger({old:{date:'2026-01-01',usd:100000000,receiptId:'initial',basis:'approvedInitialCapital'}}),ownership:{version:1,players:{}},forecasts:[],winters:[],carryover:{},actuals:[]};
 b.actuals!.push({year:2026,cbt} as NonNullable<USHistoricalBudgetBook['actuals']>[number]);expect(()=>validateUSHistoricalBudgetBook(JSON.parse(JSON.stringify(b)))).not.toThrow();
 for(const mutate of [
  (copy:USHistoricalBudgetBook)=>{copy.actuals![0]!.cbt.old!.continuingReleaseObligations![0]!.payment.usd--;},
  (copy:USHistoricalBudgetBook)=>{copy.actuals![0]!.cbt.old!.continuingReleaseObligations!.push(structuredClone(copy.actuals![0]!.cbt.old!.continuingReleaseObligations![0]!));},
  (copy:USHistoricalBudgetBook)=>{copy.actuals![0]!.cbt.old!.clubId='another';},
  (copy:USHistoricalBudgetBook)=>{copy.actuals![0]!.year=2027;},
 ]){const copy=structuredClone(b);mutate(copy);expect(()=>validateUSHistoricalBudgetBook(copy)).toThrow();}
});
it('rejects missing annual allocations or altered obligations instead of accepting a detached prepayment claim',()=>{
 const f=fixture(prepaidContract(),'2026-12-20',50000000),first=closingUSLiveCBT(f.state,f.observed),s=structuredClone(f.state);archiveTax(s,2026,first);
 const observed=emptyNextYear(s,2027),second=closingUSLiveCBT(s,observed);archiveTax(s,2027,second);const next=emptyNextYear(s,2028);
 const missing=structuredClone(s);delete missing.records.budget!.actuals!.at(-1)!.cbt.old!.contractValues;expect(()=>closingUSLiveCBT(missing,next)).toThrow();
 const altered=structuredClone(s);altered.records.budget!.actuals![0]!.cbt.old!.continuingReleaseObligations![0]!.aavUSD++;expect(()=>closingUSLiveCBT(altered,next)).toThrow();
 const noEvidence=structuredClone(observed);delete noEvidence.ledger.contractEvidence;expect(()=>closingUSLiveCBT({...s,year:2027},noEvidence)).toThrow();
});
it('preserves the actual partial first season for a late signed and released multi-year guarantee',()=>{
 const c={...contract(),signedYear:2027,signedOn:'2027-05-01',salaries:contract().salaries.slice(1)},f=fixture(c),r=closingUSLiveCBT(f.state,f.observed).old!;
 const expected=valueUSNewGuaranteedCBT(c,{opening:'2027-03-26',closing:'2027-09-27'},'2027-05-01');expect(r.salaryValueUSD).toBe(expected.salaryByYear[2027]);expect(r.contractValues![0]!.continuedRelease!.originalValuation).toEqual(expected);
});
it('requires the actual full payment, unchanged UPC and complete observations rather than inferring a negotiated settlement',()=>{
 for(const mutate of [
  (f:ReturnType<typeof fixture>)=>{f.input.release.amountUSD--;},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.payments=[];},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.payments.push({...f.observed.ledger.payments[0]!});},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.contractEvidence!.from='2027-02-01';},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.players.p![0]!.majorUSD++;},
  (f:ReturnType<typeof fixture>)=>{delete f.input.priorValuation;},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.contractEvidence!.players.p!.at(-1)!.contract={...contract(),signedOn:'2027-07-01'};},
 ]){const f=fixture();mutate(f);const before=JSON.stringify(f);expect(()=>observeUSContinuingRelease(f.input)).toThrow();expect(JSON.stringify(f)).toBe(before);}
});
it('rejects altered retained receipts and does not silently discard a new UPC that may offset the old obligation',()=>{
 const f=fixture(),r=closingUSLiveCBT(f.state,f.observed).old!,p=r.contractValues![0]!.continuedRelease!,bad=structuredClone(p);bad.payment.usd--;
 expect(()=>validateUSCBTContinuingRelease(contract(),bad)).toThrow();
 const s=structuredClone(f.state);s.closingContracts.p={...contract(),signedYear:2027,signedOn:'2027-08-01',signingBonusUSD:0,salaries:[contract().salaries[1]!]};
 expect(()=>closingUSLiveCBT(s,f.observed)).toThrow();
 const mixed=structuredClone(r.contractValues![0]!);mixed.valuation=p.originalValuation;
 expect(()=>settleUSClubCBT({year:2027,clubId:'old',contracts:[mixed],adjustments:[],benefits:createUSFixedFinancialPolicy(2027,32).benefits,previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0})).toThrow();
});
