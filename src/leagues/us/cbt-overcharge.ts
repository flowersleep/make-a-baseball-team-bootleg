/** CBA XXIII(C)(2)(b)(i)(B): an assignor's prior-year overcharge produces a
 * future tax credit, not a cash refund. Application timing is deliberately
 * separate from this evidence-only calculation. */
import {competitiveBalanceTax} from './contracts';
import type {USCBTClubReceipt} from './cbt-accounting';
import {usCBTSeasonFraction,type USCBTSeasonWindow,type USCBTAssignorReconciliation} from './cbt-contract-allocation';
import {validISODate} from './calendar';
import {usCBTContractYear} from './cbt-calendar';
import type {USHistoricalBudgetBook} from './history-budget-runtime';
import {validateUSCashLedger} from './cash-ledger';
import {USRuleError} from './types';

export interface USCBTPaidAssessment {
 assessment:USCBTClubReceipt;
 /** Gross liability discharged, never a budget forecast. Dated payments retain
  * cash and previously earned credit separately instead of calling both cash. */
 payment:{basis:'observed-season';year:number;clubId:string;usd:number;receiptId:string;datedSettlement?:{date:string;cashUSD:number;credits:{id:string;usd:number}[]}};
 /** Earlier reconciliations against this same frozen assessment. Cumulative
  * corrections keep two assignments from claiming the same marginal tax twice. */
 priorCorrections:{receiptId:string;salaryReductionUSD:number}[];
}
export interface USCBTOverchargeReceipt {
 basis:'CBA-XXIII(C)(2)(b)(i)(B)';clubId:string;assignmentYear:number;receiptId:string;
 /** Absent in legacy in-season receipts; dated assignments retain the actual
  * championship window so an offseason correction cannot become a deduction. */
 assignmentTiming?:{date:string;window:USCBTSeasonWindow};
 currentSalaryAdjustmentUSD:number;
 years:{year:number;paymentReceiptId:string;priorSalaryReductionUSD:number;salaryReductionUSD:number;taxBeforeUSD:number;taxAfterUSD:number;creditUSD:number}[];
 futureTaxCreditUSD:number;
}
const money=(n:number)=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
/** Recover paid-tax evidence only from an observed financial year whose cash
 * settlement matches. An F-est forecast or an unclosed payroll is insufficient. */
export function observedUSCBTPayment(b:Pick<USHistoricalBudgetBook,'actuals'|'cash'>,clubId:string,year:number,priorCorrections:USCBTPaidAssessment['priorCorrections']=[]):USCBTPaidAssessment {
 validateUSCashLedger(b.cash);
 const rows=b.actuals?.filter(r=>r.year===year)??[],actual=rows[0],a=actual?.cbt[clubId],financial=actual?.clubs[clubId];
 const settled=b.cash.settlements.filter(s=>s.year===year&&s.clubId===clubId),cash=settled[0];
 if(rows.length!==1||!a||!financial||financial.taxPayments||settled.length!==1||!cash||cash.basis!=='observed-season'||a.clubId!==clubId||a.year!==year||financial.clubId!==clubId||financial.year!==year||cash.receiptId!==financial.receiptId||cash.netUSD!==financial.result.net||financial.input.tax!==a.tax.total||financial.result.expenses.tax!==a.tax.total||financial.closingCashUSD-financial.openingCashUSD!==financial.result.net)throw new USRuleError('contract');
 return structuredClone({assessment:a,payment:{basis:'observed-season',year,clubId,usd:financial.result.expenses.tax,receiptId:cash.receiptId},priorCorrections});
}
export function calculateUSCBTOvercharge(f:{clubId:string;assignmentYear:number;reconciliation:USCBTAssignorReconciliation;paidAssessments:USCBTPaidAssessment[];assignmentTiming?:USCBTOverchargeReceipt['assignmentTiming']}):USCBTOverchargeReceipt {
 const r=f.reconciliation;
 if(!f.clubId||!Number.isSafeInteger(f.assignmentYear)||!r.receiptId||r.basis!=='CBA-XXIII(C)(2)(b)(i)(B)'||r.kind!=='overcharge'||!Number.isFinite(r.netPaidMinusAllocatedUSD)||r.netPaidMinusAllocatedUSD>=0)throw new USRuleError('contract');
 const timing=f.assignmentTiming;
 if(timing&&(!validISODate(timing.date)||usCBTContractYear(timing.date)!==f.assignmentYear||!timing.window.opening.startsWith(`${f.assignmentYear}-`)||usCBTSeasonFraction(timing.window,timing.window.opening,timing.window.closing)!==1))throw new USRuleError('calendar');
 const offseason=!!timing&&(timing.date<timing.window.opening||timing.date>timing.window.closing);
 const adjustments=Object.entries(r.salaryAdjustmentsByYear).map(([year,usd])=>({year:Number(year),usd}));
 if(!adjustments.length||adjustments.some(x=>!Number.isSafeInteger(x.year)||x.year>f.assignmentYear||!Number.isFinite(x.usd)||x.usd>=0)||Math.abs(adjustments.reduce((n,x)=>n+x.usd,0)-r.netPaidMinusAllocatedUSD)>0.001)throw new USRuleError('contract');
 if(timing&&timing.date<timing.window.opening&&adjustments.some(a=>a.year===f.assignmentYear))throw new USRuleError('contract');
 if(new Set(f.paidAssessments.map(p=>p.assessment.year)).size!==f.paidAssessments.length)throw new USRuleError('contract');
 const years:USCBTOverchargeReceipt['years']=[];
 for(const {year,usd} of adjustments.filter(a=>a.year<f.assignmentYear||offseason&&a.year===f.assignmentYear).sort((a,b)=>a.year-b.year)){
  const evidence=f.paidAssessments.find(p=>p.assessment.year===year);
  if(!evidence)throw new USRuleError('contract');
  const a=evidence.assessment,p=evidence.payment,prior=evidence.priorCorrections;
  if(a.clubId!==f.clubId||p.clubId!==f.clubId||p.year!==year||p.basis!=='observed-season'||!p.receiptId||p.usd!==a.tax.total||!money(p.usd)||new Set(prior.map(c=>c.receiptId)).size!==prior.length||prior.some(c=>!c.receiptId||c.receiptId===r.receiptId||!money(c.salaryReductionUSD)))throw new USRuleError('contract');
  const raw=a.salaryValueUSD+a.adjustmentsUSD+a.benefitsUSD+a.preArbitrationPoolUSD;
  if(!money(raw)||Math.round(raw)!==a.taxablePayrollUSD)throw new USRuleError('contract');
  // A taxed receipt preserves the prior streak in its next-year counters.
  // Below the threshold every rate produces zero; no earlier streak is guessed.
  const streak=a.tax.total>0?a.tax.nextConsecutiveTaxYears-1:0,second=a.tax.nextConsecutiveSecondSurchargeYears>0?a.tax.nextConsecutiveSecondSurchargeYears-1:0;
  const original=competitiveBalanceTax(a.taxablePayrollUSD,streak,second);
  if(Object.keys(original).some(k=>original[k as keyof typeof original]!==a.tax[k as keyof typeof original]))throw new USRuleError('contract');
  const priorSalaryReductionUSD=prior.reduce((n,c)=>n+c.salaryReductionUSD,0),salaryReductionUSD=-usd;
  if(priorSalaryReductionUSD+salaryReductionUSD>raw)throw new USRuleError('contract');
  const taxBeforeUSD=competitiveBalanceTax(Math.round(raw-priorSalaryReductionUSD),streak,second).total;
  const taxAfterUSD=competitiveBalanceTax(Math.round(raw-priorSalaryReductionUSD-salaryReductionUSD),streak,second).total;
  years.push({year,paymentReceiptId:p.receiptId,priorSalaryReductionUSD,salaryReductionUSD,taxBeforeUSD,taxAfterUSD,creditUSD:taxBeforeUSD-taxAfterUSD});
 }
 return {basis:r.basis,clubId:f.clubId,assignmentYear:f.assignmentYear,receiptId:r.receiptId,...(timing?{assignmentTiming:structuredClone(timing)}:{}),currentSalaryAdjustmentUSD:offseason?0:r.salaryAdjustmentsByYear[f.assignmentYear]??0,years,futureTaxCreditUSD:years.reduce((n,y)=>n+y.creditUSD,0)};
}
