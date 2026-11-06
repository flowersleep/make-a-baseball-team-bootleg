/** Adopted F1 attendance: source day/month/current-record formula, neutral
 * interest, unchanged $35 ticket, no invented postseason demand multiplier. */
import {usAttendance} from './attendance';
import {US_ECONOMY} from './economy';
import type {USScore} from './season';
import {USRuleError} from './types';
export interface USAttendanceBook {
 version:1;policy:'F1-source-neutral';year:number;
 regular:Record<string,number>;postseason:Record<string,number>;
 scenario?:'unpopular';
}
export function createUSSeasonAttendance(input:{seed:string;year:number;clubIds:string[];regular:readonly USScore[];postseason:readonly USScore[];scenario?:'unpopular'}):USAttendanceBook {
 if(input.scenario!==undefined&&input.scenario!=='unpopular')throw new USRuleError('contract');
 const records=Object.fromEntries(input.clubIds.map(id=>[id,{wins:0,losses:0}]));
 const out:USAttendanceBook={version:1,policy:'F1-source-neutral',year:input.year,regular:{},postseason:{}};
 if(input.scenario)out.scenario=input.scenario;
 const gate=(g:USScore)=>{
  if(!records[g.home]||!records[g.away]||g.date.slice(0,4)!==String(input.year)||g.hs===g.as)throw new USRuleError('calendar');
  return usAttendance({seed:input.seed,gameId:g.id,date:g.date,...records[g.home]!,interest:0,priceMultiplier:1,capacity:US_ECONOMY.capacity,baseline:US_ECONOMY.baselineAttendance,visitorBaseline:US_ECONOMY.baselineAttendance,...(input.scenario?{scenario:input.scenario}:{})});
 };
 let last='';
 for(const g of input.regular.filter(g=>g.level==='MLB')){
  if(g.date<last||Object.hasOwn(out.regular,g.id))throw new USRuleError('calendar');last=g.date;
  out.regular[g.id]=gate(g);
  records[g.hs>g.as?g.home:g.away]!.wins++;records[g.hs>g.as?g.away:g.home]!.losses++;
 }
 // The source postseason does not alter regular-season W/L records. The
 // same final regular record therefore supplies its current-season mood.
 for(const g of input.postseason){if(g.date<last||g.level!=='MLB'||Object.hasOwn(out.postseason,g.id)||Object.hasOwn(out.regular,g.id))throw new USRuleError('calendar');last=g.date;out.postseason[g.id]=gate(g)}
 return out;
}
