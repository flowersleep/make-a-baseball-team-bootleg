import { commitProfileCash, prepareProfileCash, profileCashAvailable, profileCashReceipts, stageProfileCashBook, type ProfileCashBook, type ProfileCashPayment } from './profile-cash-book';
import { profileCashDate } from './profile-cash-calendar';
import { prepareProfilePayrollBatches, profileUnbatchedPayroll, type ProfilePayrollAccrualBook, type ProfilePayrollBatch } from './profile-payroll-accrual';
import { minorOperatingCredit, applyMinorOperatingEvent, type ProfileMinorOperatingBook } from './profile-minor-operating-account';

export function profilePayrollPayment(batch: ProfilePayrollBatch, fromClubId = batch.clubId): ProfileCashPayment {
  return { id:batch.id, basis:'actual', kind:'payment', date:batch.dueOn, accountingYear:batch.year,
    category:`salary:${batch.cost}`, evidenceRef:batch.id, fromClubId, admission:'obligation', amountCents:batch.amountCents };
}
/** Complete mandatory liability, regardless of cash sufficiency. Not-yet-due salary remains in
 * the accrual book; due unpaid salary lives in cash.unpaidCents. Neither can fund new acquisitions. */
export function profileAcquisitionCash(cash: ProfileCashBook, payroll: readonly ProfilePayrollAccrualBook[], clubId: string, otherConfirmedCents = 0,
  minor: readonly ProfileMinorOperatingBook[] | Readonly<Record<number, ProfileMinorOperatingBook>> = []): number {
  if (!Number.isSafeInteger(otherConfirmedCents) || otherConfirmedCents < 0) throw new Error('Invalid confirmed obligations');
  const available = profileCashAvailable(cash,clubId) - otherConfirmedCents - payroll.reduce((sum,book)=>{
    const operating = Array.isArray(minor) ? minor.find(m => m.year === book.year) :
      (minor as Readonly<Record<number, ProfileMinorOperatingBook>>)[book.year];
    const batched=operating?.clubs[clubId]?.salaryCents ?? 0;
    const pendingMinor=Math.max(0,(book.clubs[clubId]?.minorCents ?? 0)-batched);
    const included=operating ? Math.min(pendingMinor,minorOperatingCredit(operating,clubId)) : 0;
    return sum+profileUnbatchedPayroll(book,clubId)-included;
  },0);
  if (!Number.isSafeInteger(available)) throw new Error('Invalid acquisition cash');
  return available;
}

/** All batches and cash transactions are prepared on copy-on-write dictionaries before adoption.
 * A broken account/receipt cannot leave half of the clubs paid. Historical unpaid salaries retry
 * oldest first on P15; there is no automatic financing or erased obligation. */
export function payProfilePayrollDay(cash: ProfileCashBook, payroll: ProfilePayrollAccrualBook, date: string, minor?: ProfileMinorOperatingBook) {
  const operationIds: string[] = [];
  if (!profileCashDate(date).payday) return { cash, payroll, minor, changed:false, operationIds };
  const prepared = prepareProfilePayrollBatches(payroll,date);
  const otherPaydayCategories = ['minor-budget-funding', 'minor-nonpayroll', 'fa-incentive', 'draft-overage-fee', 'competitive-balance-tax', 'release-salary'];
  // Every unpaid receipt contributes to its payer's outstanding balance.
  const hasUnpaid = Object.values(cash.clubs).some(club => club.unpaidCents > 0);
  const unpaid = hasUnpaid ? Array.from(profileCashReceipts(cash)).filter(row => row.status === 'unpaid' &&
    (row.request.category.startsWith('salary:') || otherPaydayCategories.includes(row.request.category)))
    .sort((a,b)=>Number(b.request.category==='minor-budget-funding')-Number(a.request.category==='minor-budget-funding')||a.request.date.localeCompare(b.request.date)||a.request.id.localeCompare(b.request.id)) : [];
  if (!prepared.batches.length && !unpaid.length) return { cash, payroll, minor, changed:false, operationIds };
  const nextCash = stageProfileCashBook(cash);
  let nextMinor = minor;
  for (const old of unpaid) {
    commitProfileCash(nextCash,prepareProfileCash(nextCash,old.request,date));
    operationIds.push(old.request.id);
  }
  for (const batch of prepared.batches) {
    let fromClubId=batch.clubId;
    if(batch.cost==='minor' && nextMinor) {
      const funding=applyMinorOperatingEvent(nextCash,nextMinor,{id:batch.id,clubId:batch.clubId,date,kind:'salary-batch',amountCents:batch.amountCents,evidenceRef:batch.id});
      nextMinor=funding.book; fromClubId=funding.accountId;
      if (funding.fundingId) operationIds.push(funding.fundingId);
    }
    commitProfileCash(nextCash,prepareProfileCash(nextCash,profilePayrollPayment(batch,fromClubId),date));
    operationIds.push(batch.id);
  }
  return { cash:nextCash, payroll:prepared.book, minor:nextMinor, changed:nextCash.revision!==cash.revision || prepared.book!==payroll || nextMinor!==minor, operationIds };
}
