/** Continue observed prepaid guarantees after the player leaves the roster.
 * The returned payroll is a private tax projection, never a cash-ledger edit. */
import type {USGameState} from './state';
import type {USPayrollLedger,USPayrollReceipt,USPayrollClubCalendar} from './payroll-ledger';
import {settleUSPayroll} from './payroll-ledger';
import type {USReleasedObligation} from './roster-transactions';
import {usCBTContractLeaves,validateUSCBTReleaseEvidence,type USCBTContractValue} from './cbt-accounting';
import {observeUSContinuingRelease,usContinuingReleaseValue,validateUSCBTContinuingRelease,usRemainingPrepaidGuarantee,type USCBTContinuingRelease} from './cbt-continuing-release';
import {usCBTContractTermsKey} from './cbt-terminated-upc';
import {USRuleError} from './types';

type Winter=Extract<USGameState,{phase:'offseason'}>;
export function closingUSContinuingReleases(s:Winter,observed:{ledger:USPayrollLedger;receipt:USPayrollReceipt;calendars:Record<string,USPayrollClubCalendar>;releases:USReleasedObligation[]}){
 const {ledger,receipt,calendars,releases}=observed,previous=(s.records.budget?.actuals??[]).filter(a=>a.year<s.year).sort((a,b)=>a.year-b.year),proofs=new Map<string,USCBTContinuingRelease>();
 const retain=(p:USCBTContinuingRelease)=>{const old=proofs.get(p.release.id);if(old&&JSON.stringify(old)!==JSON.stringify(p))throw new USRuleError('contract');proofs.set(p.release.id,p);};
 for(const annual of previous)for(const club of Object.values(annual.cbt)){
  if(club.year!==annual.year)throw new USRuleError('contract');
  validateUSCBTReleaseEvidence(club);
  for(const p of club.continuingReleaseObligations??[]){
   retain(p);
  }
  for(const row of usCBTContractLeaves(club.contractValues??[]))if(row.continuedRelease){
   retain(row.continuedRelease);
  }
 }
 const archives=(s.records.completedSeasons??[]).filter(a=>a.year<s.year&&a.financialPayroll);
 const candidates=new Map<string,USReleasedObligation>();
 for(const r of [...releases,...archives.flatMap(a=>a.financialPayroll!.releasedObligations)]){
  const c=r.contract,releaseYear=Number(r.date.slice(0,4));
  // A statutory zero-pay forfeiture has no continuing prepaid obligation.
  // Any salary already earned still follows the existing earnings checks.
  if(c.kind!=='major'||c.majorSalaryGuaranteed!==true||c.salaries.length<2||!c.salaries.some(y=>y.year>=s.year)||releaseYear>s.year||!ledger.through||r.date>ledger.through||r.amountUSD===0&&c.salaries.some(y=>y.year>releaseYear))continue;
  const old=candidates.get(r.id);if(old&&JSON.stringify(old)!==JSON.stringify(r))throw new USRuleError('contract');candidates.set(r.id,r);
 }
 for(const r of candidates.values()){
  const c=r.contract,releaseYear=Number(r.date.slice(0,4)),known=proofs.get(r.id);
  if(known){if(JSON.stringify(known.release)!==JSON.stringify(r))throw new USRuleError('contract');continue;}
  const archived=archives.filter(a=>a.year===releaseYear);
  if(releaseYear<s.year&&(archived.length!==1||!archived[0]!.payrollReceipt.complete||!archived[0]!.financialPayroll!.calendars))throw new USRuleError('contract');
  const source=releaseYear===s.year?{ledger,receipt,calendars,payrollReceiptId:`live:${s.year}:${ledger.through}`}:{ledger:archived[0]!.financialPayroll!.ledger,receipt:archived[0]!.payrollReceipt,calendars:archived[0]!.financialPayroll!.calendars!,payrollReceiptId:`completed:${releaseYear}`};
  const cal=source.calendars[c.clubId];if(!cal)throw new USRuleError('calendar');
  if(r.amountUSD===0&&usRemainingPrepaidGuarantee(c,r.date,{opening:cal.majorOpening,closing:cal.majorClosing})>0)continue;
  const before=[...previous].reverse().find(a=>a.year<releaseYear)?.cbt[r.clubId],matches=usCBTContractLeaves(before?.contractValues??[]).filter(v=>v.id===r.playerId&&v.contract&&v.valuation&&usCBTContractTermsKey(v.contract)===usCBTContractTermsKey(c));
  if(matches.length>1)throw new USRuleError('contract');
  proofs.set(r.id,observeUSContinuingRelease({release:r,...source,...(matches[0]?.valuation?{priorValuation:matches[0].valuation}:{})}));
 }
 const ids=new Set<string>(),allocations:Record<string,USCBTContractValue[]>={},obligations:Record<string,USCBTContinuingRelease[]>={};
 for(const p of proofs.values()){
  const r=p.release,c=r.contract;if(!c.salaries.some(y=>y.year>=s.year))continue;
  validateUSCBTContinuingRelease(c,p);
  // A new employer/UPC may create an offset. Until separately evidenced, it
  // cannot be discarded merely because the previous salary was prepaid.
  if(ids.has(r.playerId)||s.closingContracts[r.playerId]&&usCBTContractTermsKey(s.closingContracts[r.playerId]!)!==usCBTContractTermsKey(c))throw new USRuleError('contract');
  if(Number(r.date.slice(0,4))<s.year&&(!ledger.contractEvidence||ledger.contractEvidence.from!==ledger.opening))throw new USRuleError('contract');
  if(Number(r.date.slice(0,4))<s.year&&(ledger.players[r.playerId]?.some(row=>row.employment!=='unpaid')||ledger.contractEvidence?.players[r.playerId]?.some(row=>row.contract)||ledger.payments.some(pay=>pay.playerId===r.playerId&&pay.kind!=='postseason')))throw new USRuleError('contract');
  ids.add(r.playerId);
  (obligations[r.clubId]??=[]).push(structuredClone(p));
  if(c.salaries.some(y=>y.year===s.year))(allocations[r.clubId]??=[]).push({id:r.playerId,receiptId:`continuing-release:${r.id}:${s.year}`,valueUSD:usContinuingReleaseValue(c,p,s.year),contract:structuredClone(c),continuedRelease:structuredClone(p)});
 }
 if(!ids.size)return {ids,allocations,obligations,ledger,receipt,releases};
 const without=<T>(rows:Record<string,T>)=>Object.fromEntries(Object.entries(rows).filter(([id])=>!ids.has(id)));
 const projected:USPayrollLedger={...ledger,players:without(ledger.players),payments:ledger.payments.filter(p=>!ids.has(p.playerId)),...(ledger.contractEvidence?{contractEvidence:{...ledger.contractEvidence,players:without(ledger.contractEvidence.players)}}:{}),...(ledger.preRosterPay?{preRosterPay:without(ledger.preRosterPay)}:{})};
 return {ids,allocations,obligations,ledger:projected,receipt:settleUSPayroll(projected,calendars),releases:releases.filter(r=>!ids.has(r.playerId))};
}
