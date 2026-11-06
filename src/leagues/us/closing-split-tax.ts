/** CBA XXIII(C)(2)(d)-(f): actual earnings under split Major UPCs stay with
 * the paying club, including outrighted, claimed and released players. */
import {addCalendarDays} from './calendar';
import type {USCBTContractValue} from './cbt-accounting';
import {currentUSDSigningBonus,type USDContract} from './personnel';
import {settleUSPayroll,usMajorPayrollDaySalary,type USPayrollLedger,type USPayrollReceipt,type USPayrollClubCalendar} from './payroll-ledger';
import type {USReleasedObligation} from './roster-transactions';
import {USRuleError} from './types';
import {collectUSSingleYearTerminations,usCBTContractTermsKey} from './cbt-terminated-upc';
import {usCBTPaymentLedgers} from './cbt-payment-evidence';

export interface USClosingSplitTaxFacts {
 ledger:USPayrollLedger;receipt:USPayrollReceipt;calendars:Record<string,USPayrollClubCalendar>;
 playerIds:string[];releasedObligations:USReleasedObligation[];
 priorPayroll?:readonly USPayrollLedger[];
}
const cents=(n:number)=>Math.round(n*100)/100;
// A later mandatory split-rate floor does not create a second signing bonus.
// Ambiguous same-date payments still fail the unique-receipt check below.
const bonusKey=(c:USDContract)=>JSON.stringify({signedOn:c.signedOn,signedYear:c.signedYear,bonus:currentUSDSigningBonus(c)});
/** Only observed evidence is accepted. An earlier guaranteed UPC with no paid
 * days is harmless, but actual guaranteed earnings need their own AAV allocation. */
export function valueUSObservedSplitCBT(f:USClosingSplitTaxFacts):Record<string,USCBTContractValue[]> {
 return observedEarnings(f,false);
}
/** Also covers proven terminated single-season guarantees, including a later
 * split UPC. Continuing multi-year guarantees still require AAV obligations. */
export function valueUSObservedMajorEarningsCBT(f:USClosingSplitTaxFacts):Record<string,USCBTContractValue[]> {
 return observedEarnings(f,true);
}
function observedEarnings(f:USClosingSplitTaxFacts,allowTerminated:boolean):Record<string,USCBTContractValue[]> {
 const {ledger,receipt,calendars}=f,ids=new Set(f.playerIds),evidence=ledger.contractEvidence;
 if(ids.size!==f.playerIds.length||!ledger.through||receipt.year!==ledger.year||receipt.through!==ledger.through||!evidence)throw new USRuleError('contract');
 const selected=<T>(rows:Record<string,T>)=>Object.fromEntries(Object.entries(rows).filter(([id])=>ids.has(id)));
 const subset:USPayrollLedger={...ledger,players:selected(ledger.players),payments:ledger.payments.filter(p=>ids.has(p.playerId)),contractEvidence:{...evidence,players:selected(evidence.players)},...(ledger.preRosterPay?{preRosterPay:selected(ledger.preRosterPay)}:{})};
 const actual=settleUSPayroll(subset,calendars),result:Record<string,USCBTContractValue[]>={};
 const paymentLedger=usCBTPaymentLedgers(ledger,f.priorPayroll);
 const terminations=allowTerminated?collectUSSingleYearTerminations(ledger,f.releasedObligations.filter(r=>ids.has(r.playerId)),f.priorPayroll):new Map<string,Map<string,USReleasedObligation>>();
 for(const id of ids){
  const paid=actual.players[id],saved=receipt.players[id],rows=evidence.players[id]??[],terms=[...rows.flatMap(r=>r.contract?[r.contract,...(r.contract.previousTerms??[])]:[]),...[...(terminations.get(id)?.values()??[])].flatMap(r=>[r.contract,...(r.contract.previousTerms??[])])];
  const terminated=terminations.get(id),accepts=(c:USDContract,date?:string)=>c.majorSalaryGuaranteed===false||c.majorSalaryGuaranteed===true&&!!terminated?.get(usCBTContractTermsKey(c))&&(!date||date<terminated.get(usCBTContractTermsKey(c))!.date);
  if(!paid&&!saved){if(!terminated?.size)throw new USRuleError('contract');}
  else if(!paid||!saved||Object.keys(paid).some(k=>paid[k as keyof typeof paid]!==saved[k as keyof typeof saved]))throw new USRuleError('contract');
  const clubReceipt=receipt.playerClubs?.[id];
  if(clubReceipt)for(const club of new Set([...Object.keys(actual.playerClubs![id]??{}),...Object.keys(clubReceipt)])){
   const a=actual.playerClubs![id]?.[club],b=clubReceipt[club];
   if(!a||!b||Object.keys(a).some(k=>a[k as keyof typeof a]!==b[k as keyof typeof b]))throw new USRuleError('contract');
  }
  // Check every paid date, including periods before a legacy save began retaining
  // full UPC terms. No cash means no missing earned salary is being inferred.
  for(const row of ledger.players[id]??[]){
   const calendar=calendars[row.clubId];if(!calendar)throw new USRuleError('calendar');
   for(let date=row.from;date<=row.through;date=addCalendarDays(date,1)){
    if(!usMajorPayrollDaySalary(row,date,calendar))continue;
    const c=rows.find(r=>r.from<=date&&r.through>=date)?.contract,rate=c?.salaries.find(r=>r.year===ledger.year);
    if(!c||c.kind!=='major'||!accepts(c,date)||c.clubId!==row.clubId||!rate||rate.majorUSD!==row.majorUSD||rate.minorAnnualUSD!==row.minorAnnualUSD||rate.minorWeeklyUSD!==row.minorWeeklyUSD||row.majorSalaryGuaranteed!==c.majorSalaryGuaranteed||row.majorSalaryGuaranteed&&row.rule5Share)throw new USRuleError('contract');
   }
  }
  const allocations=new Map<string,NonNullable<USCBTContractValue['allocation']>>();
  const get=(club:string)=>{
   if(!calendars[club])throw new USRuleError('clubs');
   let a=allocations.get(club);if(!a){a={basis:'observed-split-upc',through:ledger.through!,majorUSD:0,minorSplitUSD:0,bonusUSD:0,terminationUSD:0,paymentReceiptIds:[]};allocations.set(club,a)}return a;
  };
  for(const [club,p] of Object.entries(actual.playerClubs![id]??{}))if(p.majorUSD||p.minorSplitUSD)Object.assign(get(club),{majorUSD:p.majorUSD,minorSplitUSD:p.minorSplitUSD});
  const payments=subset.payments.filter(p=>p.playerId===id&&p.date<=ledger.through!&&p.usd>0),usedBonuses=new Set<string>();
  // A signing bonus is attributed to the first contract year, once. Actual
  // payment evidence identifies its payer; a later club never inherits that cost.
  const bonuses=new Map<string,USDContract[]>();
  for(const c of terms)if(c.kind==='major'&&c.signedYear===ledger.year&&currentUSDSigningBonus(c)>0){
   if(!accepts(c))throw new USRuleError('contract');
   const key=bonusKey(c),old=bonuses.get(key)??[];old.push(c);bonuses.set(key,old);
  }
  for(const contracts of bonuses.values()){
   const c=contracts[0]!;
   if(!c.signedOn)throw new USRuleError('contract');
   const source=paymentLedger(Number(c.signedOn.slice(0,4))),matches=source.payments.filter(p=>p.playerId===id&&p.date<=source.through!&&p.kind==='signingBonus'&&p.date===c.signedOn&&p.usd===currentUSDSigningBonus(c)&&contracts.some(t=>t.clubId===p.clubId));
   if(matches.length!==1||usedBonuses.has(matches[0]!.id))throw new USRuleError('contract');
   const p=matches[0]!,a=get(p.clubId);a.bonusUSD+=p.usd;a.paymentReceiptIds.push(p.id);usedBonuses.add(p.id);
   if(source.year<ledger.year)(a.priorYearPayments??=[]).push({id:p.id,date:p.date,usd:p.usd,kind:'signingBonus'});
  }
  for(const p of payments){
   if(p.kind==='postseason'||usedBonuses.has(p.id))continue;
   if(p.kind==='signingBonus'){
    // Minor UPC bonuses, including pre-selection terms, are not Major tax salary.
    // A next-year signing is recognized in that contract year, not twice here.
    const matches=terms.filter(c=>c.clubId===p.clubId&&c.signedOn===p.date&&c.signingBonusUSD===p.usd);
    if(!matches.length||matches.some(c=>c.kind==='major'&&c.signedYear<=ledger.year&&currentUSDSigningBonus(c)>0))throw new USRuleError('contract');
    continue;
   }
   const releases=f.releasedObligations.filter(r=>r.playerId===id&&r.clubId===p.clubId&&r.date===p.date&&r.id===p.id&&r.amountUSD===p.usd&&r.settlementReceiptId);
   if(releases.length!==1)throw new USRuleError('contract');
   const c=releases[0]!.contract;
   if(c.kind==='minor')continue;
   if(!accepts(c)||!c.salaries.some(r=>r.year===ledger.year))throw new USRuleError('contract');
   const a=get(p.clubId);a.terminationUSD+=p.usd;a.paymentReceiptIds.push(p.id);
  }
  for(const r of new Map([...(terminated?.values()??[])].map(r=>[r.id,r])).values()){
   const a=get(r.clubId);a.basis='observed-major-upc-earnings';
   if(r.date<ledger.opening){a.terminationUSD+=r.amountUSD;(a.priorYearPayments??=[]).push({id:r.id,date:r.date,usd:r.amountUSD,kind:'termination'});}
   (a.terminatedGuaranteeReceiptIds??=[]).push(r.id);
   if(!a.paymentReceiptIds.includes(r.id))a.paymentReceiptIds.push(r.id);
  }
  for(const [club,a] of allocations){
   const valueUSD=cents(a.majorUSD+a.minorSplitUSD+a.bonusUSD+a.terminationUSD);
   (result[club]??=[]).push({id,valueUSD,receiptId:`${a.basis==='observed-split-upc'?'observed-split':'observed-earnings'}-cbt:${ledger.year}:${ledger.through}:${club}:${id}`,allocation:a});
  }
 }
 return result;
}
