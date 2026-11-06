/** MLR8(b) dated bulletin; the two editable holidays are an adopted game policy.
 * Source: MLB-authored 2024 Rules pp115–119; latest 2026 reporting corroborates
 * the two-day outright window. A bulletin, rather than a guessed48-hour timer,
 * preserves the distinct release deadline, weekends and end-of-camp exception. */
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USWaiverCalendar {
 version:1;policy:'W-Christmas-NewYear';holidays:string[];
}
export const defaultUSWaiverCalendar=():USWaiverCalendar=>({version:1,policy:'W-Christmas-NewYear',holidays:['01-01','12-25']});
export function validateUSWaiverCalendar(c:USWaiverCalendar):void {
 if(!c||c.version!==1||c.policy!=='W-Christmas-NewYear'||!Array.isArray(c.holidays)||new Set(c.holidays).size!==c.holidays.length||c.holidays.some(md=>!/^\d{2}-\d{2}$/.test(md)||!validISODate('2000-'+md)))throw new USRuleError('calendar');
}
const weekday=(date:string)=>new Date(date+'T12:00:00Z').getUTCDay();
/** Keep modern US Eastern DST rules with the frozen2026 rule set in any game year. */
function eastern(date:string,hour:13|14):string {
 const year=Number(date.slice(0,4));
 const sunday=(month:string,n:number)=>{const first=`${year}-${month}-01`;return addCalendarDays(first,(7-weekday(first))%7+(n-1)*7)};
 const dst=date>=sunday('03',2)&&date<sunday('11',1);
 return `${date}T${hour}:00:00${dst?'-04:00':'-05:00'}`;
}
export interface USWaiverSeasonWindow {majorOpening:string;majorClosing:string;voluntaryReportDate:string}
export function createUSWaiverBulletin(calendar:USWaiverCalendar,requestedDate:string,kind:'outright'|'release',seasons:readonly USWaiverSeasonWindow[]){
 validateUSWaiverCalendar(calendar);
 if(!validISODate(requestedDate)||!['outright','release'].includes(kind)||!seasons.length||seasons.some(s=>![s.majorOpening,s.majorClosing,s.voluntaryReportDate].every(validISODate)||s.voluntaryReportDate>=s.majorOpening||s.majorOpening>s.majorClosing)||new Set(seasons.map(s=>s.majorOpening.slice(0,4))).size!==seasons.length)throw new USRuleError('calendar');
 const permissible=(date:string)=>{
  const window=seasons.find(s=>s.majorOpening.slice(0,4)===date.slice(0,4));if(!window)throw new USRuleError('calendar');
  const campEnd=addCalendarDays(window.majorOpening,weekday(window.majorOpening)===3?-4:-3);
  const businessOnly=date<window.voluntaryReportDate||date>window.majorClosing||date>=campEnd&&date<=window.majorOpening;
  return !businessOnly||weekday(date)!==0&&weekday(date)!==6&&!calendar.holidays.includes(date.slice(5));
 };
 let received=requestedDate;while(!permissible(received))received=addCalendarDays(received,1);
 let deadline=received;for(let n=0;n<(kind==='outright'?2:1);){deadline=addCalendarDays(deadline,1);if(permissible(deadline))n++}
 return {requestedOn:requestedDate,receivedOn:received,requestedAt:eastern(received,14),claimsCloseAt:eastern(deadline,13),claimsCloseOn:deadline,validThrough:kind==='outright'?addCalendarDays(deadline,7):deadline,calendarPolicy:calendar.policy};
}
