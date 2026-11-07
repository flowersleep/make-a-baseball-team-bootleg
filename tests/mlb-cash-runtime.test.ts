import { expect,it } from 'vitest';
import { addCalendarDays } from '../src/league/profile-calendar';
import { createProfileCashRuntime,closeProfileCashDay,applyProfileRuntimePayment,runtimeAcquisitionCash } from '../src/league/profile-cash-runtime';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { assertProfileCashBookSemantics } from '../src/league/profile-cash-validation';
import { profileCashSolvencyReport } from '../src/league/profile-cash-calendar';
import type { ProfilePayrollObservation } from '../src/league/profile-payroll-accrual';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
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
