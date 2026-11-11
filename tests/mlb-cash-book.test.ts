import { describe, expect, it } from 'vitest';
import { assertProfileCashMirror, commitProfileCash, createProfileCashBook, openProfileCashAccount, prepareProfileCash,
  profileCashAvailable, profileCashEstimateSnapshot, profileCashToNative, profileNativeToCashCents,
  type ProfileCashBook, type ProfileCashOpening, type ProfileCashPayment, type ProfileCashRequest } from '../src/league/profile-cash-book';

const opening = (clubId: string, amountCents = 10_000): ProfileCashOpening => ({ id: `open:${clubId}`, clubId, openedOn: '2026-01-01', amountCents,
  source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: `approved-plan:${clubId}` } });
function book(...clubs: string[]) { const b = createProfileCashBook('game:fixture:actual'); for (const id of clubs) openProfileCashAccount(b, opening(id)); return b; }
const fact = (id: string) => ({ id, basis: 'actual' as const, date: '2026-07-15', accountingYear: 2026, category: 'signing-bonus', evidenceRef: `contract:${id}` });
const pay = (id: string, fromClubId: string, amountCents: number): ProfileCashPayment => ({ ...fact(id), kind: 'payment', fromClubId, amountCents, admission: 'elective' });
function commit(b: ProfileCashBook, r: ProfileCashRequest, on = r.date) { return commitProfileCash(b, prepareProfileCash(b, r, on)); }
const reserve = (id: string, clubId: string, reservationId: string, amountCents: number): ProfileCashRequest => ({ ...fact(id), kind: 'reserve', clubId, reservationId, amountCents });

describe('explicit cash origins and cent amounts', () => {
  it('has no implicit account, guessed zero or infinite balance', () => {
    const b = book('a'), before = JSON.stringify(b);
    expect(() => commit(b, pay('bonus', 'unknown', 1))).toThrow('Missing cash opening');
    expect(() => openProfileCashAccount(b, opening('bad', Infinity))).toThrow();
    expect(() => openProfileCashAccount(b, { ...opening('bad'), source: undefined } as unknown as ProfileCashOpening)).toThrow();
    expect(JSON.stringify(b)).toBe(before);
  });
  it('requires identical explicit opening evidence for an idempotent retry', () => {
    const b = book('a'), before = JSON.stringify(b);
    openProfileCashAccount(b, opening('a'));
    expect(JSON.stringify(b)).toBe(before);
    expect(() => openProfileCashAccount(b, opening('a', 0))).toThrow('Conflicting');
    expect(() => openProfileCashAccount(b, { ...opening('b'), id: 'open:a' })).toThrow('another club');
    expect(JSON.stringify(b)).toBe(before);
  });
  it('keeps estimated carryover provenance separate from actual cash receipts and does not erase a deficit', () => {
    const b = createProfileCashBook('game:fixture:actual');
    const estimate = profileCashEstimateSnapshot({ basis: 'F-est', throughYear: 2025, closingCashCents: 91, evidenceRef: 'F-est:2025:a' });
    openProfileCashAccount(b, { ...opening('a', 91), source: { kind: 'F-est-carryover', estimate, evidenceRef: 'transition:2026:a' } });
    expect(b.clubs.a!.opening.source).toEqual({ kind: 'F-est-carryover', estimate, evidenceRef: 'transition:2026:a' });
    expect(b.operations).toEqual({});
    const deficit = profileCashEstimateSnapshot({ ...estimate, closingCashCents: -9 });
    expect(deficit.closingCashCents).toBe(-9);
    expect(() => openProfileCashAccount(b, { ...opening('b', 0), source: { kind: 'F-est-carryover', estimate: deficit, evidenceRef: 'bad-transition' } })).toThrow('contradicts');
    expect(() => commit(b, { ...pay('fake', 'a', 1), basis: 'F-est' } as unknown as ProfileCashRequest)).toThrow('estimate');
    expect(b.clubs.b).toBeUndefined();
  });
  it('records the chosen owner capital source rather than silently using the standard plan', () => {
    const b = createProfileCashBook('game:fixture:actual'), owner = { kind: 'owner-operating-capital' as const, plan: 'lean' as const, evidenceRef: 'founding:chosen-plan+difficulty' };
    openProfileCashAccount(b, { ...opening('new', 4_000_000_000), source: owner });
    expect(b.clubs.new!.opening.source).toEqual(owner);
  });
  it('keeps 75 cents exact and rejects sub-cent or unsafe native values', () => {
    expect(profileCashToNative(75)).toBe(0.00075);
    expect(profileNativeToCashCents(0.00075)).toBe(75);
    expect(() => profileNativeToCashCents(0.000005)).toThrow();
    expect(() => profileCashToNative(Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(() => profileNativeToCashCents(Infinity)).toThrow();
    for (const cents of [0, 1, 75, 1234567, 7_000_000_000]) expect(profileNativeToCashCents(profileCashToNative(cents))).toBe(cents);
    const b = book('a'); assertProfileCashMirror(b, 'a', 0.1);
    expect(() => assertProfileCashMirror(b, 'a', 0.10001)).toThrow('mirror');
  });
});

describe('preparation, reservations and atomic payments', () => {
  it('prepares without changes, consumes only its own reservation and charges both transfer parties together', () => {
    const b = book('a', 'b');
    commit(b, reserve('reserve-bonus', 'a', 'bonus', 2_000));
    commit(b, reserve('reserve-tax', 'a', 'tax', 1_000));
    const r = { ...pay('sign', 'a', 2_000), toClubId: 'b', consumeReservationIds: ['bonus'], draftYear: 2025 };
    const before = JSON.stringify(b), prepared = prepareProfileCash(b, r);
    expect(JSON.stringify(b)).toBe(before);
    r.amountCents = 9_999; // Caller input cannot alter the prepared payment.
    const result = commitProfileCash(b, prepared);
    expect(result.balancesCents).toEqual({ a: 8_000, b: 12_000 });
    expect(result.receipt.request.draftYear).toBe(2025);
    expect(result.receipt.paidOn).toBe('2026-07-15');
    expect(b.clubs.a!.reservedCents).toBe(1_000);
    expect(profileCashAvailable(b, 'a')).toBe(7_000);
    expect(b.reservations.bonus!.state).toBe('consumed');
    expect(b.reservations.tax!.state).toBe('held');
  });
  it('fails stale preparations and insufficient transfers before changing either club', () => {
    const b = book('a', 'b'), pending = prepareProfileCash(b, pay('old', 'a', 1));
    commit(b, pay('other', 'b', 1));
    const before = JSON.stringify(b);
    expect(() => commitProfileCash(b, pending)).toThrow('Stale');
    expect(() => commit(b, { ...pay('huge', 'a', 10_001), toClubId: 'b' })).toThrow('Insufficient');
    expect(() => commit(b, { ...pay('unknown', 'a', 1), toClubId: 'unknown' })).toThrow('Missing cash opening');
    expect(JSON.stringify(b)).toBe(before);
  });
  it('preserves every state field when payee overflow or a foreign reservation makes a transfer invalid', () => {
    const b = book('a'); openProfileCashAccount(b, opening('b', Number.MAX_SAFE_INTEGER));
    commit(b, reserve('hold', 'b', 'b-only', 1));
    const before = JSON.stringify(b);
    expect(() => commit(b, { ...pay('overflow', 'a', 1), toClubId: 'b' })).toThrow('sum');
    expect(() => commit(b, { ...pay('wrong', 'a', 1), consumeReservationIds: ['b-only'] })).toThrow('owned');
    expect(JSON.stringify(b)).toBe(before);
  });
  it('updates or releases a bid reservation with explicit IDs and blocks unrelated spending', () => {
    const b = book('a'); commit(b, reserve('bid1', 'a', 'bid', 8_000));
    expect(() => commit(b, pay('other', 'a', 2_001))).toThrow('Insufficient');
    commit(b, reserve('bid2', 'a', 'bid', 9_000));
    expect(profileCashAvailable(b, 'a')).toBe(1_000);
    commit(b, { ...fact('withdraw'), kind: 'release', clubId: 'a', reservationId: 'bid' });
    expect(profileCashAvailable(b, 'a')).toBe(10_000);
    expect(() => commit(b, reserve('revive-closed', 'a', 'bid', 1))).toThrow('not replaceable');
  });
  it('same ID and canonical contents are an exact no-op, but altered evidence or amount is an error', () => {
    const b = book('a'), r = pay('single', 'a', 75); commit(b, r);
    const before = JSON.stringify(b);
    expect(commit(b, { ...r }).changed).toBe(false);
    expect(JSON.stringify(b)).toBe(before);
    expect(() => commit(b, { ...r, amountCents: 76 })).toThrow('Conflicting');
    expect(() => commit(b, { ...r, evidenceRef: 'different-contract' })).toThrow('Conflicting');
    expect(JSON.stringify(b)).toBe(before);
  });
  it('does not accept duplicate consumed IDs, prototype keys or invalid dates', () => {
    const b = book('a'), before = JSON.stringify(b);
    for (const r of [{ ...pay('bad', 'a', 1), consumeReservationIds: ['x', 'x'] }, { ...pay('__proto__', 'a', 1) },
      { ...pay('bad-date', 'a', 1), date: '2026-02-30' }]) expect(() => commit(b, r)).toThrow();
    expect(JSON.stringify(b)).toBe(before);
  });
});

describe('explicit unpaid obligations and save resumption', () => {
  it('does not invent an overdraft, subsidy, transfer receipt or partial payment when a guaranteed obligation is unpaid', () => {
    const b = book('a', 'b');
    commit(b, reserve('hold-own', 'a', 'own', 4_000));
    commit(b, reserve('hold-other', 'a', 'other', 1_000));
    const r: ProfileCashPayment = { ...pay('salary', 'a', 12_000), category: 'payroll', toClubId: 'b', admission: 'obligation', consumeReservationIds: ['own'] };
    const result = commit(b, r);
    expect(result.receipt).toMatchObject({ status: 'unpaid', paidCents: 0, unpaidCents: 12_000, shortfallCents: 3_000 });
    expect(result.receipt.paidOn).toBeUndefined();
    expect(b.clubs.a).toMatchObject({ balanceCents: 10_000, reservedCents: 1_000, unpaidCents: 12_000 });
    expect(b.clubs.b!.balanceCents).toBe(10_000);
    expect(profileCashAvailable(b, 'a')).toBe(-3_000);
    const before = JSON.stringify(b);
    expect(commit(b, r).changed).toBe(false);
    expect(() => commit(b, pay('optional', 'a', 1))).toThrow('Insufficient');
    expect(JSON.stringify(b)).toBe(before);
    const reloaded = JSON.parse(before) as ProfileCashBook;
    commit(reloaded, { ...fact('actual-inflow'), kind: 'payment', toClubId: 'a', amountCents: 3_000 });
    const paid = commit(reloaded, r, '2026-07-16');
    expect(paid.receipt).toMatchObject({ status: 'paid', paidCents: 12_000, unpaidCents: 0, shortfallCents: 0, recordedOn: '2026-07-15', paidOn: '2026-07-16' });
    expect(reloaded.clubs.a).toMatchObject({ balanceCents: 1_000, reservedCents: 1_000, unpaidCents: 0 });
    expect(reloaded.clubs.b!.balanceCents).toBe(22_000);
    expect(paid.receipt.shortages).toEqual([{ recordedOn: '2026-07-15', shortfallCents: 3_000, evidenceRef: r.evidenceRef }]);
    expect(commit(reloaded, r, '2026-07-17').changed).toBe(false);
  });
  it('caller chooses which due obligation to pay; the core never selects a payment priority', () => {
    const b = book('a');
    const first = { ...pay('first', 'a', 12_000), admission: 'obligation' as const }, second = { ...pay('second', 'a', 11_000), admission: 'obligation' as const };
    commit(b, first); commit(b, second);
    commit(b, { ...fact('inflow'), kind: 'payment', toClubId: 'a', amountCents: 1_000 });
    commit(b, second, '2026-07-16');
    expect(b.operations.first!.status).toBe('unpaid');
    expect(b.operations.second!.status).toBe('paid');
    expect(b.clubs.a).toMatchObject({ balanceCents: 0, unpaidCents: 12_000 });
  });
  it('rejects time reversal and keeps mandatory evidence distinct from a later payment date', () => {
    const b = book('a'), r = { ...pay('late', 'a', 11_000), admission: 'obligation' as const };
    commit(b, r, '2026-07-16');
    const before = JSON.stringify(b);
    expect(() => commit(b, r, '2026-07-15')).toThrow(/reverse/);
    expect(() => prepareProfileCash(b, pay('future', 'a', 1), '2026-07-14')).toThrow('precede');
    expect(JSON.stringify(b)).toBe(before);
  });
});


it('rejects pre-opening facts even when processed later, and never backdates a new operation after later processing', () => {
  const b = createProfileCashBook('game:fixture:actual'); openProfileCashAccount(b, { ...opening('a'), openedOn: '2026-07-16' });
  const before = JSON.stringify(b);
  expect(() => commit(b, pay('past', 'a', 1), '2026-07-17')).toThrow('precedes opening');
  expect(() => openProfileCashAccount(b, { ...opening('z'), openedOn: '0000-01-01' })).toThrow('year');
  expect(JSON.stringify(b)).toBe(before);
  commit(b, { ...pay('present', 'a', 1), date: '2026-07-16' }, '2026-07-20');
  const later = JSON.stringify(b);
  expect(() => commit(b, { ...pay('backdated', 'a', 1), date: '2026-07-16' }, '2026-07-19')).toThrow('reverses');
  expect(JSON.stringify(b)).toBe(later);
});
it('does not expose mutable account, prepared inputs or receipt aliases to caller code', () => {
  const b = createProfileCashBook('game:fixture:actual'), original = opening('a');
  const opened = openProfileCashAccount(b, original);
  opened.balanceCents = 0; opened.opening.source.evidenceRef = 'altered'; original.source.evidenceRef = 'changed-original';
  expect(b.clubs.a!.balanceCents).toBe(10_000);
  expect(b.clubs.a!.opening.source.evidenceRef).toBe('approved-plan:a');
  const prepared = prepareProfileCash(b, pay('safe', 'a', 75));
  expect(() => { (prepared.request as ProfileCashPayment).amountCents = 900; }).toThrow();
  expect(() => { prepared.expectedRevision = 0; }).toThrow();
  const receipt = commitProfileCash(b, prepared).receipt;
  (receipt.request as ProfileCashPayment).amountCents = 999;
  receipt.shortages.push({ recordedOn: '2026-07-15', shortfallCents: 99, evidenceRef: 'injected' });
  expect((b.operations.safe!.request as ProfileCashPayment).amountCents).toBe(75);
  expect(b.operations.safe!.shortages).toEqual([]);
  const duplicate = commit(b, pay('safe', 'a', 75)); duplicate.receipt.paidCents = 0;
  expect(b.operations.safe!.paidCents).toBe(75);
});

it('binds preparation to the persisted caller-supplied book ID even when club IDs and revisions match', () => {
  const original = book('a'), other = createProfileCashBook('other-game:actual');
  openProfileCashAccount(other, opening('a'));
  expect(original.revision).toBe(other.revision);
  const plan = prepareProfileCash(original, pay('specific-game', 'a', 75));
  const before = JSON.stringify(other);
  expect(() => commitProfileCash(other, plan)).toThrow('another book');
  expect(JSON.stringify(other)).toBe(before);
  expect(() => createProfileCashBook('')).toThrow('book ID');
  expect((JSON.parse(JSON.stringify(original)) as ProfileCashBook).id).toBe(original.id);
});
