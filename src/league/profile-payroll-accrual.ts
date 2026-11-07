import { addCalendarDays } from './profile-calendar';
import { profileCashDate } from './profile-cash-calendar';
import { profileMajorDailyPay, profileMajorPayDayContext, type ProfileMajorPayCalendar, type ProfilePayrollAssignment } from './profile-major-payroll';

export type ProfilePayrollCost = 'major' | 'minor';
export interface ProfilePayrollObservation extends ProfilePayrollAssignment { playerId: string; contractRef: string }
export interface ProfilePayrollAccrualSegment {
  from: string; through: string; assignment: ProfilePayrollObservation; dailyNative: number; cost: ProfilePayrollCost;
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
const safeId = (id: string) => !!id && !['__proto__', 'constructor', 'prototype'].includes(id);
const cents = (n: number) => { const value = Math.round(n * 100_000); if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid accrued salary'); return value; };
const totalKey = (club: string, cost: ProfilePayrollCost) => `${club}:${cost}`;

export function createProfilePayrollAccrualBook(openedOn: string): ProfilePayrollAccrualBook {
  const { year } = profileCashDate(openedOn);
  return { schema: 1, year, openedOn, players: {}, clubs: {}, batches: {} };
}
function sameAssignment(a: ProfilePayrollObservation, b: ProfilePayrollObservation): boolean {
  return a.playerId === b.playerId && a.contractRef === b.contractRef && a.teamId === b.teamId && a.level === b.level &&
    a.firstSignedOn === b.firstSignedOn && a.contractKind === b.contractKind && a.majorAnnual === b.majorAnnual &&
    a.minorAnnual === b.minorAnnual && a.minorWeekly === b.minorWeekly && a.majorSalaryGuaranteed === b.majorSalaryGuaranteed && a.employment === b.employment;
}

/** Prepare a complete observed day without touching its owned player dictionary. The caller may
 * finish the remaining financial checks before adopting the prepared player rows. */
export function prepareProfilePayrollAccrualDay(book: ProfilePayrollAccrualBook, date: string, rows: readonly ProfilePayrollObservation[],
  calendarFor: (clubId: string) => ProfileMajorPayCalendar) {
  if (book.schema !== 1 || profileCashDate(date).year !== book.year) throw new Error('Invalid payroll book year');
  if (book.through === date) return { book, updates: [] as [string, ProfilePlayerAccrual][] };
  if (date !== (book.through ? addCalendarDays(book.through, 1) : book.openedOn)) throw new Error('Payroll accrual requires consecutive observed dates');
  const seen = new Set<string>(), updates: [string, ProfilePlayerAccrual][] = [];
  const clubs: ProfilePayrollAccrualBook['clubs'] = {};
  const calendars = new Map<string, ProfileMajorPayCalendar>();
  const dayContext = new Map<ProfileMajorPayCalendar, ReturnType<typeof profileMajorPayDayContext>>();
  for (const row of rows) {
    if (!safeId(row.playerId) || !safeId(row.teamId) || !safeId(row.contractRef) || seen.has(row.playerId)) throw new Error('Invalid or duplicate payroll observation');
    seen.add(row.playerId);
    let calendar = calendars.get(row.teamId);
    if (!calendar) { calendar = calendarFor(row.teamId); calendars.set(row.teamId, calendar); }
    let context = dayContext.get(calendar);
    if (!context) { context = profileMajorPayDayContext(date, calendar); dayContext.set(calendar, context); }
    const dailyNative = profileMajorDailyPay(row, date, calendar, context);
    if (!Number.isFinite(dailyNative) || dailyNative < 0) throw new Error('Invalid daily pay');
    if (!dailyNative) continue;
    const cost: ProfilePayrollCost = row.contractKind === 'major' && (row.majorSalaryGuaranteed || row.level === 'major') ? 'major' : 'minor';
    const key = totalKey(row.teamId, cost), old = book.players[row.playerId], previous = old?.totals[key];
    const rawNative = (previous?.rawNative ?? 0) + dailyNative, accruedCents = cents(rawNative);
    const delta = accruedCents - (previous?.accruedCents ?? 0);
    const firstForClub = !clubs[row.teamId];
    const club = clubs[row.teamId] ??= { ...(book.clubs[row.teamId] ?? { majorCents: 0, minorCents: 0, unbatchedCents: 0 }) };
    const keyOfCost = cost === 'major' ? 'majorCents' : 'minorCents';
    club[keyOfCost] += delta;
    club.unbatchedCents += delta;
    if ((firstForClub && Object.values(club).some(n => !Number.isSafeInteger(n) || n < 0)) ||
        !Number.isSafeInteger(club[keyOfCost]) || club[keyOfCost] < 0 ||
        !Number.isSafeInteger(club.unbatchedCents) || club.unbatchedCents < 0) throw new Error('Invalid payroll club totals');
    const totals = { ...(old?.totals ?? {}), [key]: { clubId: row.teamId, cost, rawNative, accruedCents, batchedCents: previous?.batchedCents ?? 0 } };
    const segments = [...(old?.segments ?? [])], last = segments.at(-1);
    if (last && last.through === book.through && last.dailyNative === dailyNative && last.cost === cost && sameAssignment(last.assignment, row)) {
      segments[segments.length - 1] = { ...last, through: date };
    } else segments.push({ from: date, through: date, assignment: { ...row }, dailyNative, cost });
    updates.push([row.playerId, { segments, totals }]);
  }
  return { book: { ...book, clubs: { ...book.clubs, ...clubs }, through: date }, updates };
}

/** All fallible checks have finished before this dictionary adoption. Existing interval tails
 * remain immutable; no large dictionary copy is needed for an ordinary non-payday. */
export function adoptProfilePayrollAccrualDay(prepared: ReturnType<typeof prepareProfilePayrollAccrualDay>): ProfilePayrollAccrualBook {
  for (const [id, value] of prepared.updates) prepared.book.players[id] = value;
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
