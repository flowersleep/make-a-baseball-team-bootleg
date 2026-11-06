/** Winter may reach the next scheduled game, but cannot pay/advance past it
 * while the season and its roster still have not been opened. */
import type {USGameState} from './state';
import {usExpansionOpeningSchedule} from './expansion-transition';
import {USRuleError} from './types';
type Context=Pick<USGameState,'year'|'seed'|'clubs'|'setup'>;
const dates=new Map<string,{firstGame:string;majorOpening:string;majorClosing:string}>();
export function usScheduledSeasonWindow(s:Context,year=s.year+1):{firstGame:string;majorOpening:string;majorClosing:string} {
 const preparation=s.setup.entry==='afterMinors'&&year===s.setup.foundingYear+1;
 const key=JSON.stringify({year,seed:s.seed,clubs:s.clubs.map(c=>[c.id,c.league,c.division]),setup:s.setup});
 const cached=dates.get(key);if(cached)return {...cached};
 const games=usExpansionOpeningSchedule(s,year,preparation);
 const first=games.reduce((date,g)=>date<g.date?date:g.date,'9999-12-31');
 const major=games.filter(g=>g.level==='MLB').map(g=>g.date).sort();
 if(!games.length||!major.length)throw new USRuleError('calendar');
 const result={firstGame:first,majorOpening:major[0]!,majorClosing:major.at(-1)!};
 if(dates.size>=8)dates.delete(dates.keys().next().value!);dates.set(key,result);return {...result};
}
export const usNextSeasonFirstGame=(s:Context)=>usScheduledSeasonWindow(s).firstGame;
