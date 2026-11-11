import { expect,it } from 'vitest';
import { addCalendarDays } from '../src/league/profile-calendar';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { accrueProfilePayrollDay, createProfilePayrollAccrualBook, type ProfilePayrollObservation } from '../src/league/profile-payroll-accrual';
import { payProfilePayrollDay,profileAcquisitionCash } from '../src/league/profile-payroll-payments';
import { createProfileCashBook,openProfileCashAccount,commitProfileCash,prepareProfileCash } from '../src/league/profile-cash-book';
import { assertProfileCashBookSemantics } from '../src/league/profile-cash-validation';
const row:ProfilePayrollObservation={ playerId:'p',contractRef:'term',teamId:'club',level:'major',firstSignedOn:'2026-01-01',contractKind:'major',majorAnnual:780,minorAnnual:63.6,minorWeekly:0,majorSalaryGuaranteed:true,employment:'active' };
function fixture(balance:number){
  const cash=createProfileCashBook('cash');
  openProfileCashAccount(cash,{id:'opening',clubId:'club',openedOn:'2026-03-26',amountCents:balance,source:{kind:'approved-standard-budget',plan:'standard',evidenceRef:'test-opening'}});
  const payroll=createProfilePayrollAccrualBook('2026-03-26'),calendar=createProfileMajorPayCalendar(2026);
  for(let date='2026-03-26';date<='2026-03-31';date=addCalendarDays(date,1))accrueProfilePayrollDay(payroll,date,[row],()=>calendar);
  return {cash,payroll};
}
it('pays accrued salaries once and preserves acquisition cash across payment and JSON reload',()=>{
  const {cash,payroll}=fixture(100_000_000),before=profileAcquisitionCash(cash,[payroll],'club');
  const result=payProfilePayrollDay(cash,payroll,'2026-03-31');
  assertProfileCashBookSemantics(result.cash);
  expect(result.cash.clubs.club!.balanceCents).toBeLessThan(cash.clubs.club!.balanceCents);
  expect(cash.operations).toEqual({}); expect(payroll.batches).toEqual({});
  expect(profileAcquisitionCash(result.cash,[result.payroll],'club')).toBe(before);
  const loaded=JSON.parse(JSON.stringify(result));
  expect(payProfilePayrollDay(loaded.cash,loaded.payroll,'2026-03-31')).toMatchObject({changed:false});
  expect(profileAcquisitionCash(loaded.cash,[loaded.payroll],'club',100)).toBe(before-100);
});
it('keeps the full obligation when cash is short, then pays from actual later inflow without double reservation',()=>{
  const {cash,payroll}=fixture(0),before=profileAcquisitionCash(cash,[payroll],'club');
  expect(before).toBeLessThan(0);
  const first=payProfilePayrollDay(cash,payroll,'2026-03-31');
  assertProfileCashBookSemantics(first.cash);
  expect(first.cash.clubs.club!.balanceCents).toBe(0);
  expect(first.cash.clubs.club!.unpaidCents).toBe(-before);
  expect(profileAcquisitionCash(first.cash,[first.payroll],'club')).toBe(before);
  const calendar=createProfileMajorPayCalendar(2026);
  for(let date='2026-04-01';date<='2026-04-15';date=addCalendarDays(date,1))accrueProfilePayrollDay(first.payroll,date,[],()=>calendar);
  commitProfileCash(first.cash,prepareProfileCash(first.cash,{id:'observed-income',basis:'actual',kind:'payment',date:'2026-04-15',accountingYear:2026,category:'support',evidenceRef:'actual-support',toClubId:'club',amountCents:-before}));
  const second=payProfilePayrollDay(first.cash,first.payroll,'2026-04-15');
  assertProfileCashBookSemantics(second.cash);
  expect(second.cash.clubs.club).toMatchObject({balanceCents:0,unpaidCents:0});
  expect(profileAcquisitionCash(second.cash,[second.payroll],'club')).toBe(0);
  expect(Object.values(second.cash.operations).find(row=>row.request.category==='salary:major')).toMatchObject({paidOn:'2026-04-15',status:'paid'});
});
it('rejects missing cash provenance without committing a payroll batch',()=>{
  const {payroll}=fixture(0),cash=createProfileCashBook('missing'),before=structuredClone(payroll);
  expect(()=>payProfilePayrollDay(cash,payroll,'2026-03-31')).toThrow('Missing cash opening');
  expect(payroll).toEqual(before); expect(cash.operations).toEqual({});
});
