/** Dated compensation evidence for CBA XXIII(C)(2)(b)(i)(B). No face-value
 * salary, F-est forecast or service-time estimate substitutes for cash paid.
 * The assignment valuation/reconciliation consumes this detached receipt. */
import {addCalendarDays,validISODate} from './calendar';
import {validateUSCareerTransactions,type USCareerTransactions} from './career-transactions';
import {currentUSDSigningBonus,validateUSDContract,type USDContract} from './personnel';
import {settleUSPayroll,usMajorPayrollDaySalary,type USPayrollLedger,type USPayrollReceipt,type USPayrollClubCalendar} from './payroll-ledger';
import {usCBTContractTermsKey} from './cbt-terminated-upc';
import {USRuleError} from './types';
import {usCBTContractYear} from './cbt-calendar';
import {usMajorUPCTerms} from './cbt-upc-lineage';

export interface USCBTObservedCompensationYear {
 ledger:USPayrollLedger;receipt:USPayrollReceipt;calendars:Record<string,USPayrollClubCalendar>;receiptId:string;
}
export interface USCBTAssignmentCompensationReceipt {
 basis:'observed-assigned-upc-compensation';playerId:string;clubId:string;toClub:string;
 assignmentReceiptId:string;heldFrom:string;assignedOn:string;assignmentContractYear:number;contract:USDContract;
 years:{year:number;from:string;through:string;majorUSD:number;minorSplitUSD:number;bonusUSD:number;totalUSD:number;payrollReceiptId:string;paymentReceiptIds:string[]}[];
 totalUSD:number;
}
const cents=(n:number)=>Math.round(n*100)/100;
/** A UPC's signing date and terms survive a club assignment. The paying club
 * remains a separate fact; normalizing it here never reallocates a payment. */
export const usAssignedUPCKey=(c:USDContract)=>usCBTContractTermsKey({...c,clubId:'assigned-upc'});
export function observedUSAssignmentCompensation(f:{playerId:string;contract:USDContract;assignmentReceiptId:string;ownership:USCareerTransactions;history:readonly USCBTObservedCompensationYear[]}):USCBTAssignmentCompensationReceipt {
 const {playerId:id,contract}=f;validateUSDContract(contract);
 const owner=f.ownership.players[id];
 if(!id||!owner||!f.assignmentReceiptId||contract.kind!=='major'||typeof contract.majorSalaryGuaranteed!=='boolean')throw new USRuleError('contract');
 validateUSCareerTransactions({version:f.ownership.version,players:{[id]:owner}});
 const matches=owner.events.filter(e=>e.id===f.assignmentReceiptId),event=matches[0];
 if(matches.length!==1||!event||event.fromClub!==contract.clubId||!event.toClub||event.kind!=='ownershipChange')throw new USRuleError('contract');
 if(event.assignedContract&&usAssignedUPCKey(event.assignedContract)!==usAssignedUPCKey(contract))throw new USRuleError('contract');
 const index=owner.events.indexOf(event),acquisition=owner.events[index-1];
 if(!acquisition||acquisition.toClub!==contract.clubId)throw new USRuleError('contract');
 // Article XXIII defines UPC as a Major UPC; a pre-selection Minor UPC is not
 // an earlier Major contract whose salary belongs in this compensation basis.
 const terms=usMajorUPCTerms(contract);
 for(const c of terms){validateUSDContract(c);if(c.kind!=='major'||!c.signedOn||!validISODate(c.signedOn)||c.signedOn>event.date)throw new USRuleError('contract');}
 const firstSigned=terms.map(c=>c.signedOn!).sort()[0]!,heldFrom=firstSigned>acquisition.date?firstSigned:acquisition.date,assignedOn=event.date;
 if(heldFrom>assignedOn||new Set(f.history.map(h=>h.ledger.year)).size!==f.history.length||new Set(f.history.map(h=>h.receiptId)).size!==f.history.length)throw new USRuleError('contract');
 // Reacquiring the same UPC requires the earlier reconciliation as well. Do not
 // present the latest holding alone as all compensation paid by that assignor.
 if(owner.events.some((e,i)=>i<index-1&&e.fromClub===contract.clubId&&e.date>=firstSigned))throw new USRuleError('contract');
 const keys=new Set(terms.map(usAssignedUPCKey)),history=new Map(f.history.map(h=>[h.ledger.year,h]));
 const result:USCBTAssignmentCompensationReceipt={basis:'observed-assigned-upc-compensation',playerId:id,clubId:contract.clubId,toClub:event.toClub,assignmentReceiptId:event.id,heldFrom,assignedOn,assignmentContractYear:usCBTContractYear(assignedOn),contract:structuredClone(contract),years:[],totalUSD:0};
 const same=(a:object|undefined,b:object|undefined)=>!a&&!b||!!a&&!!b&&Object.entries(a).every(([k,v])=>v===(b as Record<string,number>)[k]);
 for(let year=Number(heldFrom.slice(0,4));year<=Number(assignedOn.slice(0,4));year++){
  const h=history.get(year);if(!h?.receiptId)throw new USRuleError('contract');
  const {ledger,receipt,calendars}=h,evidence=ledger.contractEvidence,from=heldFrom>ledger.opening?heldFrom:ledger.opening,through=assignedOn<ledger.closing?assignedOn:ledger.closing;
  if(!ledger.through||ledger.through<through||!evidence||evidence.from>from||receipt.year!==year||receipt.through!==ledger.through||year<Number(assignedOn.slice(0,4))&&!receipt.complete)throw new USRuleError('contract');
  const salaryRows=ledger.players[id]??[],contractRows=evidence.players[id]??[],payments=ledger.payments.filter(p=>p.playerId===id);
  const subset:USPayrollLedger={...ledger,players:salaryRows.length?{[id]:salaryRows}:{},payments,contractEvidence:{...evidence,players:contractRows.length?{[id]:contractRows}:{}},...(ledger.preRosterPay?{preRosterPay:ledger.preRosterPay[id]?{[id]:ledger.preRosterPay[id]!}:{}}:{})};
  const actual=settleUSPayroll(subset,calendars);
  if(!same(actual.players[id],receipt.players[id]))throw new USRuleError('contract');
  if(receipt.playerClubs?.[id])for(const club of new Set([...Object.keys(actual.playerClubs![id]??{}),...Object.keys(receipt.playerClubs[id]!)]))if(!same(actual.playerClubs![id]?.[club],receipt.playerClubs[id]![club]))throw new USRuleError('contract');
  const row={year,from,through,majorUSD:0,minorSplitUSD:0,bonusUSD:0,totalUSD:0,payrollReceiptId:h.receiptId,paymentReceiptIds:[] as string[]};
  for(let date=from;date<=through;date=addCalendarDays(date,1)){
   const observed=contractRows.find(r=>r.from<=date&&r.through>=date)?.contract;
   // Ownership of the current UPC must be observed even on unpaid winter days.
   // On the assignment date the receiving club may already be recorded for cash.
   if(!observed||!keys.has(usAssignedUPCKey(observed))||observed.clubId!==contract.clubId&&!(date===assignedOn&&observed.clubId===event.toClub))throw new USRuleError('contract');
   const ownedCalendar=calendars[observed.clubId],rate=observed.salaries.find(r=>r.year===year);
   if(!ownedCalendar)throw new USRuleError('calendar');
   const pay=salaryRows.find(r=>r.from<=date&&r.through>=date);
   if(!pay){if(rate&&date>=ownedCalendar.majorOpening&&date<=ownedCalendar.majorClosing)throw new USRuleError('contract');continue;}
   if(rate&&pay.employment!=='unpaid'&&(pay.contractKind!=='major'||pay.clubId!==observed.clubId||pay.majorUSD!==rate.majorUSD||pay.minorAnnualUSD!==(rate.minorAnnualUSD??0)||pay.minorWeeklyUSD!==rate.minorWeeklyUSD||pay.majorSalaryGuaranteed!==observed.majorSalaryGuaranteed))throw new USRuleError('contract');
   const calendar=calendars[pay.clubId];if(!calendar)throw new USRuleError('calendar');
   const daily=usMajorPayrollDaySalary(pay,date,calendar);if(!daily)continue;
   if(!rate||pay.rule5Share||pay.clubId!==observed.clubId||pay.majorUSD!==rate.majorUSD||pay.minorAnnualUSD!==(rate.minorAnnualUSD??0)||pay.minorWeeklyUSD!==rate.minorWeeklyUSD||pay.majorSalaryGuaranteed!==observed.majorSalaryGuaranteed)throw new USRuleError('contract');
   if(pay.clubId===contract.clubId)row[daily.kind]+=daily.usd;
  }
  const seenBonuses=new Set<string>();
  for(const c of terms){
   const bonus=currentUSDSigningBonus(c);if(!bonus||c.signedOn!<from||c.signedOn!>through)continue;
   const key=JSON.stringify([c.signedOn,bonus]);if(seenBonuses.has(key))continue;seenBonuses.add(key);
   const matches=payments.filter(p=>p.date===c.signedOn&&p.kind==='signingBonus'&&p.usd===bonus);
   if(matches.length!==1)throw new USRuleError('contract');
   const p=matches[0]!;if(p.clubId!==contract.clubId){if(p.date!==acquisition.date)throw new USRuleError('contract');continue;}
   row.bonusUSD+=p.usd;row.paymentReceiptIds.push(p.id);
  }
  // Unmatched compensation in the held period must not silently disappear.
  for(const p of payments)if(p.clubId===contract.clubId&&p.date>=from&&p.date<=through&&p.kind!=='postseason'&&p.usd>0&&!row.paymentReceiptIds.includes(p.id))throw new USRuleError('contract');
  row.majorUSD=cents(row.majorUSD);row.minorSplitUSD=cents(row.minorSplitUSD);row.totalUSD=cents(row.majorUSD+row.minorSplitUSD+row.bonusUSD);result.years.push(row);
 }
 result.totalUSD=cents(result.years.reduce((n,r)=>n+r.totalUSD,0));return result;
}
