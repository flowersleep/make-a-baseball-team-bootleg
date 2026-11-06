import {expect,it} from 'vitest';
import {settleUSClubCBT} from '../src/leagues/us/cbt-accounting';
import {reconcileUSCBTAssignor} from '../src/leagues/us/cbt-contract-allocation';
import {calculateUSCBTOvercharge,observedUSCBTPayment,type USCBTPaidAssessment} from '../src/leagues/us/cbt-overcharge';
import {createUSCashLedger,recordUSCashSettlement} from '../src/leagues/us/cash-ledger';
function paid(year:number,payroll:number,streak=0):USCBTPaidAssessment {
 const assessment=settleUSClubCBT({year,clubId:'a',contracts:[{id:'synthetic-salary',valueUSD:payroll,receiptId:'salary'}],adjustments:[],benefits:{baseTotalUSD:0,extendedTotalUSD:0,benefitsPerClubUSD:0,preArbitrationPerClubUSD:0,policyReceiptId:'synthetic-zero-benefits'},previousConsecutiveTaxYears:streak,previousConsecutiveSecondSurchargeYears:0});
 return {assessment,payment:{basis:'observed-season',year,clubId:'a',usd:assessment.tax.total,receiptId:`paid:${year}`},priorCorrections:[]};
}
const reconciliation=(id='assignment')=>reconcileUSCBTAssignor({paidUSD:10000000,allocatedUSD:16000000,priorYearWeights:{2025:1,2026:0.5},remainingYearWeights:{2026:0.5,2027:1},receiptId:id});
it('requires matching observed financial and cash settlement receipts, preserving detached evidence',()=>{
 const p=paid(2025,280000000),tax=p.assessment.tax.total;
 let cash=createUSCashLedger({a:{date:'2025-01-01',usd:70000000,receiptId:'capital',basis:'approvedInitialCapital'}});
 cash=recordUSCashSettlement(cash,{id:'settlement',clubId:'a',year:2025,date:'2025-12-31',netUSD:-tax,includedPaymentIds:[],receiptId:'financial',basis:'observed-season'});
 // Partial synthetic financial record exercises linkage only. Full produced
 // ledgers are checked separately by us-cbt-paid-evidence-audit.ts.
 const b={cash,actuals:[{year:2025,cbt:{a:p.assessment},clubs:{a:{year:2025,clubId:'a',receiptId:'financial',openingCashUSD:70000000,closingCashUSD:70000000-tax,input:{tax},result:{net:-tax,expenses:{tax}}}}}]} as unknown as Parameters<typeof observedUSCBTPayment>[0];
 const before=JSON.stringify(b),e=observedUSCBTPayment(b,'a',2025);e.assessment.tax.total=0;expect(JSON.stringify(b)).toBe(before);
 expect(()=>observedUSCBTPayment(b,'a',2024)).toThrow();
 const forecast=structuredClone(b);forecast.cash.settlements[0]!.basis='F-est-budget-forecast';expect(()=>observedUSCBTPayment(forecast,'a',2025)).toThrow();
 const mismatch=structuredClone(b);mismatch.actuals![0]!.clubs.a!.input.tax--;expect(()=>observedUSCBTPayment(mismatch,'a',2025)).toThrow();
 const noCash=structuredClone(b);noCash.cash.settlements=[];expect(()=>observedUSCBTPayment(noCash,'a',2025)).toThrow();
});
it('separates the current payroll reduction from a credit against future tax, without altering cash or past assessments',()=>{
 const f={clubId:'a',assignmentYear:2026,reconciliation:reconciliation(),paidAssessments:[paid(2025,280000000)]},before=JSON.stringify(f),r=calculateUSCBTOvercharge(f);
 expect(r.currentSalaryAdjustmentUSD).toBe(-2000000);expect(r.futureTaxCreditUSD).toBe(1280000);
 expect(r.years).toEqual([{year:2025,paymentReceiptId:'paid:2025',priorSalaryReductionUSD:0,salaryReductionUSD:4000000,taxBeforeUSD:9120000,taxAfterUSD:7840000,creditUSD:1280000}]);
 expect(JSON.stringify(f)).toBe(before);expect(calculateUSCBTOvercharge(JSON.parse(before))).toEqual(r);
 expect('cashUSD'in r).toBe(false);expect('refundUSD'in r).toBe(false);
});
it('uses the actual prior tax tier and limits corrections to tax actually paid',()=>{
 const f={clubId:'a',assignmentYear:2026,reconciliation:reconciliation(),paidAssessments:[paid(2025,246000000,2)]};
 const r=calculateUSCBTOvercharge(f);expect(r.futureTaxCreditUSD).toBe(1000000);expect(r.years[0]!.taxAfterUSD).toBe(0);
 f.paidAssessments=[paid(2025,240000000)];expect(calculateUSCBTOvercharge(f).futureTaxCreditUSD).toBe(0);
});
it('calculates only the additional marginal credit after earlier corrections to the same assessment',()=>{
 const p=paid(2025,248000000);p.priorCorrections=[{receiptId:'earlier-assignment',salaryReductionUSD:3000000}];
 const r=calculateUSCBTOvercharge({clubId:'a',assignmentYear:2026,reconciliation:reconciliation(),paidAssessments:[p]});
 expect(r.futureTaxCreditUSD).toBe(200000);expect(r.years[0]!.taxAfterUSD).toBe(0);
});
it('refuses missing or forecast payments, duplicate corrections and mismatched frozen assessments',()=>{
 const f={clubId:'a',assignmentYear:2026,reconciliation:reconciliation(),paidAssessments:[paid(2025,280000000)]};
 expect(()=>calculateUSCBTOvercharge({...f,paidAssessments:[]})).toThrow();
 for(const change of [
  (p:USCBTPaidAssessment)=>{p.payment.basis='F-est-budget-forecast' as never;},
  (p:USCBTPaidAssessment)=>{p.payment.usd--;},
  (p:USCBTPaidAssessment)=>{p.assessment.taxablePayrollUSD++;},
  (p:USCBTPaidAssessment)=>{p.assessment.clubId='other';},
  (p:USCBTPaidAssessment)=>{p.priorCorrections=[{receiptId:'assignment',salaryReductionUSD:1}];},
  (p:USCBTPaidAssessment)=>{p.priorCorrections=[{receiptId:'x',salaryReductionUSD:1},{receiptId:'x',salaryReductionUSD:1}];},
 ]){const copy=structuredClone(f);change(copy.paidAssessments[0]!);expect(()=>calculateUSCBTOvercharge(copy)).toThrow();}
});
it('requires the offseason assignment year payment too and makes no immediate payroll reduction',()=>{
 const f={clubId:'a',assignmentYear:2026,reconciliation:reconciliation(),paidAssessments:[paid(2025,280000000),paid(2026,280000000)],assignmentTiming:{date:'2026-11-18',window:{opening:'2026-03-26',closing:'2026-09-27'}}},before=JSON.stringify(f);
 const r=calculateUSCBTOvercharge(f);expect(r.currentSalaryAdjustmentUSD).toBe(0);expect(r.years.map(y=>y.year)).toEqual([2025,2026]);expect(r.futureTaxCreditUSD).toBe(1920000);expect(JSON.stringify(f)).toBe(before);
 expect(()=>calculateUSCBTOvercharge({...f,paidAssessments:[f.paidAssessments[0]!]})).toThrow();
 expect(()=>calculateUSCBTOvercharge({...f,assignmentTiming:{...f.assignmentTiming,date:'2026-12-02'}})).toThrow();
 expect(()=>calculateUSCBTOvercharge({...f,assignmentTiming:{...f.assignmentTiming,date:'2026-02-01'}})).toThrow();
 const during=calculateUSCBTOvercharge({...f,paidAssessments:[f.paidAssessments[0]!],assignmentTiming:{...f.assignmentTiming,date:'2026-09-27'}});expect(during.currentSalaryAdjustmentUSD).toBe(-2000000);expect(during.years).toHaveLength(1);
});
