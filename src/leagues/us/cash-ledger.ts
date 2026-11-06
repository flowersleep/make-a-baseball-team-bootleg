/** One cash ledger for history and live play. Forecasts remain labelled forecasts;
 * payments and annual accruals cannot silently debit the same obligation twice. */
import {validISODate} from './calendar';
import {USRuleError} from './types';
export interface USCashOpening {date:string;usd:number;receiptId:string;basis:'approvedInitialCapital'|'verifiedCarryover'}
export interface USCashPayment {id:string;clubId:string;date:string;usd:number;kind:'signingBonus'|'termination'|'claimFee'|'construction'|'competitiveBalanceTax';receiptId:string;mandatory:boolean}
export interface USCashTransfer {id:string;date:string;fromClub:string;toClub:string;usd:number;kind:'waiver'|'rule5Major'|'rule5Minor'|'rule5Return';receiptId:string}
export interface USCashAdjustment {id:string;clubId:string;date:string;kind:'draftPoolTax'|'draftPoolDistribution';exactUSD:number;usd:number;receiptId:string}
export interface USCashSettlement {id:string;clubId:string;year:number;date:string;netUSD:number;deltaUSD:number;includedPaymentIds:string[];includedTransferIds?:string[];includedAdjustmentIds?:string[];receiptId:string;basis:'F-est-budget-forecast'|'observed-season'}
export interface USCashLedger {version:1;opening:Record<string,USCashOpening>;payments:USCashPayment[];settlements:USCashSettlement[];transfers?:USCashTransfer[];adjustments?:USCashAdjustment[]}
const integer=(n:number)=>Number.isSafeInteger(n);
/** Expenses and income use the same nearest-dollar rule, including half dollars. */
export const roundUSCashAdjustment=(exactUSD:number)=>Math.sign(exactUSD)*Math.round(Math.abs(exactUSD));
export function validateUSCashLedger(book:USCashLedger):void {
 if(!book||book.version!==1||!book.opening||!Array.isArray(book.payments)||!Array.isArray(book.settlements))throw new USRuleError('contract');
 for(const [club,o] of Object.entries(book.opening))if(!club||!o.receiptId||!validISODate(o.date)||!integer(o.usd)||o.usd<0||!['approvedInitialCapital','verifiedCarryover'].includes(o.basis))throw new USRuleError('contract');
 const paymentIds=new Set<string>(),settlementIds=new Set<string>(),settledYears=new Set<string>(),included=new Set<string>(),transferIds=new Set<string>(),includedTransfers=new Set<string>(),adjustmentIds=new Set<string>(),includedAdjustments=new Set<string>();
 if(book.adjustments!==undefined&&!Array.isArray(book.adjustments))throw new USRuleError('contract');
 for(const a of book.adjustments??[]){if(!a.id||adjustmentIds.has(a.id)||!book.opening[a.clubId]||!a.receiptId||!validISODate(a.date)||a.date<book.opening[a.clubId]!.date||!['draftPoolTax','draftPoolDistribution'].includes(a.kind)||!Number.isFinite(a.exactUSD)||!integer(a.usd)||a.usd!==roundUSCashAdjustment(a.exactUSD)||a.kind==='draftPoolTax'&&a.exactUSD>0||a.kind==='draftPoolDistribution'&&a.exactUSD<0)throw new USRuleError('contract');adjustmentIds.add(a.id);}
 if(book.transfers!==undefined&&!Array.isArray(book.transfers))throw new USRuleError('contract');
 for(const t of book.transfers??[]){
  if(!t.id||transferIds.has(t.id)||!t.receiptId||!book.opening[t.fromClub]||!book.opening[t.toClub]||t.fromClub===t.toClub||!validISODate(t.date)||t.date<book.opening[t.fromClub]!.date||t.date<book.opening[t.toClub]!.date||!integer(t.usd)||t.usd<0||!['waiver','rule5Major','rule5Minor','rule5Return'].includes(t.kind))throw new USRuleError('contract');
  transferIds.add(t.id);
 }
 for(const p of book.payments){
  if(!p.id||paymentIds.has(p.id)||!book.opening[p.clubId]||!validISODate(p.date)||p.date<book.opening[p.clubId]!.date||!integer(p.usd)||p.usd<0||!p.receiptId||typeof p.mandatory!=='boolean'||!['signingBonus','termination','claimFee','construction','competitiveBalanceTax'].includes(p.kind)||p.kind==='competitiveBalanceTax'&&!p.mandatory)throw new USRuleError('contract');
  paymentIds.add(p.id);
 }
 for(const s of book.settlements){
  const key=s.clubId+'|'+s.year;
  if(!s.id||settlementIds.has(s.id)||settledYears.has(key)||!book.opening[s.clubId]||!integer(s.year)||!validISODate(s.date)||s.date<`${s.year}-12-31`||!integer(s.netUSD)||!integer(s.deltaUSD)||!s.receiptId||!['F-est-budget-forecast','observed-season'].includes(s.basis)||!Array.isArray(s.includedPaymentIds))throw new USRuleError('contract');
  let paid=0;
  for(const id of s.includedPaymentIds){const p=book.payments.find(p=>p.id===id);if(!p||included.has(id)||p.clubId!==s.clubId||Number(p.date.slice(0,4))!==s.year)throw new USRuleError('contract');included.add(id);paid+=p.usd;}
  if(s.includedTransferIds!==undefined&&!Array.isArray(s.includedTransferIds))throw new USRuleError('contract');
  for(const id of s.includedTransferIds??[]){const t=book.transfers?.find(t=>t.id===id),key=s.clubId+'|'+id;if(!t||includedTransfers.has(key)||![t.fromClub,t.toClub].includes(s.clubId)||Number(t.date.slice(0,4))!==s.year)throw new USRuleError('contract');includedTransfers.add(key);paid+=t.fromClub===s.clubId?t.usd:-t.usd;}
  if(s.includedAdjustmentIds!==undefined&&!Array.isArray(s.includedAdjustmentIds))throw new USRuleError('contract');
  for(const id of s.includedAdjustmentIds??[]){const a=book.adjustments?.find(a=>a.id===id);if(!a||includedAdjustments.has(id)||a.clubId!==s.clubId||Number(a.date.slice(0,4))!==s.year)throw new USRuleError('contract');includedAdjustments.add(id);paid-=a.usd;}
  if(s.deltaUSD!==s.netUSD+paid)throw new USRuleError('contract');settledYears.add(key);settlementIds.add(s.id);
 }
}
export function createUSCashLedger(opening:Record<string,USCashOpening>):USCashLedger {
 const book:USCashLedger={version:1,opening:structuredClone(opening),payments:[],settlements:[]};validateUSCashLedger(book);return book;
}
/** Negative observed/forecast balances remain visible. Available spending power
 * may be zero; a negative balance never turns into invented borrowing or support. */
export function usCashBalance(book:USCashLedger,clubId:string):number {
 if(!book.opening[clubId])throw new USRuleError('clubs');
 return book.opening[clubId]!.usd-book.payments.filter(p=>p.clubId===clubId).reduce((n,p)=>n+p.usd,0)+(book.transfers??[]).reduce((n,t)=>n+(t.toClub===clubId?t.usd:0)-(t.fromClub===clubId?t.usd:0),0)+(book.adjustments??[]).filter(a=>a.clubId===clubId).reduce((n,a)=>n+a.usd,0)+book.settlements.filter(s=>s.clubId===clubId).reduce((n,s)=>n+s.deltaUSD,0);
}
/** Exact equal-share evidence is retained; cash uses the existing whole-dollar
 * accounting unit. The difference is visible as usd-exactUSD, never redistributed. */
export function recordUSCashAdjustments(book:USCashLedger,rows:readonly USCashAdjustment[]):USCashLedger {
 validateUSCashLedger(book);
 if(rows.some(a=>book.settlements.some(s=>s.clubId===a.clubId&&s.year===Number(a.date.slice(0,4)))))throw new USRuleError('contract');
 const next={...book,adjustments:[...(book.adjustments??[]),...structuredClone(rows)]};validateUSCashLedger(next);return next;
}
export function recordUSCashTransfer(book:USCashLedger,transfer:USCashTransfer):USCashLedger {
 validateUSCashLedger(book);
 if(book.transfers?.some(t=>t.id===transfer.id)||book.settlements.some(s=>[transfer.fromClub,transfer.toClub].includes(s.clubId)&&s.year===Number(transfer.date.slice(0,4)))||transfer.usd>usCashBalance(book,transfer.fromClub))throw new USRuleError('contract');
 const next={...book,transfers:[...(book.transfers??[]),structuredClone(transfer)]};validateUSCashLedger(next);return next;
}
export function recordUSCashPayment(book:USCashLedger,payment:USCashPayment):USCashLedger {
 validateUSCashLedger(book);
 if(book.payments.some(p=>p.id===payment.id)||book.settlements.some(s=>s.clubId===payment.clubId&&s.year===Number(payment.date.slice(0,4)))||!payment.mandatory&&payment.usd>usCashBalance(book,payment.clubId))throw new USRuleError('contract');
 const next={...book,payments:[...book.payments,structuredClone(payment)]};validateUSCashLedger(next);return next;
}
export function recordUSCashSettlement(book:USCashLedger,settlement:Omit<USCashSettlement,'deltaUSD'>):USCashLedger {
 validateUSCashLedger(book);
 const paid=settlement.includedPaymentIds.reduce((n,id)=>n+(book.payments.find(p=>p.id===id)?.usd??0),0)+(settlement.includedTransferIds??[]).reduce((n,id)=>{const t=book.transfers?.find(t=>t.id===id);return n+(t?t.fromClub===settlement.clubId?t.usd:-t.usd:0)},0);
 const adjustments=(settlement.includedAdjustmentIds??[]).reduce((n,id)=>n+(book.adjustments?.find(a=>a.id===id)?.usd??0),0);
 const next={...book,settlements:[...book.settlements,{...structuredClone(settlement),deltaUSD:settlement.netUSD+paid-adjustments}]};validateUSCashLedger(next);return next;
}
