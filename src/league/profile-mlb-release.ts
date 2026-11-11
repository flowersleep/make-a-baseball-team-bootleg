import type { Contract, Player } from '../model/types';
import { k } from '../i18n';
import type { LeagueState } from './state';
import { addCalendarDays, profileAcquisitionDate } from './profile-calendar';
import { profileCashDate } from './profile-cash-calendar';
import { type ProfileCashPayment } from './profile-cash-book';
import { confirmProfileCashObligations } from './profile-cash-obligations';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import { syncProfileCashMirror } from './profile-cash-state';
import { profileContractTermProblem, requireProfileContractTerm } from './profile-contract-term';
import { profileFixedMajorPayCalendar } from './profile-major-payroll';
import { majorRosterLimits, majorRosterProblemText } from './profile-major-roster';
import { designateProfileMlbPlayers, pendingMlbDfa } from './profile-mlb-dfa';
import { noteMove } from './moves';
import { removeFromRoster } from './offseason';

export interface ProfileMlbRelease {
  id: string; playerId: string; clubId: string; releasedOn: string;
  contract: Contract; payments: ProfileCashPayment[];
}

/** Reuse the common game's remaining-season/guaranteed-year protection. P15 uses
 * the actual salary calendar; re-employment offsets and negotiated buyouts are omitted. */
export function profileMlbReleasePayments(_s: LeagueState, p: Player, date: string): ProfileCashPayment[] {
  const contract = p.contract;
  if (!contract || contract.major?.kind !== 'major' || !p.teamId) return [];
  const term = requireProfileContractTerm(contract), year = Number(date.slice(0, 4));
  const result: ProfileCashPayment[] = [];
  for (const salary of term.salaries) {
    if (salary.season < year || salary.season > year && !contract.major.majorSalaryGuaranteed) continue;
    const calendar = profileFixedMajorPayCalendar(salary.season);
    const from = date > calendar.majorOpening ? date : calendar.majorOpening;
    if (from > calendar.majorClosing) continue;
    const denominator = (Date.parse(calendar.majorClosing) - Date.parse(calendar.majorOpening)) / 86_400_000 + 1;
    let days = 0, allocated = 0;
    for (let day = from; day <= calendar.majorClosing; day = addCalendarDays(day, 1)) {
      days++;
      if (!profileCashDate(day).payday && day !== calendar.majorClosing) continue;
      const through = Math.round(salary.amount * 100_000 * days / denominator);
      const due = profileCashDate(day).payday ? day : profileCashDate(day).monthEnd;
      if (through > allocated) result.push({ id: `release:${p.teamId}:${p.id}:${date}:${due}`, kind: 'payment',
        basis: 'actual', category: 'release-salary', evidenceRef: `released-contract:${p.id}:${date}`,
        accountingYear: salary.season, date: due, fromClubId: p.teamId, admission: 'obligation', amountCents: through - allocated });
      allocated = through;
    }
  }
  return result;
}

export function profileMlbReleaseCost(s: LeagueState, p: Player) {
  const date = profileAcquisitionDate(s), payments = profileMlbReleasePayments(s, p, date);
  const byYear = new Map<number, number>();
  for (const payment of payments) byYear.set(payment.accountingYear, (byYear.get(payment.accountingYear) ?? 0) + payment.amountCents);
  return { now: (byYear.get(s.year) ?? 0) / 100_000,
    later: [...byYear].filter(([year]) => year > s.year).map(([season, cents]) => ({ season, amount: cents / 100_000 })) };
}

export function profileMlbReleaseProblem(s: LeagueState, p: Player): string | null {
  const date = profileAcquisitionDate(s), hold = s.profileMlbRule5Holds?.[p.id];
  if (s.pending || pendingMlbDfa(s, p.id)) return majorRosterProblemText({ kind: 'unavailable' });
  if (hold && !hold.restrictionEndedOn && hold.to === p.teamId) return k('port.mlb.release.rule5');
  const active = s.rosters[p.teamId!]?.active ?? [], limit = majorRosterLimits(s, date)!;
  if ((s.phase === 'regular' || s.phase === 'postseason') && active.includes(p.id) && active.length <= limit.minimum)
    return majorRosterProblemText({ kind: 'incomplete', maximum: limit.minimum });
  return null;
}

/** Called after release waivers clear, or immediately for an ordinary non-40 minor player. */
export function finishProfileMlbRelease(s: LeagueState, p: Player, date: string): void {
  if (!p.teamId || !p.contract || !s.profileCash) throw new Error('MLB release requires the owned contract and actual cash');
  const clubId = p.teamId, payments = profileMlbReleasePayments(s, p, date);
  const record: ProfileMlbRelease = { id: `release:${clubId}:${p.id}:${date}`, playerId: p.id, clubId,
    releasedOn: date, contract: structuredClone(p.contract), payments };
  if (s.profileMlbReleases?.some(row => row.id === record.id)) throw new Error('Duplicate MLB release');
  // Validate/record future obligations before removing the contract. Already accrued wages
  // and existing bonus installments remain in their original books and are never added again.
  if (payments.length) {
    const runtime = s.profileCash, cash = runtime.cash, key = `${date.slice(0, 7)}:${clubId}`;
    const staged = { ...runtime, cash: { ...cash, clubs: { ...cash.clubs }, operations: { ...cash.operations }, reservations: { ...cash.reservations } },
      months: { ...runtime.months, ...(runtime.months[key] ? { [key]: { ...runtime.months[key]! } } : {}) } };
    confirmProfileCashObligations(staged, date, payments.filter(row => row.date > date));
    for (const payment of payments.filter(row => row.date === date)) applyProfileRuntimePayment(staged, payment);
    Object.assign(runtime, staged);
  }
  (s.profileMlbReleases ??= []).push(record);
  if (s.user?.teamId === clubId) {
    const totals = new Map<number, number>();
    for (const payment of payments) totals.set(payment.accountingYear, (totals.get(payment.accountingYear) ?? 0) + payment.amountCents);
    for (const [season, cents] of totals) (s.user.deadMoney ??= []).push({ season, amount: cents / 100_000,
      label: k('league.trade.releasePlayer.label.9f76e5f8', { name: p.name }), id: p.id });
  }
  noteMove(s, p, 'release', clubId, null, undefined, date);
  removeFromRoster(s, p);
  p.teamId = null; p.contract = null; p.status = 'freeAgent';
  if (!(s.pool ??= []).includes(p.id)) s.pool.push(p.id);
  syncProfileCashMirror(s);
}

export function requestProfileMlbRelease(s: LeagueState, p: Player): void {
  const date = profileAcquisitionDate(s);
  if (s.majorRoster?.reserve[p.teamId!]?.includes(p.id)) designateProfileMlbPlayers(s, p.teamId!, date, [p], 'release');
  else finishProfileMlbRelease(s, p, date);
}

/** The released agreement survives save/load; its remaining installments must still
 * be either confirmed liabilities or paid/unpaid receipts in the ordinary cash book. */
export function profileMlbReleaseBookProblem(s: LeagueState): string | null {
  try {
    if (s.profileMlbReleases === undefined) return null;
    if (!Array.isArray(s.profileMlbReleases) || !s.profileCash) throw new Error('Invalid MLB releases');
    const seen = new Set<string>();
    for (const row of s.profileMlbReleases) {
      profileCashDate(row.releasedOn);
      if (row.id !== `release:${row.clubId}:${row.playerId}:${row.releasedOn}` || seen.has(row.id) ||
          !s.profileCash.cash.clubs[row.clubId] || row.contract.teamId !== row.clubId ||
          row.releasedOn < s.profileCash.openedOn || row.releasedOn > (s.profileCash.through ? addCalendarDays(s.profileCash.through, 1) : s.profileCash.openedOn) ||
          profileContractTermProblem(row.contract)) throw new Error('Invalid released contract');
      seen.add(row.id);
      const expected = profileMlbReleasePayments(s, { id: row.playerId, teamId: row.clubId, contract: row.contract } as Player, row.releasedOn);
      if (JSON.stringify(expected) !== JSON.stringify(row.payments)) throw new Error('Released salary schedule differs from its contract');
      for (const payment of row.payments) {
        const saved = s.profileCash.cash.operations[payment.id]?.request ?? s.profileCash.confirmedObligations?.[payment.id]?.payment;
        if (!saved || Object.entries(payment).some(([key, value]) => (saved as unknown as Record<string, unknown>)[key] !== value))
          throw new Error('Released salary obligation is missing or inconsistent');
      }
    }
    return null;
  } catch (error) { return error instanceof Error ? error.message : 'Invalid MLB release book'; }
}
