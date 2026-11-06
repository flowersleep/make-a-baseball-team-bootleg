import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll,type USPayrollAssignment} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {valueUSObservedSplitCBT,type USClosingSplitTaxFacts} from '../src/leagues/us/closing-split-tax';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USGameState} from '../src/leagues/us/state';
import type {USRule5SalaryShare} from '../src/leagues/us/rule5-return-salary';
import {validateUSCompletedFinancialPayroll} from '../src/leagues/us/completed-payroll';

const dates={AAA:{opening:'2026-04-01',lastGame:'2026-09-20'},AA:{opening:'2026-04-01',lastGame:'2026-09-20'},'High-A':{opening:'2026-04-01',lastGame:'2026-09-20'},A:{opening:'2026-04-01',lastGame:'2026-09-20'},Rookie:{opening:'2026-06-01',lastGame:'2026-08-31'}};
const calendar=createUSPayrollClubCalendar('2026-03-26','2026-09-27',createT0MinorPayrollCalendar(2026,'2026-03-26',dates));
const contract=(clubId='old',changes:Partial<USDContract>={}):USDContract=>({clubId,kind:'major',signedYear:2026,signedOn:'2026-01-01',salaries:[{year:2026,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:0}],signingBonusUSD:0,majorSalaryGuaranteed:false,noTrade:false,waivedExpansionProtection:false,...changes});
function fixture(choose:(date:string)=>{contract:USDContract;assignment?:Partial<USPayrollAssignment>}|null,through='2026-12-31'){
 const ledger=createUSPayrollLedger(2026),calendars={old:calendar,next:calendar};
 for(let date=ledger.opening;date<=through;date=addCalendarDays(date,1)){
  const choice=choose(date);
  recordUSPayrollDay(ledger,date,choice?{p:{...payrollAssignment(choice.contract,2026,'2020-07-15',choice.assignment?.level??'MLB','active'),...choice.assignment}}:{});
  recordUSPayrollContractEvidence(ledger,date,date,choice?{p:choice.contract}:{});
 }
 const facts=():USClosingSplitTaxFacts=>({ledger,calendars,receipt:settleUSPayroll(ledger,calendars),playerIds:['p'],releasedObligations:[]});
 return {ledger,calendars,facts};
}
it('preserves both clubs actual salary after a claim and release, including termination with its original payer',()=>{
 const old=contract(),next={...old,clubId:'next'},f=fixture(d=>d<'2026-07-01'?{contract:old}:d<'2026-08-01'?{contract:next}:null);
 recordUSPayrollPayment(f.ledger,{id:'release',playerId:'p',clubId:'next',date:'2026-08-01',kind:'termination',usd:200000});
 const input=f.facts();input.releasedObligations=[{id:'release',playerId:'p',clubId:'next',date:'2026-08-01',contract:next,settlementReceiptId:'settlement',amountUSD:200000}];
 const before=JSON.stringify(input),value=valueUSObservedSplitCBT(input);
 expect(value.old![0]!.valueUSD).toBeCloseTo(780000*97/186,2);expect(value.next![0]!.valueUSD).toBeCloseTo(780000*31/186+200000,2);
 expect(value.next![0]!.allocation).toMatchObject({terminationUSD:200000,paymentReceiptIds:['release']});
 expect(valueUSObservedSplitCBT(JSON.parse(before))).toEqual(value);expect(JSON.stringify(input)).toBe(before);
 const winter={year:2026,clubs:[{id:'old'},{id:'next'}],closingContracts:{},closingSeason:{registration:{opening:calendar.majorOpening,closing:calendar.majorClosing}},records:{budget:{ownership:{players:{}},forecasts:[],actuals:[]},completedSeasons:[{year:2026,payrollReceipt:input.receipt}]}} as unknown as Extract<USGameState,{phase:'offseason'}>;
 const closing=closingUSLiveCBT(winter,input);
 expect(closing.old!.salaryValueUSD).toBe(value.old![0]!.valueUSD);expect(closing.next!.salaryValueUSD).toBe(value.next![0]!.valueUSD);
 expect(closing.next!.contractValues![0]!.allocation).toEqual(value.next![0]!.allocation);
});
it('excludes earlier Minor UPC salary and bonus after selection, and excludes postseason cash',()=>{
 const minor=contract('old',{kind:'minor',signingBonusUSD:50000,salaries:[{year:2026,majorUSD:780000,minorWeeklyUSD:1000}]}),major=contract('old',{signedOn:'2026-07-01',previousTerms:[minor]});
 const f=fixture(d=>({contract:d<'2026-07-01'?minor:major,assignment:{level:d<'2026-07-01'?'AAA':'MLB'}}));
 recordUSPayrollPayment(f.ledger,{id:'minor-bonus',playerId:'p',clubId:'old',date:'2026-01-01',kind:'signingBonus',usd:50000});
 recordUSPayrollPayment(f.ledger,{id:'post',playerId:'p',clubId:'old',date:'2026-10-31',kind:'postseason',usd:30000});
 const input=f.facts(),v=valueUSObservedSplitCBT(input).old![0]!;
 expect(input.receipt.players.p!.minorT0USD).toBeGreaterThan(0);expect(v.valueUSD).toBe(input.receipt.players.p!.majorUSD);expect(v.allocation!.bonusUSD).toBe(0);
});
it('charges a split UPC bonus once to the documented signing club after a claim',()=>{
 const c=contract('old',{signingBonusUSD:10000}),f=fixture(d=>({contract:{...c,clubId:d<'2026-07-01'?'old':'next',salaries:[{...c.salaries[0]!,minorAnnualUSD:d<'2026-07-01'?63600:127100}]}}));
 recordUSPayrollPayment(f.ledger,{id:'bonus',playerId:'p',clubId:'old',date:'2026-01-01',kind:'signingBonus',usd:10000});
 const v=valueUSObservedSplitCBT(f.facts());expect(v.old![0]!.allocation!.bonusUSD).toBe(10000);expect(v.next![0]!.allocation!.bonusUSD).toBe(0);
 expect(v.old![0]!.valueUSD+v.next![0]!.valueUSD).toBe(790000);
});
it('retains the two actual paying clubs of a Rule5 return without charging the return fee as salary',()=>{
 const share:USRule5SalaryShare={version:1,policy:'R-pay',noticeId:'return',receiptId:'allocation',playerId:'p',originalClub:'next',returningClub:'old',from:'2026-04-10',through:'2026-12-31',selectedOn:'2025-12-10',sourceYear:2025,evidenceReceiptId:'salary2025',returnedLevel:'AAA',baseline:{kind:'minorUPC',originalWeeklyUSD:1000}};
 const f=fixture(d=>({contract:contract(d<share.from?'old':'next'),assignment:d<share.from?{}:{level:'AAA',rule5Share:share}}),'2026-04-30');
 const input=f.facts(),v=valueUSObservedSplitCBT(input);
 expect(v.next![0]!.allocation!.minorSplitUSD).toBe(3750);expect(v.old![0]!.allocation!.minorSplitUSD).toBeGreaterThan(0);
 expect(v.old![0]!.valueUSD+v.next![0]!.valueUSD).toBeCloseTo(input.receipt.players.p!.majorUSD+input.receipt.players.p!.minorSplitUSD,2);
});
it('rejects missing paid-day terms, mismatched rate or receipt, and missing release evidence',()=>{
 const f=fixture(()=>({contract:contract()}));
 const missing=f.facts();delete missing.ledger.contractEvidence;expect(()=>valueUSObservedSplitCBT(missing)).toThrow();
 const g=fixture(()=>({contract:contract()})),rate=g.facts();rate.ledger.contractEvidence!.players.p![0]!.contract!.salaries[0]!.majorUSD++;expect(()=>valueUSObservedSplitCBT(rate)).toThrow();
 const h=fixture(()=>({contract:contract()})),receipt=h.facts();receipt.receipt.players.p!.majorUSD++;expect(()=>valueUSObservedSplitCBT(receipt)).toThrow();
 const release=fixture(d=>d<'2026-07-01'?{contract:contract()}:null);recordUSPayrollPayment(release.ledger,{id:'missing',playerId:'p',clubId:'old',date:'2026-07-01',kind:'termination',usd:10000});expect(()=>valueUSObservedSplitCBT(release.facts())).toThrow();
});
it('allows unknown pre-observation terms only when no Major UPC salary was earned, and refuses mixed paid guarantees',()=>{
 const f=fixture(()=>({contract:contract()})),l=f.ledger;
 l.contractEvidence!.from='2026-02-01';l.contractEvidence!.players.p![0]!.from='2026-02-01';expect(valueUSObservedSplitCBT(f.facts()).old![0]!.valueUSD).toBe(780000);
 l.contractEvidence!.from='2026-04-01';l.contractEvidence!.players.p![0]!.from='2026-04-01';expect(()=>valueUSObservedSplitCBT(f.facts())).toThrow();
 const g=fixture(d=>({contract:contract('old',{majorSalaryGuaranteed:d<'2026-07-01'})}));expect(()=>valueUSObservedSplitCBT(g.facts())).toThrow();
});
it('uses the completed December ledger for a post-season release instead of the frozen October receipt',()=>{
 const c=contract(),f=fixture(d=>d<'2026-11-01'?{contract:c}:null,'2026-10-31'),october=f.facts().receipt;
 for(let date='2026-11-01';date<=f.ledger.closing;date=addCalendarDays(date,1)){
  recordUSPayrollDay(f.ledger,date,{});recordUSPayrollContractEvidence(f.ledger,date,date,{});
 }
 recordUSPayrollPayment(f.ledger,{id:'late-release',playerId:'p',clubId:'old',date:'2026-11-01',kind:'termination',usd:10000});
 const facts=f.facts();facts.releasedObligations=[{id:'late-release',playerId:'p',clubId:'old',date:'2026-11-01',contract:c,settlementReceiptId:'actual-late',amountUSD:10000}];
 const s={year:2026,clubs:[{id:'old'},{id:'next'}],closingContracts:{p:c},closingSeason:{registration:{opening:calendar.majorOpening,closing:calendar.majorClosing}},records:{budget:{ownership:{players:{}},forecasts:[],actuals:[]},completedSeasons:[{year:2026,payrollReceipt:october}]}} as unknown as Extract<USGameState,{phase:'offseason'}>;
 const before=JSON.stringify(s),result=closingUSLiveCBT(s,facts);expect(result.old!.salaryValueUSD).toBe(790000);expect(october.players.p!.terminationUSD).toBe(0);expect(JSON.stringify(s)).toBe(before);
 // The winter can disappear at opening. The following year still has both
 // the full financial ledger and the separate October game-activity cutoff.
 const archived=s.records.completedSeasons![0]!;archived.payrollReceipt=facts.receipt;archived.financialPayroll={ledger:structuredClone(facts.ledger),releasedObligations:structuredClone(facts.releasedObligations)};
 s.closingSeason.schedule=Object.entries(dates).flatMap(([level,d])=>[d.opening,d.lastGame].map(date=>({level,date,home:'old',away:'next'}))) as typeof s.closingSeason.schedule;
 validateUSCompletedFinancialPayroll(archived);expect(closingUSLiveCBT(JSON.parse(JSON.stringify(s)))).toEqual(result);
 const broken=structuredClone(archived);broken.payrollReceipt.through='2026-10-31';expect(()=>validateUSCompletedFinancialPayroll(broken)).toThrow();
 const missing=structuredClone(archived);missing.financialPayroll!.ledger.payments=[];expect(()=>validateUSCompletedFinancialPayroll(missing)).toThrow();
});
