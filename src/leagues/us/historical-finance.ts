/** Observed historical seasons use source-generated gate and daily salary, not
 * F-est. The fixed benefit estimate is still labelled B-fixed in each receipt. */
import type {USHistoryCheckpoint} from './historical-initializer';
import type {USPersonnel} from './personnel';
import type {USPayrollReceipt} from './payroll-ledger';
import {createUSFixedFinancialPolicy,settleUSApprovedPostseasonFinance,type USApprovedFinancialPolicy} from './financial-policy';
import {calculateUSPlainContractCBT,settleUSClubCBT,type USCBTClubReceipt} from './cbt-accounting';
import {settleUSFinancialSeason,type USFinancialSeasonReceipt} from './financial-season';
import type {USPostseasonFinanceReceipt} from './postseason-finance';
import {createUSSeasonAttendance,type USAttendanceBook} from './season-attendance';
import {recordUSCashSettlement,usCashBalance} from './cash-ledger';
import {USRuleError} from './types';
import {valueUSGuaranteedCBT} from './cbt-contract-allocation';
export interface USHistoricalFinancialYear {
 year:number;policy:USApprovedFinancialPolicy;attendance:USAttendanceBook;
 postseason:USPostseasonFinanceReceipt;cbt:Record<string,USCBTClubReceipt>;clubs:Record<string,USFinancialSeasonReceipt>;
}
export function historicalUSCBT(s:USHistoryCheckpoint,closing:USPersonnel,payroll:USPayrollReceipt):Record<string,USCBTClubReceipt> {
 if(!s.budget||!s.season||payroll.year!==s.year||!s.season.postseason?.champion)throw new USRuleError('contract');
 const policy=createUSFixedFinancialPolicy(s.year,30),last=s.budget.actuals?.at(-1),forecast=s.budget.forecasts.at(-1)!;
 return Object.fromEntries(s.clubs.map(club=>{
  const prior=last?.cbt[club.id]??forecast.clubs[club.id]!.cbt;
  const contracts=Object.entries(closing.contracts).filter(([,c])=>c.clubId===club.id&&c.kind==='major').map(([id,c])=>{
   const pay=payroll.players[id];if(!pay||c.signedOn&&c.signedOn>=s.season!.registration.opening)throw new USRuleError('contract');
   const valuation=c.majorSalaryGuaranteed===true?valueUSGuaranteedCBT(c,{scope:'initial',yearWeights:Object.fromEntries(c.salaries.map(r=>[r.year,1]))}):undefined;
   return {id,valueUSD:calculateUSPlainContractCBT(c,s.year,{scope:'unchangedPlainContract',signedBeforeOpeningDay:true,actualBaseballSalaryUSD:pay.majorUSD+pay.minorSplitUSD,earnedBonusesUSD:0,salaryLostToInactiveListUSD:0}),receiptId:`${s.seed}:observed-payroll:${s.year}:${id}`,contract:c,...(valuation?{valuation}:{})};
  });
  return [club.id,settleUSClubCBT({year:s.year,clubId:club.id,contracts,adjustments:[],benefits:policy.benefits,previousConsecutiveTaxYears:prior.tax.nextConsecutiveTaxYears,previousConsecutiveSecondSurchargeYears:prior.tax.nextConsecutiveSecondSurchargeYears})];
 }));
}
export function settleUSHistoricalActualFinance(s:USHistoryCheckpoint,cbt:Record<string,USCBTClubReceipt>):void {
 const b=s.budget,season=s.season,pay=s.payrollReceipt;
 if(!b||!season?.postseason?.champion||!pay?.complete||b.actuals?.some(a=>a.year===s.year))throw new USRuleError('contract');
 const policy=createUSFixedFinancialPolicy(s.year,30),attendance=createUSSeasonAttendance({seed:s.seed,year:s.year,clubIds:s.clubs.map(c=>c.id),regular:season.scores,postseason:season.postseason.scores});
 const postseason=settleUSApprovedPostseasonFinance(season.postseason,attendance.postseason,policy),clubs:Record<string,USFinancialSeasonReceipt>={};
 for(const club of s.clubs){
  const paidAttendance=Object.fromEntries(season.scores.filter(g=>g.level==='MLB'&&g.home===club.id).map(g=>[g.id,attendance.regular[g.id]!]));
  const receiptId=`${s.seed}:observed-finance:${s.year}:${club.id}`;
  const row=settleUSFinancialSeason({year:s.year,clubId:club.id,profile:'standard',openingCashUSD:usCashBalance(b.cash,club.id),regularScores:season.scores,paidAttendance,payroll:pay,cbt:cbt[club.id]!,postseason,constructionUSD:0,receiptId});clubs[club.id]=row;
  const payments=b.cash.payments.filter(p=>p.clubId===club.id&&Number(p.date.slice(0,4))===s.year);
  b.cash=recordUSCashSettlement(b.cash,{id:receiptId,clubId:club.id,year:s.year,date:`${s.year}-12-31`,netUSD:row.result.net,includedPaymentIds:payments.map(p=>p.id),receiptId,basis:'observed-season'});
 }
 (b.actuals??=[]).push({year:s.year,policy,attendance,postseason,cbt,clubs});
}
