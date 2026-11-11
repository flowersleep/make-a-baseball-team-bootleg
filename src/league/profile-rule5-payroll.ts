import { createUSPayrollClubCalendar } from '../leagues/us/payroll-ledger';
import { splitUSRule5SalaryDay, validateUSRule5SalaryShare, type USRule5SalaryShare } from '../leagues/us/rule5-return-salary';
import type { ProfileMajorPayCalendar, ProfilePayrollAssignment } from './profile-major-payroll';

export type ProfileRule5SalaryShare = USRule5SalaryShare;
export interface ProfileSalaryAllocation { clubId: string; dailyNative: number }
const calendars = new WeakMap<ProfileMajorPayCalendar, ReturnType<typeof createUSPayrollClubCalendar>>();

/** Adapter only: the approved R-pay valuation and actual paid-period denominators stay in
 * their pure source modules. No player, cash, contract, service-time or random-state mutation. */
export function profileRule5SalaryAllocations(
  share: ProfileRule5SalaryShare, playerId: string, assignment: ProfilePayrollAssignment,
  date: string, calendar: ProfileMajorPayCalendar, totalNative: number,
): ProfileSalaryAllocation[] {
  validateUSRule5SalaryShare(share);
  if (share.playerId !== playerId || assignment.contractKind !== 'major') throw new Error('Invalid Rule 5 salary evidence');
  let converted = calendars.get(calendar);
  if (!converted) {
    converted = createUSPayrollClubCalendar(calendar.majorOpening, calendar.majorClosing, calendar.minor);
    calendars.set(calendar, converted);
  }
  const level = assignment.level === 'major' ? 'MLB' : assignment.level === 'reserve' ? 'Reserve' : assignment.level;
  const split = splitUSRule5SalaryDay(share, date, { clubId: assignment.teamId, level }, converted, totalNative * 1_000);
  const original = split.originalUSD / 1_000;
  return [
    { clubId: share.originalClub, dailyNative: original },
    { clubId: share.returningClub, dailyNative: totalNative - original },
  ].filter(row => row.dailyNative > 0);
}

export function copyProfileRule5SalaryShare(share: ProfileRule5SalaryShare): Readonly<ProfileRule5SalaryShare> {
  validateUSRule5SalaryShare(share);
  return Object.freeze({ ...share, baseline: Object.freeze({ ...share.baseline }) });
}

/** Save objects may be edited in place; identity alone is never a validation certificate. */
export function sameProfileRule5SalaryShare(a?: ProfileRule5SalaryShare, b?: ProfileRule5SalaryShare): boolean {
  if (!a || !b) return a === b;
  return a.version === b.version && a.policy === b.policy && a.noticeId === b.noticeId && a.receiptId === b.receiptId &&
    a.playerId === b.playerId && a.originalClub === b.originalClub && a.returningClub === b.returningClub &&
    a.from === b.from && a.through === b.through && a.selectedOn === b.selectedOn && a.sourceYear === b.sourceYear &&
    a.evidenceReceiptId === b.evidenceReceiptId && a.returnedLevel === b.returnedLevel && a.baseline.kind === b.baseline.kind &&
    (a.baseline.kind === 'minorUPC' ? b.baseline.kind === 'minorUPC' && a.baseline.originalWeeklyUSD === b.baseline.originalWeeklyUSD :
      b.baseline.kind === 'priorMajorUPC' && a.baseline.actualBaseballSalaryUSD === b.baseline.actualBaseballSalaryUSD);
}
