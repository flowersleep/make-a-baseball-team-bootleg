/** Input-only USD-cent cash book. Prices, due dates, actual payroll and F-est calculations belong
 * to callers. No league/profile import, random draw, implied financing or LeagueState clone. */
export const PROFILE_CASH_CENTS_PER_NATIVE = 100_000;
export type ProfileCashPlan = 'lean' | 'standard' | 'investment';
export interface ProfileCashEstimateSnapshot {
  basis: 'F-est'; throughYear: number; closingCashCents: number; evidenceRef: string;
}
export type ProfileCashOpeningSource =
  | { kind: 'approved-standard-budget'; plan: 'standard'; evidenceRef: string }
  | { kind: 'owner-operating-capital'; plan: ProfileCashPlan; evidenceRef: string }
  | { kind: 'restricted-minor-operations'; ownerClubId: string; evidenceRef: string }
  | { kind: 'F-est-carryover'; estimate: ProfileCashEstimateSnapshot; evidenceRef: string };
export interface ProfileCashOpening {
  id: string; clubId: string; openedOn: string; amountCents: number; source: ProfileCashOpeningSource;
}
export interface ProfileCashAccount {
  opening: ProfileCashOpening; balanceCents: number; reservedCents: number; unpaidCents: number; lastProcessedOn: string;
}
interface CashFact {
  id: string; basis: 'actual'; date: string; category: string; evidenceRef: string;
  /** Attribution, never inferred from payment date (e.g. a prior-year draft signing). */
  accountingYear: number; draftYear?: number;
}
export type ProfileCashPayment = CashFact & {
  kind: 'payment'; amountCents: number; fromClubId?: string; toClubId?: string;
  /** Required for outflows; an external inflow has no admission policy. */
  admission?: 'elective' | 'obligation'; consumeReservationIds?: readonly string[];
};
export type ProfileCashRequest = ProfileCashPayment
  | (CashFact & { kind: 'reserve'; clubId: string; reservationId: string; amountCents: number })
  | (CashFact & { kind: 'release'; clubId: string; reservationId: string });
export interface ProfileCashReservation {
  id: string; clubId: string; amountCents: number; state: 'held' | 'released' | 'consumed';
  lastOperationId: string; evidenceRef: string;
}
export interface ProfileCashReceipt {
  request: ProfileCashRequest; status: 'paid' | 'unpaid' | 'reserved' | 'released';
  /** Unpaid is a recorded obligation, not a payment or an overdraft. */
  paidCents: number; unpaidCents: number; shortfallCents: number;
  recordedOn: string; paidOn?: string;
  shortages: { recordedOn: string; shortfallCents: number; evidenceRef: string }[];
}
export interface ProfileCashBook {
  version: 1; basis: 'actual'; id: string; revision: number;
  clubs: Record<string, ProfileCashAccount>;
  operations: Record<string, ProfileCashReceipt>;
  reservations: Record<string, ProfileCashReservation>;
}

const cashJournalHistory = new WeakMap<ProfileCashBook['operations'], ProfileCashBook['operations']>();

/** A closing day stages only new or retried receipts. Nested stages retain the same history. */
export function stageProfileCashBook(book: ProfileCashBook, journal = false): ProfileCashBook {
  const history = cashJournalHistory.get(book.operations);
  const operations = journal && !history ? {} : { ...book.operations };
  if (journal || history) cashJournalHistory.set(operations, history ?? book.operations);
  return { ...book, clubs: { ...book.clubs }, operations, reservations: { ...book.reservations } };
}

export function profileCashReceipt(book: ProfileCashBook, id: string): ProfileCashReceipt | undefined {
  if (Object.hasOwn(book.operations, id)) return book.operations[id];
  const history = cashJournalHistory.get(book.operations);
  return history && Object.hasOwn(history, id) ? history[id] : undefined;
}

export function* profileCashReceipts(book: ProfileCashBook): Iterable<ProfileCashReceipt> {
  const history = cashJournalHistory.get(book.operations);
  if (history) for (const id of Object.keys(history)) {
    yield Object.hasOwn(book.operations, id) ? book.operations[id]! : history[id]!;
  }
  for (const id of Object.keys(book.operations)) if (!history || !Object.hasOwn(history, id)) yield book.operations[id]!;
}

/** Adopt after the complete synchronous day validates, preserving the existing receipt order. */
export function adoptProfileCashJournal(staged: ProfileCashBook): ProfileCashBook {
  const history = cashJournalHistory.get(staged.operations);
  if (!history) return staged;
  Object.assign(history, staged.operations);
  return { ...staged, operations: history };
}
export interface PreparedProfileCash {
  expectedBookId: string; expectedRevision: number; request: ProfileCashRequest;
  /** Actual processing date may be later than the unchanged original obligation date. */
  processedOn: string; outcome: ProfileCashReceipt['status'] | 'duplicate';
}
export interface ProfileCashCommit {
  changed: boolean; receipt: ProfileCashReceipt;
  balancesCents: Readonly<Record<string, number>>;
}
export class ProfileCashInsufficientError extends Error {
  constructor(public readonly clubId: string, public readonly requiredCents: number, public readonly availableCents: number) {
    super(`Insufficient cash for ${clubId}: ${requiredCents} > ${availableCents}`);
    this.name = 'ProfileCashInsufficientError';
  }
}

function text(value: string, name: string): void {
  if (typeof value !== 'string' || !value.trim() || ['__proto__', 'prototype', 'constructor'].includes(value)) throw new Error(`Invalid cash ${name}`);
}
function integer(value: number, name: string, signed = false): number {
  if (!Number.isSafeInteger(value) || (!signed && value < 0)) throw new Error(`Invalid cash ${name}`);
  return value;
}
function sum(a: number, b: number): number { return integer(a + b, 'sum', true); }
function date(value: string): void {
  year(Number(value.slice(0, 4)));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new Error('Invalid cash date');
}
function year(value: number): void { if (!Number.isSafeInteger(value) || value < 1 || value > 9999) throw new Error('Invalid cash year'); }
function checkBook(book: ProfileCashBook): void {
  if (book.version !== 1 || book.basis !== 'actual') throw new Error('Unsupported actual cash book');
  text(book.id, 'book ID'); integer(book.revision, 'revision');
}
function account(book: ProfileCashBook, clubId: string): ProfileCashAccount {
  text(clubId, 'club');
  const a = Object.hasOwn(book.clubs, clubId) ? book.clubs[clubId] : undefined;
  if (!a) throw new Error(`Missing cash opening for ${clubId}`);
  for (const value of [a.balanceCents, a.reservedCents, a.unpaidCents]) integer(value, 'account amount');
  date(a.lastProcessedOn); date(a.opening.openedOn);
  return a;
}
function available(a: ProfileCashAccount): number { return sum(sum(a.balanceCents, -a.reservedCents), -a.unpaidCents); }

export function createProfileCashBook(id: string): ProfileCashBook {
  text(id, 'book ID');
  return { version: 1, basis: 'actual', id, revision: 0, clubs: {}, operations: {}, reservations: {} };
}
/** Signed estimate snapshots stay estimates. A deficit cannot silently become zero actual cash. */
export function profileCashEstimateSnapshot(input: ProfileCashEstimateSnapshot): ProfileCashEstimateSnapshot {
  if (input.basis !== 'F-est') throw new Error('Cash estimate must retain F-est basis');
  year(input.throughYear); integer(input.closingCashCents, 'estimated closing', true); text(input.evidenceRef, 'estimate evidence');
  return { basis: 'F-est', throughYear: input.throughYear, closingCashCents: input.closingCashCents, evidenceRef: input.evidenceRef };
}
function openingCopy(input: ProfileCashOpening): ProfileCashOpening {
  text(input.id, 'opening ID'); text(input.clubId, 'club'); date(input.openedOn); integer(input.amountCents, 'opening amount');
  text(input.source.evidenceRef, 'opening evidence');
  let source: ProfileCashOpeningSource;
  if (input.source.kind === 'restricted-minor-operations') {
    text(input.source.ownerClubId, 'operations owner');
    if (input.amountCents !== 0 || input.source.ownerClubId === input.clubId) throw new Error('Restricted operations must open empty for another club');
    source = { kind: input.source.kind, ownerClubId: input.source.ownerClubId, evidenceRef: input.source.evidenceRef };
  } else if (input.source.kind === 'F-est-carryover') {
    const estimate = profileCashEstimateSnapshot(input.source.estimate);
    if (estimate.closingCashCents !== input.amountCents || estimate.throughYear >= Number(input.openedOn.slice(0, 4))) throw new Error('F-est carryover contradicts opening');
    source = { kind: 'F-est-carryover', estimate, evidenceRef: input.source.evidenceRef };
  } else if (input.source.kind === 'approved-standard-budget' && input.source.plan === 'standard') {
    source = { kind: input.source.kind, plan: input.source.plan, evidenceRef: input.source.evidenceRef };
  } else if (input.source.kind === 'owner-operating-capital' && ['lean', 'standard', 'investment'].includes(input.source.plan)) {
    source = { kind: input.source.kind, plan: input.source.plan, evidenceRef: input.source.evidenceRef };
  } else throw new Error('Missing approved cash opening source');
  return { id: input.id, clubId: input.clubId, openedOn: input.openedOn, amountCents: input.amountCents, source };
}
export function openProfileCashAccount(book: ProfileCashBook, input: ProfileCashOpening): ProfileCashAccount {
  checkBook(book);
  const opening = openingCopy(input), old = Object.hasOwn(book.clubs, opening.clubId) ? book.clubs[opening.clubId] : undefined;
  if (opening.source.kind === 'restricted-minor-operations') {
    const owner = account(book, opening.source.ownerClubId);
    if (owner.opening.source.kind === 'restricted-minor-operations' || opening.openedOn < owner.opening.openedOn) throw new Error('Invalid restricted operations owner');
  }
  if (old) {
    if (JSON.stringify(old.opening) !== JSON.stringify(opening)) throw new Error('Conflicting cash opening');
    return structuredClone(old);
  }
  if (Object.values(book.clubs).some(a => a.opening.id === opening.id)) throw new Error('Cash opening ID already belongs to another club');
  const nextRevision = sum(book.revision, 1), a = { opening, balanceCents: opening.amountCents, reservedCents: 0, unpaidCents: 0, lastProcessedOn: opening.openedOn };
  const returned = structuredClone(a);
  book.clubs[opening.clubId] = a; book.revision = nextRevision;
  return returned;
}
export function profileCashAvailable(book: ProfileCashBook, clubId: string): number { checkBook(book); return available(account(book, clubId)); }
export function profileCashToNative(cents: number): number { return integer(cents, 'cent amount', true) / PROFILE_CASH_CENTS_PER_NATIVE; }
/** Native is a display projection, not an authority. Reject any value that cannot round-trip
 * from whole safe cents; this never rounds a true fractional-cent obligation. */
export function profileNativeToCashCents(native: number): number {
  const scaled = native * PROFILE_CASH_CENTS_PER_NATIVE, rounded = Math.round(scaled);
  if (!Number.isFinite(native) || !Number.isSafeInteger(rounded) || profileCashToNative(rounded) !== native) throw new Error('Native cash is not an exact safe cent amount');
  return rounded;
}
export function assertProfileCashMirror(book: ProfileCashBook, clubId: string, native: number): void {
  checkBook(book);
  if (profileNativeToCashCents(native) !== account(book, clubId).balanceCents) throw new Error('User cash mirror disagrees with cash book');
}
function requestCopy(r: ProfileCashRequest): ProfileCashRequest {
  text(r.id, 'operation ID'); date(r.date); text(r.category, 'category'); text(r.evidenceRef, 'evidence'); year(r.accountingYear);
  if (r.basis !== 'actual') throw new Error('An estimate cannot become an actual cash operation');
  if (r.draftYear !== undefined) year(r.draftYear);
  const base: CashFact = { id: r.id, basis: 'actual', date: r.date, category: r.category, evidenceRef: r.evidenceRef,
    accountingYear: r.accountingYear, ...(r.draftYear === undefined ? {} : { draftYear: r.draftYear }) };
  if (r.kind === 'reserve' || r.kind === 'release') {
    text(r.clubId, 'club'); text(r.reservationId, 'reservation');
    return r.kind === 'reserve' ? { ...base, kind: r.kind, clubId: r.clubId, reservationId: r.reservationId, amountCents: integer(r.amountCents, 'reservation') }
      : { ...base, kind: r.kind, clubId: r.clubId, reservationId: r.reservationId };
  }
  if (r.kind !== 'payment') throw new Error('Unsupported cash operation');
  integer(r.amountCents, 'payment');
  if (!r.fromClubId && !r.toClubId) throw new Error('Cash payment has no party');
  if (r.fromClubId) text(r.fromClubId, 'payer');
  if (r.toClubId) text(r.toClubId, 'payee');
  if (r.fromClubId === r.toClubId) throw new Error('Cash transfer cannot pay itself');
  if (r.fromClubId ? !['elective', 'obligation'].includes(r.admission ?? '') : r.admission !== undefined) throw new Error('Cash outflow requires explicit admission');
  const consume = [...(r.consumeReservationIds ?? [])].sort();
  consume.forEach(id => text(id, 'reservation'));
  if (new Set(consume).size !== consume.length || (!r.fromClubId && consume.length)) throw new Error('Invalid consumed cash reservations');
  return { ...base, kind: 'payment', amountCents: r.amountCents, ...(r.fromClubId ? { fromClubId: r.fromClubId, admission: r.admission } : {}),
    ...(r.toClubId ? { toClubId: r.toClubId } : {}), consumeReservationIds: consume };
}
interface CashPatch {
  outcome: PreparedProfileCash['outcome']; receipt: ProfileCashReceipt;
  accounts: Record<string, ProfileCashAccount>; reservations: Record<string, ProfileCashReservation>;
}
function plan(book: ProfileCashBook, r: ProfileCashRequest, processedOn: string): CashPatch {
  checkBook(book); date(processedOn);
  if (processedOn < r.date) throw new Error('Cash processing cannot precede the underlying event');
  const old = profileCashReceipt(book, r.id);
  if (old && JSON.stringify(old.request) !== JSON.stringify(r)) throw new Error('Conflicting cash operation ID');
  if (old && old.status !== 'unpaid') return { outcome: 'duplicate', receipt: old, accounts: {}, reservations: {} };
  if (old && processedOn < old.recordedOn) throw new Error('Cash retry cannot reverse time');
  const accounts: CashPatch['accounts'] = {}, reservations: CashPatch['reservations'] = {};
  const touch = (id: string) => {
    if (accounts[id]) return accounts[id]!;
    const a = account(book, id);
    // Prior liabilities require a separate, explicit carryover API; this core does not invent one.
    if (r.date < a.opening.openedOn || processedOn < a.lastProcessedOn) throw new Error('Cash operation precedes opening or reverses processing time');
    return accounts[id] = { ...a, lastProcessedOn: processedOn };
  };
  const reservation = (id: string) => Object.hasOwn(book.reservations, id) ? book.reservations[id] : undefined;
  let status: ProfileCashReceipt['status'], shortfallCents = 0;
  if (r.kind === 'reserve' || r.kind === 'release') {
    const a = touch(r.clubId), prior = reservation(r.reservationId);
    if (prior && (prior.clubId !== r.clubId || prior.state !== 'held')) throw new Error('Cash reservation is not replaceable');
    if (r.kind === 'release' && !prior) throw new Error('Missing cash reservation');
    const oldAmount = prior?.amountCents ?? 0, nextAmount = r.kind === 'reserve' ? r.amountCents : 0;
    integer(oldAmount, 'stored reservation');
    const room = sum(available(a), oldAmount);
    if (nextAmount > room && nextAmount > oldAmount) throw new ProfileCashInsufficientError(r.clubId, nextAmount, room);
    a.reservedCents = integer(sum(sum(a.reservedCents, -oldAmount), nextAmount), 'reserved total');
    status = r.kind === 'reserve' ? 'reserved' : 'released';
    reservations[r.reservationId] = { id: r.reservationId, clubId: r.clubId, amountCents: nextAmount,
      state: r.kind === 'reserve' ? 'held' : 'released', lastOperationId: r.id, evidenceRef: r.evidenceRef };
  } else {
    const payer = r.fromClubId ? touch(r.fromClubId) : undefined, payee = r.toClubId ? touch(r.toClubId) : undefined;
    for (const id of r.consumeReservationIds ?? []) {
      const held = reservation(id);
      // An unpaid receipt already consumed its reservations; its retry must not consume them twice.
      if (old && held?.state === 'consumed' && held.lastOperationId === r.id) continue;
      if (!payer || !held || held.clubId !== r.fromClubId || held.state !== 'held') throw new Error('Missing owned cash reservation');
      integer(held.amountCents, 'stored reservation');
      payer.reservedCents = integer(sum(payer.reservedCents, -held.amountCents), 'reserved total');
      reservations[id] = { ...held, amountCents: 0, state: 'consumed', lastOperationId: r.id };
    }
    if (old && (!payer || old.unpaidCents !== r.amountCents)) throw new Error('Invalid unpaid cash receipt');
    const room = payer ? r.admission === 'obligation' ? sum(payer.balanceCents, -payer.reservedCents) : available(payer) : r.amountCents;
    if (payer && r.amountCents > room) {
      if (r.admission !== 'obligation') throw new ProfileCashInsufficientError(r.fromClubId!, r.amountCents, room);
      status = 'unpaid'; shortfallCents = integer(sum(r.amountCents, -Math.max(0, room)), 'shortfall');
      if (!old) payer.unpaidCents = integer(sum(payer.unpaidCents, r.amountCents), 'unpaid total');
    } else {
      status = 'paid';
      if (payer) { payer.balanceCents = integer(sum(payer.balanceCents, -r.amountCents), 'balance'); if (old) payer.unpaidCents = integer(sum(payer.unpaidCents, -old.unpaidCents), 'unpaid total'); }
      if (payee) payee.balanceCents = integer(sum(payee.balanceCents, r.amountCents), 'balance');
    }
  }
  const paid = r.kind === 'payment' && status === 'paid' ? r.amountCents : 0;
  const shortages = [...(old?.shortages ?? [])];
  if (status === 'unpaid' && (!old || old.shortfallCents !== shortfallCents)) shortages.push({ recordedOn: processedOn, shortfallCents, evidenceRef: r.evidenceRef });
  const receipt: ProfileCashReceipt = { request: r, status, paidCents: paid, unpaidCents: status === 'unpaid' && r.kind === 'payment' ? r.amountCents : 0,
    shortfallCents, shortages, recordedOn: old?.recordedOn ?? processedOn, ...(status === 'paid' ? { paidOn: processedOn } : {}) };
  // An unchanged retry is an exact no-op, including revision and its original evidence.
  if (old && JSON.stringify(old) === JSON.stringify(receipt)) return { outcome: 'duplicate', receipt: old, accounts: {}, reservations: {} };
  return { outcome: status, receipt, accounts, reservations };
}
export function prepareProfileCash(book: ProfileCashBook, request: ProfileCashRequest, processedOn = request.date): PreparedProfileCash {
  const copy = requestCopy(request), patch = plan(book, copy, processedOn);
  if (copy.kind === 'payment') Object.freeze(copy.consumeReservationIds);
  return Object.freeze({ expectedBookId: book.id, expectedRevision: book.revision, request: Object.freeze(copy), processedOn, outcome: patch.outcome });
}
/** Revalidates before any mutation; after validation only the prepared accounts/records are written.
 * Caller validates its own player/contract patch first, then commits cash and non-throwing mirrors. */
export function commitProfileCash(book: ProfileCashBook, prepared: PreparedProfileCash): ProfileCashCommit {
  checkBook(book);
  if (book.id !== prepared.expectedBookId) throw new Error('Cash preparation belongs to another book');
  if (book.revision !== prepared.expectedRevision) throw new Error('Stale cash preparation');
  const request = requestCopy(prepared.request), patch = plan(book, request, prepared.processedOn);
  if (patch.outcome !== prepared.outcome) throw new Error('Cash preparation no longer matches');
  const balancesCents = Object.fromEntries(Object.entries(patch.accounts).map(([id, a]) => [id, a.balanceCents]));
  const returnedReceipt = structuredClone(patch.receipt);
  if (patch.outcome === 'duplicate') return { changed: false, receipt: returnedReceipt, balancesCents };
  const nextRevision = integer(sum(book.revision, 1), 'revision');
  for (const [id, a] of Object.entries(patch.accounts)) book.clubs[id] = a;
  for (const [id, r] of Object.entries(patch.reservations)) book.reservations[id] = r;
  book.operations[request.id] = patch.receipt; book.revision = nextRevision;
  return { changed: true, receipt: returnedReceipt, balancesCents };
}
