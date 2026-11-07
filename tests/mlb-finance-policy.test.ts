import { expect, it } from 'vitest';
import { assessProfileCbt, settleProfileF1, type ProfileF1Input } from '../src/league/profile-major-finance';
import { MLB_COMPETITIVE_BALANCE_TAX } from '../src/rules/profiles/mlb-rules';

const zeroTax = (year = 2026) => assessProfileCbt(MLB_COMPETITIVE_BALANCE_TAX, year, 'club', 32, [], 0);
function season(extra: Partial<ProfileF1Input> = {}): ProfileF1Input {
  return { year: 2026, clubId: 'club', plan: 'standard', basis: 'actual', phase: 'major', homeGames: 81,
    attendance: 81 * 20_000, majorPayroll: 125_000, minorPayroll: 14_000, bonuses: 0, construction: 0,
    cbt: zeroTax(), postseasonNet: 0, transfersIn: 0, transfersOut: 0, ...extra };
}

it('matches the approved F1 standard reference and charges only minor payroll exceeding M2', () => {
  const standard = settleProfileF1(season());
  expect(standard.net).toBe(560);
  expect(standard.support).toBe(35_000);
  expect(standard.expenses.minors).toBe(15_000);
  expect(settleProfileF1(season({ minorPayroll: 17_000 })).net).toBe(-1_440);
});

it('keeps preparation revenue zero and prorates founding fixed costs and owner support from the saved date', () => {
  const prep = settleProfileF1(season({ phase: 'preparation', homeGames: 0, attendance: 0 }));
  expect(Object.values(prep.revenue).every(value => value === 0)).toBe(true);
  expect(prep.support).toBe(35_000);
  const founder = settleProfileF1(season({ phase: 'founding', startedOn: '2026-07-01', homeGames: 0, attendance: 0, majorPayroll: 0, minorPayroll: 0 }));
  expect(founder.fraction).toBeCloseTo(184 / 365, 12);
  expect(founder.support).toBeCloseTo(35_000 * 184 / 365, 3);
  expect(() => settleProfileF1(season({ phase: 'preparation' }))).toThrow('Inactive major');
  expect(() => settleProfileF1(season({ phase: 'founding', homeGames: 0, attendance: 0 }))).toThrow('actual start date');
});

it('taxes separately evidenced AAV and B-fixed benefits without creating cash costs for benefit estimates', () => {
  const row = { id: 'charge', playerId: 'p', clubId: 'club', year: 2026, amount: 250_000, basis: 'contract-aav' as const, evidenceId: 'signed-contract' };
  const first = assessProfileCbt(MLB_COMPETITIVE_BALANCE_TAX, 2026, 'club', 32, [row], 0);
  const third = assessProfileCbt(MLB_COMPETITIVE_BALANCE_TAX, 2026, 'club', 32, [row], 2);
  expect(first.contractAav).toBe(250_000); expect(first.rate).toBe(0.2); expect(third.rate).toBe(0.5);
  expect(first.benefits).toBeGreaterThan(18_000); expect(first.benefits).toBeLessThan(19_000);
  expect(first.evidenceIds).toEqual(['signed-contract']);
  expect(settleProfileF1(season({ cbt: first })).expenses.benefits).toBe(15_000);
  expect(zeroTax().consecutiveOverages).toBe(0);
  expect(() => assessProfileCbt(MLB_COMPETITIVE_BALANCE_TAX, 2026, 'club', 32, [row, row], 0)).toThrow('assessment context');
});

it('labels fast-history forecasts explicitly and rejects a tax receipt for another year or club', () => {
  expect(settleProfileF1(season({ basis: 'F-est' })).basis).toBe('F-est');
  expect(() => settleProfileF1(season({ cbt: { ...zeroTax(), year: 2025 } }))).toThrow('evidence');
  expect(() => settleProfileF1(season({ cbt: { ...zeroTax(), clubId: 'other' } }))).toThrow('evidence');
});
