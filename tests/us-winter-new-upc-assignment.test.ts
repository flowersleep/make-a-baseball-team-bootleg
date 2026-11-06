import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollClubCalendar,createUSPayrollLedger,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import {closingUSAssignedGuarantees} from '../src/leagues/us/live-assignment-tax';
import {usCBTContractLeaves} from '../src/leagues/us/cbt-accounting';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USCareerTransactions} from '../src/leagues/us/career-transactions';
import type {USGameState} from '../src/leagues/us/state';

type Winter=Extract<USGameState,{phase:'offseason'}>;
function calendars(year:number){
 const dates=Object.fromEntries(['AAA','AA','High-A','A','Rookie'].map(level=>[level,{opening:`${year}-04-01`,lastGame:`${year}-09-20`}])) as Parameters<typeof createT0MinorPayrollCalendar>[2];
 const cal=createUSPayrollClubCalendar(`${year}-03-26`,`${year}-09-27`,createT0MinorPayrollCalendar(year,`${year}-03-26`,dates));return {old:cal,signer:cal,expansion:cal};
}
function fixture({oldKind='guaranteed',signer='signer',recipient='expansion',summerTransfer=false}:{oldKind?:'guaranteed'|'split'|'none';signer?:string;recipient?:string;summerTransfer?:boolean}={}){
 const old:USDContract={clubId:'old',kind:'major',signedYear:2027,signedOn:'2027-01-01',salaries:[{year:2027,majorUSD:20000000,minorAnnualUSD:127100,minorWeeklyUSD:0}],signingBonusUSD:2000000,majorSalaryGuaranteed:oldKind!=='split',noTrade:false,waivedExpansionProtection:false};
 const next:USDContract={...old,clubId:signer,signedYear:2028,signedOn:'2027-11-06',salaries:[10000000,30000000].map((majorUSD,i)=>({year:2028+i,majorUSD,minorAnnualUSD:127100,minorWeeklyUSD:0})),signingBonusUSD:4000000,majorSalaryGuaranteed:true};
 const firstSigned=oldKind==='none'?next.signedOn!:'2020-07-15',ledger=createUSPayrollLedger(2027),cal=calendars(2027);
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){
  const c=day<'2027-11-01'?(oldKind==='none'?null:{...old,clubId:summerTransfer&&day>='2027-05-01'?'signer':'old'}):day<next.signedOn!?null:{...next,clubId:day<'2027-11-18'?signer:recipient};
  recordUSPayrollDay(ledger,day,c?.salaries.some(r=>r.year===2027)?{p:payrollAssignment(c,2027,firstSigned,'MLB','active')}:{});recordUSPayrollContractEvidence(ledger,day,day,c?{p:c}:{});
 }
 if(oldKind!=='none')recordUSPayrollPayment(ledger,{id:'prior-upc-bonus',playerId:'p',clubId:'old',date:old.signedOn!,kind:'signingBonus',usd:old.signingBonusUSD});
 recordUSPayrollPayment(ledger,{id:'winter-upc-bonus',playerId:'p',clubId:signer,date:next.signedOn!,kind:'signingBonus',usd:next.signingBonusUSD});
 const ownership:USCareerTransactions={version:1,players:{p:{firstSignedOn:firstSigned,through:'2027-12-31',qualifyingOffers:[],events:oldKind==='none'?[{id:'first',date:firstSigned,fromClub:null,toClub:signer,kind:'firstContract',basis:'generated-contract-transaction'}]:[{id:'first',date:firstSigned,fromClub:null,toClub:'old',kind:'firstContract',basis:'generated-contract-transaction'},{id:'free-agency',date:'2027-11-01',fromClub:'old',toClub:null,kind:'ownershipChange',basis:'generated-contract-transaction'},{id:'new-signing',date:next.signedOn!,fromClub:null,toClub:signer,kind:'ownershipChange',basis:'generated-contract-transaction'}]}}};
 if(summerTransfer){ownership.players.p!.events[1]!.fromClub='signer';ownership.players.p!.events.splice(1,0,{id:'summer',date:'2027-05-01',fromClub:'old',toClub:'signer',kind:'ownershipChange',basis:'generated-contract-transaction'});}
 ownership.players.p!.events.push({id:'expansion',date:'2027-11-18',fromClub:signer,toClub:recipient,kind:'ownershipChange',basis:'generated-contract-transaction'});
 const receipt=settleUSPayroll(ledger,cal),observed={ledger,calendars:cal,receipt,releasedObligations:[]};
 const state={year:2027,clubs:['old','signer','expansion'].map(id=>({id})),closingContracts:oldKind==='none'?{}:{p:{...old,clubId:summerTransfer?'signer':'old'}},closingSeason:{registration:{opening:'2027-03-26',closing:'2027-09-27'}},records:{archives:[],budget:{ownership,forecasts:[],actuals:[]},completedSeasons:[{year:2027,payrollReceipt:receipt,financialPayroll:{ledger,calendars:cal,releasedObligations:[]}}]}} as unknown as Winter;
 return {state,observed,old,next,signer,recipient,firstSigned};
}
function followingYear(f:ReturnType<typeof fixture>,first:ReturnType<typeof closingUSLiveCBT>){
 const state=structuredClone(f.state),ledger=createUSPayrollLedger(2028),cal=calendars(2028),c={...f.next,clubId:f.recipient};
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{p:payrollAssignment(c,2028,f.firstSigned,'MLB','active')});recordUSPayrollContractEvidence(ledger,day,day,{p:c});}
 const receipt=settleUSPayroll(ledger,cal);state.year=2028;state.closingContracts={p:c};state.closingSeason.registration={...state.closingSeason.registration,opening:'2028-03-26',closing:'2028-09-27'};
 state.records.budget!.actuals!.push({year:2027,cbt:JSON.parse(JSON.stringify(first))} as NonNullable<NonNullable<Winter['records']['budget']>['actuals']>[number]);
 // This focused fixture supplies the retained payroll fields consumed by closing.
 state.records.completedSeasons!.push({year:2028,payrollReceipt:receipt,financialPayroll:{ledger,calendars:cal,releasedObligations:[]}} as unknown as NonNullable<Winter['records']['completedSeasons']>[number]);
 return closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]});
}
it('retains the previous guaranteed season while independently assigning a new winter UPC and its paid bonus',()=>{
 const f=fixture(),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),a=r.signer!.assignmentReconciliations![0]!;
 expect(closingUSAssignedGuarantees(f.state,f.observed).ids.has('p')).toBe(false);
 expect(r.old!.salaryValueUSD).toBe(22000000);expect(r.signer!.salaryValueUSD).toBe(0);expect(r.expansion!.salaryValueUSD).toBe(0);
 expect(a.compensation.totalUSD).toBe(4000000);expect(a.compensation.heldFrom).toBe('2027-11-06');expect(a.compensation.years[0]!.paymentReceiptIds).toEqual(['winter-upc-bonus']);expect(a.priorAllocations).toEqual([]);
 expect(a.reconciliation.salaryAdjustmentsByYear).toEqual({2028:2000000,2029:2000000});expect(a.assigneeValue!.valuation!.salaryByYear).toEqual({2028:20000000,2029:20000000});
 expect(a.assignorValue.assignedOut!.originalValuation!.aavUSD).toBe(22000000);expect(f.observed.receipt.players.p!.totalUSD).toBe(26000000);
 expect(JSON.stringify(f)).toBe(before);const restored=JSON.parse(before);expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
 const next=followingYear(restored,r);expect(next.old!.salaryValueUSD).toBe(0);expect(next.signer!.adjustmentsUSD).toBe(2000000);expect(next.expansion!.salaryValueUSD).toBe(20000000);
});
it('preserves actual split-UPC earnings and attributes neither the old bonus nor winter bonus twice',()=>{
 const f=fixture({oldKind:'split'}),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed);
 expect(r.old!.salaryValueUSD).toBe(22000000);expect(r.old!.contractValues![0]!.allocation!.paymentReceiptIds).toEqual(['prior-upc-bonus']);expect(r.signer!.assignmentReconciliations![0]!.compensation.totalUSD).toBe(4000000);
 expect(Object.values(r).reduce((n,c)=>n+c.salaryValueUSD+c.adjustmentsUSD,0)).toBe(22000000);expect(JSON.stringify(f)).toBe(before);expect(followingYear(f,r).expansion!.salaryValueUSD).toBe(20000000);
});
it('keeps separate old and new UPC components when either the winter signer or recipient is the former club',()=>{
 for(const options of [{signer:'old',recipient:'expansion'},{signer:'signer',recipient:'old'}]){
  const f=fixture(options),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),leaves=usCBTContractLeaves(r.old!.contractValues!);
  expect(r.old!.salaryValueUSD).toBe(22000000);expect(leaves).toHaveLength(2);expect(leaves.find(v=>v.contract?.signedYear===2027)!.valueUSD).toBe(22000000);expect(leaves.find(v=>v.contract?.signedYear===2028)!.valueUSD).toBe(0);
  const next=followingYear(f,r);expect(next[options.signer]!.adjustmentsUSD).toBe(2000000);expect(next[options.recipient]!.salaryValueUSD).toBe(20000000);expect(JSON.stringify(f)).toBe(before);
 }
});
it('finds a first winter signing absent from the season-end snapshot and preserves only its actual future obligations',()=>{
 const f=fixture({oldKind:'none'}),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed);
 expect(Object.values(r).every(c=>c.salaryValueUSD===0&&c.adjustmentsUSD===0)).toBe(true);expect(r.signer!.assignmentReconciliations).toHaveLength(1);expect(f.observed.receipt.players.p!.totalUSD).toBe(4000000);expect(JSON.stringify(f)).toBe(before);
 const next=followingYear(f,r);expect(next.signer!.adjustmentsUSD).toBe(2000000);expect(next.expansion!.salaryValueUSD).toBe(20000000);
});
it('separates two different assigned UPCs for one player without treating a new winter signing as reacquisition of the old UPC',()=>{
 const f=fixture({summerTransfer:true,signer:'old'}),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),proofs=r.old!.assignmentReconciliations!;
 expect(proofs.map(p=>p.receiptId)).toEqual(['summer','expansion']);expect(proofs.every(p=>!p.acquisition)).toBe(true);
 expect(proofs[0]!.compensation.years[0]!.paymentReceiptIds).toEqual(['prior-upc-bonus']);expect(proofs[1]!.compensation.years[0]!.paymentReceiptIds).toEqual(['winter-upc-bonus']);
 expect(proofs[0]!.assignorValue.contract!.signedYear).toBe(2027);expect(proofs[1]!.assignorValue.contract!.signedYear).toBe(2028);expect(proofs[1]!.assignorValue.valueUSD).toBe(0);
 expect(usCBTContractLeaves(r.old!.contractValues!)).toHaveLength(2);expect(usCBTContractLeaves(r.signer!.contractValues!)).toHaveLength(1);expect(r.signer!.salaryValueUSD).toBeCloseTo(20000000*149/186,8);
 expect(closingUSAssignedGuarantees(f.state,f.observed).ids.has('p')).toBe(true);expect(JSON.stringify(f)).toBe(before);
 const next=followingYear(JSON.parse(before),r);expect(next.old!.adjustmentsUSD).toBe(2000000);expect(next.expansion!.salaryValueUSD).toBe(20000000);
});
it('rejects unproven winter payments, missing old-season allocations and unsupported current-season amendments',()=>{
 for(const change of [
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.payments=f.observed.ledger.payments.filter(p=>p.id!=='winter-upc-bonus');f.observed.receipt=settleUSPayroll(f.observed.ledger,f.observed.calendars);},
  (f:ReturnType<typeof fixture>)=>{delete f.state.closingContracts.p;},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.contractEvidence!.players.p!.find(r=>r.contract?.signedYear===2028)!.contract!.previousTerms=[f.old];},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.contractEvidence!.players.p!.find(r=>r.contract?.signedYear===2028)!.contract!.salaries.unshift({...f.old.salaries[0]!});},
 ]){const f=fixture();change(f);const before=JSON.stringify(f);expect(()=>closingUSLiveCBT(f.state,f.observed)).toThrow();expect(JSON.stringify(f)).toBe(before);}
});
