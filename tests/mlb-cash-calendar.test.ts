import { expect, it } from 'vitest';
import { profileCashDate, profileMonthlyFixedCash, profileMonthlyInstallment, profileCashSolvencyReport, recordProfileCashSolvency, type ProfileCashSolvencyYear } from '../src/league/profile-cash-calendar';
import { addCalendarDays } from '../src/league/profile-calendar';

const ends = (year: number) => Array.from({ length: 12 }, (_, i) => profileCashDate(`${year}-${String(i + 1).padStart(2, '0')}-01`).monthEnd);
it('pays on the 15th and civil month end including weekends and leap February', () => {
  expect(profileCashDate('2028-02-15').payday).toBe(true);
  expect(profileCashDate('2028-02-28').payday).toBe(false);
  expect(profileCashDate('2028-02-29').payday).toBe(true);
  expect(profileCashDate('2026-01-31').payday).toBe(true);
  expect(profileCashDate('2026-12-31')).toMatchObject({ monthEnd: '2026-12-31', payday: true });
  expect(() => profileCashDate('2026-02-29')).toThrow();
});
it('preserves exact annual cents and does not create installments before month end', () => {
  for (const total of [1, 100, 3_500_000_000]) expect(ends(2026).reduce((sum, date) => sum + profileMonthlyInstallment(total, date), 0)).toBe(total);
  expect(profileMonthlyInstallment(1200, '2026-01-15')).toBe(0);
});
it('prorates founding days inclusively and preserves leap-year denominators', () => {
  expect(ends(2028).reduce((sum, date) => sum + profileMonthlyInstallment(36600, date, '2028-02-29'), 0)).toBe(30700);
  expect(profileMonthlyInstallment(36500, '2026-12-31', '2026-12-31')).toBe(100);
  expect(profileMonthlyInstallment(36500, '2026-02-28', '2026-07-01')).toBe(0);
  expect(() => profileMonthlyInstallment(100, '2026-01-31', '2025-12-01')).toThrow();
});
it('keeps approved support and M2 budget separate from payroll and excludes pre-major revenues', () => {
  const annual = ends(2026).map(date => profileMonthlyFixedCash(date, { plan: 'standard', phase: 'major' }));
  expect(annual.reduce((n, row) => n + row.support, 0)).toBe(3_500_000_000);
  expect(annual.reduce((n, row) => n + row.broadcast + row.sponsors + row.merchandise, 0)).toBe(7_500_000_000);
  expect(annual.reduce((n, row) => n + row.minorInclusiveBudget, 0)).toBe(1_500_000_000);
  expect(profileMonthlyFixedCash('2026-01-31', { plan: 'standard', phase: 'preparation' })).toMatchObject({ broadcast: 0, sponsors: 0, merchandise: 0 });
  expect(() => profileMonthlyFixedCash('2026-01-31', { plan: 'standard', phase: 'founding' })).toThrow();
});
it('counts distinct negative club-days and stops at four clubs with more than thirty days', () => {
  const book: ProfileCashSolvencyYear = { year: 2026, clubs: {} };
  for (let i = 0; i < 30; i++) {
    const date = addCalendarDays('2026-01-01', i);
    recordProfileCashSolvency(book, date, { a: -1, b: -2, c: -3, d: -4, e: 0 });
    recordProfileCashSolvency(book, date, { a: -1, b: -2, c: -3, d: -4, e: 0 });
  }
  expect(profileCashSolvencyReport(book)).toMatchObject({ negativeClubs: 4, negativeClubDays: 120, mustStop: false });
  recordProfileCashSolvency(book, '2026-01-31', { a: -1, b: -2, c: -3, d: -4, e: 1 });
  expect(profileCashSolvencyReport(book)).toMatchObject({ negativeClubDays: 124, mustStop: true });
  const before = structuredClone(book);
  expect(() => recordProfileCashSolvency(book, '2026-01-01', { a: 1 })).toThrow();
  expect(book).toEqual(before);
});

it('settles percentage-derived content income to annual cents before splitting months',()=>{
 const plan={plan:'standard',phase:'major',content:{maintenance:0,training:0,sponsorShare:.09,merchShare:.11,investment:{fixed:171.428,upkeep:328.571}}} as const;
 const months=ends(2032).map(date=>profileMonthlyFixedCash(date,plan));
 expect(months.reduce((n,r)=>n+r.merchandise,0)).toBe(1_110_000_000);
 expect(months.reduce((n,r)=>n+r['investment-income']!,0)).toBe(17_142_800);
 expect(months.reduce((n,r)=>n+r['investment-upkeep']!,0)).toBe(32_857_100);
 expect(()=>profileMonthlyFixedCash('2032-01-31',{...plan,content:{...plan.content,maintenance:-.000001}})).toThrow();
});
