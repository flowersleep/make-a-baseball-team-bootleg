import { expect, it } from 'vitest';
import { profileAcademicEligible } from '../src/league/profile-mlb-academic';
import type { USAcademicRecord } from '../src/leagues/us/academic-records';
import type { USEntryEligibility } from '../src/leagues/us/entry-eligibility';

it('rechecks school edits, dates, residency and malformed enrolment after a previous assessment', () => {
  const record: USAcademicRecord = { version: 1, basis: 'fictional-Q-rem', playerId: 'p', createdYear: 2026,
    initialYearsRemaining: 4, initialQualification: 'highSchoolNoFourYearCollege', intendsCollege: true, enrollment: null };
  const prior: USEntryEligibility = { version: 1, basis: 'fictional-R95-Q1', residency: 'draftRegion', academic: 'highSchoolNoFourYearCollege', assessedOn: '2026-07-11' };
  const before = JSON.stringify([record, prior]);
  expect(profileAcademicEligible(record, prior, '2008-01-01', '2026-07-11')).toBe(true);
  expect(profileAcademicEligible(record, prior, '2008-01-01', '2026-07-11')).toBe(true);
  expect(JSON.stringify([record, prior])).toBe(before);
  record.initialQualification = 'fourYearEnrolled';
  expect(profileAcademicEligible(record, prior, '2008-01-01', '2026-07-11')).toBe(false);
  expect(profileAcademicEligible(record, prior, '2008-01-01', '2029-07-11')).toBe(true);
  prior.residency = 'internationalRegion';
  expect(() => profileAcademicEligible(record, prior, '2008-01-01', '2029-07-11')).toThrow();
  prior.residency = 'draftRegion';
  record.enrollment = {} as NonNullable<USAcademicRecord['enrollment']>;
  expect(() => profileAcademicEligible(record, prior, '2008-01-01', '2029-07-11')).toThrow();
});
