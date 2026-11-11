import { expect, it } from 'vitest';
import { createProfileMajorPayCalendar, type ProfilePayrollAssignment } from '../src/league/profile-major-payroll';
import { copyProfileRule5SalaryShare, profileRule5SalaryAllocations, sameProfileRule5SalaryShare, type ProfileRule5SalaryShare } from '../src/league/profile-rule5-payroll';
import { addCalendarDays } from '../src/league/profile-calendar';
import { createProfileCashRuntime, closeProfileCashDay, runtimeAcquisitionCash } from '../src/league/profile-cash-runtime';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { createProfilePayrollAccrualBook, accrueProfilePayrollDay, type ProfilePayrollObservation } from '../src/league/profile-payroll-accrual';

const calendar = createProfileMajorPayCalendar(2027);
const assignment: ProfilePayrollAssignment = {
  teamId: 'original', level: 'AAA', firstSignedOn: '2020-07-15', contractKind: 'major',
  majorAnnual: 780, minorAnnual: 127.1, minorWeekly: 0, majorSalaryGuaranteed: true, employment: 'training',
};
const share: ProfileRule5SalaryShare = {
  version: 1, policy: 'R-pay', noticeId: 'notice', receiptId: 'return', playerId: 'player', originalClub: 'original',
  returningClub: 'selecting', from: '2027-03-15', through: '2027-12-31', selectedOn: '2026-12-09',
  sourceYear: 2026, evidenceReceiptId: 'original-contract', returnedLevel: 'AAA', baseline: { kind: 'minorUPC', originalWeeklyUSD: 1_500 },
};

it('allocates the existing total by the approved minor salary baseline and actual payroll calendar', () => {
  const total = 780 / 186;
  const allocations = profileRule5SalaryAllocations(share, 'player', assignment, '2027-04-01', calendar, total);
  expect(allocations).toEqual([{ clubId: 'original', dailyNative: 1.5 / 7 }, { clubId: 'selecting', dailyNative: total - 1.5 / 7 }]);
  expect(allocations.reduce((sum, row) => sum + row.dailyNative, 0)).toBe(total);
  expect(profileRule5SalaryAllocations(share, 'player', assignment, '2027-03-15', calendar, 0.04))
    .toEqual([{ clubId: 'original', dailyNative: 0.04 }]);
});

it('uses recorded prior major earnings and rejects invented or incompatible return evidence', () => {
  const major = { ...share, baseline: { kind: 'priorMajorUPC' as const, actualBaseballSalaryUSD: 100_000 } };
  const allocations = profileRule5SalaryAllocations(major, 'player', { ...assignment, level: 'major' }, '2027-04-01', calendar, 10);
  const denominator = (Date.parse(calendar.majorClosing) - Date.parse(calendar.majorOpening)) / 86_400_000 + 1;
  expect(allocations[0]!.dailyNative).toBe(100 / denominator);
  for (const action of [
    () => profileRule5SalaryAllocations(share, 'other-player', assignment, '2027-04-01', calendar, 10),
    () => profileRule5SalaryAllocations(share, 'player', { ...assignment, teamId: 'other' }, '2027-04-01', calendar, 10),
    () => profileRule5SalaryAllocations(share, 'player', { ...assignment, contractKind: 'minor' }, '2027-04-01', calendar, 10),
    () => profileRule5SalaryAllocations(share, 'player', assignment, '2027-03-14', calendar, 10),
    () => profileRule5SalaryAllocations({ ...share, baseline: { kind: 'minorUPC', originalWeeklyUSD: NaN } }, 'player', assignment, '2027-04-01', calendar, 10),
  ]) expect(action).toThrow();
});

it('owns nested immutable evidence and detects edits to the same mutable source object', () => {
  const source = structuredClone(share), copy = copyProfileRule5SalaryShare(source);
  expect(sameProfileRule5SalaryShare(copy, source)).toBe(true);
  expect(sameProfileRule5SalaryShare(undefined, source)).toBe(false);
  expect(Object.isFrozen(copy.baseline)).toBe(true);
  source.baseline = { kind: 'minorUPC', originalWeeklyUSD: 1_600 };
  expect(copy.baseline).toEqual({ kind: 'minorUPC', originalWeeklyUSD: 1_500 });
  expect(sameProfileRule5SalaryShare(copy, source)).toBe(false);
});

const observation: ProfilePayrollObservation = { ...assignment, playerId: 'player', contractRef: 'retained-contract', rule5Share: share };
function runtime(openedOn = '2027-03-26', returningCash = 7_000_000_000) {
  return createProfileCashRuntime('rule5-salary', openedOn, ['original', 'selecting'].map(clubId => ({
    id: `opening:${clubId}`, clubId, openedOn, amountCents: clubId === 'selecting' ? returningCash : 7_000_000_000,
    source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'test-only' },
  })));
}
const plans = { original: { plan: 'standard', phase: 'major' }, selecting: { plan: 'standard', phase: 'major' } } as const;

it('records one daily interval, two payers, P15 receipts and a valid reload across a calendar-rate change', () => {
  let book = runtime();
  const ordinary = createProfilePayrollAccrualBook('2027-03-26');
  for (let date = '2027-03-26'; date <= '2027-04-15'; date = addCalendarDays(date, 1)) {
    closeProfileCashDay(book, date, [observation], plans, () => calendar);
    const { rule5Share: _, ...normal } = observation;
    accrueProfilePayrollDay(ordinary, date, [normal], () => calendar);
    if (date === '2027-04-01') book = JSON.parse(JSON.stringify(book));
  }
  const player = book.payroll[2027]!.players.player!;
  expect(player.segments.length).toBeGreaterThan(1); // T0 training -> AAA championship pay.
  expect(player.segments[0]!.through < player.segments[1]!.from).toBe(true);
  expect(Object.keys(player.totals).sort()).toEqual(['original:major', 'selecting:major']);
  const total = Object.values(player.totals).reduce((sum, row) => sum + row.rawNative, 0);
  expect(total).toBeCloseTo(ordinary.players.player!.totals['original:major']!.rawNative, 10);
  for (const row of Object.values(player.totals)) expect(row.batchedCents).toBe(row.accruedCents);
  const salaryReceipts = Object.values(book.cash.operations).filter(row => row.request.category === 'salary:major');
  expect(new Set(salaryReceipts.map(row => row.request.kind === 'payment' && row.request.fromClubId))).toEqual(new Set(['original', 'selecting']));
  expect(profileCashRuntimeProblem(book)).toBeNull();
  const before = JSON.stringify(book);
  expect(closeProfileCashDay(book, '2027-04-15', [observation], plans, () => calendar)).toBe(false);
  expect(JSON.stringify(book)).toBe(before);
  const changed = structuredClone(book);
  changed.payroll[2027]!.players.player!.segments[0]!.allocations![1]!.dailyNative++;
  expect(profileCashRuntimeProblem(changed)).not.toBeNull();
});

it('retains unpaid returning-club wages without financing and reserves both clubs daily', () => {
  const book = runtime('2027-04-14', 0);
  closeProfileCashDay(book, '2027-04-14', [observation], plans, () => calendar);
  expect(runtimeAcquisitionCash(book, 'selecting')).toBeLessThan(0);
  closeProfileCashDay(book, '2027-04-15', [observation], plans, () => calendar);
  expect(book.cash.clubs.selecting!.balanceCents).toBe(0);
  expect(book.cash.clubs.selecting!.unpaidCents).toBeGreaterThan(0);
  expect(book.cash.clubs.original!.unpaidCents).toBe(0);
  expect(profileCashRuntimeProblem(book)).toBeNull();
});

it('never adopts one payer or an interval when a later P15 cash check fails', () => {
  const book = runtime('2027-04-14');
  closeProfileCashDay(book, '2027-04-14', [observation], plans, () => calendar);
  book.months['2027-04:selecting']!.inflowCents++; // A later, unrelated cash reconciliation fails.
  const before = JSON.stringify(book);
  expect(() => closeProfileCashDay(book, '2027-04-15', [observation], plans, () => calendar)).toThrow();
  expect(JSON.stringify(book)).toBe(before);
});

it('owns shallow-frozen source evidence and refuses a second observation for the same player', () => {
  const book = createProfilePayrollAccrualBook('2027-04-14'), source = structuredClone(observation);
  Object.freeze(source);
  accrueProfilePayrollDay(book, '2027-04-14', [source], () => calendar);
  source.rule5Share!.baseline = { kind: 'minorUPC', originalWeeklyUSD: 2_000 };
  expect(book.players.player!.segments[0]!.assignment.rule5Share!.baseline).toEqual(share.baseline);
  const before = JSON.stringify(book);
  expect(() => accrueProfilePayrollDay(book, '2027-04-15', [source, source], () => calendar)).toThrow();
  expect(JSON.stringify(book)).toBe(before);
});
