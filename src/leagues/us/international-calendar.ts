/** I-week, adopted 2026-10-29. The final December15 round is explicit even
 * when it is not a multiple of seven days from January15. */
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USInternationalNegotiationCalendar {
 version:1;policy:'I-week';year:number;openedOn:string;dates:string[];completed:string[];
}
export function usInternationalRoundDates(year:number,openedOn:string):string[]{
 if(!Number.isSafeInteger(year)||!validISODate(openedOn)||Number(openedOn.slice(0,4))!==year||openedOn>`${year}-12-15`)throw new USRuleError('calendar');
 const dates:string[]=[];
 for(let date=`${year}-01-15`;date<`${year}-12-15`;date=addCalendarDays(date,7))if(date>=openedOn)dates.push(date);
 dates.push(`${year}-12-15`);return dates;
}
export function createUSInternationalNegotiationCalendar(year:number,openedOn:string):USInternationalNegotiationCalendar {
 return {version:1,policy:'I-week',year,openedOn,dates:usInternationalRoundDates(year,openedOn),completed:[]};
}
export function validateUSInternationalNegotiationCalendar(c:USInternationalNegotiationCalendar):void {
 if(!c||c.version!==1||c.policy!=='I-week'||JSON.stringify(c.dates)!==JSON.stringify(usInternationalRoundDates(c.year,c.openedOn))||!Array.isArray(c.completed)||c.completed.some((d,i)=>d!==c.dates[i])||c.completed.length>c.dates.length)throw new USRuleError('calendar');
}
export function completeUSInternationalNegotiation(c:USInternationalNegotiationCalendar,date:string):USInternationalNegotiationCalendar {
 validateUSInternationalNegotiationCalendar(c);
 if(c.dates[c.completed.length]!==date)throw new USRuleError('calendar');
 return {...c,completed:[...c.completed,date]};
}
