import {expect,it} from 'vitest';
import {settleUSClubCBT} from '../src/leagues/us/cbt-accounting';
import {usCBTCalendar} from '../src/leagues/us/cbt-calendar';
import {reconcileUSCBTAssignor} from '../src/leagues/us/cbt-contract-allocation';
import {createUSCBTPaymentBook,recordUSCBTAssessment,recordUSCBTOverchargeCredit,payUSCBTAssessment,validateUSCBTPaymentBook,observedUSDatedCBTPayment,usCBTCashPayments,type USCBTPaymentBook} from '../src/leagues/us/cbt-payment-book';
import {createUSCashLedger,recordUSCashSettlement,usCashBalance,type USCashLedger} from '../src/leagues/us/cash-ledger';
import {settleUSFinancialSeason} from '../src/leagues/us/financial-season';
import {observedUSCBTPayment} from '../src/leagues/us/cbt-overcharge';
import type {USPayrollReceipt} from '../src/leagues/us/payroll-ledger';
import type {USPostseasonFinanceReceipt} from '../src/leagues/us/postseason-finance';

const initialCash=()=>createUSCashLedger(Object.fromEntries(['a','b'].map(club=>[club,{date:'2024-01-01',usd:70000000,receiptId:`capital:${club}`,basis:'approvedInitialCapital' as const}])));
function assessment(year:number,payroll=280000000,clubId='a'){
 const a=settleUSClubCBT({year,clubId,contracts:[{id:'salary-fixture',valueUSD:payroll,receiptId:'salary-fixture'}],adjustments:[],benefits:{baseTotalUSD:0,extendedTotalUSD:0,benefitsPerClubUSD:0,preArbitrationPerClubUSD:0,policyReceiptId:'fixture-zero-benefits'},previousConsecutiveTaxYears:0,previousConsecutiveSecondSurchargeYears:0});
 const calendar=usCBTCalendar(year);return {id:`assessment:${clubId}:${year}`,date:calendar.assessmentDate,observedThrough:calendar.closing,assessment:a};
}
function credited(){
 const assessed=recordUSCBTAssessment(createUSCBTPaymentBook(),assessment(2025));
 const paid=payUSCBTAssessment(assessed,initialCash(),{id:'payment:2025',assessmentId:'assessment:a:2025',date:'2026-01-21',credits:[]});
 const evidence={clubId:'a',assignmentYear:2026,reconciliation:reconcileUSCBTAssignor({paidUSD:10000000,allocatedUSD:16000000,priorYearWeights:{2025:1,2026:.5},remainingYearWeights:{2026:.5,2027:1},receiptId:'credit:one'}),paidAssessments:[observedUSDatedCBTPayment(paid.book,paid.cash,'a',2025)]};
 return {...paid,evidence,book:recordUSCBTOverchargeCredit(paid.book,'2026-06-01',evidence)};
}
it('records a November overcharge credit only after the following January payment and spends it in a later Contract Year',()=>{
 const first=payUSCBTAssessment(recordUSCBTAssessment(createUSCBTPaymentBook(),assessment(2025)),initialCash(),{id:'payment:2025',assessmentId:'assessment:a:2025',date:'2026-01-21',credits:[]});
 const paid=payUSCBTAssessment(recordUSCBTAssessment(first.book,assessment(2026)),first.cash,{id:'payment:2026',assessmentId:'assessment:a:2026',date:'2027-01-21',credits:[]});
 const evidence={clubId:'a',assignmentYear:2026,reconciliation:reconcileUSCBTAssignor({paidUSD:10000000,allocatedUSD:16000000,priorYearWeights:{2025:1,2026:.5},remainingYearWeights:{2027:1},receiptId:'winter-credit'}),paidAssessments:[2025,2026].map(y=>observedUSDatedCBTPayment(paid.book,paid.cash,'a',y)),assignmentTiming:{date:'2026-11-18',window:{opening:'2026-03-26',closing:'2026-09-27'}}};
 const before=JSON.stringify(paid);
 expect(()=>recordUSCBTOverchargeCredit(paid.book,'2026-11-18',evidence)).toThrow();
 expect(()=>recordUSCBTOverchargeCredit(paid.book,'2026-11-18',evidence,'2027-01-20')).toThrow();
 expect(()=>recordUSCBTOverchargeCredit(paid.book,'2026-11-19',evidence,'2027-01-21')).toThrow();
 const book=recordUSCBTOverchargeCredit(paid.book,'2026-11-18',evidence,'2027-01-21');expect(book.credits[0]!.receipt.currentSalaryAdjustmentUSD).toBe(0);expect(book.credits[0]!.receipt.futureTaxCreditUSD).toBe(1920000);
 expect(()=>validateUSCBTPaymentBook(JSON.parse(JSON.stringify(book)),paid.cash)).not.toThrow();
 const assessed=recordUSCBTAssessment(book,assessment(2027)),next=payUSCBTAssessment(assessed,paid.cash,{id:'payment:2027',assessmentId:'assessment:a:2027',date:'2028-01-21',credits:[{id:'winter-credit',usd:1920000}]});
 expect(next.book.payments.at(-1)!.cashUSD).toBe(7200000);expect(usCBTCashPayments(next.book,next.cash,'a',2028).usd).toBe(7200000);expect(JSON.stringify(paid)).toBe(before);
 const late=structuredClone(assessed);late.credits[0]!.recordedOn='2028-01-22';expect(()=>payUSCBTAssessment(late,paid.cash,{id:'payment:2027',assessmentId:'assessment:a:2027',date:'2028-01-21',credits:[{id:'winter-credit',usd:1920000}]})).toThrow();
});
it('records December assessment without cash movement, pays once in January, and survives JSON load',()=>{
 const input=createUSCBTPaymentBook(),cash=initialCash(),before=JSON.stringify({input,cash}),row=assessment(2026);
 const book=recordUSCBTAssessment(input,row);row.assessment.tax.total=0;
 expect(book.assessments[0]!.assessment.tax.total).toBe(9120000);expect(usCashBalance(cash,'a')).toBe(70000000);
 expect(()=>observedUSDatedCBTPayment(book,cash,'a',2026)).toThrow();
 const paid=payUSCBTAssessment(book,cash,{id:'payment',assessmentId:'assessment:a:2026',date:'2027-01-21',credits:[]});
 expect(usCashBalance(paid.cash,'a')).toBe(60880000);expect(paid.cash.opening).toEqual(cash.opening);expect(paid.cash.transfers).toBeUndefined();
 expect(JSON.stringify({input,cash})).toBe(before);expect(()=>validateUSCBTPaymentBook(JSON.parse(JSON.stringify(paid.book)),JSON.parse(JSON.stringify(paid.cash)))).not.toThrow();
 expect(()=>payUSCBTAssessment(paid.book,paid.cash,{id:'again',assessmentId:'assessment:a:2026',date:'2027-01-21',credits:[]})).toThrow();
 expect(usCBTCashPayments(paid.book,paid.cash,'a',2026).usd).toBe(0);expect(usCBTCashPayments(paid.book,paid.cash,'a',2027).usd).toBe(9120000);
 const evidence=observedUSDatedCBTPayment(paid.book,paid.cash,'a',2026);expect(evidence.payment.datedSettlement).toEqual({date:'2027-01-21',cashUSD:9120000,credits:[]});
 evidence.assessment.tax.total=1;expect(paid.book.assessments[0]!.assessment.tax.total).toBe(9120000);
});
it('rejects incomplete assessment dates, duplicate club years, invalid totals and payment dates outside the official window',()=>{
 const empty=createUSCBTPaymentBook(),row=assessment(2026),book=recordUSCBTAssessment(empty,row),cash=initialCash();
 for(const modified of [{...row,date:'2026-12-01'},{...row,observedThrough:'2026-11-30'},{...row,assessment:{...row.assessment,taxablePayrollUSD:1}}])expect(()=>recordUSCBTAssessment(empty,modified)).toThrow();
 expect(()=>recordUSCBTAssessment(book,{...row,id:'duplicate-year'})).toThrow();
 for(const date of ['2026-12-01','2027-01-22','2027-02-30'])expect(()=>payUSCBTAssessment(book,cash,{id:'payment',assessmentId:row.id,date,credits:[]})).toThrow();
 expect(()=>payUSCBTAssessment(book,cash,{id:'payment',assessmentId:row.id,date:'2026-12-02',credits:[]})).not.toThrow();
});
it('retains proven credits without a refund, uses partial amounts only in later contract years and preserves the remainder',()=>{
 const start=credited(),before=JSON.stringify(start),book=recordUSCBTAssessment(start.book,assessment(2027,248000000));
 expect(start.book.credits[0]!.receipt.futureTaxCreditUSD).toBe(1280000);expect(start.book.credits[0]!.receipt.currentSalaryAdjustmentUSD).toBe(-2000000);
 expect(usCashBalance(start.cash,'a')).toBe(60880000);
 const one=payUSCBTAssessment(book,start.cash,{id:'payment:2027',assessmentId:'assessment:a:2027',date:'2028-01-21',credits:[{id:'credit:one',usd:500000}]});
 expect(one.book.payments.at(-1)!.cashUSD).toBe(300000);
 const two=payUSCBTAssessment(recordUSCBTAssessment(one.book,assessment(2028,250000000)),one.cash,{id:'payment:2028',assessmentId:'assessment:a:2028',date:'2029-01-21',credits:[{id:'credit:one',usd:780000}]});
 expect(two.book.payments.at(-1)!.cashUSD).toBe(420000);expect(usCashBalance(two.cash,'a')).toBe(60160000);expect(JSON.stringify(start)).toBe(before);
 const discharged=observedUSDatedCBTPayment(two.book,two.cash,'a',2027);expect(discharged.payment.usd).toBe(800000);expect(discharged.payment.datedSettlement).toEqual({date:'2028-01-21',cashUSD:300000,credits:[{id:'credit:one',usd:500000}]});
 expect(()=>payUSCBTAssessment(recordUSCBTAssessment(two.book,assessment(2029,250000000)),two.cash,{id:'payment:2029',assessmentId:'assessment:a:2029',date:'2030-01-21',credits:[{id:'credit:one',usd:1}]})).toThrow();
});
it('refuses same-year, other-club, unearned, duplicate, negative and excessive credit use atomically',()=>{
 const start=credited();let book=recordUSCBTAssessment(start.book,assessment(2026,248000000));book=recordUSCBTAssessment(book,assessment(2027,248000000));book=recordUSCBTAssessment(book,assessment(2027,248000000,'b'));
 const before=JSON.stringify({book,cash:start.cash}),normal={id:'payment:new',assessmentId:'assessment:a:2027',date:'2028-01-21',credits:[{id:'credit:one',usd:500000}]};
 for(const command of [
  {...normal,assessmentId:'assessment:a:2026',date:'2027-01-21'}, {...normal,assessmentId:'assessment:b:2027'},
  {...normal,credits:[{id:'missing',usd:1}]}, {...normal,credits:[{id:'credit:one',usd:0}]}, {...normal,credits:[{id:'credit:one',usd:-1}]},
  {...normal,credits:[{id:'credit:one',usd:1280001}]}, {...normal,credits:[{id:'credit:one',usd:800001}]}, {...normal,credits:[...normal.credits,...normal.credits]},
 ])expect(()=>payUSCBTAssessment(book,start.cash,command)).toThrow();
 expect(JSON.stringify({book,cash:start.cash})).toBe(before);
});
it('requires recorded paid assessments and cumulative corrections so two assignments cannot reuse the same marginal tax',()=>{
 const start=credited(),before=JSON.stringify(start),second=structuredClone(start.evidence);second.reconciliation.receiptId='credit:two';
 expect(()=>recordUSCBTOverchargeCredit(start.book,'2026-07-01',second)).toThrow();
 second.paidAssessments=[observedUSDatedCBTPayment(start.book,start.cash,'a',2025,[{receiptId:'credit:one',salaryReductionUSD:4000000}])];
 const book=recordUSCBTOverchargeCredit(start.book,'2026-07-01',second);expect(book.credits[1]!.receipt.futureTaxCreditUSD).toBe(1280000);
 expect(()=>recordUSCBTOverchargeCredit(start.book,'2026-05-01',second)).toThrow();
 const forged=structuredClone(start.evidence);forged.paidAssessments[0]!.payment.receiptId='invented-payment';
 expect(()=>recordUSCBTOverchargeCredit({...start.book,credits:[]},'2026-06-01',forged)).toThrow();
 expect(()=>recordUSCBTOverchargeCredit(createUSCBTPaymentBook(),'2026-06-01',start.evidence)).toThrow();
 expect(()=>recordUSCBTOverchargeCredit({...start.book,credits:[]},'2026-01-01',start.evidence)).toThrow();
 expect(JSON.stringify(start)).toBe(before);
});
it('rejects altered, missing and orphan cash payments and does not turn credits into cash receipts',()=>{
 const f=credited();
 for(const change of [(c:USCashLedger)=>{c.payments[0]!.usd--;},(c:USCashLedger)=>{c.payments[0]!.mandatory=false;},(c:USCashLedger)=>{c.payments[0]!.date='2026-01-20';},(c:USCashLedger)=>{c.payments=[];},(c:USCashLedger)=>{c.payments.push({...c.payments[0]!,id:'orphan'});}]){const cash=structuredClone(f.cash);change(cash);expect(()=>validateUSCBTPaymentBook(f.book,cash)).toThrow();}
 const book=structuredClone(f.book);book.credits[0]!.receipt.futureTaxCreditUSD++;expect(()=>validateUSCBTPaymentBook(book,f.cash)).toThrow();
 expect(f.cash.payments).toHaveLength(1);expect(f.cash.adjustments).toBeUndefined();
});

function finances(year:number,book:USCBTPaymentBook,cash:USCashLedger,openingCashUSD:number){
 const pay={majorUSD:0,minorT0USD:0,minorSplitUSD:0,signingBonusUSD:0,terminationUSD:0,postseasonUSD:0,totalUSD:0,minorPayrollUSD:0,m2BaseUSD:15000000,m2ExcessUSD:0,economyMajorPayrollUSD:0,economyMinorPayrollUSD:0};
 const payroll:USPayrollReceipt={year,through:`${year}-12-31`,complete:true,players:{},clubs:{a:pay}};
 const postseason:USPostseasonFinanceReceipt={year,policyReceiptId:'fixture-empty-postseason',gateUSD:0,leagueAssessmentUSD:0,poolContributionsUSD:0,leaguePoolGuaranteeTopUpUSD:0,poolRoundingResidualUSD:0,clubs:{},playerPools:{},games:[]};
 return {year,clubId:'a',profile:'standard' as const,openingCashUSD,regularScores:[],paidAttendance:{},phase:'preparation' as const,payroll,cbt:book.assessments.find(r=>r.assessment.year===year)!.assessment,postseason,constructionUSD:0,receiptId:`financial:${year}`,cbtPayments:{book,cash}};
}
it('includes January cash in the payment calendar year once, without charging the December assessment again',()=>{
 let book=recordUSCBTAssessment(createUSCBTPaymentBook(),assessment(2026)),cash=initialCash();
 const first=settleUSFinancialSeason(finances(2026,book,cash,70000000));
 expect(first.taxPayments).toMatchObject({basis:'dated-cash',assessedUSD:9120000,cashUSD:0,payments:[]});expect(first.input.tax).toBe(0);
 cash=recordUSCashSettlement(cash,{id:'close:2026',clubId:'a',year:2026,date:'2026-12-31',netUSD:first.result.net,includedPaymentIds:[],receiptId:first.receiptId,basis:'observed-season'});
 expect(usCashBalance(cash,'a')).toBe(first.closingCashUSD);const opening=usCashBalance(cash,'a');
 ({book,cash}=payUSCBTAssessment(book,cash,{id:'payment:2026',assessmentId:'assessment:a:2026',date:'2027-01-21',credits:[]}));
 expect(usCashBalance(cash,'a')).toBe(opening-9120000);book=recordUSCBTAssessment(book,assessment(2027,250000000));
 const second=settleUSFinancialSeason(finances(2027,book,cash,opening));expect(second.input.tax).toBe(9120000);expect(second.taxPayments!.assessedUSD).toBe(1200000);
 cash=recordUSCashSettlement(cash,{id:'close:2027',clubId:'a',year:2027,date:'2027-12-31',netUSD:second.result.net,includedPaymentIds:['payment:2026'],receiptId:second.receiptId,basis:'observed-season'});
 expect(usCashBalance(cash,'a')).toBe(second.closingCashUSD);expect(second.closingCashUSD).toBe(opening+first.result.net-9120000);
 const legacy=finances(2027,book,cash,opening);delete (legacy as {cbtPayments?:unknown}).cbtPayments;const unchanged=settleUSFinancialSeason(legacy);expect(unchanged.input.tax).toBe(1200000);expect(unchanged.taxPayments).toBeUndefined();
});
it('requires the current assessment when explicitly using dated financial accounting',()=>{
 const cash=initialCash(),book=recordUSCBTAssessment(createUSCBTPaymentBook(),assessment(2026)),f=finances(2026,book,cash,70000000);
 expect(()=>settleUSFinancialSeason({...f,cbtPayments:{book:createUSCBTPaymentBook(),cash}})).toThrow();
 expect(()=>settleUSFinancialSeason({...f,cbt:{...f.cbt,taxablePayrollUSD:0}})).toThrow();
});
it('discharges a fully credited assessment without cash movement while retaining the dated payment proof',()=>{
 const f=credited(),book=recordUSCBTAssessment(f.book,assessment(2027,248000000)),balance=usCashBalance(f.cash,'a');
 const paid=payUSCBTAssessment(book,f.cash,{id:'fully-credited',assessmentId:'assessment:a:2027',date:'2028-01-21',credits:[{id:'credit:one',usd:800000}]});
 expect(usCashBalance(paid.cash,'a')).toBe(balance);expect(paid.cash.payments.at(-1)!.usd).toBe(0);
 const observed=observedUSDatedCBTPayment(paid.book,paid.cash,'a',2027);expect(observed.payment.usd).toBe(800000);expect(observed.payment.datedSettlement!.cashUSD).toBe(0);
 expect(()=>payUSCBTAssessment(paid.book,paid.cash,{id:'duplicate',assessmentId:'assessment:a:2027',date:'2028-01-21',credits:[]})).toThrow();
});
it('does not mistake a dated annual cash total for payment of that calendar year assessment',()=>{
 let book=recordUSCBTAssessment(createUSCBTPaymentBook(),assessment(2026,248000000)),cash=initialCash();
 ({book,cash}=payUSCBTAssessment(book,cash,{id:'payment:2026',assessmentId:'assessment:a:2026',date:'2027-01-21',credits:[]}));
 book=recordUSCBTAssessment(book,assessment(2027,248000000));const financial=settleUSFinancialSeason(finances(2027,book,cash,70000000));
 cash=recordUSCashSettlement(cash,{id:'close:2027',clubId:'a',year:2027,date:'2027-12-31',netUSD:financial.result.net,includedPaymentIds:['payment:2026'],receiptId:financial.receiptId,basis:'observed-season'});
 // Equal tax totals in consecutive years used to make the legacy lookup look
 // plausible. The 2027 assessment is still unpaid and must not earn a credit.
 const source={cash,actuals:[{year:2027,cbt:{a:assessment(2027,248000000).assessment},clubs:{a:financial}}]} as unknown as Parameters<typeof observedUSCBTPayment>[0];
 expect(()=>observedUSCBTPayment(source,'a',2027)).toThrow();expect(()=>observedUSDatedCBTPayment(book,cash,'a',2027)).toThrow();
 expect(observedUSDatedCBTPayment(book,cash,'a',2026).payment.usd).toBe(800000);
});
