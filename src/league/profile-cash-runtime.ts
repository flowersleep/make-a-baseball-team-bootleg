import type { ProfileConfirmedCashObligation } from './profile-cash-obligations';
import { addCalendarDays } from './profile-calendar';
import { createProfileCashBook,openProfileCashAccount,commitProfileCash,prepareProfileCash,profileCashReceipt,stageProfileCashBook,adoptProfileCashJournal,type ProfileCashBook,type ProfileCashOpening,type ProfileCashPayment } from './profile-cash-book';
import { profileCashDate,profileMonthlyFixedCash,recordProfileCashSolvency,type ProfileCashOperatingPlan,type ProfileCashSolvencyYear } from './profile-cash-calendar';
import { createProfilePayrollAccrualBook,prepareProfilePayrollAccrualDay,adoptProfilePayrollAccrualDay,type ProfilePayrollAccrualBook,type ProfilePayrollBatch,type ProfilePayrollObservation } from './profile-payroll-accrual';
import { payProfilePayrollDay,profileAcquisitionCash } from './profile-payroll-payments';
import { applyMinorOperatingEvent,closeMinorOperatingYear,type ProfileMinorOperatingBook } from './profile-minor-operating-account';
import type { ProfileMajorPayCalendar } from './profile-major-payroll';

export interface ProfileCashMonth {
  month:string; clubId:string; openedOn:string; through:string;
  openingCents:number; inflowCents:number; outflowCents:number; closingCents:number; availableCents:number;
}
export interface ProfileCashRuntime {
  schema:1; openedOn:string; through?:string; cash:ProfileCashBook;
  confirmedObligations?: Record<string, ProfileConfirmedCashObligation>;
  payroll:Record<number,ProfilePayrollAccrualBook>; minor:Record<number,ProfileMinorOperatingBook>;
  solvency:Record<number,ProfileCashSolvencyYear>; months:Record<string,ProfileCashMonth>;
  scheduledPayments?: Record<string, ProfileCashPayment>;
}
export function createProfileCashRuntime(id:string,openedOn:string,openings:readonly ProfileCashOpening[]):ProfileCashRuntime {
  profileCashDate(openedOn);
  const cash=createProfileCashBook(id);
  for(const opening of openings) {
    if(opening.openedOn!==openedOn || opening.source.kind==='restricted-minor-operations') throw new Error('Actual cash starts from explicit club openings');
    openProfileCashAccount(cash,opening);
  }
  if(!openings.length) throw new Error('Actual cash needs an opening');
  return {schema:1,openedOn,cash,payroll:{},minor:{},solvency:{},months:{}};
}
export function runtimeAcquisitionCash(book:ProfileCashRuntime,clubId:string) {
  const confirmed = Object.values(book.confirmedObligations ?? {}).reduce((sum, row) =>
    sum + (row.payment.fromClubId === clubId ? row.payment.amountCents : 0), 0);
  return profileAcquisitionCash(book.cash,Object.values(book.payroll),clubId,confirmed,book.minor);
}
const cashClubExists = (book: ProfileCashRuntime, id: string) => Object.hasOwn(book.cash.clubs, id);
function monthRow(book:ProfileCashRuntime,clubId:string,date:string,balance:number) {
  const month=date.slice(0,7),key=`${month}:${clubId}`;
  return book.months[key] ??= {month,clubId,openedOn:date,through:date,openingCents:balance,inflowCents:0,outflowCents:0,closingCents:balance,availableCents:runtimeAcquisitionCash(book,clubId)};
}
function recordPaidFlow(book:ProfileCashRuntime,request:ProfileCashPayment,date:string,before:Pick<ProfileCashBook,'clubs'>) {
  for(const [clubId,sign] of [[request.fromClubId,-1],[request.toClubId,1]] as const) {
    if(!clubId || book.cash.clubs[clubId]!.opening.source.kind==='restricted-minor-operations') continue;
    const row=monthRow(book,clubId,date,before.clubs[clubId]!.balanceCents);
    if(sign<0) row.outflowCents+=request.amountCents; else row.inflowCents+=request.amountCents;
    row.through=date;row.closingCents=book.cash.clubs[clubId]!.balanceCents;
    row.availableCents=runtimeAcquisitionCash(book,clubId);
  }
}
function adoptCash(book: ProfileCashRuntime, next: ProfileCashBook, date: string, operationIds: readonly string[]) {
  const before=book.cash;book.cash=next;
  for (const id of operationIds) {
    const receipt = profileCashReceipt(next, id)!;
    if (receipt.status !== 'paid' || profileCashReceipt(before, id)?.status === 'paid') continue;
    if(receipt.request.kind!=='payment' || receipt.paidOn!==date) throw new Error('Actual cash adoption has an inconsistent payment date');
    recordPaidFlow(book,receipt.request,date,before);
  }
}
/** Shared by gates, accepted contracts and other dated cash events. Never derives an operation
 * from the display fund or a year-end projected report. Elective spending uses available cash. */
export function applyProfileRuntimePayment(book:ProfileCashRuntime,request:ProfileCashPayment):boolean {
  if(request.date<book.openedOn || book.through && request.date<=book.through) {
    const old=profileCashReceipt(book.cash, request.id);
    if(!old) throw new Error('Cash payment cannot revise a closed day');
    try { prepareProfileCash(book.cash,request,book.through ?? book.openedOn); }
    catch { throw new Error('Cash payment cannot revise a closed day'); }
    return false;
  }
  if(request.fromClubId && request.admission==='elective' && !profileCashReceipt(book.cash, request.id) && runtimeAcquisitionCash(book,request.fromClubId)<request.amountCents) throw new Error('Acquisition exceeds uncommitted actual cash');
  // Commit replaces the affected account records. Keep just those two pre-payment balances.
  const clubs: ProfileCashBook['clubs'] = {};
  if (request.fromClubId) clubs[request.fromClubId] = book.cash.clubs[request.fromClubId]!;
  if (request.toClubId) clubs[request.toClubId] = book.cash.clubs[request.toClubId]!;
  const before = { clubs };
  const result=commitProfileCash(book.cash,prepareProfileCash(book.cash,request));
  if(result.changed && result.receipt.status==='paid') recordPaidFlow(book,result.receipt.request as ProfileCashPayment,request.date,before);
  if (result.changed && result.receipt.status === 'unpaid' && request.fromClubId &&
      book.cash.clubs[request.fromClubId]!.opening.source.kind !== 'restricted-minor-operations') {
    const row = monthRow(book, request.fromClubId, request.date, before.clubs[request.fromClubId]!.balanceCents);
    row.through = request.date;
    row.availableCents = runtimeAcquisitionCash(book, request.fromClubId);
  }
  return result.changed;
}

/** All clubs use the same C-month/P15 calendar. Call after today's games and before transfers
 * effective tomorrow. The caller observes current ownership; no missing days are reconstructed. */
export function closeProfileCashDay(book:ProfileCashRuntime,date:string,observed:readonly ProfilePayrollObservation[],plans:Readonly<Record<string,ProfileCashOperatingPlan>>,
  calendarFor:(clubId:string)=>ProfileMajorPayCalendar,userClubId?:string,newlyPaid?: ProfilePayrollBatch[]):boolean {
  if(book.through===date) return false;
  if(date!==(book.through?addCalendarDays(book.through,1):book.openedOn)) throw new Error('Actual cash requires consecutive observed days');
  const {year,monthEnd,payday}=profileCashDate(date);
  const clubs=Object.entries(book.cash.clubs).filter(([,row])=>row.opening.source.kind!=='restricted-minor-operations').map(([id])=>id);
  for(const id of clubs) if(!plans[id]) throw new Error('Every cash club requires an operating plan');
  for (const row of observed) if (row.rule5Share && !cashClubExists(book, row.rule5Share.returningClub)) throw new Error('Rule 5 salary payer has no cash account');
  // Prepare the complete financial day before adoption. Immutable interval tails are shared.
  const cash = book.cash;
  const confirmedDue = Object.values(book.confirmedObligations ?? {}).filter(row => row.payment.date === date).map(row => row.payment);
  const due = [...Object.values(book.scheduledPayments ?? {}).filter(payment => payment.date === date), ...confirmedDue];
  const next: ProfileCashRuntime = {
    ...book,
    cash: payday || due.length ? stageProfileCashBook(cash, true) : cash,
    payroll: { ...book.payroll }, minor: { ...book.minor }, solvency: { ...book.solvency }, months: {},
  };
  const old=book.payroll[year];
  let payroll=old?{...old,players:payday?{...old.players}:old.players}:createProfilePayrollAccrualBook(date);
  let minor=book.minor[year] ?? {schema:1 as const,year,clubs:{},events:{}};
  const accrued = prepareProfilePayrollAccrualDay(payroll,date,observed,calendarFor);
  // P15 reads each player's new amount before paying. Other days only read club totals,
  // so their player updates can wait until all financial operations have succeeded.
  payroll = payday ? adoptProfilePayrollAccrualDay(accrued, true) : accrued.book;
  next.payroll[year]=payroll;
  next.minor[year]=minor;
  for (const id of clubs) {
    const key = `${date.slice(0, 7)}:${id}`, oldMonth = book.months[key];
    if (oldMonth) next.months[key] = { ...oldMonth };
    else monthRow(next, id, date, next.cash.clubs[id]!.balanceCents);
  }
  if (due.length) {
    next.scheduledPayments = { ...book.scheduledPayments };
    if (confirmedDue.length) next.confirmedObligations = { ...book.confirmedObligations };
    for (const payment of due) {
      // The due receipt (paid or unpaid) now owns this liability; never count both.
      if (next.confirmedObligations?.[payment.id]) delete next.confirmedObligations[payment.id];
      applyProfileRuntimePayment(next, payment);
      delete next.scheduledPayments[payment.id];
    }
  }
  if(date===monthEnd) for(const id of clubs) {
    const fixed=profileMonthlyFixedCash(date,plans[id]!);
    for(const [category,amountCents] of Object.entries(fixed)) {
      if(category==='minorInclusiveBudget' || !amountCents) continue;
      const income=['support','broadcast','sponsors','merchandise','investment-income'].includes(category);
      applyProfileRuntimePayment(next,{id:`monthly:${date}:${id}:${category}`,basis:'actual',kind:'payment',date,accountingYear:year,category,evidenceRef:`C-month:${date}:${id}`,
        ...(income?{toClubId:id}:{fromClubId:id,admission:'obligation' as const}),amountCents});
    }
    const before = { clubs: { [id]: next.cash.clubs[id]! } };
    const funded=applyMinorOperatingEvent(next.cash,minor,{id:`monthly-minors:${date}:${id}`,clubId:id,date,kind:'monthly-budget',amountCents:fixed.minorInclusiveBudget,evidenceRef:`C-month-M2:${date}:${id}`});
    minor = funded.book;
    next.minor[year] = minor;
    const funding = funded.fundingId ? profileCashReceipt(next.cash, funded.fundingId) : undefined;
    if (funding?.status === 'paid' && funding.request.kind === 'payment') recordPaidFlow(next, funding.request, date, before);
  }
  const paid=payProfilePayrollDay(next.cash,payroll,date,minor);
  payroll=paid.payroll;minor=paid.minor!;next.payroll[year]=payroll;next.minor[year]=minor;adoptCash(next,paid.cash,date,paid.operationIds);
  if(date===`${year}-12-31`) {
    const closed=closeMinorOperatingYear(next.cash,minor,date);next.minor[year]=closed.book;
    // Year-end disbursements are from restricted accounts, outside the owner's monthly flow.
    next.cash = closed.cash;
  }
  const oldSolvency=book.solvency[year],solvency:ProfileCashSolvencyYear=oldSolvency?{...oldSolvency,clubs:{...oldSolvency.clubs}}:{year,clubs:{}};
  const available = Object.fromEntries(clubs.map(id => [id, runtimeAcquisitionCash(next, id)]));
  recordProfileCashSolvency(solvency,date,Object.fromEntries(clubs.filter(id=>id!==userClubId).map(id=>[id,available[id]!])));
  next.solvency[year]=solvency;
  for(const id of clubs) {
    const row=monthRow(next,id,date,next.cash.clubs[id]!.balanceCents);
    row.through=date;row.closingCents=next.cash.clubs[id]!.balanceCents;row.availableCents=available[id]!;
    if(row.closingCents!==row.openingCents+row.inflowCents-row.outflowCents) throw new Error('Monthly cash flow does not reconcile');
  }
  if (newlyPaid) for (const id of paid.operationIds) {
    const receipt = profileCashReceipt(next.cash, id)!;
    if (receipt.status !== 'paid' || cash.operations[id]?.status === 'paid') continue;
    const batch = next.payroll[receipt.request.accountingYear]?.batches[id];
    if (batch) newlyPaid.push(batch);
  }
  // Only this month's participating clubs changed. Adopt after every fallible day check;
  // preserve the existing historical rows and their serialized insertion order.
  Object.assign(book.months, next.months);
  next.months = book.months;
  next.cash=adoptProfileCashJournal(next.cash);
  if (!payday) adoptProfilePayrollAccrualDay(accrued);
  next.through=date;Object.assign(book,next);return true;
}
