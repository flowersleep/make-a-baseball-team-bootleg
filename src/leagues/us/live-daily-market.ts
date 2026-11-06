/** FA-D retains the completed winter receipt separately from the continuing
 * talks, so an open daily market never prevents opening-roster review. */
import type {USMarketContext} from './market-context';
import {continueUSOffseasonFreeAgency} from './continuing-free-agency';
import {usOffseasonMarketDate} from './offseason-session';
import {addCalendarDays} from './calendar';
import {USRuleError} from './types';
type Winter=USMarketContext;
export function usWinterNegotiationsCompleted(s:Winter):boolean {
 return s.offseason.stage==='complete'||!!(s.playing||s.winter?.completedMarket)&&s.offseason.market?.continuation?.policy==='FA-D'&&s.offseason.minorMarket?.continuation?.policy==='FA-D';
}
export function usDailyMarketOpeningDate(s:Winter):string|null {
 if(!s.winter||s.winter.completedMarket||s.offseason.stage!=='complete')return null;
 const end=s.winter.events.filter(e=>e.kind==='marketRound').at(-1)?.date;
 if(!end||end<usOffseasonMarketDate(s.offseason))throw new USRuleError('calendar');
 return addCalendarDays(end,1);
}
export function openUSLiveDailyMarket(s:Winter):void {
 const date=usDailyMarketOpeningDate(s);if(!date||s.date!==date)throw new USRuleError('calendar');
 const session=s.offseason,completedOn=addCalendarDays(date,-1);
 s.offseason=continueUSOffseasonFreeAgency(s.personnel,session,completedOn);
 s.winter!.completedMarket={completedOn,session};
}
