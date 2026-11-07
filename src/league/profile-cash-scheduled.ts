import { addCalendarDays } from './profile-calendar';
import { commitProfileCash, prepareProfileCash, type ProfileCashPayment } from './profile-cash-book';
import { applyProfileRuntimePayment, runtimeAcquisitionCash, type ProfileCashRuntime } from './profile-cash-runtime';

/** Accept a single club's signing obligations together. Future installments reserve the whole
 * unpaid amount on acceptance and spend that reservation on their original due date. */
export function acceptProfileScheduledCash(
  book: ProfileCashRuntime, acceptedOn: string, payments: readonly ProfileCashPayment[],
): void {
  if (!payments.length) return;
  const clubId = payments[0]!.fromClubId;
  const openDay = book.through ? addCalendarDays(book.through, 1) : book.openedOn;
  if (!clubId || acceptedOn !== openDay || new Set(payments.map(row => row.id)).size !== payments.length ||
      payments.some(row => row.fromClubId !== clubId || row.toClubId || row.date < acceptedOn ||
        !Number.isSafeInteger(row.amountCents) || row.amountCents <= 0)) throw new Error('Invalid accepted cash schedule');
  for (const payment of payments) addCalendarDays(payment.date, 0);
  const sum = payments.reduce((total, row) => total + row.amountCents, 0);
  if (!Number.isSafeInteger(sum) || runtimeAcquisitionCash(book, clubId) < sum) throw new Error('Insufficient cash for contract obligations');
  const month = acceptedOn.slice(0, 7), key = `${month}:${clubId}`;
  const cash = book.cash, priorMonth = book.months[key];
  const staged: ProfileCashRuntime = {
    ...book,
    cash: { ...cash, clubs: { ...cash.clubs }, operations: { ...cash.operations }, reservations: { ...cash.reservations } },
    months: { ...book.months, ...(priorMonth ? { [key]: { ...priorMonth } } : {}) },
    scheduledPayments: { ...book.scheduledPayments },
  };
  for (const payment of payments) {
    if (staged.scheduledPayments![payment.id] || staged.cash.operations[payment.id]) throw new Error('Cash obligation already exists');
    if (payment.date === acceptedOn) {
      applyProfileRuntimePayment(staged, payment);
    } else {
      if (payment.admission !== 'obligation' || payment.consumeReservationIds?.length !== 1 ||
          payment.consumeReservationIds[0] !== payment.id) throw new Error('Future contract payment must spend its own reservation');
      commitProfileCash(staged.cash, prepareProfileCash(staged.cash, {
        id: `reserve:${payment.id}`, kind: 'reserve', basis: 'actual', date: acceptedOn,
        category: payment.category, evidenceRef: payment.evidenceRef, accountingYear: payment.accountingYear,
        clubId, reservationId: payment.id, amountCents: payment.amountCents,
      }));
      staged.scheduledPayments![payment.id] = payment;
    }
  }
  const balance = staged.cash.clubs[clubId]!.balanceCents;
  const row = staged.months[key] ??= {
    month, clubId, openedOn: acceptedOn, through: acceptedOn,
    openingCents: balance, inflowCents: 0, outflowCents: 0, closingCents: balance, availableCents: 0,
  };
  row.through = acceptedOn;
  row.availableCents = runtimeAcquisitionCash(staged, clubId);
  Object.assign(book, staged);
}
