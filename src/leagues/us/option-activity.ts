/** MLR7(b)/(d): spring options do not consume the five in-season assignments.
 * Recall waits count championship-season days, not winter calendar days. */
import type {USRosterTransactionEvent} from './roster-transactions';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
export function usOptionActivity(events:readonly USRosterTransactionEvent[],playerId:string,date:string,opening:string,closing:string){
 if(!playerId||![date,opening,closing].every(validISODate)||opening>closing||date.slice(0,4)!==opening.slice(0,4)||opening.slice(0,4)!==closing.slice(0,4))throw new USRuleError('calendar');
 const options=events.filter(e=>e.id===playerId&&e.kind==='option'&&e.date.slice(0,4)===opening.slice(0,4)&&e.date<=date&&!e.preparationException);
 const last=[...options].sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
 const from=last?(last.date<opening?opening:last.date):null,through=date>addCalendarDays(closing,1)?addCalendarDays(closing,1):date;
 const daysSinceLastOption=from?Math.max(0,Math.round((Date.parse(through)-Date.parse(from))/86400000)):null;
 return {assignmentsThisSeason:options.filter(e=>e.date>=opening&&e.date<=closing).length,daysSinceLastOption};
}
