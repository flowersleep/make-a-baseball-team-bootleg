import type { LeagueState } from './state';
import { prepareProfileCash, type ProfileCashBook, type ProfileCashPayment } from './profile-cash-book';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import { syncProfileCashMirror } from './profile-cash-state';
import { assertMlbLedger, ledgerPicks, signMlbLedgerPick, terminalMlbLedgerPick, type MlbDraftLedger, type MlbLedgerValidationBatch } from './profile-mlb-draft-ledger';
import { assessMlbLedgerPool, recordMlbLedgerAssessmentPayment } from './profile-mlb-draft-ledger-settlement';
import type { MlbDraftCashReceiptReference, MlbLedgerAssessment, VerifiedMlbDraftPayment } from './profile-mlb-draft-ledger-types';

type Purpose = MlbDraftCashReceiptReference['purpose'];

function draftCashRequest(
  purpose: Purpose, sourceId: string, teamId: string, draftYear: number, date: string, amountCents: number,
): ProfileCashPayment {
  return {
    id: `${purpose}:${sourceId}`, category: purpose, evidenceRef: sourceId, basis: 'actual', kind: 'payment',
    fromClubId: teamId, date, draftYear, accountingYear: Number(date.slice(0, 4)), amountCents,
    admission: purpose === 'draft-signing-bonus' ? 'elective' : 'obligation',
  };
}

function verifiedDraftPayment(cash: ProfileCashBook, request: ProfileCashPayment, paidOn: string): VerifiedMlbDraftPayment {
  // Paid receipts in this book are immutable. Their identity does not change when unrelated
  // operations increase the book's revision or when the next calendar year begins.
  return {
    cashBookId: cash.id, cashReceiptId: request.id, cashRevision: `paid:${paidOn}:${request.id}`,
    purpose: request.category as Purpose, sourceId: request.evidenceRef, draftYear: request.draftYear!,
    teamId: request.fromClubId!, paidOn, calendarYear: Number(paidOn.slice(0, 4)), amountCents: request.amountCents,
  } as VerifiedMlbDraftPayment;
}

function readDraftPayment(cash: ProfileCashBook, request: ProfileCashPayment): VerifiedMlbDraftPayment | undefined {
  const receipt = cash.operations[request.id];
  if (!receipt) return undefined;
  const row = receipt.request;
  if (row.kind !== 'payment' || row.basis !== request.basis || row.id !== request.id ||
      row.category !== request.category || row.evidenceRef !== request.evidenceRef || row.draftYear !== request.draftYear ||
      row.fromClubId !== request.fromClubId || row.toClubId || row.date !== request.date ||
      row.accountingYear !== request.accountingYear || row.amountCents !== request.amountCents ||
      row.admission !== request.admission || row.consumeReservationIds?.length) throw new Error('Draft cash receipt contradicts its source');
  if (receipt.status === 'unpaid' && request.admission === 'obligation') return undefined;
  if (receipt.status !== 'paid' || !receipt.paidOn || receipt.paidCents !== request.amountCents) throw new Error('Draft cash receipt is not paid');
  return verifiedDraftPayment(cash, request, receipt.paidOn);
}

/** Verify a fresh, payable debit and build the selection update before changing either book. The
 * caller commits player/contract ownership after both checks, without an asynchronous boundary. */
export function recordProfileDraftSigning(
  s: LeagueState, pickId: string, playerId: string, teamId: string, draftYear: number, date: string, bonusUSD: number, batch?: MlbLedgerValidationBatch,
): void {
  const book = s.profileMlbDraftLedger, runtime = s.profileCash;
  if (!book || !runtime) throw new Error('MLB signing needs the draft and actual cash books');
  const signingReceiptId = `signed:${pickId}`;
  const request = draftCashRequest('draft-signing-bonus', signingReceiptId, teamId, draftYear, date, bonusUSD * 100);
  const prepared = prepareProfileCash(runtime.cash, request);
  if (prepared.outcome !== 'paid') throw new Error('MLB signing needs a fresh cash debit');
  const next = signMlbLedgerPick(book, pickId, {
    playerId, signingReceiptId, payrollPlanId: `draft-payroll:${pickId}`, signedOn: date, paidBonusUSD: bonusUSD,
    payment: verifiedDraftPayment(runtime.cash, request, prepared.processedOn),
  }, batch);
  applyProfileRuntimePayment(runtime, request);
  s.profileMlbDraftLedger = next;
}

function feeRequest(assessment: MlbLedgerAssessment): ProfileCashPayment {
  return draftCashRequest('draft-overage-fee', assessment.id, assessment.teamId, assessment.draftYear,
    assessment.assessedOn, assessment.result.overageFeeCents);
}

/** Once a draft is terminal, the assessment establishes the future forfeiture even if the
 * club's fee remains unpaid. Early signing totals cannot finalize a still-held selection. */
export function settleProfileDraftPools(s: LeagueState, date: string): void {
  const runtime = s.profileCash;
  let book = s.profileMlbDraftLedger;
  if (!runtime || !book) return;
  for (const plan of Object.values(book.years)) {
    if (Object.keys(plan.assessments).length === plan.request.baseOrder.length ||
        plan.order.some(id => !terminalMlbLedgerPick(plan.picks[id]!))) continue;
    for (const teamId of plan.request.baseOrder) {
      if (plan.assessments[teamId]) continue;
      book = assessMlbLedgerPool(book, plan.year, teamId, date);
      const assessment = book.years[plan.year]!.assessments[teamId]!;
      if (assessment.result.overageFeeCents) {
        const request = feeRequest(assessment);
        applyProfileRuntimePayment(runtime, request);
        if (teamId === s.user?.teamId) syncProfileCashMirror(s);
        const payment = readDraftPayment(runtime.cash, request);
        if (payment) book = recordMlbLedgerAssessmentPayment(book, assessment.id, payment);
      }
      s.profileMlbDraftLedger = book;
    }
  }
}

export function syncProfileDraftFeePayments(s: LeagueState): void {
  let book = s.profileMlbDraftLedger;
  const cash = s.profileCash?.cash;
  if (!book || !cash) return;
  for (const plan of Object.values(book.years)) for (const assessment of Object.values(plan.assessments)) {
    if (!assessment.result.overageFeeCents || assessment.payment) continue;
    const payment = readDraftPayment(cash, feeRequest(assessment));
    if (payment) book = recordMlbLedgerAssessmentPayment(book, assessment.id, payment);
  }
  s.profileMlbDraftLedger = book;
}

export function profileDraftCashProblem(book: MlbDraftLedger, cash: ProfileCashBook): string | null {
  try {
    assertMlbLedger(book);
    const ids = new Set<string>();
    const verify = (request: ProfileCashPayment, saved: MlbDraftCashReceiptReference | null) => {
      const expected = readDraftPayment(cash, request);
      if (ids.has(request.id) || !cash.operations[request.id] || !!saved !== !!expected ||
          (expected && Object.keys(expected).some(key => expected[key as keyof typeof expected] !== saved?.[key as keyof typeof saved]))) {
        throw new Error('Saved draft payment differs from the cash book');
      }
      ids.add(request.id);
    };
    for (const pick of ledgerPicks(book)) if (pick.outcome.status === 'signed') {
      const sign = pick.outcome.signing;
      verify(draftCashRequest('draft-signing-bonus', sign.signingReceiptId, pick.teamId, pick.draftYear,
        sign.signedOn, sign.paidBonusUSD * 100), sign.payment);
    }
    for (const plan of Object.values(book.years)) for (const assessment of Object.values(plan.assessments)) {
      if (assessment.result.overageFeeCents) verify(feeRequest(assessment), assessment.payment);
      else if (assessment.payment) throw new Error('Saved draft has a payment without a fee');
    }
    if (Object.values(cash.operations).some(({ request }) => request.kind === 'payment' &&
        (request.category === 'draft-signing-bonus' || request.category === 'draft-overage-fee') && !ids.has(request.id))) {
      throw new Error('Saved cash book contains an orphan draft payment');
    }
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Malformed draft cash evidence';
  }
}
