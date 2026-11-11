import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>true}));
import { fullCampus } from './helpers/campus';
import { facilityGrowth, facilityInjury, facilityRehab, facilityAging, facilityUpkeep, scoreboardDemand } from '../src/league/facilities';
import { campusGrowth } from '../src/league/club-growth';
import { campusExtras, campusNewUpkeep } from '../src/league/club-campus';
import { validCampus } from '../src/content/campus/validate';
import { profileMonthlyFixedCash } from '../src/league/profile-cash-calendar';
import { createProfileCashRuntime, closeProfileCashDay } from '../src/league/profile-cash-runtime';
import { profileFixedMajorPayCalendar } from '../src/league/profile-major-payroll';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { addCalendarDays } from '../src/league/profile-calendar';
import { setEra } from '../src/league/era';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import type { LeagueState } from '../src/league/state';
import type { Player } from '../src/model/types';

afterEach(()=>setEra(null));
it('fits every catalog building and preserves original youth growth under the new cap',()=>{
  const {campus,facilities}=fullCampus();expect(validCampus(campus)).toBe(true);
  const s={year:2030,user:{teamId:'user',campus,facilities}} as LeagueState;
  const p={teamId:'user',birthday:'2008-01-01'} as Player;
  const old=facilityGrowth(s,p,2030);expect(old).toBe(.29);
  for(const tool of ['contact','power','eye','speed','defense','stuff','command']) expect(campusGrowth(s,p,2030,tool,old)).toBe(old);
  p.birthday='2004-01-01';
  const veteran=facilityGrowth(s,p,2030);
  expect(campusGrowth(s,p,2030,'contact',veteran)).toBeGreaterThan(veteran);
  expect(campusGrowth(s,p,2030,'contact',veteran)).toBeLessThanOrEqual(.25);
  expect(facilityInjury(s,'user')).toBeLessThanOrEqual(.2);
  expect(facilityRehab(s,'user')).toBeLessThanOrEqual(.25);
  expect(facilityAging(s,p)).toBeLessThanOrEqual(.25);
  expect(scoreboardDemand(s,'user')).toBeLessThanOrEqual(.2);
  expect(campusNewUpkeep(s).ballpark+campusNewUpkeep(s).training).toBeGreaterThan(0);
  expect(facilityUpkeep(s,'user').ballpark).toBeGreaterThan(campusNewUpkeep(s).ballpark);
  const cached=campusExtras(s);expect(campusExtras(s)).toBe(cached);
  expect(campusExtras(s,'ai')).toEqual({});
  expect(campusExtras(structuredClone(s))).toEqual(cached);
});

it('splits new annual expenses into C-month cash without grants or year-end duplicates',()=>{
  const restore=registerProfileForTest(MLB_PROFILE);setEra({league:'mlb'});
  try {
    const content={maintenance:123.456,training:78.123,sponsorShare:.03,merchShare:.05};
    const plans={test:{plan:'standard' as const,phase:'major' as const,content}};
    const book=createProfileCashRuntime('campus-test','2026-01-01',[{id:'opening:test',clubId:'test',openedOn:'2026-01-01',amountCents:10_000_000_000,
      source:{kind:'approved-standard-budget',plan:'standard',evidenceRef:'test-only'}}]);
    for(let date='2026-01-01';date<'2027-01-01';date=addCalendarDays(date,1)) closeProfileCashDay(book,date,[],plans,()=>profileFixedMajorPayCalendar(2026),'test');
    const totals:Record<string,number>={};
    for(const receipt of Object.values(book.cash.operations)) if(receipt.status==='paid' && receipt.request.kind==='payment') totals[receipt.request.category]=(totals[receipt.request.category]??0)+receipt.paidCents;
    expect(totals['campus-maintenance']).toBe(12_345_600);
    expect(totals['campus-training']).toBe(7_812_300);
    expect(totals.sponsors).toBe(Math.round(MLB_PROFILE.economy!.sponsor.base*1.03*100000));
    expect(profileCashRuntimeProblem(book)).toBeNull();
    const before=JSON.stringify(book);expect(closeProfileCashDay(book,'2026-12-31',[],plans,()=>profileFixedMajorPayCalendar(2026),'test')).toBe(false);
    expect(JSON.stringify(book)).toBe(before);
    expect(profileMonthlyFixedCash('2026-01-15',plans.test)['campus-maintenance']).toBe(0);
  } finally {restore();}
});
