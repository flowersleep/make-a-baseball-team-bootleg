/** R-camp, approved2026-10-29. Reviewing a proposal does not backdate an option:
 * actual opening assignments begin33 days before the scheduled Major opener. */
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';
import type {USGameState,USPlayingState} from './state';
import {usScheduledSeasonWindow} from './next-season-boundary';
export type USOpeningRosterLeadDays=15|33;
type Context=Pick<Extract<USGameState,{phase:'offseason'}>,'year'|'setup'|'seed'|'clubs'>&{date?:string;playing?:USPlayingState;winter?:{opening?:{createdOn:string}}};
export function usOpeningAssignmentsBegin(s:Context):string|null {
 if(s.playing)return s.winter?.opening?.createdOn??s.date??null;
 const lead=s.setup.openingRosterLeadDays??33;
 if(lead!==15&&lead!==33)throw new USRuleError('calendar');
 const opening=usScheduledSeasonWindow(s).majorOpening;
 return addCalendarDays(opening,-lead);
}
export function requireUSOpeningAssignmentDate(s:Context&{date:string}):void {
 const begins=usOpeningAssignmentsBegin(s);
 if(!begins||!validISODate(s.date)||s.date<begins)throw new USRuleError('calendar');
}
