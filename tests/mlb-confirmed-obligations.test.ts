import { expect, it } from 'vitest';
import { confirmProfileCashObligations } from '../src/league/profile-cash-obligations';
import { applyProfileRuntimePayment, closeProfileCashDay, createProfileCashRuntime, runtimeAcquisitionCash } from '../src/league/profile-cash-runtime';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { addCalendarDays } from '../src/league/profile-calendar';
import type { ProfileCashPayment } from '../src/league/profile-cash-book';

const plans = { club: { plan: 'standard', phase: 'major' } } as const;
const calendar = createProfileMajorPayCalendar(2026);
const tax: ProfileCashPayment = { id: 'tax:2025:club', kind: 'payment', basis: 'actual', date: '2026-01-21',
  accountingYear: 2025, category: 'competitive-balance-tax', evidenceRef: 'assessment:2025:club',
  fromClubId: 'club', admission: 'obligation', amountCents: 250 };
function fixture(amount = 100) {
  return createProfileCashRuntime('confirmed-liabilities', '2026-01-01', [{ id: 'opening', clubId: 'club',
    openedOn: '2026-01-01', amountCents: amount, source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'test' } }]);
}
function finish(book: ReturnType<typeof fixture>, through: string) {
  for (let date = book.through ? addCalendarDays(book.through, 1) : book.openedOn; date <= through; date = addCalendarDays(date, 1)) {
    closeProfileCashDay(book, date, [], plans, () => calendar);
  }
}
it('deducts a confirmed tax immediately without requiring funded cash or inventing a payment', () => {
  const book = fixture(), cash = structuredClone(book.cash);
  confirmProfileCashObligations(book, '2026-01-01', [tax]);
  expect(book.cash).toEqual(cash);
  expect(runtimeAcquisitionCash(book, 'club')).toBe(-150);
  expect(book.months['2026-01:club']).toMatchObject({ inflowCents: 0, outflowCents: 0, closingCents: 100, availableCents: -150 });
  expect(profileCashRuntimeProblem(book)).toBeNull();
  const before = JSON.stringify(book);
  expect(() => applyProfileRuntimePayment(book, { ...tax, id: 'optional-signing', date: '2026-01-01', admission: 'elective', amountCents: 1 })).toThrow();
  expect(JSON.stringify(book)).toBe(before);
});
it('moves an unfunded due obligation to arrears once and pays it on P15 after later cash arrives', () => {
  let book = fixture();
  confirmProfileCashObligations(book, '2026-01-01', [tax]);
  finish(book, '2026-01-20'); book = JSON.parse(JSON.stringify(book));
  expect(profileCashRuntimeProblem(book)).toBeNull();
  finish(book, '2026-01-21');
  expect(book.confirmedObligations).toEqual({});
  expect(book.cash.operations[tax.id]).toMatchObject({ status: 'unpaid', paidCents: 0, unpaidCents: 250 });
  expect(runtimeAcquisitionCash(book, 'club')).toBe(-150);
  expect(book.cash.clubs.club!.balanceCents).toBe(100);
  expect(profileCashRuntimeProblem(book)).toBeNull();
  finish(book, '2026-01-31');
  expect(book.cash.operations[tax.id]).toMatchObject({ status: 'paid', paidOn: '2026-01-31', unpaidCents: 0 });
  expect(book.months['2026-01:club']!.outflowCents).toBeGreaterThanOrEqual(250);
  expect(profileCashRuntimeProblem(book)).toBeNull();
  const completed = JSON.stringify(book);
  expect(closeProfileCashDay(book, '2026-01-31', [], plans, () => calendar)).toBe(false);
  expect(JSON.stringify(book)).toBe(completed);
});
it('pays funded assessments on the specified day with no early withdrawal or double deduction', () => {
  const book = fixture(1_000);
  confirmProfileCashObligations(book, '2026-01-01', [tax]);
  finish(book, '2026-01-20');
  expect(book.cash.clubs.club!.balanceCents).toBe(1_000);
  finish(book, '2026-01-21');
  expect(book.cash.clubs.club!.balanceCents).toBe(750);
  expect(runtimeAcquisitionCash(book, 'club')).toBe(750);
  expect(book.cash.operations[tax.id]).toMatchObject({ status: 'paid', paidOn: '2026-01-21' });
  expect(profileCashRuntimeProblem(book)).toBeNull();
});
it('validates all future obligations before adoption and rejects corrupted or duplicated loaded evidence', () => {
  const book = fixture(), before = JSON.stringify(book);
  expect(() => confirmProfileCashObligations(book, '2026-01-01', [tax, { ...tax, id: 'invalid', fromClubId: 'missing' }])).toThrow();
  expect(JSON.stringify(book)).toBe(before);
  confirmProfileCashObligations(book, '2026-01-01', [tax]);
  const accepted = JSON.stringify(book);
  expect(() => confirmProfileCashObligations(book, '2026-01-01', [tax])).toThrow();
  expect(JSON.stringify(book)).toBe(accepted);
  for (const mutate of [
    (b: typeof book) => { b.confirmedObligations![tax.id]!.payment.admission = 'elective'; },
    (b: typeof book) => { b.confirmedObligations![tax.id]!.payment.date = '2026-01-01'; },
    (b: typeof book) => { b.confirmedObligations![tax.id]!.payment.amountCents = 2.5; },
    (b: typeof book) => { b.confirmedObligations![tax.id]!.confirmedOn = '2026-01-02'; },
    (b: typeof book) => { b.confirmedObligations![tax.id]!.payment.fromClubId = 'missing'; },
  ]) {
    const b = structuredClone(book); mutate(b);
    expect(profileCashRuntimeProblem(b)).not.toBeNull();
  }
});
it('keeps the original day unchanged if another due operation fails after the tax is prepared', () => {
  const book = fixture(1_000);
  confirmProfileCashObligations(book, '2026-01-01', [tax]);
  finish(book, '2026-01-20');
  book.confirmedObligations!.invalid = { confirmedOn: '2026-01-01', payment: { ...tax, id: 'invalid', fromClubId: 'missing' } };
  const before = JSON.stringify(book);
  expect(() => finish(book, '2026-01-21')).toThrow();
  expect(JSON.stringify(book)).toBe(before);
});
