/** MLR5(g)(4), R-pay. This values explicit evidence; it never reconstructs a
 * missing prior contract or replaces recorded earnings with an annual rate. */
import {validISODate} from './calendar';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';
import {MINOR_WEEKLY_USD_2026,TRAINING_WEEKLY_USD_2026} from './minor-contracts';
import type {USPayrollClubCalendar,USPayrollAssignment} from './payroll-ledger';
export type USRule5SalaryBaseline=
 |{kind:'minorUPC';originalWeeklyUSD:number}
 |{kind:'priorMajorUPC';actualBaseballSalaryUSD:number};
export interface USRule5SalaryShare {
 version:1;policy:'R-pay';noticeId:string;receiptId:string;playerId:string;
 originalClub:string;returningClub:string;from:string;through:string;
 selectedOn:string;sourceYear:number;evidenceReceiptId:string;
 /** The recorded return assignment supplies the Minor baseline when a
  * guaranteed Major UPC pays outside the Minor championship period. */
 returnedLevel:MinorLevel;baseline:USRule5SalaryBaseline;
}
const money=(n:number)=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
export function validateUSRule5SalaryShare(s:USRule5SalaryShare):void {
 if(!s||s.version!==1||s.policy!=='R-pay'||!s.noticeId||!s.receiptId||!s.playerId||!s.originalClub||!s.returningClub||s.originalClub===s.returningClub||![s.from,s.through,s.selectedOn].every(validISODate)||s.from>s.through||s.from<=s.selectedOn||!Number.isSafeInteger(s.sourceYear)||s.sourceYear!==Number(s.selectedOn.slice(0,4))||!s.evidenceReceiptId||!MINOR_LEVELS.includes(s.returnedLevel)||!s.baseline)throw new USRuleError('contract');
 if(s.baseline.kind==='minorUPC'){if(!Number.isSafeInteger(s.baseline.originalWeeklyUSD)||s.baseline.originalWeeklyUSD<0)throw new USRuleError('contract');}
 else if(s.baseline.kind!=='priorMajorUPC'||!money(s.baseline.actualBaseballSalaryUSD))throw new USRuleError('contract');
}
/** No daily cent rounding: settlement rounds each accumulated payee once. */
export function splitUSRule5SalaryDay(s:USRule5SalaryShare,date:string,assignment:Pick<USPayrollAssignment,'clubId'|'level'>,calendar:USPayrollClubCalendar,totalUSD:number):{originalUSD:number;returningUSD:number} {
 validateUSRule5SalaryShare(s);
 if(!validISODate(date)||date<s.from||date>s.through||assignment.clubId!==s.originalClub||!money(totalUSD))throw new USRuleError('contract');
 let daily:number;
 if(s.baseline.kind==='priorMajorUPC'){
  const denominator=assignment.level==='MLB'?Math.round((Date.parse(calendar.majorClosing)-Date.parse(calendar.majorOpening))/86400000)+1:assignment.level==='Reserve'?calendar.reserveCalendar?.annualDenominatorDays:calendar.minorSplitDenominatorDays[assignment.level];
  if(!denominator||!Number.isSafeInteger(denominator)||denominator<1||denominator>366)throw new USRuleError('calendar');
  daily=s.baseline.actualBaseballSalaryUSD/denominator;
 }else{
  const level=assignment.level==='MLB'||assignment.level==='Reserve'?s.returnedLevel:assignment.level;
  const period=calendar.minor.levels[level]?.periods.find(p=>date>=p.from&&date<=p.through);if(!period)throw new USRuleError('calendar');
  const weekly=period.kind==='championship'?Math.max(MINOR_WEEKLY_USD_2026[level],s.baseline.originalWeeklyUSD):TRAINING_WEEKLY_USD_2026[period.kind];
  daily=weekly/7;
 }
 const originalUSD=Math.min(totalUSD,daily);return {originalUSD,returningUSD:totalUSD-originalUSD};
}
