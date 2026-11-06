/** Complete F1 cash settlement consumes actual payroll, attendance and tax receipts.
 * Missing tax/postseason policy is a pending input, never a fabricated zero. */
import {seasonEconomy,US_ECONOMY,type EconomySeasonInput} from './economy';
import type {USFinanceProfile} from './rules';
import type {USPayrollReceipt} from './payroll-ledger';
import type {USCBTClubReceipt} from './cbt-accounting';
import type {USPostseasonFinanceReceipt} from './postseason-finance';
import type {USScore} from './season';
import {usCBTCashPayments,type USCBTPaymentBook,type USCBTPayment} from './cbt-payment-book';
import type {USCashLedger} from './cash-ledger';
import {USRuleError} from './types';
export interface USFinancialSeasonInput {
  year:number;clubId:string;profile:USFinanceProfile;openingCashUSD:number;
  scenario?:EconomySeasonInput['scenario'];
  regularScores:readonly USScore[];paidAttendance:Record<string,number>;
  payroll:USPayrollReceipt;cbt:USCBTClubReceipt;postseason:USPostseasonFinanceReceipt;
  constructionUSD:number;receiptId:string;
  playerTransferIncomeUSD?:number;playerTransferExpenseUSD?:number;
  draftPoolTaxUSD?:number;draftPoolDistributionUSD?:number;
  /** Explicit dated accounting only. Absence preserves existing saved receipts;
   * this input does not select payment controls or schedule a transaction. */
  cbtPayments?:{book:USCBTPaymentBook;cash:USCashLedger};
  /** Must be explicitly selected for E1 clubs; an empty regular schedule alone
   * never silently suppresses or manufactures revenue. */
  phase?:'major'|'preparation'|'founding';
  foundingStartedOn?:string;
}
export interface USFinancialSeasonReceipt {
  year:number;clubId:string;receiptId:string;openingCashUSD:number;closingCashUSD:number;
  input:EconomySeasonInput;result:ReturnType<typeof seasonEconomy>;
  /** Annual payroll rounds once to the game's whole-dollar accounting unit. */
  roundedPostseasonNetUSD:number;
  taxPayments?:{basis:'dated-cash';assessmentId:string;assessedUSD:number;cashUSD:number;payments:USCBTPayment[]};
}
export function settleUSFinancialSeason(f:USFinancialSeasonInput):USFinancialSeasonReceipt {
  if(!Number.isSafeInteger(f.year)||!f.clubId||!f.receiptId||!Number.isSafeInteger(f.openingCashUSD)||!Number.isSafeInteger(f.constructionUSD)||f.constructionUSD<0||f.payroll.year!==f.year||!f.payroll.complete||f.cbt.year!==f.year||f.cbt.clubId!==f.clubId||f.postseason.year!==f.year)throw new USRuleError('contract');
  const pay=f.payroll.clubs[f.clubId];if(!pay)throw new USRuleError('contract');
  const home=f.regularScores.filter(g=>g.level==='MLB'&&g.home===f.clubId),ids=new Set(home.map(g=>g.id));
  const inactive=f.phase==='preparation'||f.phase==='founding';
  if(inactive&&(home.length||f.regularScores.some(g=>g.level==='MLB'&&g.away===f.clubId)||f.postseason.clubs[f.clubId])||!inactive&&!home.length||ids.size!==home.length||Object.keys(f.paidAttendance).length!==home.length||home.some(g=>!Number.isSafeInteger(f.paidAttendance[g.id])||f.paidAttendance[g.id]!<0||f.paidAttendance[g.id]!>US_ECONOMY.capacity)||Object.keys(f.paidAttendance).some(id=>!ids.has(id))||!!f.foundingStartedOn!==(f.phase==='founding'))throw new USRuleError('calendar');
  const attendance=home.reduce((sum,g)=>sum+f.paidAttendance[g.id]!,0),postseasonNet=Math.round(f.postseason.clubs[f.clubId]?.netUSD??0);
  let tax=f.cbt.tax.total,taxPayments:USFinancialSeasonReceipt['taxPayments'];
  if(f.cbtPayments){
    const {book,cash}=f.cbtPayments,paid=usCBTCashPayments(book,cash,f.clubId,f.year),assessment=book.assessments.find(a=>a.assessment.clubId===f.clubId&&a.assessment.year===f.year);
    if(!assessment||JSON.stringify(assessment.assessment)!==JSON.stringify(f.cbt))throw new USRuleError('contract');
    tax=paid.usd;taxPayments={basis:'dated-cash',assessmentId:assessment.id,assessedUSD:f.cbt.tax.total,cashUSD:paid.usd,payments:paid.payments};
  }
  const input:EconomySeasonInput={profile:f.profile,homeGames:home.length,attendance,payroll:pay.economyMajorPayrollUSD,minorPayroll:pay.economyMinorPayrollUSD,signingBonuses:Math.round(pay.signingBonusUSD),tax,construction:f.constructionUSD,postseasonNet,...(f.playerTransferIncomeUSD!==undefined?{playerTransferIncomeUSD:f.playerTransferIncomeUSD}:{}),...(f.playerTransferExpenseUSD!==undefined?{playerTransferExpenseUSD:f.playerTransferExpenseUSD}:{}),...(f.phase?{phase:f.phase}:{}),...(f.foundingStartedOn?{foundingPeriod:{year:f.year,startedOn:f.foundingStartedOn}}:{})};
  if(f.draftPoolTaxUSD!==undefined)input.draftPoolTaxUSD=f.draftPoolTaxUSD;
  if(f.scenario!==undefined)input.scenario=f.scenario;
  if(f.draftPoolDistributionUSD!==undefined)input.draftPoolDistributionUSD=f.draftPoolDistributionUSD;
  const result=seasonEconomy(input);
  return {year:f.year,clubId:f.clubId,receiptId:f.receiptId,openingCashUSD:f.openingCashUSD,closingCashUSD:f.openingCashUSD+result.net,input,result,roundedPostseasonNetUSD:postseasonNet,...(taxPayments?{taxPayments}:{})};
}
