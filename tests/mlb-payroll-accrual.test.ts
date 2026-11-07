import { expect, it } from 'vitest';
import { addCalendarDays } from '../src/league/profile-calendar';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { accrueProfilePayrollDay, createProfilePayrollAccrualBook, prepareProfilePayrollBatches, profileUnbatchedPayroll, type ProfilePayrollObservation } from '../src/league/profile-payroll-accrual';
const calendar = createProfileMajorPayCalendar(2026);
const row: ProfilePayrollObservation = { playerId:'p', contractRef:'signed:2025-11-18', teamId:'club', level:'major', firstSignedOn:'2025-11-18',
  contractKind:'major', majorAnnual:780, minorAnnual:63.6, minorWeekly:0, majorSalaryGuaranteed:true, employment:'active' };
it('accrues exact annual salary across P15 batches with compact observed intervals', () => {
  let book = createProfilePayrollAccrualBook('2026-03-26');
  for (let date = book.openedOn; date <= '2026-09-30'; date = addCalendarDays(date,1)) {
    accrueProfilePayrollDay(book,date,[row],()=>calendar);
    book = prepareProfilePayrollBatches(book,date).book;
  }
  expect(book.players.p!.segments).toHaveLength(1);
  expect(book.players.p!.segments[0]).toMatchObject({from:'2026-03-26',through:'2026-09-27'});
  expect(Object.values(book.batches).reduce((n,b)=>n+b.amountCents,0)).toBe(78_000_000);
  expect(profileUnbatchedPayroll(book,'club')).toBe(0);
  expect(prepareProfilePayrollBatches(book,'2026-09-30')).toEqual({book,batches:[]});
});
it('keeps unpaid accrual outside cash until payday without rounding each daily amount independently', () => {
  const book = createProfilePayrollAccrualBook('2026-03-26');
  accrueProfilePayrollDay(book,'2026-03-26',[row],()=>calendar);
  const before=structuredClone(book), pending=profileUnbatchedPayroll(book,'club');
  expect(pending).toBeGreaterThan(0);
  expect(accrueProfilePayrollDay(book,'2026-03-26',[row],()=>calendar)).toBe(false);
  expect(book).toEqual(before);
  expect(prepareProfilePayrollBatches(book,'2026-03-26')).toEqual({book,batches:[]});
});
it('does not pay unsigned dates or double count a player, and keeps failed days atomic', () => {
  const book=createProfilePayrollAccrualBook('2026-03-26');
  accrueProfilePayrollDay(book,'2026-03-26',[{...row,firstSignedOn:'2026-04-01'}],()=>calendar);
  expect(book.players).toEqual({});
  const before=structuredClone(book);
  expect(()=>accrueProfilePayrollDay(book,'2026-03-27',[row,row],()=>calendar)).toThrow('duplicate');
  expect(book).toEqual(before);
  expect(()=>accrueProfilePayrollDay(book,'2026-03-28',[row],()=>calendar)).toThrow('consecutive');
});
it('preserves observed club changes and distinguishes guaranteed major cost from minor cost', () => {
  const book=createProfilePayrollAccrualBook('2026-04-14');
  accrueProfilePayrollDay(book,'2026-04-14',[{...row,level:'AAA'}],()=>calendar);
  accrueProfilePayrollDay(book,'2026-04-15',[{...row,teamId:'other',level:'AAA',majorSalaryGuaranteed:false}],()=>calendar);
  const prepared=prepareProfilePayrollBatches(book,'2026-04-15');
  expect(prepared.batches.map(b=>[b.clubId,b.cost])).toEqual([['club','major'],['other','minor']]);
  expect(book.batches).toEqual({});
  expect(profileUnbatchedPayroll(prepared.book,'club')).toBe(0);
  expect(book.players.p!.segments).toHaveLength(2);
});

it('preserves loaded interval bytes and owns mutable observations while sharing frozen evidence', () => {
  const a = createProfilePayrollAccrualBook('2026-04-01');
  const b = structuredClone(a), mutable = { ...row }, frozen = Object.freeze({ ...row });
  accrueProfilePayrollDay(a, '2026-04-01', [mutable], () => calendar);
  accrueProfilePayrollDay(b, '2026-04-01', [frozen], () => calendar);
  mutable.majorAnnual = 900;
  expect(a.players.p!.segments[0]!.assignment.majorAnnual).toBe(780);
  const loaded = JSON.parse(JSON.stringify(a));
  for (const book of [a, b, loaded]) accrueProfilePayrollDay(book, '2026-04-02', [frozen], () => calendar);
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  expect(JSON.stringify(loaded)).toBe(JSON.stringify(b));
});
