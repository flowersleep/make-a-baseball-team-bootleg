import { evaluateFinalMlbDraftPool, type MlbAssignedDraftPoolPick, type MlbFinalDraftPoolResult } from '../rules/profiles/mlb-draft-pool';
import { assertMlbLedger, copyMlbPayment, ledgerDate, ledgerError, ledgerId, ledgerSame, ledgerYear, mlbAssessmentId, mlbForfeitureId, requireUnusedMlbPayment, terminalMlbLedgerPick, ownMlbLedgerValue } from './profile-mlb-draft-ledger';
import type { MlbDraftLedger, MlbLedgerAssessment, MlbLedgerForfeiture, VerifiedMlbDraftPayment } from './profile-mlb-draft-ledger-types';

/** Pure final assessment. The entire draft must be terminal: a currently unselected club or a held
 * right cannot disappear from the pool merely because its current bonus is zero/unknown. */
export function assessMlbLedgerPool(book: MlbDraftLedger, year: number, teamId: string, date: string): MlbDraftLedger {
  assertMlbLedger(book);
  if (!ledgerYear(year) || !ledgerId(teamId) || !ledgerDate(date)) ledgerError('assessment request');
  const plan = book.years[year];
  if (!plan || !plan.request.baseOrder.includes(teamId)) ledgerError('assessment club');
  if (plan.order.some(id => !terminalMlbLedgerPick(plan.picks[id]!))) ledgerError('incomplete final draft outcomes');
  const assignedPicks: MlbAssignedDraftPoolPick[] = [], results: MlbFinalDraftPoolResult[] = [], sources: MlbLedgerAssessment['sources'] = [];
  for (const pick of plan.order.map(id => plan.picks[id]!)) {
    const o = pick.outcome;
    if (o.status === 'scheduled' || o.status === 'selected') ledgerError('incomplete final draft outcome');
    const endedOn = o.status === 'signed' ? o.signing.signedOn : o.resolvedOn;
    if (!ledgerDate(endedOn) || endedOn > date) ledgerError('assessment before final outcome');
    if (pick.teamId !== teamId) continue;
    assignedPicks.push({ pickId: pick.pickId, overall: pick.overall, round: pick.round, slotUSD: pick.slotUSD });
    if (o.status === 'signed') {
      results.push({ pickId: pick.pickId, status: 'signed', actualBonusUSD: o.signing.paidBonusUSD });
      sources.push({ pickId: pick.pickId, status: 'signed', signingReceiptId: o.signing.signingReceiptId });
    } else {
      results.push({ pickId: pick.pickId, status: o.status === 'passed' ? 'passed' : 'unsigned' });
      sources.push({ pickId: pick.pickId, status: o.status });
    }
  }
  const result = evaluateFinalMlbDraftPool({ assignedPicks, results, rounds: plan.request.policy?.rounds }), id = mlbAssessmentId(year, teamId);
  const existing = ownMlbLedgerValue(plan.assessments, teamId);
  if (existing) {
    if (existing.id !== id || existing.assessedOn !== date || existing.policyVersion !== plan.request.policyVersion ||
        !ledgerSame(existing.result, result) || !ledgerSame(existing.sources, sources)) ledgerError('conflicting assessment replay');
    return book;
  }
  if (book.years[year + 1]) ledgerError('assessment cannot change an already registered next plan');
  const assessment: MlbLedgerAssessment = { id, draftYear: year, teamId, policyVersion: plan.request.policyVersion, assessedOn: date, sources, result, payment: null };
  const next: MlbDraftLedger = { ...book, years: { ...book.years, [year]: { ...plan, assessments: { ...plan.assessments, [teamId]: assessment } } }, forfeitures: { ...book.forfeitures } };
  // The assessment, not payment, establishes >5% forfeiture. Unpaid does not mean no penalty.
  if (result.nextDraftOrdinaryFirstRoundForfeitures === 1) {
    if (!ledgerYear(year + 1)) ledgerError('forfeiture target year');
    const right: MlbLedgerForfeiture = { id: mlbForfeitureId(id), assessmentReceiptId: id, sourceDraftYear: year, targetYear: year + 1, teamId, round: 1 };
    if (ownMlbLedgerValue(next.forfeitures, right.id) && !ledgerSame(next.forfeitures[right.id], right)) ledgerError('conflicting assessment forfeiture');
    next.forfeitures[right.id] = right;
  }
  return next;
}

/** Receipt recording only: no debit or paid date is fabricated. Whether an unpaid liability blocks
 * real game advancement belongs to the future cash/runtime admission layer, not pick ordering. */
export function recordMlbLedgerAssessmentPayment(book: MlbDraftLedger, assessmentId: string, verified: VerifiedMlbDraftPayment): MlbDraftLedger {
  assertMlbLedger(book);
  if (!ledgerId(assessmentId)) ledgerError('assessment ID');
  const found = Object.values(book.years).flatMap(year => Object.values(year.assessments)).filter(assessment => assessment.id === assessmentId);
  if (found.length !== 1) ledgerError('unknown or duplicate assessment');
  const assessment = found[0]!, payment = copyMlbPayment(verified);
  if (payment.purpose !== 'draft-overage-fee' || payment.sourceId !== assessment.id || payment.draftYear !== assessment.draftYear ||
      payment.teamId !== assessment.teamId || payment.paidOn < assessment.assessedOn || payment.amountCents !== assessment.result.overageFeeCents) ledgerError('assessment payment mismatch');
  if (assessment.payment) {
    if (!ledgerSame(assessment.payment, payment)) ledgerError('conflicting assessment payment replay');
    return book;
  }
  requireUnusedMlbPayment(book, payment);
  const plan = book.years[assessment.draftYear]!;
  return { ...book, years: { ...book.years, [assessment.draftYear]: { ...plan, assessments: { ...plan.assessments, [assessment.teamId]: { ...assessment, payment } } } } };
}
