import { expect, it } from 'vitest';
import { mlbDraftOrder } from '../src/rules/profiles/mlb-draft';
import { createMlbLedgerValidationBatch, assertMlbLedger, emptyMlbDraftLedger, expireMlbLedgerSelections, mlbCompensationId, passMlbLedgerPick, registerMlbLedgerPlan, selectMlbLedgerPick, signMlbLedgerPick,
  type MlbDraftCashReceiptReference, type MlbDraftLedger, type MlbLedgerPick, type MlbLedgerPlanRequest, type MlbLedgerSigningInput, type VerifiedMlbDraftPayment,
} from '../src/league/profile-mlb-draft-ledger';
import { assessMlbLedgerPool, recordMlbLedgerAssessmentPayment } from '../src/league/profile-mlb-draft-ledger-settlement';
import { recordProfileDraftSigning, settleProfileDraftPools, syncProfileDraftFeePayments, profileDraftCashProblem } from '../src/league/profile-mlb-draft-cash';
import { addCalendarDays } from '../src/league/profile-calendar';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { applyProfileRuntimePayment, closeProfileCashDay, createProfileCashRuntime, runtimeAcquisitionCash } from '../src/league/profile-cash-runtime';
import type { LeagueState } from '../src/league/state';

const POLICY = 'mlb-basic-20-rounds-v1';
const clubIds = (count: number) => Array.from({ length: count }, (_, i) => `club-${i + 1}`);
function request(year = 2026, count: 30 | 32 = 30, priorYearBasis: 'history-only' | 'live' = 'history-only'): MlbLedgerPlanRequest {
  const baseOrder = clubIds(count), ordinary = mlbDraftOrder({ seed: `ledger-fixture:${year}:${count}`, baseOrder, nonPlayoffOrder: baseOrder.slice(0, count - 12) });
  return { year, basis: 'live', policyVersion: POLICY, registeredOn: `${year}-07-11`, priorYearBasis, baseOrder, basePicks: ordinary.picks, lottery: ordinary.lottery };
}
function opened(year = 2026, count: 30 | 32 = 30) { return registerMlbLedgerPlan(emptyMlbDraftLedger(), request(year, count)); }
function pick(book: MlbDraftLedger, index = 0, year = 2026): MlbLedgerPick {
  const plan = book.years[year]!; return plan.picks[plan.order[index]!]!;
}
function select(book: MlbDraftLedger, row: MlbLedgerPick, playerId = `player:${row.pickId}`, expiresOn = `${row.draftYear}-07-27`) {
  return selectMlbLedgerPick(book, row.pickId, { playerId, selectedOn: row.scheduledOn, expiresOn });
}
/** Test-only fake cash service certificate. Production must look up a real immutable paid receipt;
 * structural casts are deliberately confined to this pure unit's synthetic boundary inputs. */
function verified(fields: MlbDraftCashReceiptReference): VerifiedMlbDraftPayment { return fields as VerifiedMlbDraftPayment; }
function signing(row: MlbLedgerPick, paidBonusUSD = row.slotUSD, signedOn = row.scheduledOn): MlbLedgerSigningInput {
  const playerId = 'playerId' in row.outcome ? row.outcome.playerId : `player:${row.pickId}`;
  const signingReceiptId = `signing:${row.pickId}`;
  return { playerId, signingReceiptId, payrollPlanId: `payroll:${row.pickId}`, signedOn, paidBonusUSD,
    payment: verified({ cashBookId: 'verified-test-cash', cashReceiptId: `debit:${row.pickId}`, cashRevision: `revision:${row.pickId}`,
      purpose: 'draft-signing-bonus', sourceId: signingReceiptId, draftYear: row.draftYear, teamId: row.teamId,
      paidOn: signedOn, calendarYear: Number(signedOn.slice(0, 4)), amountCents: paidBonusUSD * 100 }) };
}
function passRemaining(book: MlbDraftLedger, year = 2026) {
  let next = book;
  for (const id of book.years[year]!.order) {
    const row = next.years[year]!.picks[id]!;
    if (row.outcome.status === 'scheduled') next = passMlbLedgerPick(next, id, row.scheduledOn);
  }
  return next;
}
function assessAll(book: MlbDraftLedger, year = 2026, date = `${year}-07-28`) {
  let next = book;
  for (const teamId of book.years[year]!.request.baseOrder) next = assessMlbLedgerPool(next, year, teamId, date);
  return next;
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); }
  return value;
}
function rejectsWithoutMutation(book: MlbDraftLedger, call: (frozen: MlbDraftLedger) => unknown, message?: RegExp) {
  freeze(book); const before = JSON.stringify(book);
  expect(() => call(book)).toThrow(message); expect(JSON.stringify(book)).toBe(before);
}

it('debits an actual rookie signing, carries an unpaid overage and uses both next-year entitlements', () => {
  let book = opened();
  const first = pick(book), second = pick(book, 1);
  const bonus = first.slotUSD + 1_000_000;
  const cash = createProfileCashRuntime('actual-draft-test', first.scheduledOn, [{
    id: 'opening', clubId: first.teamId, openedOn: first.scheduledOn, amountCents: bonus * 100,
    source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'fixture' },
  }]);
  const state = { profileMlbDraftLedger: select(book, first, 'signed'), profileCash: cash } as LeagueState;
  expect(() => recordProfileDraftSigning(state, first.pickId, 'wrong', first.teamId, 2026, first.scheduledOn, bonus)).toThrow('signing right');
  expect(cash.cash.clubs[first.teamId]!.balanceCents).toBe(bonus * 100);
  recordProfileDraftSigning(state, first.pickId, 'signed', first.teamId, 2026, first.scheduledOn, bonus);
  expect(cash.cash.clubs[first.teamId]!.balanceCents).toBe(0);
  book = select(state.profileMlbDraftLedger!, second, 'unsigned');
  state.profileMlbDraftLedger = passRemaining(book);
  const plans = { [first.teamId]: { plan: 'standard', phase: 'major' } } as const;
  const calendar = createProfileMajorPayCalendar(2026);
  for (let date = first.scheduledOn; date < '2026-07-28'; date = addCalendarDays(date, 1)) {
    closeProfileCashDay(cash, date, [], plans, () => calendar);
  }
  state.profileMlbDraftLedger = expireMlbLedgerSelections(state.profileMlbDraftLedger, '2026-07-28');
  settleProfileDraftPools(state, '2026-07-28');
  const assessment = state.profileMlbDraftLedger!.years[2026]!.assessments[first.teamId]!;
  expect(assessment.result).toMatchObject({ overageFeeCents: 75_000_000, nextDraftOrdinaryFirstRoundForfeitures: 1 });
  expect(assessment.payment).toBeNull();
  expect(runtimeAcquisitionCash(cash, first.teamId)).toBe(-75_000_000);
  expect(profileDraftCashProblem(state.profileMlbDraftLedger!, cash.cash)).toBeNull();
  applyProfileRuntimePayment(cash, { id: 'gate', kind: 'payment', basis: 'actual', date: '2026-07-29',
    accountingYear: 2026, category: 'gate', evidenceRef: 'game', amountCents: 75_000_000, toClubId: first.teamId });
  for (let date = '2026-07-28'; date <= '2026-07-31'; date = addCalendarDays(date, 1)) {
    closeProfileCashDay(cash, date, [], plans, () => calendar);
  }
  syncProfileDraftFeePayments(state);
  expect(state.profileMlbDraftLedger!.years[2026]!.assessments[first.teamId]!.payment?.paidOn).toBe('2026-07-31');
  const saved = JSON.parse(JSON.stringify(state.profileMlbDraftLedger)) as MlbDraftLedger;
  expect(profileDraftCashProblem(saved, cash.cash)).toBeNull();
  const next = registerMlbLedgerPlan(saved, request(2027, 30, 'live')).years[2027]!;
  expect(next.order.some(id => next.picks[id]!.round === 1 && next.picks[id]!.teamId === first.teamId)).toBe(false);
  expect(next.order.filter(id => next.picks[id]!.round === 1).at(-1)).toBe(
    next.order.find(id => next.picks[id]!.selectionKind === 'unsigned-compensation' && next.picks[id]!.teamId === second.teamId),
  );
});

it.each([30, 32] as const)('registers the complete %i-team saved order without new lottery data or input writes', count => {
  const input = freeze(request(2026, count)), empty = freeze(emptyMlbDraftLedger()), before = JSON.stringify({ input, empty });
  const book = registerMlbLedgerPlan(empty, input), year = book.years[2026]!;
  expect(year.order).toHaveLength(count * 20);
  expect(year.request.lottery).toEqual(input.lottery);
  expect(year.order.map(id => year.picks[id]!).map(({ teamId, round, roundPick, overall, slot }) => ({ teamId, round, roundPick, overall, slot }))).toEqual(input.basePicks);
  expect(year.order.every(id => year.picks[id]!.outcome.status === 'scheduled')).toBe(true);
  expect(registerMlbLedgerPlan(book, JSON.parse(JSON.stringify(input)))).toBe(book);
  expect(JSON.stringify({ input, empty })).toBe(before);
  expect(() => registerMlbLedgerPlan(book, { ...input, registeredOn: '2026-07-10' })).toThrow(/conflicting/);
});

it('does not create actual selections, compensation, assessments or cash records for history-only plans', () => {
  const empty = freeze(emptyMlbDraftLedger());
  expect(registerMlbLedgerPlan(empty, { ...request(), basis: 'history-only' })).toBe(empty);
  expect(empty).toEqual({ version: 1, years: {}, compensations: {}, forfeitures: {} });
  expect(() => registerMlbLedgerPlan(opened(), { ...request(), basis: 'history-only' })).toThrow(/history-only/);
  expect(() => registerMlbLedgerPlan(empty, request(2026, 30, 'live'))).toThrow(/prior year basis/);
});

it('records selection/pass only for the on-clock slot and exact scheduled day, preserving prior outcomes on replay', () => {
  const original = opened(), first = pick(original), second = pick(original, 1);
  rejectsWithoutMutation(original, b => select(b, second), /clock/);
  rejectsWithoutMutation(original, b => selectMlbLedgerPick(b, first.pickId, { playerId: 'p', selectedOn: '2026-07-12', expiresOn: '2026-07-27' }), /date/);
  const chosen = select(original, first, 'p');
  expect(select(chosen, first, 'p')).toBe(chosen);
  expect(() => select(chosen, first, 'different')).toThrow(/conflicting/);
  expect(() => passMlbLedgerPick(chosen, first.pickId, first.scheduledOn)).toThrow(/cannot become a pass/);
  const passed = passMlbLedgerPick(chosen, second.pickId, second.scheduledOn);
  expect(passMlbLedgerPick(passed, second.pickId, second.scheduledOn)).toBe(passed);
  expect(() => select(passed, second)).toThrow(/passed/);
  const third = pick(passed, 2);
  expect(() => select(passed, third, 'p')).toThrow(/already selected/);
  expect(original.years[2026]!.picks[first.pickId]!.outcome.status).toBe('scheduled');
});

it('requires matching externally verified payment facts, records current or next-year signing, and never debits an account', () => {
  const base = opened(), first = pick(base), selected = freeze(select(base, first, 'graduate', '2027-07-03'));
  const selectedPick = pick(selected), input = freeze(signing(selectedPick, 10_000, '2027-07-03'));
  const before = JSON.stringify({ selected, input }), signed = signMlbLedgerPick(selected, first.pickId, input);
  const o = pick(signed).outcome;
  expect(o.status).toBe('signed');
  if (o.status !== 'signed') throw new Error('Expected signing');
  expect(o.signing.payment).toMatchObject({ draftYear: 2026, calendarYear: 2027, amountCents: 1_000_000 });
  expect(signMlbLedgerPick(JSON.parse(JSON.stringify(signed)), first.pickId, input)).toEqual(signed);
  expect(signMlbLedgerPick(signed, first.pickId, input)).toBe(signed);
  expect(JSON.stringify({ selected, input })).toBe(before);
  const bad: MlbLedgerSigningInput[] = [
    { ...input, playerId: 'other' }, { ...input, signingReceiptId: 'other' }, { ...input, paidBonusUSD: input.paidBonusUSD + 1 },
    { ...input, paidBonusUSD: 0.5 }, { ...input, payrollPlanId: '' },
    { ...input, payment: undefined as unknown as VerifiedMlbDraftPayment },
    { ...input, payment: verified({ ...input.payment, teamId: 'other' }) },
    { ...input, payment: verified({ ...input.payment, draftYear: 2027 }) },
    { ...input, payment: verified({ ...input.payment, calendarYear: 2026 }) },
    { ...input, payment: verified({ ...input.payment, purpose: 'draft-overage-fee' }) },
    { ...input, signedOn: '2027-07-04', payment: verified({ ...input.payment, paidOn: '2027-07-04' }) },
  ];
  for (const wrong of bad) rejectsWithoutMutation(selected, b => signMlbLedgerPick(b, first.pickId, wrong));
  expect(() => signMlbLedgerPick(signed, first.pickId, { ...input, payrollPlanId: 'different-payroll' })).toThrow(/conflicting/);
});

it('refuses using the same cash debit for two selections even if a caller supplies superficially matching new fields', () => {
  let book = opened(); const first = pick(book), second = pick(book, 1);
  book = select(book, first); const firstInput = signing(pick(book)); book = signMlbLedgerPick(book, first.pickId, firstInput);
  book = select(book, second); const nextInput = signing(pick(book, 1));
  nextInput.payment = verified({ ...nextInput.payment, cashReceiptId: firstInput.payment.cashReceiptId });
  rejectsWithoutMutation(book, b => signMlbLedgerPick(b, second.pickId, nextInput), /already used/);
});

it('expires only after the actual deadline, awards exactly one source-based compensation, and preserves the selected player after JSON load', () => {
  const original = opened(), first = pick(original); let book = select(original, first, 'same-player');
  expect(expireMlbLedgerSelections(book, '2026-07-27')).toBe(book);
  book = expireMlbLedgerSelections(book, '2026-07-28');
  const right = book.compensations[mlbCompensationId(first.pickId)]!;
  expect(right).toMatchObject({ sourcePickId: first.pickId, playerId: 'same-player', sourceRound: 1, targetYear: 2027 });
  expect(expireMlbLedgerSelections(book, '2026-07-28')).toBe(book);
  expect(expireMlbLedgerSelections(book, '2026-07-29')).toBe(book);
  const loaded = JSON.parse(JSON.stringify(book)) as MlbDraftLedger;
  expect(select(loaded, first, 'same-player')).toBe(loaded);
  expect(Object.keys(expireMlbLedgerSelections(loaded, '2026-08-01').compensations)).toHaveLength(1);
  const corrupted = structuredClone(book); corrupted.compensations[right.id] = { ...right, playerId: 'other' };
  rejectsWithoutMutation(corrupted, b => expireMlbLedgerSelections(b, '2026-08-01'), /compensation identity/);
});

it('keeps college-exhausted rights through July 3 of the next year and does not grant compensation for passes, signatures or R3', () => {
  let book = opened(); const first = pick(book);
  book = select(book, first, 'graduate', '2027-07-03');
  expect(expireMlbLedgerSelections(book, '2027-07-03')).toBe(book);
  expect(Object.values(expireMlbLedgerSelections(book, '2027-07-04').compensations)).toHaveLength(1);
  const second = pick(book, 1); book = select(book, second); book = signMlbLedgerPick(book, second.pickId, signing(pick(book, 1), 0));
  for (let index = 2; index < 60; index++) { const row = pick(book, index); book = passMlbLedgerPick(book, row.pickId, row.scheduledOn); }
  const round3 = pick(book, 60); book = select(book, round3, 'third-round');
  book = expireMlbLedgerSelections(book, '2026-07-28');
  expect(pick(book, 60).outcome.status).toBe('expired');
  expect(Object.keys(book.compensations)).toHaveLength(0);
  expect(pick(book, 1).outcome.status).toBe('signed');
});

it('rejects final assessment with scheduled or selected rights and rejects premature source-year continuation', () => {
  const base = opened(), first = pick(base), held = passRemaining(select(base, first));
  rejectsWithoutMutation(base, b => assessMlbLedgerPool(b, 2026, first.teamId, '2026-07-28'), /incomplete/);
  rejectsWithoutMutation(held, b => assessMlbLedgerPool(b, 2026, first.teamId, '2026-07-28'), /incomplete/);
  rejectsWithoutMutation(held, b => registerMlbLedgerPlan(b, request(2027, 30, 'live')), /not finally assessed/);
  const terminal = expireMlbLedgerSelections(held, '2026-07-28');
  rejectsWithoutMutation(terminal, b => assessMlbLedgerPool(b, 2026, first.teamId, '2026-07-27'), /before final/);
  expect(() => registerMlbLedgerPlan(terminal, request(2027, 30, 'history-only'))).toThrow(/prior year basis/);
});

let priorWithRights: MlbDraftLedger | undefined;
function completedWithCompensationAndForfeit(): MlbDraftLedger {
  if (priorWithRights) return structuredClone(priorWithRights);
  let book = opened(); const first = pick(book), team = first.teamId;
  for (const id of book.years[2026]!.order) {
    const row = book.years[2026]!.picks[id]!;
    if (row.pickId === first.pickId) book = select(book, row, 'unsigned-source');
    else if (row.teamId === team && row.round === 2) {
      book = select(book, row, 'signed-source');
      const current = book.years[2026]!.picks[id]!;
      book = signMlbLedgerPick(book, id, signing(current, row.slotUSD + Math.floor(row.slotUSD / 20) + 1));
    } else book = passMlbLedgerPick(book, id, row.scheduledOn);
  }
  book = expireMlbLedgerSelections(book, '2026-07-28'); book = assessAll(book);
  priorWithRights = freeze(book); return structuredClone(book);
}

it('issues a single ordinary-R1 forfeiture at final assessment even while the independently recorded fee remains unpaid', () => {
  const book = completedWithCompensationAndForfeit(), first = pick(book), a = book.years[2026]!.assessments[first.teamId]!;
  expect(a.result.nextDraftOrdinaryFirstRoundForfeitures).toBe(1);
  expect(a.payment).toBeNull(); expect(a.result.overageFeeCents).toBe(a.result.excessUSD * 75);
  expect(Object.values(book.forfeitures)).toHaveLength(1);
  expect(Object.values(book.compensations)).toHaveLength(1);
  expect(assessMlbLedgerPool(book, 2026, first.teamId, a.assessedOn)).toBe(book);
  expect(() => assessMlbLedgerPool(book, 2026, first.teamId, '2026-07-29')).toThrow(/conflicting/);
  const next = registerMlbLedgerPlan(book, request(2027, 30, 'live')), year = next.years[2027]!;
  const ownFirst = year.order.map(id => year.picks[id]!).filter(row => row.teamId === first.teamId && row.round === 1);
  expect(ownFirst).toHaveLength(1); expect(ownFirst[0]!.selectionKind).toBe('unsigned-compensation');
  expect(year.order).toHaveLength(600);
  expect(next.years[2026]!.assessments[first.teamId]!.payment).toBeNull();
  expect(Object.values(next.compensations)[0]!.consumedByPlan).toBe(year.planId);
  expect(Object.values(next.forfeitures)[0]!.consumedByPlan).toBe(year.planId);
  expect(registerMlbLedgerPlan(next, JSON.parse(JSON.stringify(request(2027, 30, 'live'))))).toBe(next);
  expect(Object.values(book.compensations)[0]!.consumedByPlan).toBeUndefined();
});

it('records the exact fee receipt separately, is idempotent after JSON restoration, and refuses amount/date/purpose conflicts', () => {
  const book = freeze(completedWithCompensationAndForfeit()), team = pick(book).teamId, assessment = book.years[2026]!.assessments[team]!;
  const payment = verified({ cashBookId: 'verified-test-cash', cashReceiptId: 'fee-payment', cashRevision: 'fee-revision', purpose: 'draft-overage-fee',
    sourceId: assessment.id, teamId: team, draftYear: 2026, paidOn: '2026-07-29', calendarYear: 2026, amountCents: assessment.result.overageFeeCents });
  const paid = recordMlbLedgerAssessmentPayment(book, assessment.id, payment);
  expect(paid.years[2026]!.assessments[team]!.payment).toEqual(payment);
  expect(paid.forfeitures).toEqual(book.forfeitures);
  expect(recordMlbLedgerAssessmentPayment(paid, assessment.id, payment)).toBe(paid);
  expect(recordMlbLedgerAssessmentPayment(JSON.parse(JSON.stringify(paid)), assessment.id, payment)).toEqual(paid);
  for (const wrong of [
    verified({ ...payment, amountCents: payment.amountCents + 1 }), verified({ ...payment, paidOn: '2026-07-27' }),
    verified({ ...payment, purpose: 'draft-signing-bonus' }), verified({ ...payment, teamId: 'other' }),
  ]) rejectsWithoutMutation(book, b => recordMlbLedgerAssessmentPayment(b, assessment.id, wrong), /mismatch/);
  expect(() => recordMlbLedgerAssessmentPayment(paid, assessment.id, verified({ ...payment, cashReceiptId: 'different-payment' }))).toThrow(/conflicting/);
});

it('preserves re-entry history and awards one new compensation when a compensation selection itself expires unsigned', () => {
  const prior = completedWithCompensationAndForfeit(); let book = registerMlbLedgerPlan(prior, request(2027, 30, 'live'));
  const compensation = Object.values(book.years[2027]!.picks).find(row => row.selectionKind === 'unsigned-compensation')!;
  for (const id of book.years[2027]!.order) {
    const row = book.years[2027]!.picks[id]!;
    if (id === compensation.pickId) { book = select(book, row, 'unsigned-source'); break; }
    book = passMlbLedgerPick(book, id, row.scheduledOn);
  }
  book = expireMlbLedgerSelections(book, '2027-07-28');
  const rights = Object.values(book.compensations);
  expect(rights).toHaveLength(2);
  expect(rights.find(right => right.targetYear === 2028)).toMatchObject({ sourcePickId: compensation.pickId, playerId: 'unsigned-source', sourceRound: 1 });
  expect(rights.find(right => right.targetYear === 2027)?.consumedByPlan).toBe(book.years[2027]!.planId);
  expect(expireMlbLedgerSelections(JSON.parse(JSON.stringify(book)), '2027-07-29')).toEqual(book);
});

it('rejects corrupted rights/consumption and plan conflicts without changing any prior state', () => {
  const original = completedWithCompensationAndForfeit(), right = Object.values(original.compensations)[0]!;
  const corruptRecipient = structuredClone(original); corruptRecipient.compensations[right.id] = { ...right, recipient: 'missing-club' };
  rejectsWithoutMutation(corruptRecipient, b => registerMlbLedgerPlan(b, request(2027, 30, 'live')), /compensation identity/);
  const corruptConsumed = structuredClone(original); corruptConsumed.compensations[right.id]!.consumedByPlan = 'other-plan';
  rejectsWithoutMutation(corruptConsumed, b => registerMlbLedgerPlan(b, request(2027, 30, 'live')), /consumption/);
  const next = registerMlbLedgerPlan(original, request(2027, 30, 'live'));
  rejectsWithoutMutation(next, b => registerMlbLedgerPlan(b, { ...request(2027, 30, 'live'), policyVersion: 'other-policy' }), /conflicting/);
});

it('rejects invalid dates and an unrepresentable next-year compensation atomically rather than truncating the history', () => {
  const base = opened(), first = pick(base);
  rejectsWithoutMutation(base, b => expireMlbLedgerSelections(b, '2026-02-30'), /expiry date/);
  rejectsWithoutMutation(base, b => selectMlbLedgerPick(b, first.pickId, { playerId: 'p', selectedOn: first.scheduledOn, expiresOn: '2026-07-10' }), /selection facts/);
  const lastYear = opened(9999), lastPick = pick(lastYear, 0, 9999), selected = select(lastYear, lastPick, 'last-supported-year');
  rejectsWithoutMutation(selected, b => expireMlbLedgerSelections(b, '9999-07-28'), /compensation/);
  expect(selected.years[9999]!.picks[lastPick.pickId]!.outcome.status).toBe('selected');
  expect(Object.keys(selected.compensations)).toHaveLength(0);
});


it('shares untouched history and picks while copying every changed event path', () => {
  const prior = freeze(completedWithCompensationAndForfeit());
  const registered = registerMlbLedgerPlan(prior, request(2027, 30, 'live'));
  expect(registered.years[2026]).toBe(prior.years[2026]);
  const first = pick(registered, 0, 2027), second = pick(registered, 1, 2027);
  const selected = select(freeze(registered), first);
  expect(selected).not.toBe(registered);
  expect(selected.years).not.toBe(registered.years);
  expect(selected.years[2027]).not.toBe(registered.years[2027]);
  expect(selected.years[2027]!.picks).not.toBe(registered.years[2027]!.picks);
  expect(selected.years[2026]).toBe(registered.years[2026]);
  expect(selected.years[2027]!.picks[second.pickId]).toBe(second);
  expect(selected.compensations).toBe(registered.compensations);
  const signed = signMlbLedgerPick(freeze(selected), first.pickId, signing(pick(selected, 0, 2027)));
  expect(signed.years[2026]).toBe(prior.years[2026]);
  expect(signed.years[2027]!.picks[second.pickId]).toBe(second);
  expect(registered.years[2027]!.picks[first.pickId]!.outcome.status).toBe('scheduled');
  assertMlbLedger(signed);
});

it.each(['__proto__', 'constructor'])('uses own dictionary entries for club %s without prototype mutation', special => {
  const baseOrder = clubIds(30); baseOrder[0] = special;
  const ordinary = mlbDraftOrder({ seed: `reserved:${special}`, baseOrder, nonPlayoffOrder: baseOrder.slice(0, 18) });
  const input = { ...request(), baseOrder, basePicks: ordinary.picks, lottery: ordinary.lottery };
  const open = registerMlbLedgerPlan(emptyMlbDraftLedger(), input);
  const done = passRemaining(open), assessed = assessMlbLedgerPool(freeze(done), 2026, special, '2026-07-28');
  expect(Object.hasOwn(assessed.years[2026]!.assessments, special)).toBe(true);
  expect(assessed.years[2026]!.assessments[special]!.teamId).toBe(special);
  expect(Object.getPrototypeOf(assessed.years[2026]!.assessments)).toBe(Object.prototype);
  expect(Object.hasOwn(done.years[2026]!.assessments, special)).toBe(false);
  assertMlbLedger(JSON.parse(JSON.stringify(assessed)));
  const polluted = structuredClone(open);
  polluted.compensations = Object.create({ [special]: { id: 'not-an-own-right' } });
  expect(() => registerMlbLedgerPlan(polluted, input)).toThrow(/book shape/);
  const ownInvalid = structuredClone(open);
  ownInvalid.compensations = JSON.parse(`{"${special}":{"id":"invalid"}}`);
  expect(() => registerMlbLedgerPlan(ownInvalid, input)).toThrow();
});

it('keeps batched selections and actual signing certificates identical, then revalidates a reloaded year', () => {
  const initial = opened(), batch = createMlbLedgerValidationBatch();
  let ordinary = initial, batched = initial;
  for (let index = 0; index < 32; index++) {
    const row = pick(ordinary, index);
    const facts = { playerId: `player:${row.pickId}`, selectedOn: row.scheduledOn, expiresOn: '2026-07-27' };
    ordinary = selectMlbLedgerPick(ordinary, row.pickId, facts);
    batched = selectMlbLedgerPick(batched, row.pickId, facts, batch);
    const agreement = signing(pick(ordinary, index));
    ordinary = signMlbLedgerPick(ordinary, row.pickId, agreement);
    batched = signMlbLedgerPick(batched, row.pickId, agreement, batch);
  }
  expect(JSON.stringify(batched)).toBe(JSON.stringify(ordinary));
  assertMlbLedger(batched);
  const saved = JSON.parse(JSON.stringify(batched)) as MlbDraftLedger;
  pick(saved, 0).slotUSD++;
  const row = pick(saved, 32);
  expect(() => selectMlbLedgerPick(saved, row.pickId,
    { playerId: 'new', selectedOn: row.scheduledOn, expiresOn: '2026-07-27' }, createMlbLedgerValidationBatch())).toThrow('pick slot/date');
});
