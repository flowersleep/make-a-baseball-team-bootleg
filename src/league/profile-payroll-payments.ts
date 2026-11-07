import { commitProfileCash, prepareProfileCash, profileCashAvailable, type ProfileCashBook, type ProfileCashPayment } from './profile-cash-book';
import { profileCashDate } from './profile-cash-calendar';
import { prepareProfilePayrollBatches, profileUnbatchedPayroll, type ProfilePayrollAccrualBook, type ProfilePayrollBatch } from './profile-payroll-accrual';

export function profilePayrollPayment(batch: ProfilePayrollBatch): ProfileCashPayment {
  return { id:batch.id, basis:'actual', kind:'payment', date:batch.dueOn, accountingYear:batch.year,
    category:`salary:${batch.cost}`, evidenceRef:batch.id, fromClubId:batch.clubId, admission:'obligation', amountCents:batch.amountCents };
}
/** Complete mandatory liability, regardless of cash sufficiency. Not-yet-due salary remains in
 * the accrual book; due unpaid salary lives in cash.unpaidCents. Neither can fund new acquisitions. */
export function profileAcquisitionCash(cash: ProfileCashBook, payroll: readonly ProfilePayrollAccrualBook[], clubId: string, otherConfirmedCents = 0): number {
  if (!Number.isSafeInteger(otherConfirmedCents) || otherConfirmedCents < 0) throw new Error('Invalid confirmed obligations');
  const available = profileCashAvailable(cash,clubId) - otherConfirmedCents - payroll.reduce((sum,book)=>sum+profileUnbatchedPayroll(book,clubId),0);
  if (!Number.isSafeInteger(available)) throw new Error('Invalid acquisition cash');
  return available;
}

/** All batches and cash transactions are prepared on copy-on-write dictionaries before adoption.
 * A broken account/receipt cannot leave half of the clubs paid. Historical unpaid salaries retry
 * oldest first on P15; there is no automatic financing or erased obligation. */
export function payProfilePayrollDay(cash: ProfileCashBook, payroll: ProfilePayrollAccrualBook, date: string) {
  if (!profileCashDate(date).payday) return { cash, payroll, changed:false };
  const prepared = prepareProfilePayrollBatches(payroll,date);
  const unpaid = Object.values(cash.operations).filter(row => row.status==='unpaid' && row.request.category.startsWith('salary:'))
    .sort((a,b)=>a.request.date.localeCompare(b.request.date)||a.request.id.localeCompare(b.request.id));
  if (!prepared.batches.length && !unpaid.length) return { cash, payroll, changed:false };
  const nextCash: ProfileCashBook = { ...cash, clubs:{...cash.clubs}, operations:{...cash.operations}, reservations:{...cash.reservations} };
  for (const old of unpaid) commitProfileCash(nextCash,prepareProfileCash(nextCash,old.request,date));
  for (const batch of prepared.batches) commitProfileCash(nextCash,prepareProfileCash(nextCash,profilePayrollPayment(batch),date));
  return { cash:nextCash, payroll:prepared.book, changed:nextCash.revision!==cash.revision || prepared.book!==payroll };
}
