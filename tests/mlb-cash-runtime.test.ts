import { expect,it } from 'vitest';
import { addCalendarDays } from '../src/league/profile-calendar';
import { createProfileCashRuntime,closeProfileCashDay,applyProfileRuntimePayment,runtimeAcquisitionCash } from '../src/league/profile-cash-runtime';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { assertProfileCashBookSemantics } from '../src/league/profile-cash-validation';
import { profileCashSolvencyReport } from '../src/league/profile-cash-calendar';
import type { ProfilePayrollObservation } from '../src/league/profile-payroll-accrual';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { acceptProfileScheduledCash } from '../src/league/profile-cash-scheduled';
import { profileFaBonusPayments } from '../src/league/profile-fa-cash';
const opening=7_000_000_000;
const plans={club:{plan:'standard',phase:'major'}} as const;
const row:ProfilePayrollObservation={playerId:'p',contractRef:'signed',teamId:'club',level:'Rookie',firstSignedOn:'2026-01-15',contractKind:'minor',majorAnnual:0,minorAnnual:0,minorWeekly:0,majorSalaryGuaranteed:false,employment:'training'};
function fixture(amount=opening) {
  return createProfileCashRuntime('runtime','2026-01-01',[{id:'opening',clubId:'club',openedOn:'2026-01-01',amountCents:amount,source:{kind:'approved-standard-budget',plan:'standard',evidenceRef:'approved'}}]);
}
it('closes 365 observed dates with C-month/P15, exact M2 annual cost, monthly flow reconciliation and reload',()=>{
  let book=fixture();const calendar=createProfileMajorPayCalendar(2026);
  for(let date='2026-01-01';date<='2026-12-31';date=addCalendarDays(date,1)) {
    closeProfileCashDay(book,date,[row],plans,()=>calendar);
    if(date==='2026-07-01') book=JSON.parse(JSON.stringify(book));
  }
  assertProfileCashBookSemantics(book.cash);
  expect(profileCashRuntimeProblem(book)).toBeNull();
  for(const change of [
    (b:typeof book)=>{b.payroll[2026]!.clubs.club!.unbatchedCents++;},
    (b:typeof book)=>{b.months['2026-01:club']!.inflowCents++;},
    (b:typeof book)=>{b.minor[2026]!.clubs.club!.salaryCents++;},
    (b:typeof book)=>{Object.values(b.payroll[2026]!.batches)[0]!.amountCents++;},
  ]) { const changed=structuredClone(book);change(changed);expect(profileCashRuntimeProblem(changed)).not.toBeNull(); }
  expect(Object.values(book.months)).toHaveLength(12);
  const receipts=Object.values(book.cash.operations),sum=(category:string)=>receipts.filter(r=>r.request.category===category).reduce((n,r)=>n+r.paidCents,0);
  expect(sum('support')).toBe(3_500_000_000);
  expect(sum('broadcast')+sum('sponsors')+sum('merchandise')).toBe(7_500_000_000);
  expect(sum('minor-budget-funding')).toBe(1_500_000_000);
  expect(sum('salary:minor')+sum('minor-nonpayroll')).toBe(1_500_000_000);
  for(const r of receipts.filter(r=>r.request.category==='salary:minor')) expect(r.paidOn===`${r.paidOn!.slice(0,7)}-15` || addCalendarDays(r.paidOn!,1).endsWith('-01')).toBe(true);
  const months=Object.values(book.months);
  expect(book.cash.clubs.club!.balanceCents).toBe(opening+months.reduce((n,r)=>n+r.inflowCents-r.outflowCents,0));
  expect(runtimeAcquisitionCash(book,'club')).toBe(book.cash.clubs.club!.balanceCents);
  expect(closeProfileCashDay(book,'2026-12-31',[],plans,()=>calendar)).toBe(false);
  expect(profileCashSolvencyReport(book.solvency[2026]!)).toMatchObject({negativeClubs:0,negativeClubDays:0});
});
it('pays game-day income once, rejects closed-date rewrites and reserves accrued salary before elective spending',()=>{
  const book=fixture(100),calendar=createProfileMajorPayCalendar(2026);
  const income={id:'game',kind:'payment',basis:'actual',date:'2026-01-01',accountingYear:2026,category:'gate',evidenceRef:'game:1',toClubId:'club',amountCents:200} as const;
  expect(applyProfileRuntimePayment(book,income)).toBe(true);
  expect(applyProfileRuntimePayment(book,income)).toBe(false);
  closeProfileCashDay(book,'2026-01-01',[{...row,firstSignedOn:'2026-01-01'}],plans,()=>calendar);
  closeProfileCashDay(book,'2026-01-02',[{...row,firstSignedOn:'2026-01-01'}],plans,()=>calendar);
  expect(runtimeAcquisitionCash(book,'club')).toBeLessThan(0);
  expect(()=>applyProfileRuntimePayment(book,{id:'buy',kind:'payment',basis:'actual',date:'2026-01-03',accountingYear:2026,category:'bonus',evidenceRef:'contract',fromClubId:'club',admission:'elective',amountCents:1})).toThrow('uncommitted');
  expect(()=>applyProfileRuntimePayment(book,{...income,amountCents:300})).toThrow('closed');
  expect(applyProfileRuntimePayment(book,income)).toBe(false);
  expect(book.months['2026-01:club']).toMatchObject({openingCents:100,inflowCents:200,closingCents:300});
});
it('preserves the entire original financial day on bad payroll or missing operating plan',()=>{
  const book=fixture(),before=structuredClone(book),calendar=createProfileMajorPayCalendar(2026);
  expect(()=>closeProfileCashDay(book,'2026-01-01',[row],{},()=>calendar)).toThrow('operating plan');
  expect(book).toEqual(before);
  expect(()=>closeProfileCashDay(book,'2026-01-01',[{...row,firstSignedOn:'unknown'}],plans,()=>calendar)).toThrow();
  expect(book).toEqual(before);
  expect(()=>closeProfileCashDay(book,'2026-01-02',[],plans,()=>calendar)).toThrow('consecutive');
});
it('adopts staged receipts only after every payment on the day is valid', () => {
  const book = fixture(), calendar = createProfileMajorPayCalendar(2026);
  const payment = { id: 'scheduled-income', kind: 'payment', basis: 'actual', date: '2026-01-01',
    accountingYear: 2026, category: 'gate', evidenceRef: 'scheduled:1', toClubId: 'club', amountCents: 200 } as const;
  book.scheduledPayments = {
    [payment.id]: payment,
    invalid: { ...payment, id: 'invalid', toClubId: 'missing' },
  };
  const before = JSON.stringify(book);
  expect(() => closeProfileCashDay(book, payment.date, [], plans, () => calendar)).toThrow();
  expect(JSON.stringify(book)).toBe(before);
  delete book.scheduledPayments.invalid;
  expect(closeProfileCashDay(book, payment.date, [], plans, () => calendar)).toBe(true);
  expect(book.cash.operations[payment.id]).toMatchObject({ status: 'paid', paidCents: 200 });
  expect(book.cash.clubs.club!.balanceCents).toBe(opening + 200);
});
it('reserves an accepted FA bonus in cents and pays each installment once after reload', () => {
  const book = fixture();
  const offer = { years: 3, bonus: 1.00001, annual: 1_000, options: 0 };
  const payments = profileFaBonusPayments('p', 'club', offer, '2026-01-01', 2026);
  expect(payments.map(p => p.amountCents)).toEqual([33_334, 33_333, 33_334]);
  expect(profileFaBonusPayments('p', 'club', { ...offer, prepaid: true }, '2026-01-01', 2026))
    .toEqual([expect.objectContaining({ date: '2026-01-01', amountCents: 100_001, admission: 'elective' })]);
  acceptProfileScheduledCash(book, '2026-01-01', payments);
  expect(book.cash.clubs.club).toMatchObject({ balanceCents: opening, reservedCents: 100_001 });
  expect(runtimeAcquisitionCash(book, 'club')).toBe(opening - 100_001);
  const saved = JSON.parse(JSON.stringify(book)) as typeof book;
  expect(profileCashRuntimeProblem(saved)).toBeNull();
  const missing = structuredClone(saved);
  delete missing.scheduledPayments![payments[0]!.id];
  expect(profileCashRuntimeProblem(missing)).toContain('Missing scheduled');
  const before = structuredClone(saved);
  expect(() => acceptProfileScheduledCash(saved, '2026-01-01', [payments[0]!])).toThrow('already exists');
  expect(saved).toEqual(before);
  const poor = fixture(100_000);
  expect(() => acceptProfileScheduledCash(poor, '2026-01-01', payments)).toThrow('Insufficient');
  expect(poor).toEqual(fixture(100_000));
  const first = payments[0]!;
  const calendar = createProfileMajorPayCalendar(2026);
  for (let date = '2026-01-01'; date <= first.date; date = addCalendarDays(date, 1)) {
    closeProfileCashDay(saved, date, [], plans, () => calendar);
  }
  expect(saved.cash.operations[first.id]).toMatchObject({ status: 'paid', paidOn: first.date, paidCents: 33_334 });
  expect(saved.cash.clubs.club!.reservedCents).toBe(66_667);
  expect(closeProfileCashDay(saved, first.date, [], plans, () => calendar)).toBe(false);
  expect(profileCashRuntimeProblem(saved)).toBeNull();
});

it('defers changes to existing player accrual until a later cash failure is ruled out', () => {
  const book = fixture(), calendar = createProfileMajorPayCalendar(2026);
  const observed = { ...row, firstSignedOn: '2026-01-01' };
  closeProfileCashDay(book, '2026-01-01', [observed], plans, () => calendar);
  book.scheduledPayments = {
    invalid: { id: 'invalid', kind: 'payment', basis: 'actual', date: '2026-01-02',
      accountingYear: 2026, category: 'gate', evidenceRef: 'invalid', toClubId: 'missing', amountCents: 200 },
  };
  const before = JSON.stringify(book), player = book.payroll[2026]!.players.p;
  expect(() => closeProfileCashDay(book, '2026-01-02', [observed], plans, () => calendar)).toThrow();
  expect(JSON.stringify(book)).toBe(before);
  expect(book.payroll[2026]!.players.p).toBe(player);
  delete book.scheduledPayments.invalid;
  expect(closeProfileCashDay(book, '2026-01-02', [observed], plans, () => calendar)).toBe(true);
  expect(book.payroll[2026]!.players.p!.segments.at(-1)!.through).toBe('2026-01-02');
  expect(profileCashRuntimeProblem(book)).toBeNull();
});

it('isolates existing player interval tails when a payday fails after accrual preparation', () => {
  const book = fixture(), calendar = createProfileMajorPayCalendar(2026);
  const observed = { ...row, firstSignedOn: '2026-01-01' };
  for (let date = '2026-01-01'; date < '2026-01-15'; date = addCalendarDays(date, 1)) {
    closeProfileCashDay(book, date, [observed], plans, () => calendar);
  }
  book.scheduledPayments = {
    invalid: { id: 'invalid', kind: 'payment', basis: 'actual', date: '2026-01-15',
      accountingYear: 2026, category: 'gate', evidenceRef: 'invalid', toClubId: 'missing', amountCents: 200 },
  };
  const before = JSON.stringify(book);
  expect(() => closeProfileCashDay(book, '2026-01-15', [observed], plans, () => calendar)).toThrow();
  expect(JSON.stringify(book)).toBe(before);
  delete book.scheduledPayments.invalid;
  expect(closeProfileCashDay(book, '2026-01-15', [observed], plans, () => calendar)).toBe(true);
  expect(profileCashRuntimeProblem(book)).toBeNull();
});

it('validates an open new-month payment against that month while preserving the previous close',()=>{
 const book=fixture(),calendar=createProfileMajorPayCalendar(2026);
 for(let date='2026-01-01';date<='2026-01-31';date=addCalendarDays(date,1))closeProfileCashDay(book,date,[],plans,()=>calendar);
 const previous=structuredClone(book.months['2026-01:club']);
 applyProfileRuntimePayment(book,{id:'first-day-payment',kind:'payment',basis:'actual',date:'2026-02-01',accountingYear:2026,category:'fa-incentive',evidenceRef:'earned-incentive',fromClubId:'club',admission:'obligation',amountCents:100});
 expect(book.through).toBe('2026-01-31');
 expect(book.months['2026-01:club']).toEqual(previous);
 expect(profileCashRuntimeProblem(book)).toBeNull();
 book.months['2026-02:club']!.availableCents++;
 expect(profileCashRuntimeProblem(book)).toBe('Latest available cash differs');
});
