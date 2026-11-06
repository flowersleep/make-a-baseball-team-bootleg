/** H-date: frozen source negotiation intervals on an evidence-bearing winter clock.
 * This clock supplies transaction boundaries; it never estimates a World Series date. */
import {FA} from '../../league/tuning';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USWinterCalendar {
 version:1;completedYear:number;basis:'H-date-bootstrap-Nov9'|'H-date-observed-WS';
 worldSeriesEndedOn:string|null;quietPeriodEnds:string;marketOpens:string;roundDates:string[];marketCloses:string;
}
export function createUSWinterCalendar(completedYear:number,evidence:{kind:'bootstrap'}|{kind:'observed';worldSeriesEndedOn:string}):USWinterCalendar {
 if(!Number.isSafeInteger(completedYear)||completedYear<1000||completedYear>9998)throw new USRuleError('calendar');
 const ended=evidence.kind==='observed'?evidence.worldSeriesEndedOn:null;
 if(ended&&(!validISODate(ended)||Number(ended.slice(0,4))!==completedYear))throw new USRuleError('calendar');
 const marketOpens=ended?addCalendarDays(ended,6):`${completedYear}-11-09`,roundDates=FA.rounds.map(offset=>addCalendarDays(marketOpens,offset));
 return {version:1,completedYear,basis:ended?'H-date-observed-WS':'H-date-bootstrap-Nov9',worldSeriesEndedOn:ended,quietPeriodEnds:addCalendarDays(marketOpens,-1),marketOpens,roundDates,marketCloses:roundDates.at(-1)!};
}
export function checkUSWinterCalendar(c:USWinterCalendar):boolean {
 try{return JSON.stringify(c)===JSON.stringify(createUSWinterCalendar(c.completedYear,c.basis==='H-date-observed-WS'?{kind:'observed',worldSeriesEndedOn:c.worldSeriesEndedOn!}:{kind:'bootstrap'}))}catch{return false}
}
/** Q-date: explicit fixed game deadline, derived from the preceding winter's
 * published 2026-contract calendar. QO/reserve actions precede D18 expansion. */
export function usQOWindow(c:USWinterCalendar):{opens:string;offerDeadline:string;responseDeadline:string;nextDraftDate:string;basis:'Q-date-Nov18'} {
 if(!checkUSWinterCalendar(c))throw new USRuleError('calendar');
 const responseDeadline=`${c.completedYear}-11-18`;
 if(responseDeadline<=c.quietPeriodEnds)throw new USRuleError('calendar');
 return {opens:addCalendarDays(c.marketOpens,-5),offerDeadline:c.quietPeriodEnds,responseDeadline,nextDraftDate:`${c.completedYear+1}-07-11`,basis:'Q-date-Nov18'};
}
/** Observe only the outgoing contract through the preceding day. Crossing January
 * produces two ledgers rather than changing a year's payroll denominator. */
export function usWinterPayrollSlices(from:string,transactionDate:string):{year:number;from:string;through:string}[] {
 if(!validISODate(from)||!validISODate(transactionDate)||transactionDate<from)throw new USRuleError('calendar');
 const through=addCalendarDays(transactionDate,-1),out:{year:number;from:string;through:string}[]=[];
 for(let day=from;day<=through;){const year=Number(day.slice(0,4)),end=`${year}-12-31`<through?`${year}-12-31`:through;out.push({year,from:day,through:end});day=addCalendarDays(end,1)}return out;
}
