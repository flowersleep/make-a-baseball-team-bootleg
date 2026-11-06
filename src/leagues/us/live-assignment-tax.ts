/** Connect observed assignments to the ordinary season-closing tax calculation.
 * No ownership, salary payment or earlier assessment is rewritten here. */
import type {USGameState} from './state';
import type {USPayrollLedger,USPayrollReceipt,USPayrollClubCalendar} from './payroll-ledger';
import {usMajorPayrollDaySalary} from './payroll-ledger';
import {createUSPayrollClubCalendars} from './payroll-calendars';
import type {USSeason,USScore} from './season';
import type {USCBTObservedCompensationYear} from './cbt-assignment-compensation';
import {usAssignedUPCKey} from './cbt-assignment-compensation';
import {valueUSObservedGuaranteedAssignment,validateUSCBTAssignmentTaxReceipt,validateUSCBTAssignmentChain,usCBTAssignmentCurrentAdjustment,type USCBTAssignmentTaxReceipt} from './cbt-assignment-valuation';
import type {USCBTContractValue,USCBTClubFacts} from './cbt-accounting';
import {addCalendarDays} from './calendar';
import {USRuleError} from './types';
import {usGuaranteedAssignmentCandidates} from './cbt-assignment-candidates';
import {usMajorUPCTerms} from './cbt-upc-lineage';

type Winter=Extract<USGameState,{phase:'offseason'}>;
export function closingUSAssignedGuarantees(s:Winter,observed?:{ledger:USPayrollLedger;receipt:USPayrollReceipt;calendars:Record<string,USPayrollClubCalendar>}){
 const budget=s.records.budget;if(!budget)throw new USRuleError('contract');
 const ids=new Set<string>(),allocations:Record<string,USCBTContractValue[]>={},adjustments:Record<string,USCBTClubFacts['adjustments']>={},receipts:Record<string,USCBTAssignmentTaxReceipt[]>={};
 const seen=new Set<string>(),chain:USCBTAssignmentTaxReceipt[]=[];
 for(const annual of (budget.actuals??[]).filter(a=>a.year<s.year))for(const a of Object.values(annual.cbt))for(const r of a.assignmentReconciliations??[]){
  validateUSCBTAssignmentTaxReceipt(r);
  if(a.year!==annual.year||r.year!==a.year||r.fromClub!==a.clubId||r.year>=s.year||seen.has(r.receiptId))throw new USRuleError('contract');seen.add(r.receiptId);
  chain.push(r);
  const usd=r.reconciliation.salaryAdjustmentsByYear[s.year];
  if(usd!==undefined&&r.reconciliation.kind==='undercharge')(adjustments[r.fromClub]??=[]).push({id:`carry:${r.receiptId}:${s.year}`,receiptId:r.receiptId,usd});
 }
 validateUSCBTAssignmentChain(chain);
 const candidates=usGuaranteedAssignmentCandidates(s,observed?.ledger);
 if(!candidates.length)return {ids,allocations,adjustments,receipts};
 if(!observed)throw new USRuleError('contract');
 const neededFrom=Math.min(...candidates.map(({c})=>Math.min(...usMajorUPCTerms(c).map(t=>Number(t.signedOn?.slice(0,4))))));
 if(!Number.isSafeInteger(neededFrom))throw new USRuleError('contract');
 const history:USCBTObservedCompensationYear[]=[];
 const archivedCalendars=(year:number,scores:USScore[],minorPostseasons:USSeason['minorPostseasons'],historicalMinorPostseason?:{scores:USScore[]})=>{
  const major=scores.filter(g=>g.level==='MLB'),dates=major.map(g=>g.date).sort(),clubs=new Set(major.flatMap(g=>[g.home,g.away]));
  if(!dates.length)throw new USRuleError('calendar');
  return createUSPayrollClubCalendars({year,clubs:s.clubs.filter(c=>clubs.has(c.id)),schedule:scores,registration:{opening:dates[0]!,closing:dates.at(-1)!},minorPostseasons},historicalMinorPostseason);
 };
 for(const a of s.records.archives??[])if(a.year>=neededFrom&&a.year<s.year)history.push({ledger:a.payroll,receipt:a.payrollReceipt,calendars:archivedCalendars(a.year,a.regular,undefined,a.minorPostseason),receiptId:`archive:${a.year}`});
 for(const a of s.records.completedSeasons??[])if(a.year>=neededFrom&&a.year<s.year)history.push({ledger:a.financialPayroll?.ledger??a.administration.payroll,receipt:a.payrollReceipt,calendars:a.financialPayroll?.calendars??archivedCalendars(a.year,a.scores,a.minorPostseasons,a.historicalMinorPostseason),receiptId:`completed:${a.year}`});
 history.push({...observed,receiptId:`live:${s.year}:${observed.ledger.through}`});
 const byCashYear=new Map(history.map(h=>[h.ledger.year,h]));
 for(const {id,c,events,replacesClosing} of candidates)for(const [index,event] of events.entries()){
  const before=addCalendarDays(event.date,-1),old=event.assignedContract?{...event.assignedContract,clubId:event.fromClub!}:byCashYear.get(Number(before.slice(0,4)))?.ledger.contractEvidence?.players[id]?.find(r=>r.from<=before&&r.through>=before)?.contract;
  if(!old||old.clubId!==event.fromClub||usAssignedUPCKey(old)!==usAssignedUPCKey(c))throw new USRuleError('contract');
  const limit=event.date>s.closingSeason.registration.closing?`${s.year}-12-01`:s.closingSeason.registration.closing;
  const last=observed.ledger.through!<limit?observed.ledger.through!:limit;
  const nextEvent=events[index+1],through=nextEvent&&nextEvent.date<=last?addCalendarDays(nextEvent.date,-1):last;
  for(let date=event.date;date<=through;date=addCalendarDays(date,1)){
   const cashYear=Number(date.slice(0,4)),h=byCashYear.get(cashYear),actual=h?.ledger.contractEvidence?.players[id]?.find(r=>r.from<=date&&r.through>=date)?.contract,pay=h?.ledger.players[id]?.find(r=>r.from<=date&&r.through>=date),rate=c.salaries.find(r=>r.year===cashYear);
   if(!actual||usAssignedUPCKey(actual)!==usAssignedUPCKey(c)||actual.clubId!==event.toClub&&!(date===event.date&&actual.clubId===old.clubId))throw new USRuleError('contract');
   const calendar=h!.calendars[actual.clubId];if(!calendar)throw new USRuleError('calendar');
   const playing=date>=calendar.majorOpening&&date<=calendar.majorClosing;
   if(playing&&(!pay||!rate)||pay&&pay.employment!=='unpaid'&&(!rate||pay.clubId!==actual.clubId||pay.rule5Share||!pay.majorSalaryGuaranteed||pay.contractKind!=='major'||pay.majorUSD!==rate.majorUSD||pay.minorAnnualUSD!==(rate.minorAnnualUSD??0)||pay.minorWeeklyUSD!==rate.minorWeeklyUSD)||playing&&pay&&!usMajorPayrollDaySalary(pay,date,calendar))throw new USRuleError('contract');
  }
  const acquisition=index>0?chain.find(r=>r.receiptId===events[index-1]!.id):undefined;
  const receipt=valueUSObservedGuaranteedAssignment({playerId:id,contract:old,assignmentReceiptId:event.id,ownership:budget.ownership,history,priorAssessments:(budget.actuals??[]).filter(a=>a.year<s.year).flatMap(a=>Object.values(a.cbt)),...(acquisition?{acquisition}:{})});
  if(seen.has(receipt.receiptId))throw new USRuleError('contract');seen.add(receipt.receiptId);if(replacesClosing)ids.add(id);
  (allocations[receipt.fromClub]??=[]).push(receipt.assignorValue);
  // Intermediate clubs contribute only their observed holding. The incoming
  // full remaining AAV is retained as evidence, not counted a second time.
  if(!nextEvent&&receipt.assigneeValue)(allocations[receipt.toClub]??=[]).push(receipt.assigneeValue);
  const usd=usCBTAssignmentCurrentAdjustment(receipt);if(usd!==undefined)(adjustments[receipt.fromClub]??=[]).push({id:`assignment:${receipt.receiptId}:${s.year}`,receiptId:receipt.receiptId,usd});
  (receipts[receipt.fromClub]??=[]).push(receipt);
  chain.push(receipt);
 }
 validateUSCBTAssignmentChain(chain);
 return {ids,allocations,adjustments,receipts};
}
