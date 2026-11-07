import { afterEach,beforeEach,expect,it } from 'vitest';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { registerProfileForTest } from '../src/rules/profile';
import { createProfileCashRuntime } from '../src/league/profile-cash-runtime';
import { openProfileActualCash,recordProfileRegularGameCash,profileActualClubReport } from '../src/league/profile-cash-state';
import { finishProfileGameDay,beginProfileGameDay } from '../src/league/profile-game-calendar';
import { advanceSupport,openBooks,parentSupport,settleFinances } from '../src/league/finance';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { developmentClass } from '../src/leagues/us/player-supply';
import { createProfileMinorSigning,initializeProfileServiceEstimate } from '../src/league/profile-service-contracts';
import { finishRecordedProfileHistoryWinter } from '../src/league/profile-major-history';
import { recordProfilePostseasonGameCash } from '../src/league/profile-postseason-cash';
let restore:()=>void;
beforeEach(()=>{restore=registerProfileForTest(MLB_PROFILE);setEra({league:'mlb'});});
afterEach(()=>{setEra(null);restore();});
function fixture() {
  const s=createHistoryState('cash-calendar-test');s.year=2026;
  s.profileHistory={kind:'simulated',throughYear:2025};
  s.profileCalendar={year:2026,date:'2026-01-01',completed:[]};
  s.profileCash=createProfileCashRuntime('explicit-test-cash','2026-01-01',s.teams.map(t=>({id:`opening:${t.id}`,clubId:t.id,openedOn:'2026-01-01',amountCents:7_000_000_000,source:{kind:'approved-standard-budget',plan:'standard',evidenceRef:'test-only'} as const})));
  return s;
}
it('uses common idle-day progression for all 30 clubs and does not replay a completed payday',()=>{
  const s=fixture();
  expect(beginProfileGameDay(s,'2026-02-01')).toBe(true);
  expect(s.profileCash!.through).toBe('2026-01-31');
  expect(Object.values(s.profileCash!.months)).toHaveLength(30);
  const before=structuredClone(s.profileCash);
  finishProfileGameDay(s,'2026-01-31');
  expect(s.profileCash).toEqual(before);
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});
it('records completed-game cash once and keeps settlement, opening and advance support cash-neutral',()=>{
  const s=fixture(),club=s.teams[0]!.id;
  recordProfileRegularGameCash(s,{id:'test-game',home:club,date:'2026-01-01'},20_000);
  recordProfileRegularGameCash(s,{id:'test-game',home:club,date:'2026-01-01'},20_000);
  expect(profileActualClubReport(s,club,2026)).toMatchObject({revenue:{gate:700,concessions:160},expenses:{gameDays:100}});
  const before=structuredClone(s.profileCash);
  openBooks(s);advanceSupport(s,2026);settleFinances(s,2026);
  expect(s.profileCash).toEqual(before);
  expect(parentSupport(s,club,99_999_999)).toBe(0);
});
it('splits postseason gates on game day and reimburses travel only for the first two wildcard games', () => {
  const s = fixture(), home = s.teams[0]!.id, away = s.teams[1]!.id;
  const game = { id: 'wc-1', home, away, date: '2026-01-01' };
  recordProfilePostseasonGameCash(s, game, 20_000, 'wildcard', 1);
  recordProfilePostseasonGameCash(s, game, 20_000, 'wildcard', 1);
  expect(profileActualClubReport(s, home, 2026)).toMatchObject({ revenue: { postseason: 227.5 }, expenses: { gameDays: 100 } });
  expect(profileActualClubReport(s, away, 2026)).toMatchObject({ revenue: { postseason: 167.5 }, expenses: { gameDays: 100 } });
  recordProfilePostseasonGameCash(s, { ...game, id: 'wc-3' }, 20_000, 'wildcard', 3);
  expect(profileActualClubReport(s, away, 2026)).toMatchObject({ revenue: { postseason: 465 }, expenses: { gameDays: 200 } });
  finishProfileGameDay(s, game.date);
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});
it('refuses to reconstruct January actual cash from a later final roster or a missing F-est origin',()=>{
  const s=createHistoryState('no-history');s.year=2015;
  s.profileCalendar={year:2015,date:'2015-02-01',completed:[]};
  expect(()=>openProfileActualCash(s,'2015-01-01')).toThrow('observed history boundary');
  s.profileCalendar.date='2015-01-01';
  expect(()=>openProfileActualCash(s,'2015-01-01')).toThrow();
  expect(s.profileCash).toBeUndefined();
});
it('observes a signed player through the shared loop and derives actual wage evidence from paid receipts',()=>{
  const s=fixture(),club=s.teams[0]!.id,p=developmentClass('cash-observed-salary',2026,0)[0]!;
  const signed=createProfileMinorSigning(s,p,club,'2026-01-15',0);
  p.teamId=club;p.status='active';p.contract=signed.contract;p.profileMinorPayroll=signed.minorPayroll;
  initializeProfileServiceEstimate(s,p,2025);s.players[p.id]=p;s.rosters[club]!.third=[p.id];
  beginProfileGameDay(s,'2026-02-01');
  const salary=s.profileCash!.payroll[2026]!.players[p.id]!;
  expect(salary.segments[0]!.from).toBe('2026-01-15');
  expect(p.service.majorContractService!.salaryPayments).toEqual([{season:2026,basePaid:0.63143,basis:'actual'}]);
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});
it('renews controlled players in January and starts H-now wages only after the winter closes', () => {
  const s = fixture(), club = s.teams[0]!.id;
  s.teams = [s.teams[0]!];
  for (const id of Object.keys(s.profileCash!.cash.clubs)) if (id !== club) delete s.profileCash!.cash.clubs[id];
  s.year = 2025;
  s.profileHistory = { kind: 'fast', throughYear: 2025 };
  s.majorRoster = { reserve: { [club]: [] } };
  const [controlled, freeAgent] = developmentClass('controlled-january', 2025, 0);
  for (const p of [controlled!, freeAgent!]) {
    const signing = createProfileMinorSigning(s, p, club, '2025-07-15', 0);
    Object.assign(p, { teamId: club, status: 'active', contract: signing.contract, profileMinorPayroll: signing.minorPayroll });
    s.players[p.id] = p;
    s.rosters[club]!.third.push(p.id);
  }
  freeAgent!.service.creditedSeasons = 6;
  beginProfileGameDay(s, '2026-02-01');
  expect(controlled!.contract!.major!.signedOn).toBe('2026-01-01');
  expect(s.profileCash!.payroll[2026]!.players[controlled!.id]!.segments[0]!.from).toBe('2026-01-02');
  expect(freeAgent!.contract!.major!.signedOn).toBe('2025-07-15');
  expect(s.profileCash!.payroll[2026]!.players[freeAgent!.id]).toBeUndefined();
  freeAgent!.teamId = null;
  s.rosters[club]!.third = [controlled!.id];
  finishRecordedProfileHistoryWinter(s, 2026);
  const additions = Object.values(s.players).filter(p => p.profileMinorPayroll?.firstSignedBasis === 'R1-history');
  expect(additions).toHaveLength(174);
  for (const p of additions) {
    expect(p.proSince).toBe(2026);
    expect(p.origin.entryEligibility?.assessedOn).toBe('2026-02-01');
    expect(p.contract!.major!.signedOn).toBe('2026-02-01');
    expect(s.profileCash!.payroll[2026]!.players[p.id]).toBeUndefined();
  }
  finishProfileGameDay(s, '2026-02-01');
  const minor = additions.find(p => p.contract!.major!.kind === 'minor')!;
  expect(s.profileCash!.payroll[2026]!.players[minor.id]!.segments[0]!.from).toBe('2026-02-01');
});
