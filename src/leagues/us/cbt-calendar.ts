/** CBA XXIII(A)(1), (A)(11), (B)(5): CBT contract years and deadlines.
 * These are distinct from January-December cash ledgers and salary coverage.
 * Source: https://www.mlbplayers.com/_files/ugd/4d23dc_d6dfc2344d2042de973e37de62484da5.pdf */
import {validISODate} from './calendar';
import {USRuleError} from './types';
export function usCBTContractYear(date:string):number {
 if(!validISODate(date))throw new USRuleError('calendar');
 const year=Number(date.slice(0,4)),result=date>=`${year}-12-02`?year+1:year;
 if(result<1001||result>9998)throw new USRuleError('calendar');return result;
}
export function usCBTCalendar(year:number):{year:number;opening:string;closing:string;assessmentDate:string;paymentDeadline:string} {
 if(!Number.isSafeInteger(year)||year<1001||year>9998)throw new USRuleError('calendar');
 return {year,opening:`${year-1}-12-02`,closing:`${year}-12-01`,assessmentDate:`${year}-12-02`,paymentDeadline:`${year+1}-01-21`};
}
