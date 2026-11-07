import { expect, it } from 'vitest';
import { allocateProfileCbtYear } from '../src/league/profile-cbt-allocation';
import { createProfileContractTerm } from '../src/league/profile-contract-term';
import { valueMlbCbtAgreement } from '../src/league/profile-contract-valuation';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';

const calendar = { opening: '2026-03-26', closing: '2026-09-27' };
const agreement = { basis: 'explicit-agreement', salaryKind: 'guaranteed-major', agreementId: 'signed:one', playerId: 'one', clubId: 'old',
  term: createProfileContractTerm({ signedOn: '2025-12-01', signingBonus: 3_000,
    salaries: [{ season: 2026, amount: 40_000 }, { season: 2027, amount: 10_000 }, { season: 2028, amount: 10_000 }] }) } as const;
const value = () => valueMlbCbtAgreement(agreement, { ...calendar, calendarId: '2026', coverage: { kind: 'full-season' } });

it('preserves a non-flat original AAV and allocates only actual ownership days in the transfer year', () => {
  const v = value(), original = JSON.stringify(v);
  const rows = allocateProfileCbtYear(v, 2026, calendar, [
    { clubId: 'old', from: '2026-01-01', through: '2026-06-30' },
    { clubId: 'new', from: '2026-07-01', through: '2026-12-31' },
  ]);
  expect(rows[0]!.amount).toBeCloseTo(21_000 * 97 / 186, 8);
  expect(rows[1]!.amount).toBeCloseTo(21_000 * 89 / 186, 8);
  expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBeCloseTo(21_000, 8);
  expect(JSON.stringify(v)).toBe(original);
  expect(rows.every(row => row.evidenceId === 'cbt-ownership:signed:one:2026')).toBe(true);
});
it('assigns pre-opening transfers and subsequent years to the new club without rewriting prior valuations', () => {
  const v = value();
  const current = allocateProfileCbtYear(v, 2026, calendar, [
    { clubId: 'old', from: '2026-01-01', through: '2026-03-01' },
    { clubId: 'new', from: '2026-03-02', through: '2026-12-31' },
  ]);
  expect(current).toHaveLength(1); expect(current[0]).toMatchObject({ clubId: 'new', amount: 21_000 });
  const next = createProfileMajorPayCalendar(2027);
  expect(allocateProfileCbtYear(v, 2027, { opening: next.majorOpening, closing: next.majorClosing }, [
    { clubId: 'new', from: '2027-01-01', through: '2027-12-31' },
  ])[0]).toMatchObject({ clubId: 'new', amount: 21_000 });
});
it('does not discount a late first-season valuation a second time when ownership changes', () => {
  const v = valueMlbCbtAgreement({ ...agreement, term: createProfileContractTerm({ signedOn: '2026-07-01', signingBonus: 0,
    salaries: [{ season: 2026, amount: 20_000 }, { season: 2027, amount: 20_000 }] }) },
    { ...calendar, calendarId: '2026', coverage: { kind: 'paid-days', basis: 'actual', paidBaseDays: 89, evidenceId: 'observed:89' } });
  const rows = allocateProfileCbtYear(v, 2026, calendar, [
    { clubId: 'old', from: '2026-07-01', through: '2026-07-31' },
    { clubId: 'new', from: '2026-08-01', through: '2026-09-27' },
  ]);
  expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBeCloseTo(v.years[0]!.base.amount, 8);
  expect(rows[0]!.amount / rows[1]!.amount).toBeCloseTo(31 / 58, 8);
});
it('rejects missing and overlapping days instead of inventing ownership or relabelling a projection', () => {
  for (const rows of [
    [{ clubId: 'old', from: '2026-03-27', through: '2026-09-27' }],
    [{ clubId: 'old', from: '2026-03-26', through: '2026-09-26' }],
    [{ clubId: 'old', from: '2026-03-26', through: '2026-06-30' }, { clubId: 'new', from: '2026-06-30', through: '2026-09-27' }],
  ]) expect(() => allocateProfileCbtYear(value(), 2026, calendar, rows)).toThrow();
  expect(() => allocateProfileCbtYear({ ...value(), basis: 'projection' }, 2026, calendar,
    [{ clubId: 'old', from: '2026-03-26', through: '2026-09-27' }])).toThrow();
});
