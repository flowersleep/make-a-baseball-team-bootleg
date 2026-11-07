import { copyProfileRule5SalaryShare, profileRule5SalaryAllocations, sameProfileRule5SalaryShare, type ProfileRule5SalaryShare, type ProfileSalaryAllocation } from './profile-rule5-payroll';
import { addCalendarDays } from './profile-calendar';
import { profileCashDate } from './profile-cash-calendar';
import { observedProfileMajorDailyPay, profileMajorPayDayContext, type ProfileMajorPayCalendar, type ProfilePayrollAssignment } from './profile-major-payroll';

export type ProfilePayrollCost = 'major' | 'minor';
export interface ProfilePayrollObservation extends ProfilePayrollAssignment { playerId: string; contractRef: string; rule5Share?: ProfileRule5SalaryShare }
export interface ProfilePayrollAccrualSegment {
  from: string; through: string; assignment: ProfilePayrollObservation; dailyNative: number; cost: ProfilePayrollCost;
  allocations?: ProfileSalaryAllocation[];
}
export interface ProfilePlayerAccrual {
  segments: ProfilePayrollAccrualSegment[];
  totals: Record<string, { clubId: string; cost: ProfilePayrollCost; rawNative: number; accruedCents: number; batchedCents: number }>;
}
export interface ProfilePayrollBatch {
  id: string; year: number; dueOn: string; clubId: string; cost: ProfilePayrollCost; amountCents: number;
  players: { playerId: string; amountCents: number }[];
}
export interface ProfilePayrollAccrualBook {
  schema: 1; year: number; openedOn: string; through?: string;
  players: Record<string, ProfilePlayerAccrual>;
  clubs: Record<string, { majorCents: number; minorCents: number; unbatchedCents: number }>;
  batches: Record<string, ProfilePayrollBatch>;
}
const safeId = (id: string) => !!id && id !== '__proto__' && id !== 'constructor' && id !== 'prototype';
const cents = (n: number) => { const value = Math.round(n * 100_000); if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid accrued salary'); return value; };
interface ProfileAccrualUpdate {
  playerId: string;
  key: string;
  rawNative: number;
  accruedCents: number;
  clubId: string;
  cost: ProfilePayrollCost;
  totalsOnly?: true;
  evidence?: ProfilePayrollObservation;
  segment?: ProfilePayrollAccrualSegment;
}
const totalKey = (club: string, cost: ProfilePayrollCost) => `${club}:${cost}`;

interface PayrollRowFacts { immutable: boolean; cost: ProfilePayrollCost; key: string }
const fixedRowFacts = new WeakMap<ProfilePayrollObservation, PayrollRowFacts>();
function payrollRowFacts(row: ProfilePayrollObservation): PayrollRowFacts {
  const saved = fixedRowFacts.get(row);
  if (saved) return saved;
  if (!safeId(row.playerId) || !safeId(row.teamId) || !safeId(row.contractRef)) throw new Error('Invalid or duplicate payroll observation');
  const immutable = Object.isFrozen(row) && (!row.rule5Share || Object.isFrozen(row.rule5Share) && Object.isFrozen(row.rule5Share.baseline));
  const cost = row.contractKind === 'major' && (row.majorSalaryGuaranteed || row.level === 'major') ? 'major' : 'minor';
  const facts: PayrollRowFacts = { immutable, cost, key: totalKey(row.teamId, cost) };
  if (immutable) fixedRowFacts.set(row, facts);
  return facts;
}

export function createProfilePayrollAccrualBook(openedOn: string): ProfilePayrollAccrualBook {
  const { year } = profileCashDate(openedOn);
  return { schema: 1, year, openedOn, players: {}, clubs: {}, batches: {} };
}
function sameAssignment(a: ProfilePayrollObservation, b: ProfilePayrollObservation): boolean {
  return a === b || a.playerId === b.playerId && a.contractRef === b.contractRef && a.teamId === b.teamId && a.level === b.level &&
    a.firstSignedOn === b.firstSignedOn && a.contractKind === b.contractKind && a.majorAnnual === b.majorAnnual &&
    a.minorAnnual === b.minorAnnual && a.minorWeekly === b.minorWeekly && a.majorSalaryGuaranteed === b.majorSalaryGuaranteed && a.employment === b.employment && sameProfileRule5SalaryShare(a.rule5Share, b.rule5Share);
}

/** Prepare a complete observed day without touching its owned player dictionary. The caller may
 * finish the remaining financial checks before adopting the prepared player rows. */
export function prepareProfilePayrollAccrualDay(book: ProfilePayrollAccrualBook, date: string, rows: readonly ProfilePayrollObservation[],
  calendarFor: (clubId: string) => ProfileMajorPayCalendar) {
  if (book.schema !== 1 || profileCashDate(date).year !== book.year) throw new Error('Invalid payroll book year');
  if (book.through === date) return { book, updates: [] as ProfileAccrualUpdate[] };
  if (date !== (book.through ? addCalendarDays(book.through, 1) : book.openedOn)) throw new Error('Payroll accrual requires consecutive observed dates');
  const seen = new Set<string>(), updates: ProfileAccrualUpdate[] = [];
  const clubs: ProfilePayrollAccrualBook['clubs'] = {};
  type ClubDay = { clubId: string; calendar: ProfileMajorPayCalendar; context: ReturnType<typeof profileMajorPayDayContext> };
  const calendars = new Map<string, ClubDay>();
  const dayContext = new Map<ProfileMajorPayCalendar, ReturnType<typeof profileMajorPayDayContext>>();
  let currentDay: ClubDay | undefined;
  for (const row of rows) {
    const facts = payrollRowFacts(row);
    if (seen.has(row.playerId)) throw new Error('Invalid or duplicate payroll observation');
    seen.add(row.playerId);
    if (currentDay?.clubId !== row.teamId) {
      currentDay = calendars.get(row.teamId);
      if (!currentDay) {
        const calendar = calendarFor(row.teamId);
        let context = dayContext.get(calendar);
        if (!context) { context = profileMajorPayDayContext(date, calendar); dayContext.set(calendar, context); }
        currentDay = { clubId: row.teamId, calendar, context };
        calendars.set(row.teamId, currentDay);
      }
    }
    const { calendar, context } = currentDay;
    const dailyNative = observedProfileMajorDailyPay(row, date, calendar, context);
    if (!Number.isFinite(dailyNative) || dailyNative < 0) throw new Error('Invalid daily pay');
    if (!dailyNative) continue;
    const cost = facts.cost;
    const allocations = row.rule5Share ? profileRule5SalaryAllocations(row.rule5Share, row.playerId, row, date, calendar, dailyNative) : undefined;
    if (allocations?.some(row => !safeId(row.clubId))) throw new Error('Invalid salary allocation club');
    const clubId = allocations?.[0]?.clubId ?? row.teamId, charged = allocations?.[0]?.dailyNative ?? dailyNative;
    const key = allocations ? totalKey(clubId, cost) : facts.key, old = book.players[row.playerId], previous = old?.totals[key];
    const rawNative = (previous?.rawNative ?? 0) + charged, accruedCents = cents(rawNative);
    const delta = accruedCents - (previous?.accruedCents ?? 0);
    if (!Number.isSafeInteger(delta) || delta < 0) throw new Error('Invalid payroll club totals');
    const club = clubs[clubId] ??= { ...(book.clubs[clubId] ?? { majorCents: 0, minorCents: 0, unbatchedCents: 0 }) };
    const keyOfCost = cost === 'major' ? 'majorCents' : 'minorCents';
    club[keyOfCost] += delta;
    club.unbatchedCents += delta;
    const last = old?.segments[old.segments.length - 1];
    const sameAllocations = !allocations ? !last?.allocations : last?.allocations?.length === allocations.length &&
      allocations.every((row, i) => row.clubId === last.allocations![i]!.clubId && row.dailyNative === last.allocations![i]!.dailyNative);
    const extend = last && last.through === book.through && last.dailyNative === dailyNative && last.cost === cost && sameAssignment(last.assignment, row) && sameAllocations;
    const immutable = facts.immutable;
    const update: ProfileAccrualUpdate = { playerId: row.playerId, key, rawNative, accruedCents, clubId, cost };
    if (!extend) update.segment = { from: date, through: date, assignment: immutable ? row : { ...row,
      ...(row.rule5Share ? { rule5Share: copyProfileRule5SalaryShare(row.rule5Share) } : {}) }, dailyNative, cost,
      ...(allocations ? { allocations } : {}) };
    else if (last.assignment !== row && immutable) update.evidence = row;
    updates.push(update);
    if (allocations) for (const allocation of allocations.slice(1)) {
      const key = totalKey(allocation.clubId, cost), previous = old?.totals[key];
      const rawNative = (previous?.rawNative ?? 0) + allocation.dailyNative, accruedCents = cents(rawNative);
      const delta = accruedCents - (previous?.accruedCents ?? 0);
      if (!Number.isSafeInteger(delta) || delta < 0) throw new Error('Invalid payroll club totals');
      const club = clubs[allocation.clubId] ??= { ...(book.clubs[allocation.clubId] ?? { majorCents: 0, minorCents: 0, unbatchedCents: 0 }) };
      club[keyOfCost] += delta; club.unbatchedCents += delta;
      updates.push({ playerId: row.playerId, key, rawNative, accruedCents, clubId: allocation.clubId, cost, totalsOnly: true });
    }
  }
  // Every increment is a nonnegative safe integer. Check initial and final club
  // bounds once per club before adoption, rather than for each of its 175 players.
  for (const [id, club] of Object.entries(clubs)) {
    if (Object.values(book.clubs[id] ?? {}).some(n => !Number.isSafeInteger(n) || n < 0) ||
        Object.values(club).some(n => !Number.isSafeInteger(n) || n < 0)) throw new Error('Invalid payroll club totals');
  }
  return { book: { ...book, clubs: { ...book.clubs, ...clubs }, through: date }, updates };
}

/** Adopt only after all fallible checks. An ordinary financial day owns these mutable rows.
 * P15 needs the new rows before checking its cash transactions, so it requests isolated copies. */
export function adoptProfilePayrollAccrualDay(prepared: ReturnType<typeof prepareProfilePayrollAccrualDay>, isolate = false): ProfilePayrollAccrualBook {
  for (const update of prepared.updates) {
    const old = prepared.book.players[update.playerId];
    const player = !old ? { segments: [], totals: {} } as ProfilePlayerAccrual :
      isolate ? { segments: [...old.segments], totals: { ...old.totals } } : old;
    const previous = player.totals[update.key];
    if (previous && !isolate) { previous.rawNative = update.rawNative; previous.accruedCents = update.accruedCents; }
    else player.totals[update.key] = { clubId: update.clubId, cost: update.cost, rawNative: update.rawNative,
      accruedCents: update.accruedCents, batchedCents: previous?.batchedCents ?? 0 };
    if (update.segment) player.segments.push(update.segment);
    else if (!update.totalsOnly) {
      const last = player.segments[player.segments.length - 1]!;
      const tail = isolate ? { ...last } : last;
      tail.through = prepared.book.through!;
      if (update.evidence) tail.assignment = update.evidence;
      if (isolate) player.segments[player.segments.length - 1] = tail;
    }
    if (!old || isolate) prepared.book.players[update.playerId] = player;
  }
  return prepared.book;
}

/** Observed assignments only. No games or service days are manufactured. Invalid observations
 * cannot leave a partial day; the runtime can additionally defer adoption until cash checks pass. */
export function accrueProfilePayrollDay(book: ProfilePayrollAccrualBook, date: string, rows: readonly ProfilePayrollObservation[],
  calendarFor: (clubId: string) => ProfileMajorPayCalendar): boolean {
  const prepared = prepareProfilePayrollAccrualDay(book, date, rows, calendarFor);
  if (prepared.book === book) return false;
  Object.assign(book, adoptProfilePayrollAccrualDay(prepared));
  return true;
}

/** Not-yet-due wages reduce acquisition cash even if the cash balance is insufficient.
 * Once batched, cash receipts (paid or unpaid) take over; never subtract both obligations. */
export function profileUnbatchedPayroll(book: ProfilePayrollAccrualBook, clubId: string): number {
  const amount = book.clubs[clubId]?.unbatchedCents ?? 0;
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Invalid unbatched payroll');
  return amount;
}

/** Prepare P15 obligations without labelling them paid. Caller validates/applies the matching cash
 * transactions before adopting the returned book. A failed transfer preserves the original book. */
export function prepareProfilePayrollBatches(book: ProfilePayrollAccrualBook, date: string): { book: ProfilePayrollAccrualBook; batches: ProfilePayrollBatch[] } {
  if (book.schema !== 1 || profileCashDate(date).year !== book.year || book.through !== date) throw new Error('Payday requires the completed accrual day');
  if (!profileCashDate(date).payday) return { book, batches: [] };
  const updates: Record<string, ProfilePlayerAccrual> = {}, batches: Record<string, ProfilePayrollBatch> = {};
  for (const [playerId, player] of Object.entries(book.players)) for (const [key, total] of Object.entries(player.totals)) {
    const amountCents = total.accruedCents - total.batchedCents;
    if (!Number.isSafeInteger(amountCents) || amountCents < 0) throw new Error('Invalid accrued payroll remainder');
    if (!amountCents) continue;
    const id = `payroll:${date}:${key}`;
    if (book.batches[id]) throw new Error('Completed payroll batch has new same-day accrual');
    const batch = batches[id] ??= { id, year: book.year, dueOn: date, clubId: total.clubId, cost: total.cost, amountCents: 0, players: [] };
    batch.amountCents += amountCents;
    if (!Number.isSafeInteger(batch.amountCents)) throw new Error('Payroll batch exceeds safe cents');
    batch.players.push({ playerId, amountCents });
    const next = updates[playerId] ??= { ...player, totals: { ...player.totals } };
    next.totals[key] = { ...total, batchedCents: total.accruedCents };
  }
  if (!Object.keys(batches).length) return { book, batches: [] };
  const clubs = { ...book.clubs };
  for (const batch of Object.values(batches)) {
    const club = clubs[batch.clubId]!;
    clubs[batch.clubId] = { ...club, unbatchedCents: club.unbatchedCents - batch.amountCents };
    if (clubs[batch.clubId]!.unbatchedCents < 0) throw new Error('Payroll batch exceeds unbatched obligations');
  }
  return { book: { ...book, players: { ...book.players, ...updates }, clubs, batches: { ...book.batches, ...batches } }, batches: Object.values(batches) };
}
