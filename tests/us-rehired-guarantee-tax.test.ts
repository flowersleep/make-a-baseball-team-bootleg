import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import {settleUSClubCBT,usCBTContractLeaves} from '../src/leagues/us/cbt-accounting';
import {createUSFixedFinancialPolicy} from '../src/leagues/us/financial-policy';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USGameState} from '../src/leagues/us/state';

type Winter=Extract<USGameState,{phase:'offseason'}>;
const contract=(changes:Partial<USDContract>={}):USDContract=>({clubId:'old',kind:'major',signedYear:2026,signedOn:'2026-01-01',salaries:[{year:2026,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:0}],signingBonusUSD:10000,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false,...changes});
const nextContract=(clubId='next')=>contract({clubId,signedOn:'2026-07-10',signingBonusUSD:50000,salaries:[2026,2027].map((year,i)=>({year,majorUSD:i?6000000:2000000,minorAnnualUSD:127100,minorWeeklyUSD:0}))});
function calendars(year=2026){
 const dates=Object.fromEntries(['AAA','AA','High-A','A','Rookie'].map(level=>[level,{opening:`${year}-04-01`,lastGame:`${year}-09-20`}]));
 const calendar=createUSPayrollClubCalendar(`${year}-03-26`,`${year}-09-27`,createT0MinorPayrollCalendar(year,`${year}-03-26`,dates as Parameters<typeof createT0MinorPayrollCalendar>[2]));
 return {old:calendar,next:calendar};
}
function fixture(next=nextContract(),old=contract()){
 const ledger=createUSPayrollLedger(2026),cal=calendars(),release='2026-07-01';
 for(let date=ledger.opening;date<=ledger.closing;date=addCalendarDays(date,1)){
  const c=date<release?old:date>=next.signedOn!?next:null;
  recordUSPayrollDay(ledger,date,c?{p:payrollAssignment(c,2026,'2020-07-15','MLB','active')}:{});
  recordUSPayrollContractEvidence(ledger,date,date,c?{p:c}:{});
 }
 for(const [id,c] of [['old-bonus',old],['new-bonus',next]] as const)if(c.signingBonusUSD)recordUSPayrollPayment(ledger,{id,playerId:'p',clubId:c.clubId,date:c.signedOn!,kind:'signingBonus',usd:c.signingBonusUSD});
 recordUSPayrollPayment(ledger,{id:'release',playerId:'p',clubId:'old',date:release,kind:'termination',usd:100000});
 const observed={ledger,calendars:cal,receipt:settleUSPayroll(ledger,cal),releasedObligations:[{id:'release',playerId:'p',clubId:'old',date:release,contract:old,settlementReceiptId:'actual-release',amountUSD:100000}]};
 const state={year:2026,clubs:[{id:'old'},{id:'next'}],closingContracts:{p:next},closingSeason:{registration:{opening:cal.old.majorOpening,closing:cal.old.majorClosing}},records:{budget:{ownership:{players:{p:{events:[{date:release,fromClub:'old',toClub:null},{date:next.signedOn,fromClub:null,toClub:next.clubId}]}}},forecasts:[],actuals:[]},completedSeasons:[{year:2026,payrollReceipt:observed.receipt}]}} as unknown as Winter;
 return {state,observed};
}
it('keeps released earnings with the former payer and values the separate new guaranteed UPC',()=>{
 const f=fixture(),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),fraction=80/186,aav=(2000000*fraction+6000000+50000)/(fraction+1);
 expect(r.old!.salaryValueUSD).toBeCloseTo(780000*97/186+110000,2);
 expect(r.next!.salaryValueUSD).toBeCloseTo(aav*fraction,8);
 expect(r.old!.contractValues![0]!.allocation).toMatchObject({majorUSD:Math.round(780000*97/186*100)/100,bonusUSD:10000,terminationUSD:100000,paymentReceiptIds:['old-bonus','release']});
 expect(r.next!.contractValues![0]!.valuation!.aavUSD).toBeCloseTo(aav,8);
 expect(JSON.stringify(f)).toBe(before);const loaded=JSON.parse(before);expect(closingUSLiveCBT(loaded.state,loaded.observed)).toEqual(r);
});
it('retains both UPCs after a same-club return and recovers the new partial-year AAV next year',()=>{
 const c=nextContract('old'),f=fixture(c),first=closingUSLiveCBT(f.state,f.observed),value=first.old!.contractValues![0]!;
 expect(first.old!.contractValues).toHaveLength(1);expect(value.components).toHaveLength(2);
 const newUPC=usCBTContractLeaves([value]).find(v=>v.valuation)!;
 expect(newUPC.contract).toEqual(c);expect(value.valueUSD).toBe(newUPC.valueUSD+Math.round((780000*97/186+110000)*100)/100);
 const ledger=createUSPayrollLedger(2027),cal=calendars(2027);
 for(let date=ledger.opening;date<=ledger.closing;date=addCalendarDays(date,1)){recordUSPayrollDay(ledger,date,{p:payrollAssignment(c,2027,'2020-07-15','MLB','active')});recordUSPayrollContractEvidence(ledger,date,date,{p:c});}
 const receipt=settleUSPayroll(ledger,cal),next=JSON.parse(JSON.stringify(f.state)) as Winter;
 next.year=2027;next.closingSeason.registration={...next.closingSeason.registration,opening:cal.old.majorOpening,closing:cal.old.majorClosing};
 next.records.budget!.ownership.players={};next.records.budget!.actuals=[{year:2026,cbt:first}] as NonNullable<Winter['records']['budget']>['actuals'];
 next.records.completedSeasons=[{year:2027,payrollReceipt:receipt}] as Winter['records']['completedSeasons'];
 expect(closingUSLiveCBT(next,{ledger,calendars:cal,receipt,releasedObligations:[]}).old!.salaryValueUSD).toBe(newUPC.valuation!.salaryByYear[2027]);
 value.components![0]!.contract!.salaries[0]!.majorUSD++;expect(c.salaries[0]!.majorUSD).toBe(2000000);
});
it('intersects contract evidence when identical payroll rates produce one continuous salary interval',()=>{
 const c=contract({signedOn:'2026-07-01',signingBonusUSD:0}),f=fixture(c,contract({signingBonusUSD:0}));
 expect(f.observed.ledger.players.p).toHaveLength(1);
 const r=closingUSLiveCBT(f.state,f.observed);
 expect(r.old!.salaryValueUSD).toBeCloseTo(780000+100000,2);
 expect(r.old!.contractValues![0]!.components).toHaveLength(2);
});
it('also retains actual earnings of a formally released split UPC before the new guarantee',()=>{
 const f=fixture(nextContract(),contract({majorSalaryGuaranteed:false})),r=closingUSLiveCBT(f.state,f.observed);
 expect(r.old!.salaryValueUSD).toBeCloseTo(780000*97/186+110000,2);
 expect(r.old!.contractValues![0]!.allocation!.basis).toBe('observed-split-upc');
});
it('rejects missing formal release, incorrect dated cash, altered aggregate or club payment evidence',()=>{
 const f=fixture();
 const mutations=[(v:typeof f)=>{v.observed.releasedObligations=[];},(v:typeof f)=>{v.observed.ledger.payments.find(p=>p.id==='release')!.usd--;v.observed.receipt=settleUSPayroll(v.observed.ledger,v.observed.calendars);},(v:typeof f)=>{v.observed.ledger.payments=v.observed.ledger.payments.filter(p=>p.id!=='new-bonus');v.observed.receipt=settleUSPayroll(v.observed.ledger,v.observed.calendars);},(v:typeof f)=>{v.observed.receipt.players.p!.majorUSD++;},(v:typeof f)=>{v.observed.receipt.playerClubs!.p!.old!.majorUSD++;}];
 for(const mutate of mutations){const copy=structuredClone(f);mutate(copy);expect(()=>closingUSLiveCBT(copy.state,copy.observed)).toThrow();}
});
it('rejects replacement amendments, a continuing multi-year release and an assignment after the new signing',()=>{
 const f=fixture(),amended=structuredClone(f);amended.state.closingContracts.p!.previousTerms=[f.observed.releasedObligations[0]!.contract];expect(()=>closingUSLiveCBT(amended.state,amended.observed)).toThrow();
 const multi=fixture(nextContract(),contract({salaries:[2026,2027].map(year=>({year,majorUSD:780000,minorAnnualUSD:127100,minorWeeklyUSD:0}))}));expect(()=>closingUSLiveCBT(multi.state,multi.observed)).toThrow();
 const assigned=structuredClone(f);assigned.state.records.budget!.ownership.players.p!.events.push({id:'later-assignment',date:'2026-08-01',fromClub:'next',toClub:'old',kind:'ownershipChange',basis:'generated-contract-transaction'});expect(()=>closingUSLiveCBT(assigned.state,assigned.observed)).toThrow();
});
it('rejects new salary before signing, old salary after release, missing new paid days and wrong new rates',()=>{
 const f=fixture();
 const mutations=[(v:typeof f)=>{v.observed.ledger.contractEvidence!.players.p!.at(-1)!.contract!.signedOn='2026-07-11';v.state.closingContracts.p!.signedOn='2026-07-11';},(v:typeof f)=>{v.observed.releasedObligations[0]!.date='2026-06-30';v.observed.ledger.payments.find(p=>p.id==='release')!.date='2026-06-30';},(v:typeof f)=>{v.observed.ledger.players.p!.at(-1)!.employment='unpaid';},(v:typeof f)=>{v.observed.ledger.players.p!.at(-1)!.majorUSD++;}];
 for(const mutate of mutations){const copy=structuredClone(f);mutate(copy);copy.observed.receipt=settleUSPayroll(copy.observed.ledger,copy.observed.calendars);expect(()=>closingUSLiveCBT(copy.state,copy.observed)).toThrow();}
});
it('validates compound receipts, including their leaf sums, player identities, club and unique evidence',()=>{
 const f=fixture(nextContract('old')),value=closingUSLiveCBT(f.state,f.observed).old!.contractValues![0]!;
 const mutations=[(v:typeof value)=>{v.valueUSD++;},(v:typeof value)=>{v.components![0]!.id='another';},(v:typeof value)=>{v.components![1]!.receiptId=v.components![0]!.receiptId;},(v:typeof value)=>{v.components![0]!.contract!.clubId='next';},(v:typeof value)=>{v.components![0]!.components=[];},(v:typeof value)=>{v.contract=nextContract('old');}];
 for(const mutate of mutations){const copy=structuredClone(value);mutate(copy);expect(()=>settleUSClubCBT({year:2026,clubId:'old',contracts:[copy],adjustments:[],benefits:createUSFixedFinancialPolicy(2026,32).benefits,previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0})).toThrow();}
});
