import type { LeagueState } from './state';
import { profileAcquisitionDate } from './profile-calendar';
import { assertProfileCashMirror, profileNativeToCashCents, profileCashToNative } from './profile-cash-book';
import { applyProfileRuntimePayment, runtimeAcquisitionCash } from './profile-cash-runtime';

/** Common purchase screens must leave already accrued obligations available. */
export function profileUserSpendingCash(s: LeagueState): number {
  if (!s.user) return 0;
  return s.profileCash ? profileCashToNative(runtimeAcquisitionCash(s.profileCash, s.user.teamId)) : s.user.fund;
}

/** Route an existing common-screen expense to actual MLB cash before its legacy ledger row.
 * Other leagues retain their original fund arithmetic. No new price or payment screen. */
export function payProfileUserExpense(s: LeagueState, amount: number, category: string, evidenceRef: string,
  admission: 'elective' | 'obligation' = 'elective'): boolean {
  if (!s.profileCash || !s.user) return false;
  if (amount === 0) return true;
  const u = s.user, date = profileAcquisitionDate(s);
  assertProfileCashMirror(s.profileCash.cash, u.teamId, u.fund);
  applyProfileRuntimePayment(s.profileCash, {
    id: `common:${u.teamId}:${date}:${u.ledger.length}:${evidenceRef}`, kind: 'payment', basis: 'actual',
    date, accountingYear: s.offseason?.year ?? s.year, category, evidenceRef,
    fromClubId: u.teamId, amountCents: profileNativeToCashCents(amount), admission,
  });
  u.fund = profileCashToNative(s.profileCash.cash.clubs[u.teamId]!.balanceCents);
  return true;
}
