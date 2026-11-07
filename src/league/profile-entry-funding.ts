import { k } from '../i18n';
import { profileOf } from '../rules/profile';
import type { LeagueState } from './state';

export interface ProfileEntryFundingReceipt {
  date: string;
  clubId: string;
  amount: number;
  source: 'owner-contribution';
  operatingCashCharge: 0;
  allocation: { recipients: string[]; numerator: number; denominator: number; bookedAsIncome: false };
}

/** Owner-funded entry is separate capital, not an operating subsidy or income for the old clubs.
 * The informational equal shares remain an exact fraction; no rounded fictional cash is distributed. */
export function recordOwnerFundedEntry(s: LeagueState, clubId: string, date: string): void {
  const profile = profileOf(s.league ?? 'kbo'), policy = profile.founding;
  if (policy?.entryFeeFunding !== 'owner-contribution') return;
  const amount = profile.expansion.entryFee, recipients = Object.keys(policy.baseLeagues).sort();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
    !Number.isFinite(amount) || amount < 0 || !s.teams.some(team => team.id === clubId) || recipients.includes(clubId) ||
    recipients.length !== 30 || recipients.some(id => !s.teams.some(team => team.id === id))) throw new Error('Invalid owner-funded entry context');
  const receipt: ProfileEntryFundingReceipt = { date, clubId, amount, source: 'owner-contribution', operatingCashCharge: 0,
    allocation: { recipients, numerator: amount, denominator: recipients.length, bookedAsIncome: false } };
  const previous = s.profileEntryFunding?.[clubId];
  if (previous) {
    if (JSON.stringify(previous) !== JSON.stringify(receipt)) throw new Error('Entry funding receipt cannot be rewritten');
    return;
  }
  if (s.user?.teamId === clubId) {
    const year = Number(date.slice(0, 4));
    s.user.ledger.push({ year, label: k('port.mlb.ownerEntryContribution'), amount, capital: true },
      { year, label: k('league.expansion.foundClub.b77f9a73'), amount: -amount, capital: true });
    // The owner pays the fee directly; the two capital entries have no operating cash movement.
  }
  (s.profileEntryFunding ??= {})[clubId] = receipt;
}
