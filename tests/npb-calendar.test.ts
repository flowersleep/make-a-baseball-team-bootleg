import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setEra } from '../src/league/era';
import { NPB_CALENDAR } from '../src/rules/profiles/npb-calendar';
import type { DraftDeadlinePathway } from '../src/rules/calendar';
import {
  addCalendarBusinessDays, addCalendarDays, calendarDate, calendarHolidays, calendarPolicy,
  draftRightDeadline, freeAgencyDates, isCalendarBusinessDay, postingWindow, profileCalendarDate,
  profileYearDates, type ProfileCalendarState,
} from '../src/league/profile-calendar';
import type { LeagueState } from '../src/league/state';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setEra(null); vi.unstubAllEnvs(); });

it('repeats explicit annual event dates while KBO has no added calendar policy', () => {
  expect(calendarPolicy()).toBe(NPB_CALENDAR);
  expect(profileYearDates(2026)).toEqual({ draftOn: '2026-10-22', postingOpensOn: '2026-11-01', developmentPublishedOn: '2026-10-30', reserveDueOn: '2026-11-30', reservePublishedOn: '2026-12-02', activeDraftOn: '2026-12-09' });
  expect(profileYearDates(2032).draftOn).toBe('2032-10-22');
  setEra(null);
  expect(calendarPolicy()).toBeUndefined();
  expect(() => profileYearDates(2026)).toThrow(/no calendar policy/);
});

it('matches the official 2026 Japanese holiday calendar including substitutes and the intervening holiday', () => {
  expect(calendarHolidays(2026)).toEqual([
    '2026-01-01', '2026-01-12', '2026-02-11', '2026-02-23', '2026-03-20', '2026-04-29',
    '2026-05-03', '2026-05-04', '2026-05-05', '2026-05-06', '2026-07-20', '2026-08-11',
    '2026-09-21', '2026-09-22', '2026-09-23', '2026-10-12', '2026-11-03', '2026-11-23',
  ]);
  expect(isCalendarBusinessDay('2026-11-03')).toBe(false);
  expect(isCalendarBusinessDay('2026-11-23')).toBe(false);
  expect(isCalendarBusinessDay('2026-11-26')).toBe(true);
  expect(isCalendarBusinessDay('2026-12-25')).toBe(true);
});

it('applies recurring Sunday substitutes but explicitly keeps the 2026 equinox template', () => {
  expect(calendarHolidays(2024)).toContain('2024-11-04');
  expect(calendarHolidays(2025)).toContain('2025-11-24');
  expect(calendarHolidays(2027)).toContain('2027-03-20');
  expect(calendarHolidays(2027)).not.toContain('2027-03-22');
  expect(NPB_CALENDAR.holidays.referenceYear).toBe(2026);
});

it.each([
  ['2026-10-28', '2026-10-29', '2026-11-09', '2026-11-10', '2026-11-11'],
  ['2024-11-01', '2024-11-02', '2024-11-13', '2024-11-14', '2024-11-15'],
  ['2026-11-19', '2026-11-20', '2026-12-01', '2026-12-02', '2026-12-03'],
])('anchors FA dates to the actual final game on %s', (ended, opened, deadline, published, negotiations) => {
  expect(freeAgencyDates(ended)).toEqual({ declarationOpensOn: opened, declarationDeadline: deadline, publishedOn: published, negotiationsOpenOn: negotiations });
});

it('treats announcement offsets as calendar days, distinct from the seven-business-day declaration period', () => {
  const dates = freeAgencyDates('2026-10-15');
  expect(dates.declarationDeadline).toBe('2026-10-26');
  expect(addCalendarBusinessDays('2026-10-23', 1)).toBe('2026-10-26');
  expect(addCalendarBusinessDays('2026-12-31', 1)).toBe('2027-01-04');
  const short = { ...NPB_CALENDAR, freeAgency: { ...NPB_CALENDAR.freeAgency, declarationBusinessDays: 1 } };
  expect(freeAgencyDates('2026-10-22', short)).toMatchObject({ declarationDeadline: '2026-10-23', publishedOn: '2026-10-24', negotiationsOpenOn: '2026-10-25' });
});

it.each([
  ['ordinary', '2027-03-31'], ['corporate', '2027-01-31'], ['foreign-school', '2027-07-31'],
] as [DraftDeadlinePathway, string][])('uses the explicit %s pathway for rookie rights and marks the development assumption', (pathway, deadline) => {
  expect(draftRightDeadline(2026, pathway)).toBe(deadline);
  expect(draftRightDeadline(2026, pathway, true)).toBe(deadline);
  expect(NPB_CALENDAR.draftRights.developmentDeadlineVerified).toBe(false);
});

it('has exactly 45 eligible posting dates including the first date and preserves leap/year boundaries', () => {
  expect(postingWindow('2026-11-01')).toEqual({ openedOn: '2026-11-01', deadline: '2026-12-15', expiresOn: '2026-12-16' });
  expect(postingWindow('2024-02-01')).toEqual({ openedOn: '2024-02-01', deadline: '2024-03-16', expiresOn: '2024-03-17' });
  const window = postingWindow('2026-12-20');
  let date = window.openedOn, eligible = 0;
  while (date <= window.deadline) { eligible++; date = addCalendarDays(date, 1); }
  expect(eligible).toBe(45); expect(date).toBe(window.expiresOn);
});

it('keeps the persisted game cursor authoritative across a save round trip without mutating it', () => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const calendar: ProfileCalendarState = { year: 2026, date: '2026-12-09', completed: ['draft', 'reserve'], seriesEndedOn: '2026-10-28', freeAgency: freeAgencyDates('2026-10-28') };
  s.profileCalendar = calendar;
  const restored = JSON.parse(JSON.stringify(s)) as LeagueState;
  expect(profileCalendarDate(restored)).toBe('2026-12-09');
  expect(restored.profileCalendar).toEqual(calendar);
  expect(profileCalendarDate(s)).toBe('2026-12-09');
  expect(s.profileCalendar).toBe(calendar);
});

it('retains the existing winter fallback only when a legacy state has no profile cursor', () => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  delete s.profileCalendar;
  s.year = 2026; s.phase = 'offseason';
  expect(profileCalendarDate(s)).toBe('2026-11-01');
  s.phase = 'regular'; s.schedule = [{ date: '2026-04-03' }] as LeagueState['schedule']; s.next = 0; delete s.exhibition;
  expect(profileCalendarDate(s)).toBe('2026-04-03');
});

it('rejects invalid civil dates instead of silently normalizing them', () => {
  expect(() => freeAgencyDates('2026-02-30')).toThrow(/Invalid calendar date/);
  expect(() => calendarDate(2026, { month: 13, day: 1 })).toThrow();
  expect(() => addCalendarDays('2026-11-01T00:00:00Z', 1)).toThrow();
  expect(() => addCalendarDays('2026-11-01', 0.5)).toThrow();
  expect(addCalendarDays('2024-02-28', 1)).toBe('2024-02-29');
  expect(addCalendarDays('2024-02-28', 2)).toBe('2024-03-01');
});
