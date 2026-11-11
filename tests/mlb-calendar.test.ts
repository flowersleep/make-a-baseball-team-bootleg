import { expect, it } from 'vitest';
import { policyCivilDate, policyWeekdayDate, shiftPolicyDate } from '../src/rules/calendar';
import { MLB_CALENDAR, mlbDraftRoundDate, mlbFreeAgencyDates, mlbInternationalDates, mlbYearDates } from '../src/rules/profiles/mlb-calendar';
import { NPB_CALENDAR } from '../src/rules/profiles/npb-calendar';
import { draftRightDeadline, freeAgencyDates, postingWindow, profileYearDates } from '../src/league/profile-calendar';

it('keeps the July draft and approved November/December events distinct from Japanese announcements', () => {
  expect(mlbYearDates(2026)).toEqual({ draftOn: '2026-07-11', draftLastOn: '2026-07-12', draftDeadline: '2026-07-27', fortyManDueOn: '2026-11-18', expansionDraftOn: '2026-11-18', rule5On: '2026-12-09', internationalOpensOn: '2026-01-15', internationalClosesOn: '2026-12-15' });
  expect(MLB_CALENDAR).not.toHaveProperty('posting');
  expect(MLB_CALENDAR.annual).not.toHaveProperty('developmentAnnouncement');
  expect(MLB_CALENDAR.freeAgency).not.toHaveProperty('declarationBusinessDays');
  expect(NPB_CALENDAR.annual.draft).toEqual({ month: 10, day: 22 });
  expect(NPB_CALENDAR.kind).toBeUndefined();
  expect(MLB_CALENDAR.holidays.fixed).toEqual([{ month: 1, day: 1 }, { month: 12, day: 25 }]);
});

it('moves only Rule 5 by its weekday formula when repeating the 2026 game template', () => {
  expect(mlbYearDates(2027).rule5On).toBe('2027-12-08');
  expect(mlbYearDates(2032).rule5On).toBe('2032-12-08');
  expect(mlbYearDates(2027).draftOn).toBe('2027-07-11');
  expect(mlbYearDates(2027).draftDeadline).toBe('2027-07-27');
  expect(mlbDraftRoundDate(2026, 1)).toBe('2026-07-11');
  expect(mlbDraftRoundDate(2026, 4)).toBe('2026-07-11');
  expect(mlbDraftRoundDate(2026, 5)).toBe('2026-07-12');
  expect(mlbDraftRoundDate(2026, 20)).toBe('2026-07-12');
});

it('observes calendar edits and isolates returned year dates', () => {
  const policy = structuredClone(MLB_CALENDAR);
  const first = mlbYearDates(2027, policy);
  first.draftOn = 'caller edit';
  expect(mlbYearDates(2027, policy).draftOn).toBe('2027-07-11');
  policy.annual.draft = { month: 7, day: 10 };
  expect(mlbDraftRoundDate(2027, 1, policy)).toBe('2027-07-10');
  policy.annual.rule5 = { month: 2, weekday: 1, occurrence: 5 };
  expect(() => mlbYearDates(2027, policy)).toThrow();
});

it.each([2024, 2026, 2027])('creates weekly international sessions and exactly one final December 15 session in %i', (year) => {
  const dates = mlbInternationalDates(year);
  expect(dates[0]).toBe(`${year}-01-15`); expect(dates.at(-1)).toBe(`${year}-12-15`);
  expect(new Set(dates).size).toBe(dates.length);
  for (let i = 1; i < dates.length - 1; i++) expect(dates[i]).toBe(shiftPolicyDate(dates[i - 1]!, 7));
  expect(dates.at(-1)! <= shiftPolicyDate(dates.at(-2)!, 7)).toBe(true);
});

it('anchors FA rounds to the observed final game, crosses New Year and starts daily rounds after winter', () => {
  const dates = mlbFreeAgencyDates(2026, { kind: 'observed', seriesEndedOn: '2026-10-31' });
  expect(dates).toMatchObject({ basis: 'observed', seriesEndedOn: '2026-10-31', quietThrough: '2026-11-05', negotiationsOpenOn: '2026-11-06', winterClosesOn: '2027-01-29', dailyFrom: '2027-01-30' });
  expect(dates.roundDates.map((date) => (Date.parse(date) - Date.parse(dates.negotiationsOpenOn)) / 86400000)).toEqual([0, 3, 6, 9, 12, 16, 20, 25, 30, 37, 44, 52, 60, 68, 76, 84]);
  const saved = JSON.parse(JSON.stringify(dates)) as typeof dates;
  expect(saved).toEqual(dates);
  expect(mlbFreeAgencyDates(2026, { kind: 'observed', seriesEndedOn: '2026-11-03' }).negotiationsOpenOn).toBe('2026-11-09');
});

it('labels the fast-history November 9 calendar as an estimate instead of inventing a World Series end', () => {
  expect(mlbFreeAgencyDates(2026, { kind: 'bootstrap' })).toMatchObject({ basis: 'bootstrap', seriesEndedOn: null, negotiationsOpenOn: '2026-11-09', winterClosesOn: '2027-02-01', dailyFrom: '2027-02-02' });
});

it('validates dates and offsets rather than rolling impossible dates into later months', () => {
  expect(policyCivilDate(2024, { month: 2, day: 29 })).toBe('2024-02-29');
  expect(shiftPolicyDate('2024-02-28', 1)).toBe('2024-02-29');
  expect(shiftPolicyDate('2026-12-31', 1)).toBe('2027-01-01');
  expect(() => policyCivilDate(2026, { month: 2, day: 29 })).toThrow();
  expect(() => policyWeekdayDate(2026, { month: 2, weekday: 1, occurrence: 5 })).toThrow();
  expect(() => shiftPolicyDate('2026-02-30', 0)).toThrow();
  expect(() => shiftPolicyDate('9999-12-31', 1)).toThrow();
  expect(() => shiftPolicyDate('0001-01-01', -1)).toThrow();
  expect(() => mlbFreeAgencyDates(2026, { kind: 'observed', seriesEndedOn: '2025-10-31' })).toThrow();
  expect(() => mlbFreeAgencyDates(2026, { kind: 'observed', seriesEndedOn: '2026-02-30' })).toThrow();
  expect(() => mlbInternationalDates(2026, { ...MLB_CALENDAR, annual: { ...MLB_CALENDAR.annual, internationalIntervalDays: 0 } })).toThrow();
  expect(() => mlbDraftRoundDate(2026, 21)).toThrow();
});

it('cannot inherit Japanese declarations, December contract opening or posting via the common calendar accessor', () => {
  expect(() => profileYearDates(2026, MLB_CALENDAR)).toThrow(/sequential MLB progression/);
  expect(() => freeAgencyDates('2026-10-31', MLB_CALENDAR)).toThrow(/sequential MLB progression/);
  expect(() => draftRightDeadline(2026, 'ordinary', false, MLB_CALENDAR)).toThrow(/sequential MLB progression/);
  expect(() => postingWindow('2026-11-01', MLB_CALENDAR)).toThrow(/sequential MLB progression/);
});
