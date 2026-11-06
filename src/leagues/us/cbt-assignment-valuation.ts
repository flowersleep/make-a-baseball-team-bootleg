/** Observed Major UPC assignments in a December 2-December 1 Contract Year. Compensation, original tax
 * allocation and the receiving club's remaining AAV are separate evidence. */
import {observedUSAssignmentCompensation,usAssignedUPCKey,type USCBTAssignmentCompensationReceipt} from './cbt-assignment-compensation';
import {usCBTContractLeaves,type USCBTClubReceipt,type USCBTContractValue} from './cbt-accounting';
import {reconcileUSCBTAssignor,usCBTSeasonFraction,valueUSAssignedGuaranteedCBT,valueUSGuaranteedCBT,valueUSNewGuaranteedCBT,type USCBTContractValuation,type USCBTSeasonWindow,type USCBTAssignorReconciliation} from './cbt-contract-allocation';
import {addCalendarDays,validISODate} from './calendar';
import {validateUSDContract,type USDContract} from './personnel';
import {USRuleError} from './types';
import {competitiveBalanceTax} from './contracts';
import {usCBTContractYear} from './cbt-calendar';
import {usMajorUPCTerms} from './cbt-upc-lineage';

export interface USCBTAssignedOutValue {
 receiptId:string;window:USCBTSeasonWindow;from:string;date:string;aavUSD:number;
 /** Absent only for a flat, bonus-free contract whose AAV is independent of
  * its unavailable first partial season. No full-season weight is invented. */
 originalValuation?:USCBTContractValuation;
}
export interface USCBTAssignmentTaxReceipt {
 basis:'observed-guaranteed-upc-assignment';receiptId:string;year:number;playerId:string;
 fromClub:string;toClub:string;date:string;
 compensation:USCBTAssignmentCompensationReceipt;
 priorAllocations:{year:number;valueUSD:number;receiptIds:string[];seasonWeight:number}[];
 assignorValue:USCBTContractValue;
 assigneeValue:USCBTContractValue|null;
 /** A compact link, not a recursively embedded copy of the entire chain. */
 acquisition?:{receiptId:string;date:string;value:USCBTContractValue};
 reconciliation:USCBTAssignorReconciliation;
}
const flatAAV=(c:USDContract)=>c.signingBonusUSD===0&&c.salaries.every(r=>r.majorUSD===c.salaries[0]!.majorUSD)?c.salaries[0]!.majorUSD:null;
export function validateUSCBTAssignedOutValue(c:USDContract,a:USCBTAssignedOutValue,year:number,valueUSD:number):void {
 validateUSDContract(c);
 const original=a.originalValuation?valueUSGuaranteedCBT(c,a.originalValuation):null;
 const aav=original?.aavUSD??flatAAV(c);
 if(c.kind!=='major'||!c.majorSalaryGuaranteed||!a.receiptId||!validISODate(a.from)||!validISODate(a.date)||!a.window.opening.startsWith(`${year}-`)||usCBTContractYear(a.date)!==year||aav===null||a.aavUSD!==aav||original&&JSON.stringify(original)!==JSON.stringify(a.originalValuation)||valueUSD!==aav*usCBTSeasonFraction(a.window,a.from,a.date))throw new USRuleError('contract');
}
/** Only an assignment during the championship season reduces that year's
 * overcharged payroll immediately. Later overcharges require paid-tax evidence
 * for a future credit; they must not lower the pending December assessment. */
export function usCBTAssignmentCurrentAdjustment(r:USCBTAssignmentTaxReceipt):number|undefined {
 const w=r.assignorValue.assignedOut!.window;
 return r.reconciliation.kind==='overcharge'&&(r.date<w.opening||r.date>w.closing)?undefined:r.reconciliation.salaryAdjustmentsByYear[r.year];
}
/** Revalidate the compact saved calculations. Original salary/ownership ledgers
 * remain in their existing archives; they are checked when creating the receipt. */
export function validateUSCBTAssignmentTaxReceipt(r:USCBTAssignmentTaxReceipt):void {
 const c=r.compensation,v=r.assignorValue,a=v.assignedOut;
 if(r.basis!=='observed-guaranteed-upc-assignment'||!r.receiptId||r.receiptId!==c.assignmentReceiptId||r.year!==c.assignmentContractYear||r.playerId!==c.playerId||r.fromClub!==c.clubId||r.toClub!==c.toClub||r.fromClub===r.toClub||r.date!==c.assignedOn||c.basis!=='observed-assigned-upc-compensation'||!v.contract||v.contract.clubId!==r.fromClub||v.id!==r.playerId||!a||a.receiptId!==r.receiptId||a.date!==r.date||usAssignedUPCKey(v.contract)!==usAssignedUPCKey(c.contract))throw new USRuleError('contract');
 validateUSCBTAssignedOutValue(v.contract,a,r.year,v.valueUSD);
 if(r.acquisition){
  const p=r.acquisition,incoming=p.value;
  if(!p.receiptId||!validISODate(p.date)||usCBTContractYear(p.date)!==r.year||p.date>=r.date||a.from!==(p.date<a.window.opening&&r.date>=a.window.opening?a.window.opening:addCalendarDays(p.date,1))||incoming.id!==r.playerId||!incoming.contract||incoming.contract.clubId!==r.fromClub||usAssignedUPCKey(incoming.contract)!==usAssignedUPCKey(v.contract)||!incoming.valuation||JSON.stringify(incoming.valuation)!==JSON.stringify(a.originalValuation)||incoming.valueUSD!==(incoming.valuation.salaryByYear[r.year]??0))throw new USRuleError('contract');
 }
 if(new Set(r.priorAllocations.map(p=>p.year)).size!==r.priorAllocations.length||r.priorAllocations.some(p=>!Number.isSafeInteger(p.year)||p.year>=r.year||!Number.isFinite(p.valueUSD)||p.valueUSD<0||!Number.isFinite(p.seasonWeight)||p.seasonWeight<=0||p.seasonWeight>1||!p.receiptIds.length||new Set(p.receiptIds).size!==p.receiptIds.length||p.receiptIds.some(id=>!id))||!Number.isFinite(c.totalUSD)||c.totalUSD<0||Math.round(c.years.reduce((n,y)=>n+y.totalUSD,0)*100)/100!==c.totalUSD)throw new USRuleError('contract');
 const assigned=valueUSAssignedGuaranteedCBT(v.contract,r.date,a.window),incoming=r.assigneeValue;
 if(!!assigned!==!!incoming||incoming&&(!incoming.contract||incoming.contract.clubId!==r.toClub||incoming.id!==r.playerId||usAssignedUPCKey(incoming.contract)!==usAssignedUPCKey(v.contract)||JSON.stringify(incoming.valuation)!==JSON.stringify(assigned)||incoming.valueUSD!==(assigned!.salaryByYear[r.year]??0)))throw new USRuleError('contract');
 const priorYearWeights=Object.fromEntries(r.priorAllocations.map(p=>[p.year,p.seasonWeight])),heldWeight=usCBTSeasonFraction(a.window,a.from,r.date);if(heldWeight)priorYearWeights[r.year]=heldWeight;
 const reconciliation=reconcileUSCBTAssignor({paidUSD:c.totalUSD,allocatedUSD:r.priorAllocations.reduce((n,p)=>n+p.valueUSD,0)+v.valueUSD,priorYearWeights,remainingYearWeights:assigned?.yearWeights??{},receiptId:r.receiptId});
 if(JSON.stringify(reconciliation)!==JSON.stringify(r.reconciliation))throw new USRuleError('contract');
}
/** Every chained incoming valuation must match its original earlier receipt. */
export function validateUSCBTAssignmentChain(receipts:readonly USCBTAssignmentTaxReceipt[]):void {
 const byId=new Map(receipts.map(r=>[r.receiptId,r]));if(byId.size!==receipts.length)throw new USRuleError('contract');
 for(const r of receipts){
  validateUSCBTAssignmentTaxReceipt(r);if(!r.acquisition)continue;
  const previous=byId.get(r.acquisition.receiptId);
  if(!previous||previous.year!==r.year||previous.playerId!==r.playerId||previous.toClub!==r.fromClub||previous.date!==r.acquisition.date||!previous.assigneeValue||JSON.stringify(previous.assigneeValue)!==JSON.stringify(r.acquisition.value))throw new USRuleError('contract');
 }
}
export function valueUSObservedGuaranteedAssignment(f:Parameters<typeof observedUSAssignmentCompensation>[0]&{priorAssessments:readonly USCBTClubReceipt[];acquisition?:USCBTAssignmentTaxReceipt}):USCBTAssignmentTaxReceipt {
 const compensation=observedUSAssignmentCompensation(f),c=f.contract,year=compensation.assignmentContractYear,date=compensation.assignedOn;
 if(c.majorSalaryGuaranteed!==true)throw new USRuleError('contract');
 const history=new Map(f.history.map(h=>[h.ledger.year,h])),current=history.get(year),calendar=current?.calendars[c.clubId],nextCalendar=current?.calendars[compensation.toClub];
 if(!current||!calendar||!nextCalendar||calendar.majorOpening!==nextCalendar.majorOpening||calendar.majorClosing!==nextCalendar.majorClosing)throw new USRuleError('calendar');
 const window={opening:calendar.majorOpening,closing:calendar.majorClosing},owner=f.ownership.players[f.playerId]!,index=owner.events.findIndex(e=>e.id===f.assignmentReceiptId),acquisition=owner.events[index-1]!;
 // Cash may start on the acquisition date, but CBT starts on the following day.
 const acquiredForCBT=acquisition.fromClub?addCalendarDays(acquisition.date,1):acquisition.date;
 const heldFrom=acquiredForCBT>compensation.heldFrom?acquiredForCBT:compensation.heldFrom;
 const firstYear=Math.min(...c.salaries.map(s=>s.year)),terms=usMajorUPCTerms(c),keys=new Set(terms.map(usAssignedUPCKey));
 const previous=f.priorAssessments.filter(a=>a.clubId===c.clubId);
 if(new Set(previous.map(a=>a.year)).size!==previous.length||previous.some(a=>a.year>=year))throw new USRuleError('contract');
 const prior=previous.find(a=>a.year===year-1),cached=usCBTContractLeaves(prior?.contractValues??[]).filter(v=>v.id===f.playerId&&v.contract&&v.valuation&&usAssignedUPCKey(v.contract)===usAssignedUPCKey(c));
 if(cached.length>1)throw new USRuleError('contract');
 let originalValuation:USCBTContractValuation|undefined;
 const acquiredThisContractYear=!!acquisition.fromClub&&usCBTContractYear(acquisition.date)===year&&acquisition.date>=compensation.heldFrom;
 if(acquiredThisContractYear){
  const p=f.acquisition;if(!p)throw new USRuleError('contract');validateUSCBTAssignmentTaxReceipt(p);
  if(p.year!==year||p.receiptId!==acquisition.id||p.date!==acquisition.date||p.playerId!==f.playerId||p.fromClub!==acquisition.fromClub||p.toClub!==c.clubId||!p.assigneeValue?.contract||!p.assigneeValue.valuation||usAssignedUPCKey(p.assigneeValue.contract)!==usAssignedUPCKey(c))throw new USRuleError('contract');
  originalValuation=valueUSGuaranteedCBT(c,p.assigneeValue.valuation);
 }else if(f.acquisition)throw new USRuleError('contract');
 else if(cached[0]?.valuation)originalValuation=valueUSGuaranteedCBT(c,cached[0].valuation);
 else if(firstYear===year)originalValuation=valueUSNewGuaranteedCBT(c,window,c.signedOn!>window.opening?c.signedOn!:window.opening);
 else if(firstYear>year&&c.signedOn&&c.signedOn<`${firstYear}-01-01`)originalValuation=valueUSGuaranteedCBT(c,{scope:'initial',yearWeights:Object.fromEntries(c.salaries.map(r=>[r.year,1]))});
 const aavUSD=originalValuation?.aavUSD??flatAAV(c);if(aavUSD===null)throw new USRuleError('contract');
 // A different Major UPC earlier in the current year needs its own tax
 // allocation. Do not infer that allocation from the closing guarantee.
 const from=heldFrom>window.opening||date<window.opening?heldFrom:window.opening;
 const playingFrom=from>window.opening?from:window.opening,playingThrough=date<window.closing?date:window.closing;
 for(let day=playingFrom;day<=playingThrough;day=addCalendarDays(day,1)){
  const observed=current.ledger.contractEvidence!.players[f.playerId]?.find(r=>r.from<=day&&r.through>=day)?.contract;
  if(!observed||usAssignedUPCKey(observed)!==usAssignedUPCKey(c))throw new USRuleError('contract');
 }
 const priorAllocations:USCBTAssignmentTaxReceipt['priorAllocations']=[];
 for(let y=Number(heldFrom.slice(0,4));y<year;y++){
  if(!terms.some(t=>t.salaries.some(s=>s.year===y)))continue;
  const oldCalendar=history.get(y)?.calendars[c.clubId];if(!oldCalendar)throw new USRuleError('calendar');
  const seasonWeight=usCBTSeasonFraction({opening:oldCalendar.majorOpening,closing:oldCalendar.majorClosing},heldFrom,date);if(!seasonWeight)continue;
  const assessment=previous.find(a=>a.year===y),rows=usCBTContractLeaves(assessment?.contractValues??[]).filter(v=>v.id===f.playerId&&v.contract&&keys.has(usAssignedUPCKey(v.contract)));
  if(!assessment||!rows.length||assessment.contractValues!.reduce((n,v)=>n+v.valueUSD,0)!==assessment.salaryValueUSD||Math.round(assessment.salaryValueUSD+assessment.adjustmentsUSD+assessment.benefitsUSD+assessment.preArbitrationPoolUSD)!==assessment.taxablePayrollUSD||rows.some(v=>v.contract!.clubId!==c.clubId||!Number.isFinite(v.valueUSD)||v.valueUSD<0)||new Set(rows.map(v=>v.receiptId)).size!==rows.length)throw new USRuleError('contract');
  const tax=competitiveBalanceTax(assessment.taxablePayrollUSD,assessment.tax.total>0?assessment.tax.nextConsecutiveTaxYears-1:0,assessment.tax.nextConsecutiveSecondSurchargeYears>0?assessment.tax.nextConsecutiveSecondSurchargeYears-1:0);
  if(JSON.stringify(tax)!==JSON.stringify(assessment.tax))throw new USRuleError('contract');
  for(const v of rows){if(v.valuation&&(JSON.stringify(valueUSGuaranteedCBT(v.contract!,v.valuation))!==JSON.stringify(v.valuation)||v.valuation.salaryByYear[y]!==v.valueUSD))throw new USRuleError('contract');if(v.assignedOut)validateUSCBTAssignedOutValue(v.contract!,v.assignedOut,y,v.valueUSD);}
  priorAllocations.push({year:y,valueUSD:rows.reduce((n,v)=>n+v.valueUSD,0),receiptIds:rows.map(v=>v.receiptId),seasonWeight});
 }
 const assignedOut:USCBTAssignedOutValue={receiptId:f.assignmentReceiptId,window,from,date,aavUSD,...(originalValuation?{originalValuation}:{})};
 const assignorValue:USCBTContractValue={id:f.playerId,receiptId:`assignment-out:${f.assignmentReceiptId}:${year}`,contract:structuredClone(c),assignedOut,valueUSD:aavUSD*usCBTSeasonFraction(window,from,date)};
 const incoming=valueUSAssignedGuaranteedCBT(c,date,window),assigneeValue:USCBTContractValue|null=incoming?{id:f.playerId,receiptId:`assignment-in:${f.assignmentReceiptId}:${year}`,contract:{...structuredClone(c),clubId:compensation.toClub},valuation:incoming,valueUSD:incoming.salaryByYear[year]??0}:null;
 const priorYearWeights=Object.fromEntries(priorAllocations.map(p=>[p.year,p.seasonWeight])),heldWeight=usCBTSeasonFraction(window,from,date);if(heldWeight)priorYearWeights[year]=heldWeight;
 const reconciliation=reconcileUSCBTAssignor({paidUSD:compensation.totalUSD,allocatedUSD:priorAllocations.reduce((n,p)=>n+p.valueUSD,0)+assignorValue.valueUSD,priorYearWeights,remainingYearWeights:incoming?.yearWeights??{},receiptId:f.assignmentReceiptId});
 const result:USCBTAssignmentTaxReceipt={basis:'observed-guaranteed-upc-assignment',receiptId:f.assignmentReceiptId,year,playerId:f.playerId,fromClub:c.clubId,toClub:compensation.toClub,date,compensation,priorAllocations,assignorValue,assigneeValue,reconciliation,...(f.acquisition?{acquisition:{receiptId:f.acquisition.receiptId,date:f.acquisition.date,value:structuredClone(f.acquisition.assigneeValue!)}}:{})};
 validateUSCBTAssignmentTaxReceipt(result);return result;
}
