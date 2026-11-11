import { createMajorOwnershipIndex } from '../src/league/profile-major-ownership';
import { loadSave } from './helpers';
import { staffOf } from '../src/league/staff';
import { resolveAnnual } from '../src/league/userclub';
import { signingBonus } from '../src/league/staffdeals';
import { withMajorOwnershipScope } from '../src/league/profile-ownership-scope';
import { spend, checkSpend, costOf } from '../src/league/spending';
import { confirmProfileCashObligations } from '../src/league/profile-cash-obligations';
import { afterEach,beforeEach,expect,it } from 'vitest';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { registerProfileForTest } from '../src/rules/profile';
import { createProfileCashRuntime } from '../src/league/profile-cash-runtime';
import { observeProfilePayroll,openProfileActualCash,recordProfileRegularGameCash,profileActualClubReport } from '../src/league/profile-cash-state';
import { finishProfileGameDay,beginProfileGameDay } from '../src/league/profile-game-calendar';
import { advanceSupport,openBooks,parentSupport,settleFinances } from '../src/league/finance';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';
import { developmentClass } from '../src/leagues/us/player-supply';
import { createProfileMinorSigning,initializeProfileServiceEstimate } from '../src/league/profile-service-contracts';
import { finishRecordedProfileHistoryWinter } from '../src/league/profile-major-history';
import { recordProfilePostseasonGameCash } from '../src/league/profile-postseason-cash';
import { faContract, payIncentives } from '../src/league/fa';
import { emptyBat } from '../src/league/state';
import { projectProfileMajorPayroll } from '../src/league/profile-major-payroll';
import { createProfileContractTerm } from '../src/league/profile-contract-term';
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
it('uses actual cash for the common club purchase and refuses spending reserved liabilities without effects', () => {
  const s = fixture(), club = s.teams[0]!.id;
  s.user = { ...loadSave('2.0.76').user!, teamId: club, fund: 70_000, ledger: [], spending: {} };
  s.phase = 'offseason';
  const price = costOf('charter', 0, s);
  expect(checkSpend(s, 'charter')).toBeNull();
  spend(s, 'charter');
  expect(s.user.fund).toBe(70_000 - price);
  expect(s.profileCash!.cash.clubs[club]!.balanceCents).toBe(Math.round(s.user.fund * 100_000));
  expect(profileActualClubReport(s, club, 2026)?.expenses.frontOffice).toBe(price);
  const remaining = s.profileCash!.cash.clubs[club]!.balanceCents;
  confirmProfileCashObligations(s.profileCash!, '2026-01-01', [{id:'test-liability',kind:'payment',basis:'actual',
    date:'2026-02-01',accountingYear:2026,category:'test',evidenceRef:'test',fromClubId:club,amountCents:remaining,admission:'obligation'}]);
  expect(checkSpend(s, 'fanDay')).not.toBeNull();
  const before = JSON.stringify(s);
  spend(s, 'fanDay');
  expect(JSON.stringify(s)).toBe(before);
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});
it.each(['hire', 'renew'] as const)('records the common manager %s bonus before another calendar event reads cash', mode => {
  const s = fixture(), club = s.teams[0]!.id;
  s.user = { ...loadSave('2.0.76').user!, teamId: club, fund: 70_000, ledger: [] };
  s.phase = 'offseason'; s.offseason = { year: 2026, step: 0, draft: null, released: [], done: [] };
  const staff = staffOf(s, club), manager = staff.manager;
  manager.until = 2026; manager.salary = 1_000;
  const candidate = { ...manager, id: 'new-manager', name: 'Test', salary: 1_200 };
  resolveAnnual(s, { kind: 'staff', rows: [{ role: 'manager', current: manager, expiring: true, buyout: 0, candidates: [candidate] }] },
    { kind: 'staff', hires: mode === 'hire' ? { manager: candidate.id } : {}, terms: { manager: 2 } });
  const bonus = signingBonus('manager', staff.manager.salary, 2);
  expect(bonus).toBeGreaterThan(0);
  expect(s.user.fund).toBe(70_000 - bonus);
  expect(s.profileCash!.cash.clubs[club]!.balanceCents).toBe(Math.round(s.user.fund * 100_000));
  expect(profileActualClubReport(s, club, 2026)?.expenses.staff).toBe(bonus);
  expect(s.user.ledger.at(-1)?.amount).toBe(-bonus);
  expect(() => finishProfileGameDay(s, '2026-01-01')).not.toThrow();
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});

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
it('records the rounded MLB performance bonus once in exact cents', () => {
  const s = fixture(), club = s.teams[0]!.id;
  const p = developmentClass('incentive-cents', 2026, 0).find(player => player.position)!;
  p.teamId = club;
  p.contract = faContract(club, 2026, { years: 1, annual: 780, bonus: 0, options: 0.102 }, p);
  p.career.push({ year: 2026, teamId: club, age: 22, days: 160, bat: { ...emptyBat(), g: 160 }, pit: null, war: 0 });
  s.players[p.id] = p;
  payIncentives(s, 2026);
  payIncentives(s, 2026);
  expect(s.profileCash!.cash.operations[`fa-incentive:${p.id}:2026`]).toMatchObject({ paidCents: 10_200 });
  expect(p.contract!.fa!.paid).toEqual([{ season: 2026, amount: 0.102 }]);
});
it('excludes a next-season major contract from the current draft signing budget', () => {
  const s = fixture(), club = s.teams[0]!.id;
  const p = developmentClass('future-signed-contract', 2026, 0)[0]!;
  const signed = createProfileMinorSigning(s, p, club, '2026-01-15', 0);
  p.teamId = club;
  p.status = 'active';
  p.profileMinorPayroll = signed.minorPayroll;
  p.contract = {
    ...signed.contract,
    salaries: [...signed.contract.salaries, { season: 2027, amount: 780 }],
    major: { ...signed.contract.major!, kind: 'major', signedOn: '2026-11-04',
      term: createProfileContractTerm({ signedOn: '2026-11-04', salaries: [{ season: 2027, amount: 780 }], signingBonus: 0 }) },
  };
  s.players[p.id] = p;
  expect(projectProfileMajorPayroll(s, club, 2026, { signedTermsOnly: true })?.rows).toEqual([]);
  expect(projectProfileMajorPayroll(s, club, 2027, { signedTermsOnly: true })?.major).toBe(780);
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

it('shares ordered ownership with payroll while observing new injury and contract facts', () => {
  const s = fixture(), club = s.teams[0]!.id;
  const p = developmentClass('indexed-cash-observation', 2026, 0)[0]!;
  const signed = createProfileMinorSigning(s, p, club, '2026-01-15', 0);
  Object.assign(p, { teamId: club, status: 'active', contract: signed.contract, profileMinorPayroll: signed.minorPayroll });
  s.players[p.id] = p;
  const index = createMajorOwnershipIndex(s)!;
  expect(observeProfilePayroll(s, '2026-04-01', index)).toEqual(observeProfilePayroll(s, '2026-04-01'));
  s.injuries[p.id] = { until: '2026-04-10', days: 10, part: 'test', onList: true };
  expect(observeProfilePayroll(s, '2026-04-01', index)).toEqual(observeProfilePayroll(s, '2026-04-01'));
  expect(observeProfilePayroll(s, '2026-04-01', index)[0]!.employment).toBe('injured');
  const prior = observeProfilePayroll(s, '2026-04-01', index)[0]!;
  p.contract!.major!.minorWeekly = 1.25;
  p.profileMinorPayroll!.level = 'AA';
  const revised = observeProfilePayroll(s, '2026-04-02', index)[0]!;
  expect(revised).toMatchObject({ minorWeekly: 1.25, level: 'AA', employment: 'injured' });
  expect(prior.minorWeekly).toBe(0);
  expect(prior.level).toBe('Rookie');
  expect(observeProfilePayroll(structuredClone(s), '2026-04-02')).toEqual([revised]);
  expect(() => observeProfilePayroll({ ...s }, '2026-04-01', index)).toThrow('another state');
  p.contract!.major!.minorWeekly = -1;
  expect(() => observeProfilePayroll(s, '2026-04-03', index)).toThrow('metadata');
  p.contract!.major!.minorWeekly = 1.25;
  p.contract!.major!.term!.salaries[0]!.amount++;
  expect(() => observeProfilePayroll(s, '2026-04-03', index)).toThrow('contradicts');
});

it('keeps signed facts stable during play without changing saves, renewal or live payroll placement', () => {
  const s = fixture(), club = s.teams[0]!.id;
  const p = developmentClass('fixed-cash-observation', 2026, 0)[0]!;
  const signed = createProfileMinorSigning(s, p, club, '2026-01-15', 0);
  Object.assign(p, { teamId: club, status: 'active', contract: signed.contract, profileMinorPayroll: signed.minorPayroll });
  s.players[p.id] = p;
  const before = JSON.stringify(s);
  const original = withMajorOwnershipScope(s, () => observeProfilePayroll(s, '2026-04-01'));
  expect(JSON.stringify(s)).toBe(before);
  expect(observeProfilePayroll(structuredClone(s), '2026-04-01')).toEqual(original);
  p.contract = { ...p.contract!, major: { ...p.contract!.major!, minorWeekly: 1.25 } };
  p.profileMinorPayroll!.level = 'AA';
  s.injuries[p.id] = { until: '2026-04-10', days: 9, part: 'test', onList: true };
  expect(withMajorOwnershipScope(s, () => observeProfilePayroll(s, '2026-04-02'))[0]).toMatchObject({ minorWeekly: 1.25, level: 'AA', employment: 'injured' });
  const renewed = createProfileMinorSigning(s, p, club, '2027-01-01', 0);
  p.contract = renewed.contract; p.profileMinorPayroll = renewed.minorPayroll;
  const next = withMajorOwnershipScope(s, () => observeProfilePayroll(s, '2027-04-01'));
  expect(next[0]!.firstSignedOn).toBe('2027-01-01');
  expect(next[0]!.contractRef).not.toBe(original[0]!.contractRef);
  expect(observeProfilePayroll(structuredClone(s), '2027-04-01')).toEqual(next);
  p.contract = structuredClone(p.contract);
  p.contract!.major!.term!.salaries[0]!.amount++;
  expect(() => withMajorOwnershipScope(s, () => observeProfilePayroll(s, '2027-04-02'))).toThrow('contradicts');
});
