import {clubContentEnabled} from '../content/flags';
import type {LeagueState} from './state';
/** The accepted winter ticket card applies to the following playing season only. */
export const eventTicketShare=(s:LeagueState,team=s.user?.teamId)=>clubContentEnabled()&&team===s.user?.teamId&&s.user?.clubEvents?.ticket?.year===s.year?s.user.clubEvents.ticket.share:0;
