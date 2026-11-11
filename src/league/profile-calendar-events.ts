import type { LeagueState } from './state';
import { calendarPolicy, profileYearDates } from './profile-calendar';
import { openProfileCalendarDraft, runDraft } from './offseason';
import { developmentRenewalPolicy, openProfileDevelopmentRights, settleProfileDevelopmentRights } from './profile-development-rights';
import { profileDevelopmentDecision } from './profile-development-decision';
import { processAgreedDraftRights } from './profile-draft-rights';
import { processProfilePostings } from './posting';
import { syncProfileTrips } from './training';

/** Civil-date decisions pause the common game/annual loop; no parallel simulation loop is created. */
export function runProfileCalendarEvents(s: LeagueState, date: string): boolean {
  if (!calendarPolicy()) return true;
  if (calendarPolicy()?.kind === 'mlb') return runMlbCalendarDraft(s, date);
  const dates = profileYearDates(s.year);
  const calendar = s.profileCalendar ??= { year: s.year, date, completed: [] };
  if (s.pending) return false;
  syncProfileTrips(s, date);
  processProfilePostings(s, date);
  const key = `draft:${s.year}`;
  if (date >= dates.draftOn && !calendar.completed.includes(key)) {
    calendar.draft ??= openProfileCalendarDraft(s, s.year);
    if (calendar.draft.year !== s.year) throw new Error('The calendar draft belongs to another season');
    if (runDraft(s, calendar.draft) === 'wait') return false;
    calendar.completed.push(key);
  }
  if (developmentRenewalPolicy() && date >= dates.developmentPublishedOn) {
    const opened = `development-open:${s.year}`;
    if (!calendar.completed.includes(opened)) {
      openProfileDevelopmentRights(s, s.year, date);
      calendar.completed.push(opened);
    }
    const decision = profileDevelopmentDecision(s, s.year);
    if (decision) { s.pending = decision; return false; }
    const closed = `development-settled:${s.year}`;
    if (date >= `${s.year}-${developmentRenewalPolicy()!.automaticReleaseOn}` && !calendar.completed.includes(closed)) {
      // A separate pending legal procedure can settle on a later date; it must not freeze that clock.
      if (settleProfileDevelopmentRights(s, s.year, date)) calendar.completed.push(closed);
    }
  }
  processAgreedDraftRights(s, date);
  return true;
}

import { runMlbCalendarDraft } from './profile-mlb-calendar';
