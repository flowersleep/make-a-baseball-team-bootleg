import { observeClubInsurance } from './club-insurance';
import { observeProfileRule5Trials } from './profile-rule5-return';
import type { MajorOwnershipIndex } from './profile-major-ownership';
import type { LeagueState } from './state';
import { addCalendarDays, calendarPolicy } from './profile-calendar';
import { expireDraftRights } from './profile-draft-rights';
import { processWaivers } from './trade';
import { runProfileCalendarEvents } from './profile-calendar-events';
import { finishProfileCashDay } from './profile-cash-state';
import { settleProfileMlbDfa } from './profile-mlb-dfa';

/** Advance idle dates before the next game, keeping each day's roster until its deadline closes.
 * The callback plays that civil day's farm games/credits before waiver ownership can change.
 * Calling again while a decision pauses the current day does not replay closed dates. */
export function beginProfileGameDay(s: LeagueState, date: string, onIdleDay?: (date: string) => void): boolean {
  if (!calendarPolicy()) return true;
  addCalendarDays(date, 0);
  const calendar = s.profileCalendar ??= { year: s.year, date, completed: [] };
  if (date < calendar.date) throw new Error('Cannot move the game calendar backwards');
  let current = calendar.closedThrough && calendar.closedThrough >= calendar.date ? addCalendarDays(calendar.closedThrough, 1) : calendar.date;
  while (current < date) {
    calendar.date = current;
    expireDraftRights(s, current);
    if (!runProfileCalendarEvents(s, current)) return false;
    onIdleDay?.(current);
    finishProfileGameDay(s, current);
    current = addCalendarDays(current, 1);
  }
  calendar.date = date;
  expireDraftRights(s, date);
  return runProfileCalendarEvents(s, date);
}

/** Resolve claims after all games of the deadline day, using standings through that day.
 * The next civil day is the first day the receiving club can use the player. */
export function finishProfileGameDay(s: LeagueState, date: string, ownership?: MajorOwnershipIndex): MajorOwnershipIndex | undefined {
  if (!calendarPolicy()) return;
  const calendar = s.profileCalendar ??= { year: s.year, date, completed: [] };
  if (calendar.closedThrough && date <= calendar.closedThrough) return;
  if (date !== calendar.date) throw new Error('A game calendar day must begin before it closes');
  observeClubInsurance(s,date);
  finishProfileCashDay(s, date, ownership);
  observeProfileRule5Trials(s, date);
  const mayTransfer = !!s.waivers?.length || !!s.profileMlbDfa?.some(row => row.status === 'pending' && row.bulletin.claimsCloseOn === date);
  processWaivers(s, date);
  if (s.profileMlbDfa?.length) settleProfileMlbDfa(s, date);
  calendar.closedThrough = date;
  return mayTransfer ? undefined : ownership;
}
