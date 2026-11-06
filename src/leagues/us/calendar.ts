import { USRuleError, type USRound, type USFixture } from './types';
import type { USLevel } from './player-supply';
export interface DatedUSFixture extends USFixture {date:string}
export interface USCalendarPlan { opening:string; closing:string; excluded:string[] }
/** D1 template approved on 2026-10-28. These are editable game dates, not a claim about an official 32-club schedule. */
export function defaultUSCalendar(year:number,level:USLevel):USCalendarPlan {
 if(!Number.isSafeInteger(year)||year<1900||year>9999)throw new USRuleError('calendar');
 if(level==='MLB')return {opening:`${year}-03-26`,closing:`${year}-09-27`,excluded:[13,14,15,16].map(day=>`${year}-07-${day}`)};
 return level==='Rookie'?{opening:`${year}-06-01`,closing:`${year}-08-31`,excluded:[]}:{opening:`${year}-04-01`,closing:`${year}-09-20`,excluded:[]};
}
export function validISODate(date:string):boolean {
 return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T12:00:00Z'))&&new Date(date+'T12:00:00Z').toISOString().slice(0,10)===date;
}
export function addCalendarDays(date:string,n:number):string {
 if(!validISODate(date)||!Number.isSafeInteger(n))throw new USRuleError('calendar');
 const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+n);return value.toISOString().slice(0,10);
}
/** No default real-world calendar is invented for 32 clubs. A confirmed plan is supplied by the caller. */
export function dateSchedule(rounds:readonly USRound[],plan:USCalendarPlan):DatedUSFixture[] {
 if(!validISODate(plan.opening)||!validISODate(plan.closing)||plan.opening>plan.closing||plan.excluded.some(d=>!validISODate(d)))throw new USRuleError('calendar');
 const days=Math.round((Date.parse(plan.closing)-Date.parse(plan.opening))/86400000);
 if(days>366||!rounds.length)throw new USRuleError('calendar');
 const excluded=new Set(plan.excluded),dates=Array.from({length:days+1},(_,i)=>addCalendarDays(plan.opening,i)).filter(d=>!excluded.has(d));
 if(dates.length<rounds.length)throw new USRuleError('calendar');
 const used=new Set<string>();
 return rounds.flatMap((round,i)=>{
  const date=dates[rounds.length===1?0:Math.floor(i*(dates.length-1)/(rounds.length-1))]!;
  const clubs=new Set<string>();
  return round.map(game=>{
   if(!game.id||used.has(game.id)||game.home===game.away||clubs.has(game.home)||clubs.has(game.away))throw new USRuleError('calendar');
   used.add(game.id);clubs.add(game.home).add(game.away);return {...game,date};
  });
 });
}
