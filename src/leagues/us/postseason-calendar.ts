import {validISODate} from './calendar';
import {USRuleError,type USLeague} from './types';

export interface USMajorPostseasonCalendar {
 wc:string[];ds:Record<USLeague,string[]>;lcs:Record<USLeague,string[]>;ws:string[];
}
/** First announced schedule, without subsequent real weather changes. Fictional A/B retain
 * the original AL/NL calendar slots. Month/day template is moved to the career's year.
 * https://www.mlb.com/news/press-release-mlb-announces-2026-postseason-schedule
 * Original announcement 2026-08-10, including its two schedule image tables. */
export function majorPostseasonCalendar2026(year:number):USMajorPostseasonCalendar {
 if(!Number.isSafeInteger(year)||year<1000||year>9999)throw new USRuleError('calendar');
 const dates=(values:string[])=>values.map(day=>`${year}-${day}`);
 return {wc:dates(['09-29','09-30','10-01']),
  ds:{A:dates(['10-03','10-05','10-07','10-08','10-10']),B:dates(['10-03','10-04','10-06','10-07','10-09'])},
  lcs:{A:dates(['10-12','10-13','10-15','10-16','10-17','10-19','10-20']),B:dates(['10-11','10-12','10-14','10-15','10-16','10-18','10-19'])},
  ws:dates(['10-23','10-24','10-26','10-27','10-28','10-30','10-31'])};
}
export function checkUSPostseasonCalendar(c:USMajorPostseasonCalendar,year:number,regularEnd:string):void {
 const check=(dates:string[],n:number,after:string)=>{
  if(!Array.isArray(dates)||dates.length!==n||dates.some((d,i)=>!validISODate(d)||Number(d.slice(0,4))!==year||d<=(i?dates[i-1]!:after)))throw new USRuleError('calendar');
 };
 check(c.wc,3,regularEnd);
 for(const league of ['A','B'] as const){check(c.ds[league],5,c.wc.at(-1)!);check(c.lcs[league],7,c.ds[league].at(-1)!);}
 check(c.ws,7,[c.lcs.A.at(-1)!,c.lcs.B.at(-1)!].sort().at(-1)!);
}
