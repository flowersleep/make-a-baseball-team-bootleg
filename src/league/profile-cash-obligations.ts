import { addCalendarDays } from './profile-calendar';
import { prepareProfileCash, type ProfileCashPayment } from './profile-cash-book';
import { runtimeAcquisitionCash, type ProfileCashRuntime } from './profile-cash-runtime';

export interface ProfileConfirmedCashObligation {
  confirmedOn: string;
  payment: ProfileCashPayment;
}

/** A confirmed assessment is a liability even when no cash can be set aside. It is
 * deliberately separate from funded signing-bonus reservations and actual receipts. */
export function confirmProfileCashObligations(book: ProfileCashRuntime, confirmedOn: string, payments: readonly ProfileCashPayment[]): void {
  if (!payments.length) return;
  const openDay = book.through ? addCalendarDays(book.through, 1) : book.openedOn;
  if (confirmedOn !== openDay || new Set(payments.map(row => row.id)).size !== payments.length) throw new Error('Invalid confirmed liability date or identity');
  const entries: [string, ProfileConfirmedCashObligation][] = [];
  const clubs = new Set<string>();
  for (const payment of payments) {
    const account = payment.fromClubId && book.cash.clubs[payment.fromClubId];
    if (!account || account.opening.source.kind === 'restricted-minor-operations' || payment.toClubId ||
        payment.kind !== 'payment' || payment.admission !== 'obligation' || payment.consumeReservationIds?.length ||
        payment.date <= confirmedOn || payment.amountCents <= 0 || book.cash.operations[payment.id] ||
        book.scheduledPayments?.[payment.id] || book.cash.reservations[payment.id] ||
        book.confirmedObligations?.[payment.id]) throw new Error('Invalid confirmed future liability');
    // Reuse the cash request boundary without committing a future payment or changing money.
    const copy = prepareProfileCash(book.cash, payment, payment.date).request;
    if (copy.kind !== 'payment') throw new Error('Expected a liability payment');
    entries.push([payment.id, { confirmedOn, payment: copy }]);
    clubs.add(payment.fromClubId!);
  }
  const next: ProfileCashRuntime = { ...book, months: { ...book.months },
    confirmedObligations: { ...book.confirmedObligations, ...Object.fromEntries(entries) } };
  for (const clubId of clubs) {
    const month = confirmedOn.slice(0, 7), key = `${month}:${clubId}`, balance = book.cash.clubs[clubId]!.balanceCents;
    const previous = book.months[key];
    next.months[key] = { ...(previous ?? { month, clubId, openedOn: confirmedOn, openingCents: balance,
      inflowCents: 0, outflowCents: 0, closingCents: balance }), through: confirmedOn,
      availableCents: runtimeAcquisitionCash(next, clubId) };
  }
  Object.assign(book, next);
}
