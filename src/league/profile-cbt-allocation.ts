import { addCalendarDays } from './profile-calendar';
import { validProfileCivilDate } from './profile-civil-date';
import type { ProfileCbtAssessmentRow } from './profile-major-finance';
import { add, amountRational, cbtAmount, multiply, rational, requireMlbCbtValuation,
  type MlbCbtValuation } from './profile-contract-valuation';

export interface ProfileCbtOwnershipInterval { clubId: string; from: string; through: string }

/** Approved 2026-11-08 A rule: preserve the original annual AAV/option valuation,
 * allocate this year's charge by actual ownership days, and do no past-club true-up.
 * This is a game simplification, not the CBA's full assignment accounting. */
export function allocateProfileCbtYear(value: MlbCbtValuation, year: number,
  calendar: { opening: string; closing: string }, ownership: readonly ProfileCbtOwnershipInterval[]): ProfileCbtAssessmentRow[] {
  requireMlbCbtValuation(value);
  if (value.basis !== 'actual' || !Number.isSafeInteger(year) || !validProfileCivilDate(calendar.opening) ||
      !validProfileCivilDate(calendar.closing) || calendar.opening > calendar.closing ||
      !calendar.opening.startsWith(`${year}-`) || !calendar.closing.startsWith(`${year}-`)) throw new Error('CBT allocation requires an actual season');
  const charge = value.years.find(row => row.season === year);
  if (!charge) return [];
  const first = value.agreement.term.signedOn > calendar.opening ? value.agreement.term.signedOn : calendar.opening;
  const sorted = ownership.map(row => ({ ...row })).sort((a, b) => a.from.localeCompare(b.from));
  let expected = first;
  const clubDays = new Map<string, number>();
  for (let index = 0; index < sorted.length; index++) {
    const row = sorted[index]!;
    if (!row.clubId || ['__proto__', 'constructor', 'prototype'].includes(row.clubId) ||
        !validProfileCivilDate(row.from) || !validProfileCivilDate(row.through) || row.from > row.through ||
        index > 0 && sorted[index - 1]!.through >= row.from) throw new Error('Invalid or overlapping CBT ownership');
    const from = row.from > first ? row.from : first, through = row.through < calendar.closing ? row.through : calendar.closing;
    if (from > through) continue;
    if (from !== expected) throw new Error('CBT ownership has an unobserved day');
    const count = Math.round((Date.parse(through) - Date.parse(from)) / 86_400_000) + 1;
    clubDays.set(row.clubId, (clubDays.get(row.clubId) ?? 0) + count);
    expected = addCalendarDays(through, 1);
  }
  if (expected !== addCalendarDays(calendar.closing, 1)) throw new Error('CBT ownership does not cover the full contractual season');
  const totalDays = [...clubDays.values()].reduce((sum, days) => sum + days, 0);
  const amount = add(amountRational(charge.base), amountRational(charge.valleyCharge));
  const agreement = value.agreement;
  return [...clubDays].map(([clubId, days]) => ({
    id: `cbt:${agreement.agreementId}:${year}:${clubId}`, playerId: agreement.playerId, clubId, year,
    amount: cbtAmount(multiply(amount, rational(BigInt(days), BigInt(totalDays)))).amount,
    basis: 'contract-aav', evidenceId: `cbt-ownership:${agreement.agreementId}:${year}`,
  }));
}
