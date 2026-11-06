/** FA-D: retain the source winter's16 rounds/84-day schedule, then use one
 * negotiation pass per actual day. Administrative delays never reroll a pass. */
import {FA} from '../../league/tuning';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export interface USFAContinuation {
 policy:'FA-D';openedOn:string;lastRoundOn:string;reopened:string[];closedOn?:string;
}
interface Clock {year:number;openingDate:string;round:number;closed:boolean;notBefore?:string;continuation?:USFAContinuation}
export function validateUSFAMarketClock(m:Clock):void {
 if(!m||!validISODate(m.openingDate)||!Number.isSafeInteger(m.round)||m.round<0||typeof m.closed!=='boolean')throw new USRuleError('calendar');
 const c=m.continuation;
 if(!c){if(m.round>FA.rounds.length||m.closed!==(m.round===FA.rounds.length))throw new USRuleError('calendar');return;}
 const completed=m.round-FA.rounds.length;
 if(c.policy!=='FA-D'||completed<0||!validISODate(c.openedOn)||Number(c.openedOn.slice(0,4))!==m.year||!validISODate(c.lastRoundOn)||c.openedOn<=addCalendarDays(m.openingDate,FA.rounds.at(-1)!)||c.lastRoundOn<addCalendarDays(c.openedOn,-1)||completed===0&&c.lastRoundOn!==addCalendarDays(c.openedOn,-1)||completed>0&&c.lastRoundOn<c.openedOn||!Array.isArray(c.reopened)||new Set(c.reopened).size!==c.reopened.length||c.reopened.some(id=>!id)||m.closed!==!!c.closedOn||c.closedOn!==undefined&&(!validISODate(c.closedOn)||c.closedOn<c.lastRoundOn))throw new USRuleError('calendar');
 if(Number(c.lastRoundOn.slice(0,4))>m.year||completed>Math.round((Date.parse(c.lastRoundOn)-Date.parse(c.openedOn))/86400000)+1)throw new USRuleError('calendar');
}
export function usFAMarketDate(m:Clock):string {
 const planned=m.continuation?addCalendarDays(m.continuation.lastRoundOn,1):addCalendarDays(m.openingDate,FA.rounds[Math.min(m.round,FA.rounds.length-1)]!);
 return m.notBefore&&m.notBefore>planned?m.notBefore:planned;
}
export function usFAMarketTiming(m:Clock):{day:number;previous:number;last:boolean} {
 if(!m.continuation)return {day:FA.rounds[m.round]!,previous:m.round?FA.rounds[m.round-1]!:0,last:m.round===FA.rounds.length-1};
 const elapsed=(date:string)=>Math.round((Date.parse(date)-Date.parse(m.openingDate))/86400000);
 // The saved final-phase prices/interest survive, but a continuously open
 // market has no daily forced-signing deadline. Original patience remains days.
 return {day:elapsed(usFAMarketDate(m)),previous:elapsed(m.continuation.lastRoundOn),last:false};
}
export function finishUSFAMarketRound(m:Clock):void {
 if(m.continuation)m.continuation.lastRoundOn=usFAMarketDate(m);
 m.round++;m.closed=m.continuation?false:m.round===FA.rounds.length;
}
