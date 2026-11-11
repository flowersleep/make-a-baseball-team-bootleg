import { expect,it } from 'vitest';
import { createProfileCashBook,openProfileCashAccount,commitProfileCash,prepareProfileCash } from '../src/league/profile-cash-book';
import { assertProfileCashBookSemantics } from '../src/league/profile-cash-validation';
import { prepareMinorOperatingEvent,closeMinorOperatingYear,minorOperatingAccountId,type ProfileMinorOperatingBook } from '../src/league/profile-minor-operating-account';
import { createProfilePayrollAccrualBook,accrueProfilePayrollDay } from '../src/league/profile-payroll-accrual';
import { createProfileMajorPayCalendar } from '../src/league/profile-major-payroll';
import { payProfilePayrollDay,profileAcquisitionCash } from '../src/league/profile-payroll-payments';

function fixture(amount=10_000) {
  const cash=createProfileCashBook('M2');
  openProfileCashAccount(cash,{id:'opening',clubId:'club',openedOn:'2026-01-01',amountCents:amount,source:{kind:'approved-standard-budget',plan:'standard',evidenceRef:'fixture'}});
  const book:ProfileMinorOperatingBook={schema:1,year:2026,clubs:{},events:{}};
  return {cash,book};
}
it.each([600,1800])('charges exactly max(annual budget, seasonal wages %i), with no second parent charge at year end',salary=>{
  let {cash,book}=fixture();
  for(let month=1;month<=12;month++) {
    const date=`2026-${String(month).padStart(2,'0')}-15`;
    if(month===6) {
      const result=prepareMinorOperatingEvent(cash,book,{id:'summer',clubId:'club',date,kind:'salary-batch',amountCents:salary,evidenceRef:'observed-wages'});
      cash=result.cash;book=result.book;
      commitProfileCash(cash,prepareProfileCash(cash,{id:'salary',basis:'actual',kind:'payment',date,accountingYear:2026,category:'salary:minor',evidenceRef:'summer',fromClubId:result.accountId,admission:'obligation',amountCents:salary}));
    }
    const end=new Date(Date.UTC(2026,month,0)).toISOString().slice(0,10);
    ({cash,book}=prepareMinorOperatingEvent(cash,book,{id:`budget:${month}`,clubId:'club',date:end,kind:'monthly-budget',amountCents:100,evidenceRef:'C-month'}));
    assertProfileCashBookSemantics(cash);
  }
  const balance=cash.clubs.club!.balanceCents;
  ({cash,book}=closeMinorOperatingYear(cash,book,'2026-12-31'));
  assertProfileCashBookSemantics(cash);
  expect(balance).toBe(10_000-Math.max(1200,salary));
  expect(cash.clubs.club!.balanceCents).toBe(balance);
  expect(cash.clubs[minorOperatingAccountId(2026,'club')]!.balanceCents).toBe(0);
  const loaded=JSON.parse(JSON.stringify({cash,book}));
  expect(closeMinorOperatingYear(loaded.cash,loaded.book,'2026-12-31')).toEqual(loaded);
  expect(()=>prepareMinorOperatingEvent(cash,book,{id:'late',clubId:'club',date:'2026-12-31',kind:'salary-batch',amountCents:1,evidenceRef:'late'})).toThrow('closed');
});
it('does not create money when a mandatory funding transfer is unpaid, and rejects invalid restricted openings',()=>{
  const original=fixture(0),r=prepareMinorOperatingEvent(original.cash,original.book,{id:'budget',clubId:'club',date:'2026-01-31',kind:'monthly-budget',amountCents:100,evidenceRef:'C-month'});
  expect(original.cash.operations).toEqual({});
  expect(r.cash.clubs.club).toMatchObject({balanceCents:0,unpaidCents:100});
  expect(r.cash.clubs[r.accountId]!.balanceCents).toBe(0);
  assertProfileCashBookSemantics(r.cash);
  const bad=structuredClone(r.cash);bad.clubs[r.accountId]!.opening.amountCents=1;
  expect(()=>assertProfileCashBookSemantics(bad)).toThrow();
  expect(()=>openProfileCashAccount(r.cash,{id:'bad',clubId:'bad',openedOn:'2026-01-31',amountCents:0,source:{kind:'restricted-minor-operations',ownerClubId:r.accountId,evidenceRef:'bad'}})).toThrow('owner');
  expect(()=>closeMinorOperatingYear(r.cash,r.book,'2026-01-31')).toThrow('completed');
});
it.each([0,1_000_000])('deducts minor payroll once from acquisition cash, including unpaid funding (%i)',opening=>{
  let {cash,book}=fixture(opening);
  ({cash,book}=prepareMinorOperatingEvent(cash,book,{id:'budget',clubId:'club',date:'2026-01-31',kind:'monthly-budget',amountCents:500_000,evidenceRef:'C-month'}));
  const payroll=createProfilePayrollAccrualBook('2026-02-15'),calendar=createProfileMajorPayCalendar(2026);
  accrueProfilePayrollDay(payroll,'2026-02-15',[{playerId:'minor',contractRef:'contract',teamId:'club',level:'Rookie',firstSignedOn:'2026-01-15',contractKind:'minor',majorAnnual:0,minorAnnual:0,minorWeekly:0.71,majorSalaryGuaranteed:false,employment:'active'}],()=>calendar);
  expect(payroll.clubs.club!.minorCents).toBeGreaterThan(0);
  const before=profileAcquisitionCash(cash,[payroll],'club',0,[book]);
  const paid=payProfilePayrollDay(cash,payroll,'2026-02-15',book);
  expect(profileAcquisitionCash(paid.cash,[paid.payroll],'club',0,[paid.minor!])).toBe(before);
  expect(before).toBe(opening-500_000);
  expect(Object.values(paid.cash.operations).find(op=>op.request.category==='salary:minor')!.request).toMatchObject({fromClubId:minorOperatingAccountId(2026,'club')});
  assertProfileCashBookSemantics(paid.cash);
});
