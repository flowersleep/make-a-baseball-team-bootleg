import type {USCompletedSeason} from './completed-season';
import {validateUSPayrollLedger,createUSPayrollClubCalendar} from './payroll-ledger';
import {validateUSDContract} from './personnel';
import {validISODate} from './calendar';
import {USRuleError} from './types';
/** Optional for old saves. When present, an annual financial archive must never
 * be confused with the earlier game-activity cutoff or a partial pay receipt. */
export function validateUSCompletedFinancialPayroll(s:USCompletedSeason):void {
 const a=s.financialPayroll;if(!a)return;
 validateUSPayrollLedger(a.ledger);
 if(a.ledger.year!==s.year||a.ledger.through!==`${s.year}-12-31`||s.payrollReceipt.year!==s.year||s.payrollReceipt.through!==a.ledger.through||!s.payrollReceipt.complete||!Array.isArray(a.releasedObligations)||new Set(a.releasedObligations.map(r=>r.id)).size!==a.releasedObligations.length)throw new USRuleError('contract');
 if(a.calendars)for(const [club,c] of Object.entries(a.calendars)){
  const expected=createUSPayrollClubCalendar(c.majorOpening,c.majorClosing,c.minor);
  if(!club||c.minor.year!==s.year||JSON.stringify(expected.minorSplitDenominatorDays)!==JSON.stringify(c.minorSplitDenominatorDays)||c.reserveCalendar&&JSON.stringify(expected.reserveCalendar)!==JSON.stringify(c.reserveCalendar))throw new USRuleError('calendar');
 }
 for(const r of a.releasedObligations){
  validateUSDContract(r.contract);
  if(!r.id||!r.playerId||!r.settlementReceiptId||r.clubId!==r.contract.clubId||!validISODate(r.date)||Number(r.date.slice(0,4))!==s.year||!Number.isSafeInteger(r.amountUSD)||r.amountUSD<0||!a.ledger.payments.some(p=>p.id===r.id&&p.playerId===r.playerId&&p.clubId===r.clubId&&p.date===r.date&&p.kind==='termination'&&p.usd===r.amountUSD))throw new USRuleError('contract');
 }
}
