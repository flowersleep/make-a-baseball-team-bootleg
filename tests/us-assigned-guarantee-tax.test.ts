import {expect,it} from 'vitest';
import {addCalendarDays} from '../src/leagues/us/calendar';
import {createT0MinorPayrollCalendar} from '../src/leagues/us/minor-payroll-calendar';
import {createUSPayrollLedger,createUSPayrollClubCalendar,payrollAssignment,recordUSPayrollDay,recordUSPayrollPayment,settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {recordUSPayrollContractEvidence} from '../src/leagues/us/payroll-contract-evidence';
import {valueUSObservedGuaranteedAssignment,validateUSCBTAssignmentTaxReceipt,validateUSCBTAssignmentChain} from '../src/leagues/us/cbt-assignment-valuation';
import {valueUSGuaranteedCBT,valueUSNewGuaranteedCBT} from '../src/leagues/us/cbt-contract-allocation';
import {settleUSClubCBT,usCBTContractLeaves} from '../src/leagues/us/cbt-accounting';
import {createUSFixedFinancialPolicy} from '../src/leagues/us/financial-policy';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import {closingUSAssignedGuarantees} from '../src/leagues/us/live-assignment-tax';
import {usCBTAssignmentCreditEvidence} from '../src/leagues/us/cbt-assignment-credit';
import {calculateUSCBTOvercharge} from '../src/leagues/us/cbt-overcharge';
import {validateUSCompletedFinancialPayroll} from '../src/leagues/us/completed-payroll';
import type {USCBTObservedCompensationYear} from '../src/leagues/us/cbt-assignment-compensation';
import type {USDContract} from '../src/leagues/us/personnel';
import type {USCareerTransactions} from '../src/leagues/us/career-transactions';
import type {USGameState} from '../src/leagues/us/state';

type Winter=Extract<USGameState,{phase:'offseason'}>;
const contract=(major=[10000000,20000000,30000000]):USDContract=>({clubId:'old',kind:'major',signedYear:2026,signedOn:'2025-11-20',salaries:major.map((majorUSD,i)=>({year:2026+i,majorUSD,minorAnnualUSD:127100,minorWeeklyUSD:0})),signingBonusUSD:6000000,majorSalaryGuaranteed:true,noTrade:false,waivedExpansionProtection:false});
function calendars(year:number){
 const dates=Object.fromEntries(['AAA','AA','High-A','A','Rookie'].map(level=>[level,{opening:`${year}-04-01`,lastGame:`${year}-09-20`}])) as Parameters<typeof createT0MinorPayrollCalendar>[2];
 const c=createUSPayrollClubCalendar(`${year}-03-26`,`${year}-09-27`,createT0MinorPayrollCalendar(year,`${year}-03-26`,dates));return {old:c,next:c,third:c,fourth:c};
}
function fixture(c=contract(),date='2027-06-26',following:{id:string;date:string;fromClub:string;toClub:string}[]=[]){
 const assignments=[{id:'assignment',date,fromClub:'old',toClub:'next'},...following];
 const history:USCBTObservedCompensationYear[]=[];
 for(const year of [2025,2026,2027]){
  const ledger=createUSPayrollLedger(year),cal=calendars(year);
  for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){
   const actual=day<c.signedOn!?null:{...c,clubId:assignments.filter(e=>e.date<=day).at(-1)?.toClub??'old'};
   recordUSPayrollDay(ledger,day,actual?.salaries.some(r=>r.year===year)?{p:payrollAssignment(actual,year,'2020-07-15','MLB','active')}:{});recordUSPayrollContractEvidence(ledger,day,day,actual?{p:actual}:{});
  }
  if(c.signingBonusUSD&&c.signedOn!.startsWith(String(year)))recordUSPayrollPayment(ledger,{id:'bonus',playerId:'p',clubId:'old',date:c.signedOn!,kind:'signingBonus',usd:c.signingBonusUSD});
  history.push({ledger,calendars:cal,receipt:settleUSPayroll(ledger,cal),receiptId:`observed:${year}`});
 }
 const ownership:USCareerTransactions={version:1,players:{p:{firstSignedOn:'2020-07-15',through:'2027-12-31',qualifyingOffers:[],events:[{id:'first',date:'2020-07-15',fromClub:null,toClub:'old',kind:'firstContract',basis:'generated-contract-transaction'},...assignments.map(e=>({...e,kind:'ownershipChange' as const,basis:'generated-contract-transaction' as const}))]}}};
 const original=c.salaries.some(r=>r.year===2026)?valueUSNewGuaranteedCBT(c,{opening:'2026-03-26',closing:'2026-09-27'},'2026-03-26'):null;
 const priorAssessments=original?[settleUSClubCBT({year:2026,clubId:'old',contracts:[{id:'p',receiptId:'allocated:2026',valueUSD:original.salaryByYear[2026]!,contract:c,valuation:original}],adjustments:[],benefits:createUSFixedFinancialPolicy(2026,32).benefits,previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0})]:[];
 const current=history[2]!,observed={ledger:current.ledger,calendars:current.calendars,receipt:current.receipt,releasedObligations:[]};
 const state={year:2027,clubs:[{id:'old'},{id:'next'},{id:'third'},{id:'fourth'}],closingContracts:{p:{...c,clubId:assignments.at(-1)!.toClub}},closingSeason:{registration:{opening:'2027-03-26',closing:'2027-09-27'}},records:{archives:[],budget:{ownership,forecasts:[],actuals:priorAssessments.length?[{year:2026,cbt:{old:priorAssessments[0]!}}]:[]},completedSeasons:history.map(h=>({year:h.ledger.year,payrollReceipt:h.receipt,financialPayroll:{ledger:h.ledger,calendars:h.calendars,releasedObligations:[]}}))}} as unknown as Winter;
 return {input:{playerId:'p',contract:c,assignmentReceiptId:'assignment',ownership,history,priorAssessments},state,observed};
}
it('uses the former club through assignment day and recalculates the recipient from the following day',()=>{
 const f=fixture(),before=JSON.stringify(f),r=valueUSObservedGuaranteedAssignment(f.input);
 expect(r.assignorValue.valueUSD).toBe(11000000);expect(r.compensation.years.at(-1)!.majorUSD).toBeCloseTo(20000000*92/186,2);
 expect(r.assigneeValue!.valuation!.yearWeights).toEqual({2027:.5,2028:1});expect(r.assigneeValue!.valueUSD).toBeCloseTo(40000000/1.5*.5,8);expect(r.assigneeValue!.valuation!.signingBonusUSD).toBe(0);
 expect(r.priorAllocations).toEqual([{year:2026,valueUSD:22000000,receiptIds:['allocated:2026'],seasonWeight:1}]);
 expect(r.reconciliation.kind).toBe('overcharge');expect(r.reconciliation.salaryAdjustmentsByYear[2027]).toBeCloseTo((r.compensation.totalUSD-33000000)/3,8);
 expect(JSON.stringify(f)).toBe(before);expect(valueUSObservedGuaranteedAssignment(JSON.parse(before).input)).toEqual(r);
});
it('connects both clubs and the current correction to actual closing, without changing earlier tax or cash evidence',()=>{
 const f=fixture(),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),assignment=r.old!.assignmentReconciliations![0]!;
 expect(r.old!.salaryValueUSD).toBe(11000000);expect(r.old!.adjustmentsUSD).toBe(assignment.reconciliation.salaryAdjustmentsByYear[2027]);
 expect(r.next!.salaryValueUSD).toBeCloseTo(40000000/3,8);expect(r.next!.contractValues![0]!.valuation!.scope).toBe('assignment');
 expect(r.old!.contractValues![0]!.assignedOut!.date).toBe('2027-06-26');expect(r.next!.assignmentReconciliations).toBeUndefined();
 expect(JSON.stringify(f)).toBe(before);const restored=JSON.parse(before);expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
 restored.state.records.budget.actuals.push({year:2027,cbt:r});expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
});
it('preserves a former club undercharge and the receiving AAV through the next-year closing after JSON reload',()=>{
 const f=fixture(contract([30000000,20000000,10000000])),first=closingUSLiveCBT(f.state,f.observed),proof=first.old!.assignmentReconciliations![0]!;
 expect(proof.reconciliation.kind).toBe('undercharge');expect(proof.reconciliation.salaryAdjustmentsByYear[2028]).toBeCloseTo(proof.reconciliation.netPaidMinusAllocatedUSD/1.5,8);
 const state=JSON.parse(JSON.stringify(f.state)) as Winter,ledger=createUSPayrollLedger(2028),cal=calendars(2028),c=state.closingContracts.p!;
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{p:payrollAssignment(c,2028,'2020-07-15','MLB','active')});recordUSPayrollContractEvidence(ledger,day,day,{p:c});}
 const receipt=settleUSPayroll(ledger,cal);state.year=2028;state.closingSeason.registration={...state.closingSeason.registration,opening:'2028-03-26',closing:'2028-09-27'};
 state.records.budget!.actuals!.push({year:2027,cbt:JSON.parse(JSON.stringify(first))} as NonNullable<Winter['records']['budget']>['actuals'] extends (infer T)[]|undefined?T:never);
 state.records.completedSeasons!.push({year:2028,payrollReceipt:receipt} as NonNullable<Winter['records']['completedSeasons']>[number]);
 const before=JSON.stringify(state),next=closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]});
 expect(next.old!.salaryValueUSD).toBe(0);expect(next.old!.adjustmentsUSD).toBe(proof.reconciliation.salaryAdjustmentsByYear[2028]);expect(next.next!.salaryValueUSD).toBeCloseTo(20000000/1.5,8);
 expect(next.old!.assignmentReconciliations).toBeUndefined();expect(JSON.stringify(state)).toBe(before);expect(closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]})).toEqual(next);
 expect(closingUSAssignedGuarantees(state).adjustments.old![0]!.usd).toBe(proof.reconciliation.salaryAdjustmentsByYear[2028]);
 expect(()=>closingUSAssignedGuarantees(f.state)).toThrow();
});
it('retains a new midseason contract partial first-year AAV instead of assuming a full season',()=>{
 const c={...contract(),signedYear:2027,signedOn:'2027-05-01',salaries:contract().salaries.filter(r=>r.year>=2027)},f=fixture(c),r=closingUSLiveCBT(f.state,f.observed),out=r.old!.contractValues![0]!;
 const original=valueUSNewGuaranteedCBT(c,{opening:'2027-03-26',closing:'2027-09-27'},c.signedOn);
 expect(out.assignedOut!.originalValuation).toEqual(original);expect(out.valueUSD).toBeCloseTo(original.aavUSD*57/186,8);expect(r.old!.assignmentReconciliations![0]!.priorAllocations).toEqual([]);
});
it('handles an assignment on the last playing day with zero current receiving allocation and future AAV retained',()=>{
 const f=fixture(contract(),'2027-09-27'),r=closingUSLiveCBT(f.state,f.observed);
 expect(r.old!.salaryValueUSD).toBe(22000000);expect(r.next!.salaryValueUSD).toBe(0);expect(r.next!.contractValues![0]!.valuation!.salaryByYear).toEqual({2028:30000000});
});
it('refuses missing or altered prior compensation and allocations rather than substituting face-value salary',()=>{
 for(const change of [
  (f:ReturnType<typeof fixture>)=>{f.input.history=f.input.history.filter(h=>h.ledger.year!==2025);},
  (f:ReturnType<typeof fixture>)=>{f.input.priorAssessments=[];},
  (f:ReturnType<typeof fixture>)=>{f.input.priorAssessments[0]!.contractValues![0]!.valueUSD++;},
  (f:ReturnType<typeof fixture>)=>{f.input.priorAssessments[0]!.tax.total++;},
  (f:ReturnType<typeof fixture>)=>{f.input.history[0]!.ledger.payments=[];},
 ]){const f=fixture();change(f);const before=JSON.stringify(f);expect(()=>valueUSObservedGuaranteedAssignment(f.input)).toThrow();expect(JSON.stringify(f)).toBe(before);}
});
it('rejects recipient salary or terms drift, absent observations and unmatched ownership changes',()=>{
 const mutations=[
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.players.p!.at(-1)!.majorUSD++;f.observed.receipt=settleUSPayroll(f.observed.ledger,f.observed.calendars);},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.contractEvidence!.players.p!.at(-1)!.contract!.signingBonusUSD++;},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.contractEvidence!.players.p!.pop();},
  (f:ReturnType<typeof fixture>)=>{f.state.records.budget!.ownership.players.p!.events.push({id:'second',date:'2027-08-01',fromClub:'next',toClub:'old',kind:'ownershipChange',basis:'generated-contract-transaction'});},
 ];
 for(const change of mutations){const f=fixture();change(f);const before=JSON.stringify(f);expect(()=>closingUSLiveCBT(f.state,f.observed)).toThrow();expect(JSON.stringify(f)).toBe(before);}
});
const secondAssignment=(toClub='third')=>({id:'second-assignment',date:'2027-08-01',fromClub:'next',toClub});
it('chains consecutive assignments without counting the intermediate incoming AAV as a second holding',()=>{
 const f=fixture(contract(),'2027-06-26',[secondAssignment()]),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),first=r.old!.assignmentReconciliations![0]!,second=r.next!.assignmentReconciliations![0]!;
 expect(second.acquisition).toEqual({receiptId:first.receiptId,date:first.date,value:first.assigneeValue});expect(second.assignorValue.assignedOut!.from).toBe('2027-06-27');
 expect(r.next!.salaryValueUSD).toBeCloseTo(first.assigneeValue!.valuation!.aavUSD*36/186,8);expect(r.next!.contractValues).toHaveLength(1);expect(r.next!.contractValues![0]!.assignedOut).toBeDefined();
 expect(second.compensation.totalUSD).toBeCloseTo(20000000*36/186,2);expect(second.compensation.years).toHaveLength(1);expect(second.compensation.years[0]!.bonusUSD).toBe(0);
 expect(r.third!.salaryValueUSD).toBeCloseTo((20000000*57/186+30000000)/(1+57/186)*57/186,8);
 expect(first.assigneeValue!.valueUSD).toBeCloseTo(40000000/3,8);expect(r.next!.salaryValueUSD).toBeLessThan(first.assigneeValue!.valueUSD);
 expect(()=>validateUSCBTAssignmentChain([second,first])).not.toThrow();expect(JSON.stringify(f)).toBe(before);
 const restored=JSON.parse(before);expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);restored.state.records.budget.actuals.push({year:2027,cbt:r});expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
});
it('requires the actual acquisition receipt and refuses broken or altered links',()=>{
 const f=fixture(contract(),'2027-06-26',[secondAssignment()]),first=valueUSObservedGuaranteedAssignment(f.input),input={...f.input,contract:{...f.input.contract,clubId:'next'},assignmentReceiptId:'second-assignment'};
 expect(()=>valueUSObservedGuaranteedAssignment(input)).toThrow();
 const second=valueUSObservedGuaranteedAssignment({...input,acquisition:first});expect(()=>validateUSCBTAssignmentChain([first,second])).not.toThrow();expect(()=>validateUSCBTAssignmentChain([second])).toThrow();
 const changed=structuredClone(first);changed.assigneeValue!.valueUSD++;expect(()=>valueUSObservedGuaranteedAssignment({...input,acquisition:changed})).toThrow();
 const wrong=structuredClone(second);wrong.acquisition!.receiptId='unrelated';expect(()=>validateUSCBTAssignmentChain([first,wrong])).toThrow();
 const detached=structuredClone(second);detached.acquisition!.date='2027-06-25';expect(()=>validateUSCBTAssignmentChain([first,detached])).toThrow();
 expect(()=>validateUSCBTAssignmentChain([first,second,first])).toThrow();
});
it('preserves both former-club obligations and the final club AAV into the next actual closing year',()=>{
 const f=fixture(contract([30000000,20000000,10000000]),'2027-06-26',[secondAssignment()]),first=closingUSLiveCBT(f.state,f.observed),state=JSON.parse(JSON.stringify(f.state)) as Winter;
 const ledger=createUSPayrollLedger(2028),cal=calendars(2028),c=state.closingContracts.p!;
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{p:payrollAssignment(c,2028,'2020-07-15','MLB','active')});recordUSPayrollContractEvidence(ledger,day,day,{p:c});}
 const receipt=settleUSPayroll(ledger,cal);state.year=2028;state.closingSeason.registration={...state.closingSeason.registration,opening:'2028-03-26',closing:'2028-09-27'};
 state.records.budget!.actuals!.push({year:2027,cbt:JSON.parse(JSON.stringify(first))} as NonNullable<NonNullable<Winter['records']['budget']>['actuals']>[number]);state.records.completedSeasons!.push({year:2028,payrollReceipt:receipt} as NonNullable<Winter['records']['completedSeasons']>[number]);
 const before=JSON.stringify(state),next=closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]});
 for(const club of ['old','next'])expect(next[club]!.adjustmentsUSD).toBe(first[club]!.assignmentReconciliations![0]!.reconciliation.salaryAdjustmentsByYear[2028]);
 expect(next.third!.salaryValueUSD).toBe(first.third!.contractValues![0]!.valuation!.salaryByYear[2028]);expect(JSON.stringify(state)).toBe(before);
 const broken=JSON.parse(before) as Winter;delete broken.records.budget!.actuals!.at(-1)!.cbt.old!.assignmentReconciliations;expect(()=>closingUSAssignedGuarantees(broken)).toThrow();
});
it('keeps a return to the first club as separate non-overlapping holdings and uses its new incoming AAV next year',()=>{
 const f=fixture(contract(),'2027-06-26',[secondAssignment('old')]),first=closingUSLiveCBT(f.state,f.observed),values=usCBTContractLeaves(first.old!.contractValues!);
 expect(values).toHaveLength(2);expect(values.filter(v=>v.assignedOut)).toHaveLength(1);expect(values.filter(v=>v.valuation)).toHaveLength(1);
 const incoming=values.find(v=>v.valuation)!,state=JSON.parse(JSON.stringify(f.state)) as Winter,ledger=createUSPayrollLedger(2028),cal=calendars(2028),c=state.closingContracts.p!;
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{p:payrollAssignment(c,2028,'2020-07-15','MLB','active')});recordUSPayrollContractEvidence(ledger,day,day,{p:c});}
 const receipt=settleUSPayroll(ledger,cal);state.year=2028;state.closingSeason.registration={...state.closingSeason.registration,opening:'2028-03-26',closing:'2028-09-27'};
 state.records.budget!.actuals!.push({year:2027,cbt:first} as NonNullable<NonNullable<Winter['records']['budget']>['actuals']>[number]);state.records.completedSeasons!.push({year:2028,payrollReceipt:receipt} as NonNullable<Winter['records']['completedSeasons']>[number]);
 const result=closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]});expect(result.old!.salaryValueUSD).toBe(incoming.valuation!.salaryByYear[2028]);
});
it('preserves every championship day exactly once through three successive assignments',()=>{
 const f=fixture(contract(),'2027-06-26',[secondAssignment(),{id:'third-assignment',date:'2027-09-01',fromClub:'third',toClub:'fourth'}]),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed);
 const receipts=['old','next','third'].map(club=>r[club]!.assignmentReconciliations![0]!);expect(()=>validateUSCBTAssignmentChain(receipts)).not.toThrow();
 receipts.forEach((p,i)=>expect(p.assignorValue.valueUSD/p.assignorValue.assignedOut!.aavUSD).toBeCloseTo([93/186,36/186,31/186][i]!,14));
 const last=r.fourth!.contractValues![0]!,weights=receipts.reduce((sum,p)=>sum+p.assignorValue.valueUSD/p.assignorValue.assignedOut!.aavUSD,0)+last.valuation!.yearWeights[2027]!;
 expect(last.valuation!.yearWeights[2027]).toBe(26/186);expect(weights).toBeCloseTo(1,14);expect(Object.values(r).flatMap(c=>usCBTContractLeaves(c.contractValues??[]))).toHaveLength(4);
 expect(receipts[2]!.acquisition!.receiptId).toBe('second-assignment');expect(receipts[2]!.compensation.totalUSD).toBeCloseTo(20000000*31/186,2);expect(JSON.stringify(f)).toBe(before);
});
it('validates saved reconciliation, outgoing allocation, future obligation and retained calendars',()=>{
 const f=fixture(),r=closingUSLiveCBT(f.state,f.observed),proof=r.old!.assignmentReconciliations![0]!;
 for(const change of [
  (p:typeof proof)=>{p.reconciliation.salaryAdjustmentsByYear[2027]!++;},(p:typeof proof)=>{p.assignorValue.valueUSD++;},(p:typeof proof)=>{p.assigneeValue!.valueUSD++;},(p:typeof proof)=>{p.compensation.totalUSD++;},(p:typeof proof)=>{p.priorAllocations[0]!.seasonWeight=0;},
 ]){const copy=structuredClone(proof);change(copy);expect(()=>validateUSCBTAssignmentTaxReceipt(copy)).toThrow();}
 const archive=f.state.records.completedSeasons![0]!;expect(()=>validateUSCompletedFinancialPayroll(archive)).not.toThrow();
 const wrong=structuredClone(archive);wrong.financialPayroll!.calendars!.old!.minorSplitDenominatorDays.AAA++;expect(()=>validateUSCompletedFinancialPayroll(wrong)).toThrow();
});
it('keeps a November expansion assignor full-season AAV and reserves its overcharge for proven future credits',()=>{
 const f=fixture(contract(),'2027-11-18');f.state.closingContracts.p=structuredClone(f.input.contract);
 const before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),proof=r.old!.assignmentReconciliations![0]!;
 expect(r.old!.salaryValueUSD).toBe(22000000);expect(r.old!.adjustmentsUSD).toBe(0);expect(r.next!.salaryValueUSD).toBe(0);
 expect(proof.compensation.totalUSD).toBe(36000000);expect(proof.reconciliation.salaryAdjustmentsByYear).toEqual({2026:-4000000,2027:-4000000});
 expect(r.next!.contractValues![0]!.valuation!.salaryByYear).toEqual({2028:30000000});expect(r.next!.contractValues![0]!.valuation!.signingBonusUSD).toBe(0);
 const paid=[f.input.priorAssessments[0]!,r.old!].map(assessment=>({assessment,payment:{basis:'observed-season' as const,year:assessment.year,clubId:'old',usd:assessment.tax.total,receiptId:`paid:${assessment.year}`},priorCorrections:[]}));
 const evidence=usCBTAssignmentCreditEvidence(proof,paid),credit=calculateUSCBTOvercharge(evidence);expect(evidence.assignmentTiming!.date).toBe('2027-11-18');expect(credit.currentSalaryAdjustmentUSD).toBe(0);expect(credit.years.map(y=>y.year)).toEqual([2026,2027]);expect(credit.futureTaxCreditUSD).toBe(0);
 expect(()=>usCBTAssignmentCreditEvidence(proof,[paid[0]!])).toThrow();
 expect(JSON.stringify(f)).toBe(before);const restored=JSON.parse(before);expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
 const facts={year:2027,clubId:'old',contracts:r.old!.contractValues!,adjustments:[{id:'wrong-immediate-credit',receiptId:proof.receiptId,usd:-4000000}],assignmentReconciliations:[proof],benefits:createUSFixedFinancialPolicy(2027,32).benefits,previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0};
 expect(()=>settleUSClubCBT(facts)).toThrow();
});
it('carries November undercharge and the recipient remaining AAV to the next closing after JSON reload',()=>{
 const f=fixture(contract([30000000,20000000,10000000]),'2027-11-18');f.state.closingContracts.p=structuredClone(f.input.contract);
 const first=closingUSLiveCBT(f.state,f.observed),proof=first.old!.assignmentReconciliations![0]!;
 expect(first.old!.adjustmentsUSD).toBe(0);expect(proof.reconciliation.salaryAdjustmentsByYear).toEqual({2028:12000000});
 const state=JSON.parse(JSON.stringify(f.state)) as Winter,ledger=createUSPayrollLedger(2028),cal=calendars(2028),c={...state.closingContracts.p!,clubId:'next'};
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{p:payrollAssignment(c,2028,'2020-07-15','MLB','active')});recordUSPayrollContractEvidence(ledger,day,day,{p:c});}
 const receipt=settleUSPayroll(ledger,cal);state.year=2028;state.closingContracts.p=c;state.closingSeason.registration={...state.closingSeason.registration,opening:'2028-03-26',closing:'2028-09-27'};
 state.records.budget!.actuals!.push({year:2027,cbt:JSON.parse(JSON.stringify(first))} as NonNullable<NonNullable<Winter['records']['budget']>['actuals']>[number]);state.records.completedSeasons!.push({year:2028,payrollReceipt:receipt} as NonNullable<Winter['records']['completedSeasons']>[number]);
 const next=closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]});expect(next.old!.adjustmentsUSD).toBe(12000000);expect(next.old!.salaryValueUSD).toBe(0);expect(next.next!.salaryValueUSD).toBe(10000000);
});
it('chains a summer assignment and November expansion while applying immediate overcharge only to the summer assignor',()=>{
 const f=fixture(contract(),'2027-06-26',[{id:'expansion',date:'2027-11-18',fromClub:'next',toClub:'third'}]);f.state.closingContracts.p={...f.input.contract,clubId:'next'};
 const r=closingUSLiveCBT(f.state,f.observed),first=r.old!.assignmentReconciliations![0]!,second=r.next!.assignmentReconciliations![0]!;
 expect(r.old!.adjustmentsUSD).toBe(first.reconciliation.salaryAdjustmentsByYear[2027]);expect(r.next!.adjustmentsUSD).toBe(0);
 expect(second.acquisition!.receiptId).toBe(first.receiptId);expect(r.next!.salaryValueUSD).toBeCloseTo(first.assigneeValue!.valuation!.aavUSD*.5,8);
 expect(r.third!.salaryValueUSD).toBe(0);expect(r.third!.contractValues![0]!.valuation!.salaryByYear).toEqual({2028:30000000});expect(()=>validateUSCBTAssignmentChain([first,second])).not.toThrow();
});
it('retains a second winter assignment with no championship days, cash, or artificial zero-weight season for its intermediate club',()=>{
 const f=fixture(contract(),'2027-11-18',[{id:'winter-transfer',date:'2027-11-23',fromClub:'next',toClub:'third'}]);f.state.closingContracts.p=structuredClone(f.input.contract);
 const r=closingUSLiveCBT(f.state,f.observed),second=r.next!.assignmentReconciliations![0]!;
 expect(second.compensation.totalUSD).toBe(0);expect(second.assignorValue.valueUSD).toBe(0);expect(second.reconciliation.kind).toBe('none');expect(second.reconciliation.salaryAdjustmentsByYear).toEqual({});
 expect(r.old!.salaryValueUSD).toBe(22000000);expect(r.next!.salaryValueUSD).toBe(0);expect(r.third!.contractValues![0]!.valuation!.salaryByYear).toEqual({2028:30000000});
});
it('requires winter UPC evidence and does not interpret a December 2 event as an assignment in the closing Contract Year',()=>{
 expect(()=>valueUSObservedGuaranteedAssignment(fixture(contract(),'2027-12-01').input)).not.toThrow();
 expect(()=>valueUSObservedGuaranteedAssignment(fixture(contract(),'2027-12-02').input)).toThrow();
 const f=fixture(contract(),'2027-11-18');f.state.closingContracts.p=structuredClone(f.input.contract);
 const noWinter=structuredClone(f);noWinter.observed.ledger.contractEvidence!.players.p=noWinter.observed.ledger.contractEvidence!.players.p!.filter(r=>r.contract?.clubId!=='next');
 expect(()=>closingUSLiveCBT(noWinter.state,noWinter.observed)).toThrow();
 const wrong=structuredClone(f);wrong.state.closingContracts.p!.clubId='fourth';expect(()=>closingUSLiveCBT(wrong.state,wrong.observed)).toThrow();
 const partial=structuredClone(f);partial.observed.ledger.through='2027-11-17';expect(()=>closingUSLiveCBT(partial.state,partial.observed)).toThrow();
});
it('assigns December 2 and January transfers to the following championship Contract Year without moving prior cash',()=>{
 for(const date of ['2026-12-02','2026-12-31','2027-01-01','2027-03-25']){
  const f=fixture(contract(),date),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),a=r.old!.assignmentReconciliations![0]!;
  expect(a.year).toBe(2027);expect(a.date).toBe(date);expect(a.compensation.totalUSD).toBe(16000000);expect(a.priorAllocations).toEqual([{year:2026,valueUSD:22000000,receiptIds:['allocated:2026'],seasonWeight:1}]);
  expect(a.reconciliation.salaryAdjustmentsByYear).toEqual({2026:-6000000});expect(r.old!.salaryValueUSD).toBe(0);expect(r.old!.adjustmentsUSD).toBe(0);
  expect(r.next!.salaryValueUSD).toBe(25000000);expect(r.next!.contractValues![0]!.valuation!.salaryByYear).toEqual({2027:25000000,2028:25000000});
  const evidence=usCBTAssignmentCreditEvidence(a,[{assessment:f.input.priorAssessments[0]!,payment:{basis:'observed-season',year:2026,clubId:'old',usd:f.input.priorAssessments[0]!.tax.total,receiptId:'paid:2026'},priorCorrections:[]}]);
  expect(calculateUSCBTOvercharge(evidence).years.map(y=>y.year)).toEqual([2026]);expect(calculateUSCBTOvercharge(evidence).currentSalaryAdjustmentUSD).toBe(0);
  expect(JSON.stringify(f)).toBe(before);const restored=JSON.parse(before);expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
 }
});
it('retains a bonus paid before the first covered season as former-club undercharge over the actual remaining years',()=>{
 const c={...contract(),signedYear:2027,signedOn:'2026-11-20',salaries:contract().salaries.filter(s=>s.year>=2027)},f=fixture(c,'2026-12-02'),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),a=r.old!.assignmentReconciliations![0]!;
 expect(a.compensation.totalUSD).toBe(6000000);expect(a.compensation.years).toHaveLength(1);expect(a.compensation.years[0]!.year).toBe(2026);expect(a.priorAllocations).toEqual([]);
 expect(a.reconciliation.salaryAdjustmentsByYear).toEqual({2027:3000000,2028:3000000});expect(r.old!.salaryValueUSD).toBe(0);expect(r.old!.adjustmentsUSD).toBe(3000000);expect(r.next!.salaryValueUSD).toBe(25000000);
 expect(a.assignorValue.assignedOut!.originalValuation!.signingBonusUSD).toBe(6000000);expect(a.assigneeValue!.valuation!.signingBonusUSD).toBe(0);expect(JSON.stringify(f)).toBe(before);
 const state=JSON.parse(before).state as Winter,ledger=createUSPayrollLedger(2028),cal=calendars(2028),nextContract=state.closingContracts.p!;
 for(let day=ledger.opening;day<=ledger.closing;day=addCalendarDays(day,1)){recordUSPayrollDay(ledger,day,{p:payrollAssignment(nextContract,2028,'2020-07-15','MLB','active')});recordUSPayrollContractEvidence(ledger,day,day,{p:nextContract});}
 const receipt=settleUSPayroll(ledger,cal);state.year=2028;state.closingSeason.registration={...state.closingSeason.registration,opening:'2028-03-26',closing:'2028-09-27'};
 state.records.budget!.actuals!.push({year:2027,cbt:JSON.parse(JSON.stringify(r))} as NonNullable<NonNullable<Winter['records']['budget']>['actuals']>[number]);state.records.completedSeasons!.push({year:2028,payrollReceipt:receipt} as NonNullable<Winter['records']['completedSeasons']>[number]);
 const next=closingUSLiveCBT(state,{ledger,receipt,calendars:cal,releasedObligations:[]});expect(next.old!.adjustmentsUSD).toBe(3000000);expect(next.next!.salaryValueUSD).toBe(25000000);
});
it('chains a December acquisition into either a second winter transfer or a summer transfer',()=>{
 for(const date of ['2027-01-15','2027-07-01']){
  const f=fixture(contract(),'2026-12-02',[{id:'later-transfer',date,fromClub:'next',toClub:'third'}]),before=JSON.stringify(f),r=closingUSLiveCBT(f.state,f.observed),first=r.old!.assignmentReconciliations![0]!,second=r.next!.assignmentReconciliations![0]!;
  expect(second.acquisition!.receiptId).toBe(first.receiptId);expect(()=>validateUSCBTAssignmentChain([first,second])).not.toThrow();expect(first.assignorValue.valueUSD).toBe(0);
  if(date<'2027-03-26'){expect(second.assignorValue.valueUSD).toBe(0);expect(second.compensation.totalUSD).toBe(0);expect(second.reconciliation.kind).toBe('none');expect(r.third!.salaryValueUSD).toBe(25000000);}
  else{expect(second.assignorValue.assignedOut!.from).toBe('2027-03-26');expect(second.assignorValue.valueUSD).toBeCloseTo(25000000*98/186,8);expect(r.next!.adjustmentsUSD).toBe(second.reconciliation.salaryAdjustmentsByYear[2027]);}
  expect(JSON.stringify(f)).toBe(before);const restored=JSON.parse(before);expect(closingUSLiveCBT(restored.state,restored.observed)).toEqual(r);
 }
});
it('rejects missing prior-December observations, wrong cash-year rates or absent frozen prior assessments',()=>{
 for(const change of [
  (f:ReturnType<typeof fixture>)=>{f.state.records.completedSeasons=f.state.records.completedSeasons!.filter(r=>r.year!==2026);},
  (f:ReturnType<typeof fixture>)=>{f.state.records.budget!.actuals=[];},
  (f:ReturnType<typeof fixture>)=>{f.observed.ledger.contractEvidence!.players.p!.at(-1)!.contract!.clubId='third';},
  (f:ReturnType<typeof fixture>)=>{const h=f.state.records.completedSeasons!.find(r=>r.year===2026)!;h.financialPayroll!.ledger.contractEvidence!.players.p!.at(-1)!.contract!.salaries[0]!.majorUSD++;},
 ]){const f=fixture(contract(),'2026-12-02');change(f);const before=JSON.stringify(f);expect(()=>closingUSLiveCBT(f.state,f.observed)).toThrow();expect(JSON.stringify(f)).toBe(before);}
});
