/** Complete the observed calendar year without changing game results or
 * treating next year's contract face value as this year's cash payment. */
import type {USGameState} from './state';
import {moveUSWinterClockBefore} from './live-winter';
import {createUSPayrollClubCalendars} from './payroll-calendars';
import {settleUSPayroll} from './payroll-ledger';
import {createUSFixedFinancialPolicy,settleUSApprovedPostseasonFinance} from './financial-policy';
import {createUSSeasonAttendance} from './season-attendance';
import {settleUSFinancialSeason} from './financial-season';
import {closingUSLiveCBT} from './live-closing-tax';
import {recordUSCashSettlement,usCashBalance} from './cash-ledger';
import {usSalaryCutCompensation,recordUSWinterOnlyCompensation} from './live-compensation';
import type {USDContract} from './personnel';
import {USRuleError} from './types';
import {createUSEmptyRecruitmentYear} from './live-recruitment-year';
import {validateUSCompletedFinancialPayroll} from './completed-payroll';
import {usAppliedFinancialScenario,usGlobalCrowdScenario} from './scenario-finance';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export function settleUSLiveYear(source:Winter):Winter{
 if(!source.winter||source.winter.events.some(e=>e.kind==='yearSettlement'))throw new USRuleError('calendar');
 const s=moveUSWinterClockBefore(source,`${source.year+1}-01-01`),w=s.winter!,b=s.records.budget!,old=s.closingSeason;
 const clubs=s.clubs.filter(c=>!old.participatingClubs||old.participatingClubs.includes(c.id));
 const calendars={...createUSPayrollClubCalendars({...old,year:s.year,clubs},old.historicalMinorPostseason),...old.foundingTraining?.calendars};
 const ledger=w.payroll.ledgers[s.year]!,payroll=settleUSPayroll(ledger,calendars);
 if(!payroll.complete||b.actuals?.some(r=>r.year===s.year))throw new USRuleError('contract');
 const archived=s.records.completedSeasons!.find(r=>r.year===s.year)!,policy=createUSFixedFinancialPolicy(s.year,clubs.length===30?30:32),cbt=closingUSLiveCBT(s,{ledger,receipt:payroll,calendars,releasedObligations:w.transactions.releasedObligations});
 const attendance=createUSSeasonAttendance({seed:s.seed,year:s.year,clubIds:s.clubs.map(c=>c.id),regular:old.scores,postseason:old.postseason!.scores,scenario:usGlobalCrowdScenario(s)});
 const postseason=settleUSApprovedPostseasonFinance(old.postseason!,attendance.postseason,policy),receipts:NonNullable<typeof b.actuals>[number]['clubs']={};
 for(const club of s.clubs){
  const expansion=s.setup.expansion.some(c=>c.id===club.id),phase=expansion&&s.previousPhase==='foundingSeason'?'founding':expansion&&s.previousPhase==='preparation'?'preparation':'major';
  const receiptId=`${s.seed}:live-finance:${s.year}:${club.id}`,paidAttendance=Object.fromEntries(old.scores.filter(g=>g.level==='MLB'&&g.home===club.id).map(g=>[g.id,attendance.regular[g.id]!]));
  const payments=b.cash.payments.filter(p=>p.clubId===club.id&&p.date.slice(0,4)===String(s.year)),transfers=(b.cash.transfers??[]).filter(t=>t.date.slice(0,4)===String(s.year)&&[t.fromClub,t.toClub].includes(club.id));
  const playerTransferIncomeUSD=transfers.filter(t=>t.toClub===club.id).reduce((n,t)=>n+t.usd,0),playerTransferExpenseUSD=transfers.filter(t=>t.fromClub===club.id).reduce((n,t)=>n+t.usd,0);
  const adjustments=(b.cash.adjustments??[]).filter(a=>a.clubId===club.id&&a.date.slice(0,4)===String(s.year));
  const draftPoolTaxUSD=-adjustments.filter(a=>a.kind==='draftPoolTax').reduce((n,a)=>n+a.usd,0),draftPoolDistributionUSD=adjustments.filter(a=>a.kind==='draftPoolDistribution').reduce((n,a)=>n+a.usd,0);
  const openingCashUSD=usCashBalance(b.cash,club.id)+payments.reduce((n,p)=>n+p.usd,0)+playerTransferExpenseUSD-playerTransferIncomeUSD+draftPoolTaxUSD-draftPoolDistributionUSD;
  const row=settleUSFinancialSeason({year:s.year,clubId:club.id,profile:club.id===s.userClub?s.setup.profile:'standard',scenario:usAppliedFinancialScenario(s,club.id),openingCashUSD,regularScores:old.scores,paidAttendance,payroll,cbt:cbt[club.id]!,postseason,constructionUSD:0,receiptId,phase,playerTransferIncomeUSD,playerTransferExpenseUSD,draftPoolTaxUSD,draftPoolDistributionUSD,...(phase==='founding'?{foundingStartedOn:b.cash.opening[club.id]!.date}:{})});
  receipts[club.id]=row;
  b.cash=recordUSCashSettlement(b.cash,{id:receiptId,clubId:club.id,year:s.year,date:`${s.year}-12-31`,netUSD:row.result.net,includedPaymentIds:payments.map(p=>p.id),includedTransferIds:transfers.map(t=>t.id),includedAdjustmentIds:adjustments.map(a=>a.id),receiptId,basis:'observed-season'});
  if(row.closingCashUSD!==usCashBalance(b.cash,club.id))throw new USRuleError('contract');
 }
 const contracts:Record<string,USDContract>={...s.closingContracts};
 // A first contract signed after the season closed can also end before
 // December31. Its release receipt preserves the real salary terms.
 for(const release of w.transactions.releasedObligations)if(release.date.slice(0,4)===String(s.year)&&!contracts[release.playerId]&&release.contract.salaries.some(r=>r.year===s.year))contracts[release.playerId]=release.contract;
 for(const [id,c] of Object.entries(s.personnel.contracts))if(!contracts[id]){
  const terms=c.salaries.some(r=>r.year===s.year)?c:c.previousTerms?.find(r=>r.salaries.some(p=>p.year===s.year));
  if(terms){
   // R1 may create a first Minor UPC and select the player onto the 40-man
   // list in the same D18 transaction. The effective UPC starts next year;
   // the intermediate generator contract never earned this year's salary.
   const sameDayR1=Object.values(s.records.expansionCompleted?.additions??{}).some(ids=>ids.includes(id))&&s.records.entries[id]?.firstSignedOn===c.signedOn&&c.signedOn===`${s.year}-11-18`&&c.signedYear===s.year+1&&!c.salaries.some(r=>r.year===s.year)&&!ledger.players[id]&&!ledger.payments.some(p=>p.playerId===id);
   if(!sameDayR1)contracts[id]=terms;
  }
 }
 for(const [id,c] of Object.entries(contracts)){
  const p=payroll.players[id];if(!p)throw new USRuleError('contract');
  const row=usSalaryCutCompensation(c,s.year,{actualBaseballEarningsUSD:p.majorUSD+p.minorSplitUSD+p.minorT0USD,salaryDeductionsRestoredUSD:0});
  s.records.annualBook.compensation[id]=[...(s.records.annualBook.compensation[id]??[]).filter(r=>r.year!==s.year),row].sort((a,b)=>a.year-b.year);
 }
 s.records.annualBook=recordUSWinterOnlyCompensation(s.records.annualBook,ledger,payroll);
 // Completed-season records and historical financial arrays are immutable in
 // copyUSLiveState: append/replace, never mutate a shared original receipt.
 const financialArchive={...archived,payrollReceipt:payroll,financialPending:[],financialPayroll:{ledger:structuredClone(ledger),calendars:structuredClone(calendars),releasedObligations:structuredClone(w.transactions.releasedObligations.filter(r=>r.date.slice(0,4)===String(s.year)))}};
 validateUSCompletedFinancialPayroll(financialArchive);
 s.records.completedSeasons=s.records.completedSeasons!.map(r=>r===archived?financialArchive:r);
 b.actuals=[...(b.actuals??[]),{year:s.year,policy,attendance,postseason,cbt,clubs:receipts}];
 if(!s.recruitment?.years[s.year+1]){s.recruitment??={version:1,years:{}};s.recruitment.years[s.year+1]=createUSEmptyRecruitmentYear(s.year+1);}
 w.events.push({date:s.date,kind:'yearSettlement'});return s;
}
