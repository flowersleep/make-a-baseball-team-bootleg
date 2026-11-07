import type { Contract } from '../model/types';
import type { LeagueState } from './state';
import { profileOf } from '../rules/profile';
import type { LeagueCompetitiveBalanceTaxPolicy } from '../rules/profiles/mlb-rules';
import { addCalendarDays, profileAcquisitionDate } from './profile-calendar';
import { requireProfileContractTerm } from './profile-contract-term';
import { profileFixedMajorPayCalendar } from './profile-major-payroll';
import { valueMlbCbtAgreement } from './profile-contract-valuation';
import { assessProfileCbt, type ProfileCbtAssessmentRow, type ProfileCbtReceipt } from './profile-major-finance';
import { confirmProfileCashObligations } from './profile-cash-obligations';
import { profileNativeToCashCents, type ProfileCashPayment } from './profile-cash-book';
import type { ProfilePayrollAccrualSegment } from './profile-payroll-accrual';

export interface ProfileAnnualCbt {
  year: number; assessedOn: string; clubCount: number; policy: LeagueCompetitiveBalanceTaxPolicy;
  previous: Record<string, number>; rows: ProfileCbtAssessmentRow[]; receipts: ProfileCbtReceipt[];
}
const days = (from: string, through: string) => Math.max(0, (Date.parse(through) - Date.parse(from)) / 86_400_000 + 1);
const reference = (id: string, contract: Contract) => {
  const term = requireProfileContractTerm(contract);
  return `${id}:${term.signedOn}:${term.firstSeason}:${term.lastSeason}`;
};

/** One annual calculation from existing contracts and payroll intervals. There is no
 * new daily contract ledger, user tax form, historical true-up, or payroll cash mutation. */
export function profileAnnualCbtRows(s: LeagueState, year: number): ProfileCbtAssessmentRow[] {
  const payroll = s.profileCash?.payroll[year];
  if (!payroll) throw new Error('Annual CBT requires the recorded salary year');
  const calendar = profileFixedMajorPayCalendar(year), rows: ProfileCbtAssessmentRow[] = [];
  const contracts = new Map<string, { playerId: string; contract: Contract; release?: NonNullable<LeagueState['profileMlbReleases']>[number] }>();
  for (const p of Object.values(s.players)) if (p.contract?.major?.majorSalaryGuaranteed)
    contracts.set(reference(p.id, p.contract), { playerId: p.id, contract: p.contract });
  for (const release of s.profileMlbReleases ?? []) if (release.contract.major?.majorSalaryGuaranteed)
    contracts.set(reference(release.playerId, release.contract), { playerId: release.playerId, contract: release.contract, release });
  const guaranteed = new Map<string, ProfilePayrollAccrualSegment[]>();
  const add = (id: string, playerId: string, clubId: string, amount: number, basis: ProfileCbtAssessmentRow['basis'], evidenceId: string) => {
    if (amount > 0) rows.push({ id, playerId, clubId, year, amount, basis, evidenceId });
  };
  for (const [playerId, player] of Object.entries(payroll.players)) {
    const actual = new Map<string, number>();
    for (const segment of player.segments) {
      const a = segment.assignment;
      if (a.contractKind !== 'major') continue;
      if (a.majorSalaryGuaranteed) {
        const list = guaranteed.get(a.contractRef) ?? [];
        list.push(segment); guaranteed.set(a.contractRef, list);
      } else for (const allocation of segment.allocations ?? [{ clubId: a.teamId, dailyNative: segment.dailyNative }])
        actual.set(allocation.clubId, (actual.get(allocation.clubId) ?? 0) + allocation.dailyNative * days(segment.from, segment.through));
    }
    for (const [club, amount] of actual) add(`cbt:earned:${year}:${playerId}:${club}`, playerId, club, amount, 'minor-base-pay', `payroll:${year}:${playerId}`);
  }
  for (const [ref, entry] of contracts) {
    const term = requireProfileContractTerm(entry.contract);
    if (year < term.firstSeason || year > term.lastSeason) continue;
    const segments = guaranteed.get(ref) ?? [], ownership = new Map<string, number>();
    for (const segment of segments) {
      const from = segment.from < calendar.majorOpening ? calendar.majorOpening : segment.from;
      const through = segment.through > calendar.majorClosing ? calendar.majorClosing : segment.through;
      ownership.set(segment.assignment.teamId, (ownership.get(segment.assignment.teamId) ?? 0) + days(from, through));
    }
    const release = entry.release;
    if (release && release.releasedOn <= calendar.majorClosing) {
      const from = release.releasedOn > calendar.majorOpening ? release.releasedOn : calendar.majorOpening;
      ownership.set(release.clubId, (ownership.get(release.clubId) ?? 0) + days(from, calendar.majorClosing));
    }
    if (!ownership.size) continue;
    const first = profileFixedMajorPayCalendar(term.firstSeason);
    const late = term.signedOn > first.majorOpening;
    const firstDays = days(late ? term.signedOn : first.majorOpening, first.majorClosing);
    const extra = entry.contract.fa?.extra;
    let annual: number;
    if (late && term.salaries.length === 1 && !extra) {
      // The common pool offers one annual rate; its first partial season is charged
      // on the same paid-day fraction as wages, without a separate negotiation flow.
      annual = term.salaries[0]!.amount * firstDays / days(first.majorOpening, first.majorClosing) + term.signingBonus;
    } else {
      // Shared contract arithmetic can retain binary floating-point dust. Use the
      // annual consumer's cent rounding without rewriting the negotiated contract.
      const money = (amount: number) => profileNativeToCashCents(Math.round(amount * 100_000) / 100_000) / 100_000;
      const valuedTerm = { ...term, salaries: term.salaries.map(row => ({ ...row, amount: money(row.amount) })),
        signingBonus: money(term.signingBonus) };
      const value = valueMlbCbtAgreement({ basis: 'explicit-agreement', salaryKind: 'guaranteed-major', agreementId: ref,
        playerId: entry.playerId, clubId: segments[0]?.assignment.teamId ?? release!.clubId, term: valuedTerm,
        ...(extra ? { option: { id: `${ref}:option`, holder: extra.holder, buyout: 0 as const, buyoutBasis: 'shared-extra-no-buyout' as const,
          salaries: Array.from({ length: extra.years }, (_, i) => ({ season: term.lastSeason + 1 + i, amount: money(extra.annual) })) } } : {}) },
      { calendarId: `profile:${term.firstSeason}`, opening: first.majorOpening, closing: first.majorClosing,
        coverage: late ? { kind: 'paid-days', basis: 'actual', paidBaseDays: firstDays, evidenceId: `contract-pay-calendar:${ref}` } : { kind: 'full-season' } });
      const charge = value.years.find(row => row.season === year)!;
      annual = charge.base.amount + charge.valleyCharge.amount;
    }
    const coverage = days(term.signedOn > calendar.majorOpening ? term.signedOn : calendar.majorOpening, calendar.majorClosing);
    for (const [club, ownDays] of ownership) add(`cbt:aav:${ref}:${year}:${club}`, entry.playerId, club,
      annual * ownDays / coverage, release ? 'retained-obligation' : 'contract-aav', `contract-payroll:${ref}:${year}`);
    guaranteed.delete(ref);
  }
  // A voluntarily retired/expired agreement can be absent from current contracts.
  // Its observed salary remains a charge; do not invent a missing future guarantee.
  for (const [ref, segments] of guaranteed) for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]!;
    add(`cbt:closed:${ref}:${year}:${i}`, segment.assignment.playerId, segment.assignment.teamId,
      segment.dailyNative * days(segment.from, segment.through), 'minor-base-pay', `payroll:${year}:${segment.assignment.playerId}`);
  }
  for (const release of s.profileMlbReleases ?? []) if (!release.contract.major?.majorSalaryGuaranteed) {
    const amount = release.payments.filter(payment => payment.accountingYear === year).reduce((sum, payment) => sum + payment.amountCents, 0) / 100_000;
    add(`cbt:${release.id}:${year}`, release.playerId, release.clubId, amount, 'retained-obligation', release.id);
  }
  for (const receipt of Object.values(s.profileCash!.cash.operations)) {
    const r = receipt.request;
    if (r.kind === 'payment' && r.category === 'fa-incentive' && r.accountingYear === year && r.fromClubId)
      add(`cbt:${r.id}`, r.id, r.fromClubId, r.amountCents / 100_000, 'contract-aav', r.evidenceRef);
  }
  return rows;
}

export function settleProfileAnnualCbt(s: LeagueState): void {
  if (s.league !== 'mlb' || !s.profileCash || s.profileHistory?.kind === 'fast' || s.profileAnnualCbt?.[s.year]) return;
  const year = s.year, date = profileAcquisitionDate(s), previous: Record<string, number> = {};
  const policy = profileOf('mlb').competitiveBalanceTax!;
  const rows = profileAnnualCbtRows(s, year), receipts: ProfileCbtReceipt[] = [];
  for (const team of s.teams) {
    previous[team.id] = s.profileAnnualCbt?.[year - 1]?.receipts.find(row => row.clubId === team.id)?.consecutiveOverages ??
      s.profileFinanceEstimates?.seasons.find(row => row.year === year - 1 && row.clubId === team.id)?.cbt.consecutiveOverages ?? 0;
    receipts.push(assessProfileCbt(policy, year, team.id, s.teams.length, rows, previous[team.id]!));
  }
  const payments: ProfileCashPayment[] = receipts.filter(row => row.tax > 0).map(row => ({ id: `cbt-payment:${year}:${row.clubId}`,
    kind: 'payment', basis: 'actual', date: `${year + 1}-01-21`, accountingYear: year, category: 'competitive-balance-tax',
    evidenceRef: `annual-cbt:${year}:${row.clubId}`, fromClubId: row.clubId, admission: 'obligation', amountCents: profileNativeToCashCents(row.tax) }));
  confirmProfileCashObligations(s.profileCash, date, payments);
  (s.profileAnnualCbt ??= {})[year] = { year, assessedOn: date, clubCount: s.teams.length,
    policy: structuredClone(policy), previous, rows, receipts };
}

export function profileAnnualCbtProblem(s: LeagueState): string | null {
  try {
    for (const [year, book] of Object.entries(s.profileAnnualCbt ?? {})) {
      if (book.year !== Number(year) || !s.profileCash || book.assessedOn > addCalendarDays(s.profileCash.through ?? s.profileCash.openedOn, 1) ||
          book.receipts.length !== book.clubCount || new Set(book.receipts.map(row => row.clubId)).size !== book.clubCount) throw new Error('Invalid annual CBT statement');
      for (const receipt of book.receipts) {
        const expected = assessProfileCbt(book.policy, book.year, receipt.clubId, book.clubCount, book.rows, book.previous[receipt.clubId]!);
        if (JSON.stringify(expected) !== JSON.stringify(receipt)) throw new Error('Annual CBT calculation differs from its statement');
        if (!receipt.tax) continue;
        const id = `cbt-payment:${year}:${receipt.clubId}`;
        const payment = s.profileCash.cash.operations[id]?.request ?? s.profileCash.confirmedObligations?.[id]?.payment;
        if (payment?.kind !== 'payment' || payment.category !== 'competitive-balance-tax' || payment.fromClubId !== receipt.clubId ||
            payment.date !== `${book.year + 1}-01-21` || payment.amountCents !== profileNativeToCashCents(receipt.tax)) throw new Error('Missing annual CBT payment obligation');
      }
    }
    return null;
  } catch (error) { return error instanceof Error ? error.message : 'Invalid annual CBT'; }
}
