/** A formal release and a later new UPC are separate contracts, CBA XXIII(C)(2).
 * Partition only a private tax projection. Original cash/payroll/evidence stays
 * intact; a renegotiation, assignment or continuing multi-year release is not
 * silently treated as a new, unchanged guaranteed contract. */
import {addCalendarDays,validISODate} from './calendar';
import type {USCBTContractValue} from './cbt-accounting';
import {valueUSObservedMajorEarningsCBT,type USClosingSplitTaxFacts} from './closing-split-tax';
import {usCBTContractTermsKey} from './cbt-terminated-upc';
import {usCBTPaymentLedgers} from './cbt-payment-evidence';
import {currentUSDSigningBonus,validateUSDContract,type USDContract} from './personnel';
import {settleUSPayroll,usMajorPayrollDaySalary,type USPayrollLedger,type USPayrollInterval} from './payroll-ledger';
import {USRuleError} from './types';

export function valueUSReleasedBeforeNewGuarantee(f:USClosingSplitTaxFacts,id:string,current:USDContract):Record<string,USCBTContractValue[]> {
 const {ledger,calendars}=f,evidence=ledger.contractEvidence,through=ledger.through;
 validateUSDContract(current);
 if(!id||f.playerIds.length!==1||f.playerIds[0]!==id||!evidence||!through||current.kind!=='major'||current.majorSalaryGuaranteed!==true||!current.signedOn||!validISODate(current.signedOn)||current.signedOn>through||Math.min(...current.salaries.map(r=>r.year))!==ledger.year||current.previousTerms?.length)throw new USRuleError('contract');
 const signedOn=current.signedOn!,key=usCBTContractTermsKey(current),rows=ledger.players[id]??[],terms=evidence.players[id]??[],rate=current.salaries.find(r=>r.year===ledger.year)!;
 const paymentLedger=usCBTPaymentLedgers(ledger,f.priorPayroll);
 const releases=f.releasedObligations.filter(r=>r.playerId===id&&r.contract.kind==='major'&&r.contract.salaries.some(y=>y.year===ledger.year)&&r.date<=signedOn&&usCBTContractTermsKey(r.contract)!==key);
 if(!releases.length)throw new USRuleError('contract');
 const releasedTerms=new Map<string,typeof releases[number]>();
 for(const r of releases){
  validateUSDContract(r.contract);
  if(!r.id||!r.settlementReceiptId||!validISODate(r.date)||r.contract.signedOn&&r.date<r.contract.signedOn||r.clubId!==r.contract.clubId||!Number.isSafeInteger(r.amountUSD)||r.amountUSD<0||r.contract.majorSalaryGuaranteed!==false&&r.contract.salaries.length!==1)throw new USRuleError('contract');
  const source=paymentLedger(Number(r.date.slice(0,4))),matches=source.payments.filter(p=>p.id===r.id&&p.date<=source.through!);
  if(matches.length!==1||matches[0]!.kind!=='termination'||matches[0]!.playerId!==id||matches[0]!.clubId!==r.clubId||matches[0]!.date!==r.date||matches[0]!.usd!==r.amountUSD)throw new USRuleError('contract');
  for(const c of [r.contract,...(r.contract.previousTerms??[])])if(c.kind==='major'&&c.clubId===r.clubId){
   const k=usCBTContractTermsKey(c),old=releasedTerms.get(k);if(old&&old.id!==r.id)throw new USRuleError('contract');releasedTerms.set(k,r);
  }
 }
 const subset:USPayrollLedger={...ledger,players:rows.length?{[id]:rows}:{},payments:ledger.payments.filter(p=>p.playerId===id),contractEvidence:{...evidence,players:terms.length?{[id]:terms}:{}},...(ledger.preRosterPay?{preRosterPay:ledger.preRosterPay[id]?{[id]:ledger.preRosterPay[id]!}:{}}:{})};
 const original=settleUSPayroll(subset,calendars),saved=f.receipt;
 const equalAmounts=(a:object|undefined,b:object|undefined)=>!a&&!b||!!a&&!!b&&Object.entries(a).every(([k,v])=>v===(b as Record<string,number>)[k]);
 if(saved.year!==ledger.year||saved.through!==through||!equalAmounts(original.players[id],saved.players[id]))throw new USRuleError('contract');
 if(saved.playerClubs?.[id])for(const club of new Set([...Object.keys(original.playerClubs![id]??{}),...Object.keys(saved.playerClubs[id]!)]))if(!equalAmounts(original.playerClubs![id]?.[club],saved.playerClubs[id]![club]))throw new USRuleError('contract');
 const calendar=calendars[current.clubId];if(!calendar)throw new USRuleError('calendar');
 const projected:USPayrollInterval[]=[];let sawCurrent=false;
 // Daily intersection avoids a payroll interval accidentally spanning both UPCs
 // when the two contracts happen to have identical salary and assignment fields.
 for(let date=ledger.opening;date<=through;date=addCalendarDays(date,1)){
  const row=rows.find(r=>r.from<=date&&r.through>=date),c=terms.find(r=>r.from<=date&&r.through>=date)?.contract,isCurrent=!!c&&usCBTContractTermsKey(c)===key;
  if(isCurrent){sawCurrent=true;if(date<signedOn)throw new USRuleError('contract');}
  const cal=row&&calendars[row.clubId];if(row&&!cal)throw new USRuleError('calendar');
  const pay=row&&usMajorPayrollDaySalary(row,date,cal!);
  if(pay){
   if(!c||c.kind!=='major'||!row)throw new USRuleError('contract');
   if(isCurrent){
    if(row.rule5Share||row.clubId!==current.clubId||row.majorSalaryGuaranteed!==true||row.majorUSD!==rate.majorUSD||row.minorAnnualUSD!==(rate.minorAnnualUSD??0)||row.minorWeeklyUSD!==rate.minorWeeklyUSD)throw new USRuleError('contract');
   }else{
    const r=releasedTerms.get(usCBTContractTermsKey(c));
    if(!r||date>=r.date||date>=signedOn)throw new USRuleError('contract');
   }
  }
  if(date>=signedOn&&date>=calendar.majorOpening&&date<=calendar.majorClosing&&(!isCurrent||!pay))throw new USRuleError('contract');
  if(row)projected.push({...row,from:date,through:date,...(isCurrent?{employment:'unpaid' as const}:{})});
 }
 if(!sawCurrent)throw new USRuleError('contract');
 const excludedPayments=new Set<string>(),bonus=currentUSDSigningBonus(current);
 if(bonus){
  const source=paymentLedger(Number(signedOn.slice(0,4))),matches=source.payments.filter(p=>p.playerId===id&&p.kind==='signingBonus'&&p.clubId===current.clubId&&p.date===signedOn&&p.date<=source.through!&&p.usd===bonus);
  if(matches.length!==1)throw new USRuleError('contract');
  if(source.year===ledger.year)excludedPayments.add(matches[0]!.id);
 }
 const oldLedger:USPayrollLedger={...subset,players:projected.length?{[id]:projected}:{},payments:subset.payments.filter(p=>!excludedPayments.has(p.id)),contractEvidence:{...evidence,players:terms.length?{[id]:terms.map(r=>({...r,contract:r.contract&&usCBTContractTermsKey(r.contract)===key?null:r.contract}))}:{}}};
 return valueUSObservedMajorEarningsCBT({...f,ledger:oldLedger,receipt:settleUSPayroll(oldLedger,calendars),releasedObligations:releases});
}
