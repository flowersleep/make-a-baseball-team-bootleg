/** One chronological payroll bridge for both historical and interactive winters.
 * January gets a separate annual ledger which is carried into spring unchanged. */
import {createUSPayrollLedger,validateUSPayrollLedger,type USPayrollLedger} from './payroll-ledger';
import {advanceUSLivePayrollThrough} from './live-season-administration';
import type {USPersonnel} from './personnel';
import type {USFirstEntryRecord} from './entry-record';
import type {USLevel,USOrganization} from './player-supply';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USWinterPayroll {version:1;through:string;ledgers:Record<number,USPayrollLedger>}
export function createUSWinterPayroll(completed:USPayrollLedger):USWinterPayroll {
 validateUSPayrollLedger(completed);if(!completed.through)throw new USRuleError('calendar');
 return {version:1,through:completed.through,ledgers:{[completed.year]:structuredClone(completed)}};
}
export function validateUSWinterPayroll(s:USWinterPayroll):void {
 if(!s||s.version!==1||!validISODate(s.through)||!s.ledgers||!Object.keys(s.ledgers).length)throw new USRuleError('calendar');
 const years=Object.keys(s.ledgers).map(Number).sort((a,b)=>a-b);
 for(const [i,year] of years.entries()){
  const l=s.ledgers[year]!;validateUSPayrollLedger(l);
  const unopened=i===years.length-1&&l.through===null&&s.through===`${year-1}-12-31`;
  if(year!==l.year||i>0&&year!==years[i-1]!+1||!unopened&&l.through!==(year===Number(s.through.slice(0,4))?s.through:`${year}-12-31`))throw new USRuleError('calendar');
 }
}
/** Call before applying a transaction dated transactionDate, never afterwards.
 * Existing placements must include every currently owned newly acquired player. */
export function observeUSWinterPayrollBefore(source:USWinterPayroll,input:{transactionDate:string;personnel:USPersonnel;entries:Record<string,USFirstEntryRecord>;organizations:Record<string,USOrganization>;placements:Record<string,USLevel|'Reserve'>;trainingReserve?:string[];rosterTransactions?:import('./roster-transactions').USRosterTransactionBook}):USWinterPayroll {
 validateUSWinterPayroll(source);const {transactionDate}=input;
 if(!validISODate(transactionDate)||transactionDate<=source.through)throw new USRuleError('calendar');
 const next=structuredClone(source),through=addCalendarDays(transactionDate,-1);
 for(let day=addCalendarDays(next.through,1);day<=through;){
  const year=Number(day.slice(0,4)),end=`${year}-12-31`<through?`${year}-12-31`:through;
  const ledger=next.ledgers[year]??createUSPayrollLedger(year),holder={year,through:ledger.through,payroll:ledger};
  advanceUSLivePayrollThrough({year,organizations:input.organizations,trainingReserve:input.trainingReserve,rosterTransactions:input.rosterTransactions},input.personnel,input.entries,holder,end,input.placements);
  next.ledgers[year]=ledger;next.through=end;day=addCalendarDays(end,1);
 }
 // January1 actions precede that day's salary observation but can already
 // create cash/bonus receipts in the new year's empty payroll ledger.
 const transactionYear=Number(transactionDate.slice(0,4));
 if(!next.ledgers[transactionYear])next.ledgers[transactionYear]=createUSPayrollLedger(transactionYear);
 validateUSWinterPayroll(next);return next;
}
