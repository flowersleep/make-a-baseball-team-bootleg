/** Assessments, non-cash credits and dated cash payments are distinct facts.
 * These commands do not choose automatic/manual controls or a payment date. */
import {competitiveBalanceTax} from './contracts';
import {usCBTCalendar,usCBTContractYear} from './cbt-calendar';
import type {USCBTClubReceipt} from './cbt-accounting';
import {calculateUSCBTOvercharge,type USCBTOverchargeReceipt,type USCBTPaidAssessment} from './cbt-overcharge';
import {recordUSCashPayment,validateUSCashLedger,type USCashLedger} from './cash-ledger';
import {validISODate} from './calendar';
import {USRuleError} from './types';

export interface USCBTAssessment {id:string;date:string;observedThrough:string;assessment:USCBTClubReceipt}
type CreditEvidence=Parameters<typeof calculateUSCBTOvercharge>[0];
export interface USCBTCredit {id:string;assignmentDate:string;recordedOn?:string;receipt:USCBTOverchargeReceipt;evidence:CreditEvidence}
export interface USCBTPayment {id:string;assessmentId:string;clubId:string;contractYear:number;date:string;cashUSD:number;credits:{id:string;usd:number}[]}
export interface USCBTPaymentBook {version:1;assessments:USCBTAssessment[];credits:USCBTCredit[];payments:USCBTPayment[]}
export const createUSCBTPaymentBook=():USCBTPaymentBook=>({version:1,assessments:[],credits:[],payments:[]});
const whole=(n:number)=>Number.isSafeInteger(n)&&n>=0;
function paymentEvidence(book:USCBTPaymentBook,clubId:string,year:number,priorCorrections:USCBTPaidAssessment['priorCorrections']):USCBTPaidAssessment {
 const a=book.assessments.find(a=>a.assessment.clubId===clubId&&a.assessment.year===year),p=book.payments.find(p=>p.assessmentId===a?.id);
 if(!a||!p)throw new USRuleError('contract');
 return structuredClone({assessment:a.assessment,payment:{basis:'observed-season',year,clubId,usd:p.cashUSD+p.credits.reduce((n,c)=>n+c.usd,0),receiptId:p.id,datedSettlement:{date:p.date,cashUSD:p.cashUSD,credits:p.credits}},priorCorrections});
}
function validateAssessment(row:USCBTAssessment):void {
 const a=row.assessment,calendar=usCBTCalendar(a.year),raw=a.salaryValueUSD+a.adjustmentsUSD+a.benefitsUSD+a.preArbitrationPoolUSD;
 if(!row.id||!a.clubId||!a.policyReceiptId||row.date!==calendar.assessmentDate||row.observedThrough!==calendar.closing||![a.salaryValueUSD,a.benefitsUSD,a.preArbitrationPoolUSD].every(n=>Number.isFinite(n)&&n>=0)||!Number.isFinite(a.adjustmentsUSD)||Math.round(raw)!==a.taxablePayrollUSD||a.taxablePayrollUSD<0)throw new USRuleError('contract');
 const streak=a.tax.total>0?a.tax.nextConsecutiveTaxYears-1:0,second=a.tax.nextConsecutiveSecondSurchargeYears>0?a.tax.nextConsecutiveSecondSurchargeYears-1:0;
 const tax=competitiveBalanceTax(a.taxablePayrollUSD,streak,second);
 if(Object.keys(tax).some(k=>tax[k as keyof typeof tax]!==a.tax[k as keyof typeof tax]))throw new USRuleError('contract');
}
/** Credit evidence is kept intact so saved credits cannot lose their original
 * paid-year calculations or consume the same marginal tax correction twice. */
export function validateUSCBTPaymentBook(book:USCBTPaymentBook,cash?:USCashLedger):void {
 if(!book||book.version!==1||!Array.isArray(book.assessments)||!Array.isArray(book.credits)||!Array.isArray(book.payments))throw new USRuleError('contract');
 if(cash)validateUSCashLedger(cash);
 const assessments=new Map<string,USCBTAssessment>(),years=new Set<string>();
 for(const row of book.assessments){validateAssessment(row);const key=`${row.assessment.clubId}:${row.assessment.year}`;if(assessments.has(row.id)||years.has(key)||cash&&!cash.opening[row.assessment.clubId])throw new USRuleError('contract');assessments.set(row.id,row);years.add(key);}
 const credits=new Map<string,USCBTCredit>(),available=new Map<string,number>();let creditDate='';
 for(const row of book.credits){
  const r=calculateUSCBTOvercharge(row.evidence),recordedOn=row.recordedOn??row.assignmentDate;
  if(!row.id||credits.has(row.id)||row.id!==r.receiptId||!validISODate(row.assignmentDate)||!validISODate(recordedOn)||recordedOn<row.assignmentDate||recordedOn<creditDate||r.assignmentTiming&&r.assignmentTiming.date!==row.assignmentDate||usCBTContractYear(row.assignmentDate)!==r.assignmentYear||JSON.stringify(r)!==JSON.stringify(row.receipt)||cash&&!cash.opening[r.clubId]||!whole(r.futureTaxCreditUSD)||row.evidence.paidAssessments.length!==r.years.length)throw new USRuleError('contract');
  for(const year of r.years){
   const prior=[...credits.values()].filter(c=>c.receipt.clubId===r.clubId).flatMap(c=>c.receipt.years.filter(y=>y.year===year.year).map(y=>({receiptId:c.id,salaryReductionUSD:y.salaryReductionUSD})));
   const evidence=row.evidence.paidAssessments.find(p=>p.assessment.year===year.year),actual=evidence?.priorCorrections;
   const sorted=(rows:{receiptId:string;salaryReductionUSD:number}[])=>[...rows].sort((a,b)=>a.receiptId.localeCompare(b.receiptId));
   if(!actual||JSON.stringify(sorted(prior))!==JSON.stringify(sorted(actual)))throw new USRuleError('contract');
   const expected=paymentEvidence(book,r.clubId,year.year,actual);
   if(!evidence||JSON.stringify(expected)!==JSON.stringify(evidence)||expected.payment.datedSettlement!.date>recordedOn)throw new USRuleError('contract');
  }
  credits.set(row.id,row);available.set(row.id,r.futureTaxCreditUSD);creditDate=recordedOn;
 }
 const ids=new Set<string>(),paid=new Set<string>();let date='';
 for(const p of book.payments){
  const a=assessments.get(p.assessmentId),calendar=usCBTCalendar(p.contractYear);
  if(!p.id||ids.has(p.id)||!a||paid.has(p.assessmentId)||p.clubId!==a.assessment.clubId||p.contractYear!==a.assessment.year||!validISODate(p.date)||p.date<calendar.assessmentDate||p.date>calendar.paymentDeadline||p.date<date||!whole(p.cashUSD)||!Array.isArray(p.credits)||new Set(p.credits.map(c=>c.id)).size!==p.credits.length)throw new USRuleError('contract');
  for(const use of p.credits){const c=credits.get(use.id);if(!c||c.receipt.clubId!==p.clubId||c.receipt.assignmentYear>=p.contractYear||(c.recordedOn??c.assignmentDate)>p.date||!whole(use.usd)||use.usd===0||use.usd>available.get(use.id)!)throw new USRuleError('contract');available.set(use.id,available.get(use.id)!-use.usd);}
  if(p.cashUSD+p.credits.reduce((n,c)=>n+c.usd,0)!==a.assessment.tax.total)throw new USRuleError('contract');
  if(cash){const rows=cash.payments.filter(c=>c.id===p.id),c=rows[0];if(rows.length!==1||!c||c.kind!=='competitiveBalanceTax'||!c.mandatory||c.clubId!==p.clubId||c.date!==p.date||c.usd!==p.cashUSD||c.receiptId!==p.assessmentId)throw new USRuleError('contract');}
  ids.add(p.id);paid.add(p.assessmentId);date=p.date;
 }
 if(cash&&cash.payments.some(p=>p.kind==='competitiveBalanceTax'&&!ids.has(p.id)))throw new USRuleError('contract');
}
/** Legacy December cash settlements are read by observedUSCBTPayment instead;
 * this path requires a real dated payment and its complete cash/credit split. */
export function observedUSDatedCBTPayment(book:USCBTPaymentBook,cash:USCashLedger,clubId:string,year:number,priorCorrections:USCBTPaidAssessment['priorCorrections']=[]):USCBTPaidAssessment {
 validateUSCBTPaymentBook(book,cash);return paymentEvidence(book,clubId,year,priorCorrections);
}
export function recordUSCBTAssessment(book:USCBTPaymentBook,row:USCBTAssessment):USCBTPaymentBook {
 validateUSCBTPaymentBook(book);const next={...book,assessments:[...book.assessments,structuredClone(row)]};validateUSCBTPaymentBook(next);return next;
}
export function recordUSCBTOverchargeCredit(book:USCBTPaymentBook,assignmentDate:string,evidence:CreditEvidence,recordedOn?:string):USCBTPaymentBook {
 validateUSCBTPaymentBook(book);const receipt=calculateUSCBTOvercharge(evidence),row={id:receipt.receiptId,assignmentDate,...(recordedOn?{recordedOn}:{}),receipt,evidence:structuredClone(evidence)},next={...book,credits:[...book.credits,row]};validateUSCBTPaymentBook(next);return next;
}
/** One explicit full settlement. The caller chooses date and eligible credit
 * amounts; no user setting or automatic reservation policy is assumed here. */
export function payUSCBTAssessment(book:USCBTPaymentBook,cash:USCashLedger,command:{id:string;assessmentId:string;date:string;credits:{id:string;usd:number}[]}):{book:USCBTPaymentBook;cash:USCashLedger} {
 validateUSCBTPaymentBook(book,cash);const a=book.assessments.find(a=>a.id===command.assessmentId);if(!a)throw new USRuleError('contract');
 const payment:USCBTPayment={...structuredClone(command),clubId:a.assessment.clubId,contractYear:a.assessment.year,cashUSD:a.assessment.tax.total-command.credits.reduce((n,c)=>n+c.usd,0)};
 const next={...book,payments:[...book.payments,payment]};validateUSCBTPaymentBook(next);
 const paid=recordUSCashPayment(cash,{id:payment.id,clubId:payment.clubId,date:payment.date,usd:payment.cashUSD,kind:'competitiveBalanceTax',receiptId:payment.assessmentId,mandatory:true});
 validateUSCBTPaymentBook(next,paid);return {book:next,cash:paid};
}
export function usCBTCashPayments(book:USCBTPaymentBook,cash:USCashLedger,clubId:string,year:number):{usd:number;payments:USCBTPayment[]} {
 validateUSCBTPaymentBook(book,cash);if(!cash.opening[clubId]||!Number.isSafeInteger(year))throw new USRuleError('contract');
 const payments=book.payments.filter(p=>p.clubId===clubId&&Number(p.date.slice(0,4))===year);
 return {usd:payments.reduce((n,p)=>n+p.cashUSD,0),payments:structuredClone(payments)};
}
