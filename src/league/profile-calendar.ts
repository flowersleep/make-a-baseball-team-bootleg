import {clubMarketDate} from './club-market-clock';
import type { DeclarationCalendarPolicy, DraftDeadlinePathway, LeagueCalendarPolicy, MonthDay } from '../rules/calendar';
import { leagueProfile } from '../rules/profile';
import type { DraftState, LeagueState } from './state';

/** Optional persistent cursor used by the common progression loop. Helpers below do not mutate it. */
export interface ProfileCalendarState {
  year: number;
  date: string;
  completed: string[];
  /** Last civil day whose games and end-of-day administrative deadlines were processed. */
  closedThrough?: string;
  draft?: DraftState;
  seriesEndedOn?: string;
  freeAgency?: ReturnType<typeof freeAgencyDates>;
  sequentialFreeAgency?: ReturnType<typeof import('../rules/profiles/mlb-calendar').mlbFreeAgencyDates>;
}

export const calendarPolicy = () => leagueProfile().calendar;
export function npbCalendarPolicy(): DeclarationCalendarPolicy | undefined {
  const policy = calendarPolicy();
  return policy && policy.kind !== 'mlb' ? policy : undefined;
}
function requireDeclarationCalendar(policy: LeagueCalendarPolicy): asserts policy is DeclarationCalendarPolicy {
  if (policy.kind === 'mlb') throw new Error('This procedure requires a declaration calendar; sequential MLB progression is not connected here');
}
function requiredCalendarPolicy(): LeagueCalendarPolicy {
  const policy = calendarPolicy();
  if (!policy) throw new Error('This league has no calendar policy');
  return policy;
}

function civilDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid calendar date: ${value}`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error(`Invalid calendar date: ${value}`);
  return date;
}

export function calendarDate(year: number, day: MonthDay): string {
  if (!Number.isInteger(year) || year < 1 || year > 9999 || !Number.isInteger(day.month) || !Number.isInteger(day.day)) throw new Error('Invalid calendar date components');
  const value = `${String(year).padStart(4, '0')}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`;
  civilDate(value);
  return value;
}

export function addCalendarDays(value: string, days: number): string {
  if (!Number.isInteger(days)) throw new Error('Calendar day offsets must be integers');
  const date = civilDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) throw new Error('Calendar date is outside the supported range');
  return date.toISOString().slice(0, 10);
}

export function profileYearDates(year: number, policy = requiredCalendarPolicy()) {
  requireDeclarationCalendar(policy);
  return {
    draftOn: calendarDate(year, policy.annual.draft),
    postingOpensOn: policy.posting.applicationStart ? calendarDate(year, policy.posting.applicationStart) : undefined,
    developmentPublishedOn: calendarDate(year, policy.annual.developmentAnnouncement),
    reserveDueOn: calendarDate(year, policy.annual.reserveSubmission),
    reservePublishedOn: calendarDate(year, policy.annual.reserveAnnouncement),
    activeDraftOn: calendarDate(year, policy.annual.activeDraft),
  };
}

/** Includes adjacent years so a Sunday substitute can cross New Year's Day correctly. */
export function calendarHolidays(year: number, policy = requiredCalendarPolicy()): string[] {
  calendarDate(year, { month: 1, day: 1 });
  const national = new Set<string>();
  for (const y of [year - 1, year, year + 1].filter((y) => y >= 1 && y <= 9999)) {
    for (const day of policy.holidays.fixed) national.add(calendarDate(y, day));
    for (const day of policy.holidays.nthWeekday) {
      if (!Number.isInteger(day.weekday) || day.weekday < 0 || day.weekday > 6 || !Number.isInteger(day.occurrence) || day.occurrence < 1 || day.occurrence > 5) throw new Error('Invalid weekday holiday rule');
      const first = civilDate(calendarDate(y, { month: day.month, day: 1 }));
      const n = 1 + (day.weekday - first.getUTCDay() + 7) % 7 + (day.occurrence - 1) * 7;
      national.add(calendarDate(y, { month: day.month, day: n }));
    }
  }
  const holidays = new Set(national);
  if (policy.holidays.betweenNationalHolidays) for (const date of national) {
    const between = addCalendarDays(date, 1);
    if (national.has(addCalendarDays(date, 2)) && civilDate(between).getUTCDay() !== 0) holidays.add(between);
  }
  if (policy.holidays.sundaySubstitute) for (const date of [...national].sort()) {
    if (civilDate(date).getUTCDay() !== 0) continue;
    let substitute = addCalendarDays(date, 1);
    while (holidays.has(substitute)) substitute = addCalendarDays(substitute, 1);
    holidays.add(substitute);
  }
  const prefix = `${String(year).padStart(4, '0')}-`;
  return [...holidays].filter((date) => date.startsWith(prefix)).sort();
}

export function isCalendarBusinessDay(value: string, policy = requiredCalendarPolicy()): boolean {
  const date = civilDate(value), day = date.getUTCDay();
  return day !== 0 && day !== 6 && !calendarHolidays(date.getUTCFullYear(), policy).includes(value);
}

/** The starting date is excluded. The returned date is the final included business day. */
export function addCalendarBusinessDays(value: string, days: number, policy = requiredCalendarPolicy()): string {
  civilDate(value);
  if (!Number.isInteger(days) || days < 0) throw new Error('Business day offsets must be non-negative integers');
  let date = value;
  const holidays = new Map<number, Set<string>>();
  for (let counted = 0; counted < days;) {
    date = addCalendarDays(date, 1);
    const current = civilDate(date), year = current.getUTCFullYear(), weekday = current.getUTCDay();
    if (!holidays.has(year)) holidays.set(year, new Set(calendarHolidays(year, policy)));
    if (weekday !== 0 && weekday !== 6 && !holidays.get(year)!.has(date)) counted++;
  }
  return date;
}

export function freeAgencyDates(seriesEndedOn: string, policy = requiredCalendarPolicy()) {
  requireDeclarationCalendar(policy);
  const declarationOpensOn = addCalendarDays(seriesEndedOn, 1);
  const declarationDeadline = addCalendarBusinessDays(seriesEndedOn, policy.freeAgency.declarationBusinessDays, policy);
  const publishedOn = addCalendarDays(declarationDeadline, policy.freeAgency.announcementAfterDeadline);
  return { declarationOpensOn, declarationDeadline, publishedOn, negotiationsOpenOn: addCalendarDays(publishedOn, policy.freeAgency.negotiationsAfterAnnouncement) };
}

/** Last eligible civil date, inclusive. Pathway comes from explicit biography, never nationality inference. */
export function draftRightDeadline(draftYear: number, pathway: DraftDeadlinePathway, development = false, policy = requiredCalendarPolicy()): string {
  requireDeclarationCalendar(policy);
  const rule = (development ? policy.draftRights.development : policy.draftRights.regular)[pathway];
  if (!rule) throw new Error('Missing draft-right deadline pathway');
  return calendarDate(draftYear + rule.yearOffset, rule);
}

/** openedOn is day one of negotiation; deadline is its last day and expiresOn the first ineligible day. */
export function postingWindow(openedOn: string, policy = requiredCalendarPolicy()) {
  requireDeclarationCalendar(policy);
  const days = policy.posting.negotiationDays;
  if (!Number.isInteger(days) || days < 1) throw new Error('Posting negotiation days must be positive');
  return { openedOn, deadline: addCalendarDays(openedOn, days - 1), expiresOn: addCalendarDays(openedOn, days) };
}

/** Legacy fallback is only for callers without a profile cursor. New profile progression must set it. */
export function profileCalendarDate(s: LeagueState): string {
  const market=clubMarketDate(s);if(market)return market;
  if (s.profileCalendar) return s.profileCalendar.date;
  const ex = s.exhibition;
  if (s.phase === 'regular') return (ex && !ex.done && ex.year === s.year && s.next === 0 ? ex.games[ex.next]?.date : undefined) ?? s.schedule[s.next]?.date ?? s.schedule.at(-1)?.date ?? `${s.year}-10-01`;
  if (s.phase === 'postseason') return s.bracket?.live.map((series) => series.date).sort()[0] ?? s.schedule.at(-1)?.date ?? `${s.year}-10-01`;
  return `${s.year}-11-01`;
}

export function profileAcquisitionDate(s: LeagueState): string {
  const date = profileCalendarDate(s), through = s.profileCash?.through;
  return through && date <= through ? addCalendarDays(through, 1) : date;
}

export const currentProfileDraft = (s: LeagueState) => s.offseason?.draft ?? s.profileCalendar?.draft;
