import { assembleMlbDraftEntitlements } from '../rules/profiles/mlb-draft-entitlements';
import { mlbDraftSlot } from '../rules/profiles/mlb-draft';
import { mlbDraftRoundDate } from '../rules/profiles/mlb-calendar';
import type { MlbDraftCashReceiptReference, MlbDraftLedger, MlbLedgerCompensation, MlbLedgerPick, MlbLedgerPlanRequest, MlbLedgerSelection, MlbLedgerSigning, MlbLedgerYear, MlbLedgerOutcome, VerifiedMlbDraftPayment } from './profile-mlb-draft-ledger-types';
export type * from './profile-mlb-draft-ledger-types';

export function ledgerError(detail: string): never { throw new Error(`Invalid MLB draft ledger: ${detail}`); }
export const ledgerId = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
export const ledgerYear = (year: unknown): year is number => Number.isSafeInteger(year) && (year as number) >= 1 && (year as number) <= 9999;
const ledgerCivilDates = new Set<string>();
export function ledgerDate(date: unknown): date is string {
  if (typeof date !== 'string') return false;
  if (ledgerCivilDates.has(date)) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !ledgerYear(Number(date.slice(0, 4))) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return false;
  if (ledgerCivilDates.size >= 4_096) ledgerCivilDates.clear();
  ledgerCivilDates.add(date);
  return true;
}
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical((value as Record<string, unknown>)[key])])) : value;
export const ledgerSame = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
export const mlbLedgerPlanId = (year: number) => `mlb-plan:v1:${year}`;
export const mlbCompensationId = (pickId: string) => `mlb-unsigned:v1:${encodeURIComponent(pickId)}`;
export const mlbAssessmentId = (year: number, teamId: string) => `mlb-assessment:v1:${year}:${encodeURIComponent(teamId)}`;
export const mlbForfeitureId = (assessmentId: string) => `mlb-forfeit:v1:${encodeURIComponent(assessmentId)}`;

export function emptyMlbDraftLedger(): MlbDraftLedger {
  return { version: 1, years: {}, compensations: {}, forfeitures: {} };
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
export const ownMlbLedgerValue = <T>(map: Record<string, T>, key: string | number): T | undefined => Object.hasOwn(map, key) ? map[key] : undefined;
function assertMlbLedgerShell(book: MlbDraftLedger): void {
  if (!record(book) || !Object.hasOwn(book, 'version') || book.version !== 1 || !Object.hasOwn(book, 'years') || !Object.hasOwn(book, 'compensations') || !Object.hasOwn(book, 'forfeitures') ||
      !record(book.years) || !record(book.compensations) || !record(book.forfeitures)) ledgerError('book shape');
}
function assertMlbLedgerYear(year: MlbLedgerYear, key: string): void {
    if (!year || !ledgerYear(year.year) || key !== String(year.year) || year.basis !== 'live' || year.planId !== mlbLedgerPlanId(year.year) ||
        year.request?.year !== year.year || year.request.basis !== 'live' || !Array.isArray(year.order) || !record(year.picks) || !record(year.assessments) ||
        new Set(year.order).size !== year.order.length || Object.keys(year.picks).length !== year.order.length) ledgerError('year identity');
    const dates = new Map<number, string>();
    for (const [index, id] of year.order.entries()) {
      const pick = ownMlbLedgerValue(year.picks, id);
      if (!pick || pick.pickId !== id || pick.draftYear !== year.year || pick.overall !== index + 1 || !pick.outcome ||
          !['scheduled', 'selected', 'passed', 'signed', 'expired'].includes(pick.outcome.status)) ledgerError('pick identity');
      if (!dates.has(pick.round)) dates.set(pick.round, mlbDraftRoundDate(year.year, pick.round, undefined, year.request.policy?.rounds));
      if (pick.slot !== mlbDraftSlot(pick.overall, pick.round, year.request.policy?.rounds) || pick.slotUSD !== Math.round(pick.slot * 1000) ||
          pick.scheduledOn !== dates.get(pick.round)) ledgerError('pick slot/date');
      const o = pick.outcome;
      if (o.status === 'passed' && o.resolvedOn !== pick.scheduledOn) ledgerError('pass date');
      if (o.status === 'selected' || o.status === 'signed' || o.status === 'expired') {
        if (!ledgerId(o.playerId) || o.selectedOn !== pick.scheduledOn || !ledgerDate(o.expiresOn) || o.expiresOn < o.selectedOn) ledgerError('selected facts');
        if (o.status === 'expired' && (!ledgerDate(o.resolvedOn) || o.resolvedOn <= o.expiresOn)) ledgerError('expired facts');
        if (o.status === 'signed') {
          const sign = o.signing;
          if (!sign || !ledgerId(sign.signingReceiptId) || !ledgerId(sign.payrollPlanId) || !ledgerDate(sign.signedOn) ||
              sign.signedOn < o.selectedOn || sign.signedOn > o.expiresOn || !Number.isSafeInteger(sign.paidBonusUSD) || sign.paidBonusUSD < 0) ledgerError('saved signing facts');
          const pay = copyMlbPayment(sign.payment);
          if (pay.sourceId !== sign.signingReceiptId || pay.purpose !== 'draft-signing-bonus' || pay.teamId !== pick.teamId ||
              pay.draftYear !== pick.draftYear || pay.paidOn !== sign.signedOn || BigInt(pay.amountCents) !== BigInt(sign.paidBonusUSD) * 100n) ledgerError('saved signing payment');
        }
      }
    }
 }

/** Full persisted-book structural validation. Runtime load checks call this once; per-pick events
 * validate their touched year and read-set, without rescanning every prior year's calendar. External
 * cash/academic/save migration checks remain mandatory and are not certified here. */
export function assertMlbLedger(book: MlbDraftLedger): void {
  assertMlbLedgerShell(book);
  for (const [key, year] of Object.entries(book.years)) assertMlbLedgerYear(year, key);
  for (const [id, right] of Object.entries(book.compensations)) {
    const source = book.years[right.sourceDraftYear]?.picks[right.sourcePickId], o = source?.outcome;
    if (!source || o?.status !== 'expired' || id !== right.id || id !== mlbCompensationId(source.pickId) ||
        right.sourceRound !== source.round || ![1, 2].includes(source.round) || right.sourceOverall !== source.overall ||
        right.playerId !== o.playerId || right.recipient !== source.teamId || right.targetYear !== source.draftYear + 1) ledgerError('compensation identity');
    if (right.consumedByPlan && (right.consumedByPlan !== book.years[right.targetYear]?.planId || !book.years[right.targetYear]!.consumedCompensationIds.includes(id))) ledgerError('compensation consumption');
  }
  for (const [id, right] of Object.entries(book.forfeitures)) {
    const source = book.years[right.sourceDraftYear]?.assessments[right.teamId];
    if (!source || id !== right.id || id !== mlbForfeitureId(source.id) || right.assessmentReceiptId !== source.id || right.round !== 1 ||
        right.targetYear !== source.draftYear + 1 || source.result.nextDraftOrdinaryFirstRoundForfeitures !== 1) ledgerError('forfeiture identity');
    if (right.consumedByPlan && (right.consumedByPlan !== book.years[right.targetYear]?.planId || !book.years[right.targetYear]!.consumedForfeitureIds.includes(id))) ledgerError('forfeiture consumption');
  }
}

export function ledgerPicks(book: MlbDraftLedger): MlbLedgerPick[] {
  return Object.values(book.years).flatMap(year => year.order.map(id => year.picks[id]!));
}
/** One synchronous calendar/signing batch. Callers must only replace ledger trees through
 * this module's immutable operations, and discard the batch before returning to UI/save code. */
export interface MlbLedgerValidationBatch { readonly years: WeakSet<MlbLedgerYear> }
export const createMlbLedgerValidationBatch = (): MlbLedgerValidationBatch => ({ years: new WeakSet() });
export function findMlbLedgerPick(book: MlbDraftLedger, pickId: string, batch?: MlbLedgerValidationBatch): MlbLedgerPick {
  assertMlbLedgerShell(book);
  if (!ledgerId(pickId)) ledgerError('pick ID');
  const matched = /^mlb-pick:v1:(\d{1,4}):/.exec(pickId), year = matched ? ownMlbLedgerValue(book.years, matched[1]!) : undefined;
  if (!year) ledgerError('unknown or duplicate pick');
  if (!batch?.years.has(year)) {
    assertMlbLedgerYear(year, String(year.year));
    batch?.years.add(year);
  }
  const pick = ownMlbLedgerValue(year.picks, pickId);
  if (!pick) ledgerError('unknown or duplicate pick');
  return pick;
}
/** Persistent structural update: untouched years, picks and right maps retain identity. Callers
 * treat every returned book as immutable; no shared object is mutated by any operation. */
function withPickOutcome(book: MlbDraftLedger, pick: MlbLedgerPick, outcome: MlbLedgerOutcome, batch?: MlbLedgerValidationBatch): MlbDraftLedger {
  const year = book.years[pick.draftYear]!;
  const next = { ...year, picks: { ...year.picks, [pick.pickId]: { ...pick, outcome } } };
  // Only the validated operation's outcome changes. All other year facts retain identity.
  if (batch?.years.has(year)) batch.years.add(next);
  return { ...book, years: { ...book.years, [pick.draftYear]: next } };
}
export const terminalMlbLedgerPick = (pick: MlbLedgerPick) => ['passed', 'signed', 'expired'].includes(pick.outcome.status);

function verifyCompensationSource(book: MlbDraftLedger, right: MlbLedgerCompensation): void {
  // Plan registration has already validated every year in this book.
  const year = ownMlbLedgerValue(book.years, right.sourceDraftYear);
  const source = year && ownMlbLedgerValue(year.picks, right.sourcePickId);
  if (!source) ledgerError('compensation source');
  const o = source.outcome;
  if (o.status !== 'expired' || right.id !== mlbCompensationId(source.pickId) || right.sourceDraftYear !== source.draftYear || right.sourceOverall !== source.overall ||
      right.sourceRound !== source.round || right.playerId !== o.playerId || right.recipient !== source.teamId || right.targetYear !== source.draftYear + 1) ledgerError('compensation source');
}

/** Register a live order and consume rights together. Nothing is generated for history-only plans.
 * Runtime must supply verified history mode/base lottery and resolve cash obligations before its own commit.
 * Unpaid fees never erase their already-issued forfeiture in this module. */
export function registerMlbLedgerPlan(book: MlbDraftLedger, request: MlbLedgerPlanRequest): MlbDraftLedger {
  assertMlbLedger(book);
  if (!request || !ledgerYear(request.year) || !ledgerId(request.policyVersion) || !ledgerDate(request.registeredOn) ||
      !['history-only', 'live'].includes(request.priorYearBasis) || !['history-only', 'live'].includes(request.basis)) ledgerError('plan request');
  const existing = book.years[request.year];
  if (request.basis === 'history-only') {
    if (existing) ledgerError('live year cannot become history-only');
    return book;
  }
  const previous = book.years[request.year - 1];
  if (request.priorYearBasis === 'history-only' && previous || request.priorYearBasis === 'live' && !previous) ledgerError('prior year basis');
  if (previous) {
    if (previous.order.some(id => !terminalMlbLedgerPick(previous.picks[id]!)) ||
        previous.request.baseOrder.some(id => !ownMlbLedgerValue(previous.assessments, id))) ledgerError('previous live draft is not finally assessed');
    if (Object.values(previous.assessments).some(assessment => assessment.assessedOn > request.registeredOn)) ledgerError('plan precedes prior assessment');
  }
  const planId = mlbLedgerPlanId(request.year);
  const compensations = Object.values(book.compensations).filter(right => right.targetYear === request.year);
  const forfeitures = Object.values(book.forfeitures).filter(right => right.targetYear === request.year);
  for (const right of compensations) {
    verifyCompensationSource(book, right);
    if (right.consumedByPlan && right.consumedByPlan !== planId) ledgerError('compensation already consumed');
  }
  for (const right of forfeitures) {
    const assessment = book.years[right.sourceDraftYear]?.assessments[right.teamId];
    if (!assessment || assessment.id !== right.assessmentReceiptId || assessment.result.nextDraftOrdinaryFirstRoundForfeitures !== 1 || right.id !== mlbForfeitureId(assessment.id)) ledgerError('forfeiture source');
    if (right.consumedByPlan && right.consumedByPlan !== planId) ledgerError('forfeiture already consumed');
  }
  const assembled = assembleMlbDraftEntitlements({ ...request, compensations, forfeitures });
  if (existing) {
    if (!ledgerSame(existing.request, request) || !ledgerSame(existing.consumedCompensationIds, assembled.consumedCompensationIds) ||
        !ledgerSame(existing.consumedForfeitureIds, assembled.consumedForfeitureIds) || !ledgerSame(existing.order, assembled.picks.map(pick => pick.pickId))) ledgerError('conflicting registered plan');
    for (const pick of assembled.picks) {
      const { draftYear: _year, scheduledOn: _date, slotUSD: _usd, outcome: _outcome, ...saved } = existing.picks[pick.pickId]!;
      if (!ledgerSame(saved, pick)) ledgerError('conflicting registered selections');
    }
    return book;
  }
  const next: MlbDraftLedger = { ...book, years: { ...book.years }, compensations: { ...book.compensations }, forfeitures: { ...book.forfeitures } };
  const picks = assembled.picks.map(pick => ({ ...pick, draftYear: request.year, scheduledOn: mlbDraftRoundDate(request.year, pick.round, undefined, request.policy?.rounds),
    slotUSD: Math.round(pick.slot * 1000), outcome: { status: 'scheduled' } as const }));
  next.years[request.year] = { basis: 'live', year: request.year, planId, request: structuredClone(request), order: picks.map(pick => pick.pickId),
    picks: Object.fromEntries(picks.map(pick => [pick.pickId, pick])), consumedCompensationIds: assembled.consumedCompensationIds,
    consumedForfeitureIds: assembled.consumedForfeitureIds, assessments: {} };
  for (const id of assembled.consumedCompensationIds) next.compensations[id] = { ...next.compensations[id]!, consumedByPlan: planId };
  for (const id of assembled.consumedForfeitureIds) next.forfeitures[id] = { ...next.forfeitures[id]!, consumedByPlan: planId };
  return next;
}

function requireOnClock(book: MlbDraftLedger, pick: MlbLedgerPick, date: string): void {
  if (!ledgerDate(date) || date !== pick.scheduledOn || date < book.years[pick.draftYear]!.request.registeredOn) ledgerError('selection date');
  const year = book.years[pick.draftYear]!;
  if (year.order.find(id => year.picks[id]!.outcome.status === 'scheduled') !== pick.pickId) ledgerError('selection is not on the clock');
  if (ownMlbLedgerValue(year.assessments, pick.teamId)) ledgerError('club already assessed');
}

/** Caller has already checked the real pool, academics, eligibility, consent and legal deadline.
 * This records identity/time only; it cannot authorize a player that failed those runtime checks. */
export function selectMlbLedgerPick(book: MlbDraftLedger, pickId: string, selection: MlbLedgerSelection, batch?: MlbLedgerValidationBatch): MlbDraftLedger {
  const pick = findMlbLedgerPick(book, pickId, batch), o = pick.outcome;
  if (!selection || !ledgerId(selection.playerId) || !ledgerDate(selection.selectedOn) || !ledgerDate(selection.expiresOn) || selection.expiresOn < selection.selectedOn) ledgerError('selection facts');
  if (o.status === 'selected' || o.status === 'signed' || o.status === 'expired') {
    if (!ledgerSame({ playerId: o.playerId, selectedOn: o.selectedOn, expiresOn: o.expiresOn }, selection)) ledgerError('conflicting selection replay');
    return book;
  }
  if (o.status !== 'scheduled') ledgerError('cannot select a passed pick');
  requireOnClock(book, pick, selection.selectedOn);
  for (const prior of ledgerPicks(book)) if ('playerId' in prior.outcome && prior.outcome.playerId === selection.playerId) {
    if (prior.draftYear === pick.draftYear || prior.outcome.status !== 'expired') ledgerError('player already selected or still held');
  }
  return withPickOutcome(book, pick, { status: 'selected', ...structuredClone(selection) }, batch);
}

export function passMlbLedgerPick(book: MlbDraftLedger, pickId: string, date: string): MlbDraftLedger {
  const pick = findMlbLedgerPick(book, pickId);
  if (pick.outcome.status === 'passed') {
    if (pick.outcome.resolvedOn !== date) ledgerError('conflicting pass replay');
    return book;
  }
  if (pick.outcome.status !== 'scheduled') ledgerError('selected pick cannot become a pass');
  requireOnClock(book, pick, date);
  return withPickOutcome(book, pick, { status: 'passed', resolvedOn: date });
}

/** Store only known receipt fields; a compile-time verification marker is never persisted. */
export function copyMlbPayment(payment: Readonly<MlbDraftCashReceiptReference>): MlbDraftCashReceiptReference {
  if (!payment || !ledgerId(payment.cashBookId) || !ledgerId(payment.cashReceiptId) || !ledgerId(payment.cashRevision) ||
      !ledgerId(payment.sourceId) || !ledgerId(payment.teamId) || !ledgerYear(payment.draftYear) || !ledgerDate(payment.paidOn) ||
      payment.calendarYear !== Number(payment.paidOn.slice(0, 4)) || !Number.isSafeInteger(payment.amountCents) || payment.amountCents < 0 ||
      !['draft-signing-bonus', 'draft-overage-fee'].includes(payment.purpose)) ledgerError('verified cash reference');
  const { cashBookId, cashReceiptId, cashRevision, purpose, sourceId, draftYear, teamId, paidOn, calendarYear, amountCents } = payment;
  return { cashBookId, cashReceiptId, cashRevision, purpose, sourceId, draftYear, teamId, paidOn, calendarYear, amountCents };
}
export function requireUnusedMlbPayment(book: MlbDraftLedger, payment: MlbDraftCashReceiptReference): void {
  const same = (other: MlbDraftCashReceiptReference) => other.cashBookId === payment.cashBookId && other.cashReceiptId === payment.cashReceiptId;
  if (ledgerPicks(book).some(pick => pick.outcome.status === 'signed' && same(pick.outcome.signing.payment)) ||
      Object.values(book.years).some(year => Object.values(year.assessments).some(assessment => assessment.payment && same(assessment.payment)))) ledgerError('cash receipt already used');
}

export interface MlbLedgerSigningInput extends Omit<MlbLedgerSigning, 'payment'> {
  playerId: string;
  payment: VerifiedMlbDraftPayment;
}
/** No money, player, roster or payroll is changed here. Caller commits those validated patches and
 * this returned book together; invoking this with an unverified structural cast is not payment proof. */
export function signMlbLedgerPick(book: MlbDraftLedger, pickId: string, input: MlbLedgerSigningInput, batch?: MlbLedgerValidationBatch): MlbDraftLedger {
  const pick = findMlbLedgerPick(book, pickId, batch), o = pick.outcome;
  if (!input || !ledgerId(input.playerId) || !ledgerId(input.signingReceiptId) || !ledgerId(input.payrollPlanId) || !ledgerDate(input.signedOn) ||
      !Number.isSafeInteger(input.paidBonusUSD) || input.paidBonusUSD < 0) ledgerError('signing facts');
  const payment = copyMlbPayment(input.payment);
  if (payment.sourceId !== input.signingReceiptId || payment.purpose !== 'draft-signing-bonus' || payment.teamId !== pick.teamId ||
      payment.draftYear !== pick.draftYear || payment.paidOn !== input.signedOn || BigInt(payment.amountCents) !== BigInt(input.paidBonusUSD) * 100n) ledgerError('signing payment mismatch');
  const signing: MlbLedgerSigning = { signingReceiptId: input.signingReceiptId, payrollPlanId: input.payrollPlanId, signedOn: input.signedOn, paidBonusUSD: input.paidBonusUSD, payment };
  if (o.status === 'signed') {
    if (o.playerId !== input.playerId || !ledgerSame(o.signing, signing)) ledgerError('conflicting signing replay');
    return book;
  }
  if (o.status !== 'selected' || o.playerId !== input.playerId || input.signedOn < o.selectedOn || input.signedOn > o.expiresOn) ledgerError('signing right');
  if (ledgerPicks(book).some(other => other.outcome.status === 'signed' &&
      (other.outcome.signing.signingReceiptId === signing.signingReceiptId || other.outcome.signing.payrollPlanId === signing.payrollPlanId))) ledgerError('signing receipt or payroll plan already used');
  requireUnusedMlbPayment(book, payment);
  return withPickOutcome(book, pick, { ...o, status: 'signed', signing }, batch);
}

/** Expire only after the stored final signing date. Compensation is issued once per actual selection,
 * never for a pass, a mere refusal, a signed player, or a round-three-or-later selection. */
export function expireMlbLedgerSelections(book: MlbDraftLedger, date: string): MlbDraftLedger {
  assertMlbLedger(book);
  if (!ledgerDate(date)) ledgerError('expiry date');
  const expired = ledgerPicks(book).filter(pick => pick.outcome.status === 'selected' && date > pick.outcome.expiresOn);
  if (!expired.length) return book;
  let next: MlbDraftLedger = { ...book, compensations: { ...book.compensations } };
  for (const pick of expired) {
    const o = pick.outcome;
    if (o.status !== 'selected') ledgerError('expiry status');
    next = withPickOutcome(next, pick, { ...o, status: 'expired', resolvedOn: date });
    if (pick.round !== 1 && pick.round !== 2) continue;
    if (!ledgerYear(pick.draftYear + 1) || book.years[pick.draftYear + 1]) ledgerError('compensation cannot alter an already registered next plan');
    const id = mlbCompensationId(pick.pickId);
    const right: MlbLedgerCompensation = { id, sourcePickId: pick.pickId, sourceDraftYear: pick.draftYear, sourceOverall: pick.overall, sourceRound: pick.round,
      playerId: o.playerId, recipient: pick.teamId, targetYear: pick.draftYear + 1 };
    if (ownMlbLedgerValue(next.compensations, id) && !ledgerSame(next.compensations[id], right)) ledgerError('conflicting compensation');
    next.compensations[id] = right;
  }
  return next;
}
