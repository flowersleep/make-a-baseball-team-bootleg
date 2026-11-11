import { expect, it } from 'vitest';
import { createProfileMajorPayCalendar, profileMajorDailyPay, profileMinorPayProjection, settleProfilePayrollIntervals, type ProfilePayrollAssignment } from '../src/league/profile-major-payroll';

const calendar = createProfileMajorPayCalendar(2026);
const major: ProfilePayrollAssignment = { teamId: 'a', level: 'major', firstSignedOn: '2025-11-18', contractKind: 'major', majorAnnual: 780, minorAnnual: 127.1, minorWeekly: 0, majorSalaryGuaranteed: false, employment: 'active' };

it('uses actual paid-calendar denominators, preserving guarantees and avoiding a 172-day pay divisor', () => {
  const full = settleProfilePayrollIntervals([{ ...major, from: calendar.majorOpening, through: calendar.majorClosing }], () => calendar);
  expect(full.total).toBe(780);
  expect(profileMajorDailyPay(major, calendar.majorOpening, calendar)).not.toBe(780 / 172);
  const minor = { ...major, level: 'AAA' as const };
  const dates = calendar.minor.levels.AAA;
  expect(settleProfilePayrollIntervals([{ ...minor, from: dates.paidSeasonOpening, through: dates.paidSeasonClosing }], () => calendar).total).toBe(127.1);
  expect(settleProfilePayrollIntervals([{ ...minor, majorSalaryGuaranteed: true, from: calendar.majorOpening, through: calendar.majorClosing }], () => calendar).total).toBe(780);
  expect(profileMajorDailyPay({ ...major, level: 'reserve' }, calendar.majorOpening, calendar)).toBe(127.1 / 186);
});

it('projects non-reserve T0 pay from the first signing date without creating lower-level games', () => {
  const all = profileMinorPayProjection({ level: 'Rookie', firstSignedOn: '2025-11-18', firstSignedBasis: 'recorded' }, 2026);
  const late = profileMinorPayProjection({ level: 'Rookie', firstSignedOn: '2026-07-15', firstSignedBasis: 'historical-S15' }, 2026);
  expect(all).toMatchObject({ calendarBasis: 'approved-D1-template', basis: 'projection' });
  expect(late.amount).toBeGreaterThan(0); expect(late.amount).toBeLessThan(all.amount);
  expect(profileMinorPayProjection({ level: 'AAA', firstSignedOn: '2027-01-15', firstSignedBasis: 'recorded' }, 2026).amount).toBe(0);
  expect(() => profileMinorPayProjection({ level: 'AAA', firstSignedOn: '', firstSignedBasis: 'recorded' }, 2026)).toThrow();
});

it('splits daily major/minor/club obligations and refuses duplicate intervals or missing facts', () => {
  const before = { ...major, from: '2026-03-26', through: '2026-06-30' };
  const after = { ...major, teamId: 'b', from: '2026-07-01', through: '2026-09-27' };
  const result = settleProfilePayrollIntervals([before, after], () => calendar);
  expect(result.total).toBe(780);
  expect(result.teams.a).toBeGreaterThan(0); expect(result.teams.b).toBeGreaterThan(0);
  expect(() => settleProfilePayrollIntervals([before, { ...after, from: before.through }], () => calendar)).toThrow(/Overlapping/);
  expect(profileMajorDailyPay({ ...major, firstSignedOn: '2026-07-15' }, '2026-07-14', calendar)).toBe(0);
  expect(() => profileMajorDailyPay({ ...major, minorAnnual: 0 }, '2026-04-01', calendar)).toThrow(/minimum/);
  expect(() => profileMajorDailyPay({ ...major, contractKind: 'minor' }, '2026-04-01', calendar)).toThrow();
});
