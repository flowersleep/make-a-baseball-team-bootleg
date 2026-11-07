import { afterAll, beforeAll, expect, it } from 'vitest';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { setEra } from '../src/league/era';
import { createHistoryState } from '../src/league/history';
import { developmentClass } from '../src/leagues/us/player-supply';
import type { UserClub } from '../src/league/state';
import { createProfileCashRuntime, runtimeAcquisitionCash } from '../src/league/profile-cash-runtime';
import { finishProfileCashDay } from '../src/league/profile-cash-state';
import { createProfileMinorSigning } from '../src/league/profile-service-contracts';
import { createProfileContractTerm, profileContractTermProblem } from '../src/league/profile-contract-term';
import { addCalendarDays } from '../src/league/profile-calendar';
import { canSignFromPool, signFromPool, releasePlayer } from '../src/league/trade';
import { finishProfileMlbRelease, profileMlbReleaseBookProblem, profileMlbReleasePayments } from '../src/league/profile-mlb-release';
import { canClaimProfileMlbDfa, designateProfileMlbPlayers, settleProfileMlbDfa } from '../src/league/profile-mlb-dfa';
import { profileCashRuntimeProblem } from '../src/league/profile-cash-runtime-validation';

let restore: () => void;
beforeAll(() => { restore = registerProfileForTest(MLB_PROFILE); setEra({ league: 'mlb' }); });
afterAll(() => { setEra(null); restore(); });
function fixture() {
  const s = createHistoryState('mlb-pool-release');
  s.year = 2026; s.phase = 'regular';
  s.profileCalendar = { year: 2026, date: '2026-06-01', completed: [] };
  const home = s.teams[0]!.id;
  s.user = { teamId: home, firstTeamYear: 2026, fund: 70_000, payrollBudget: 125_000, ledger: [], log: [],
    settings: { financePlan: 'standard' } } as unknown as UserClub;
  s.profileCash = createProfileCashRuntime('pool-release', '2026-06-01', [{ id: 'opening', clubId: home,
    openedOn: '2026-06-01', amountCents: 7_000_000_000,
    source: { kind: 'approved-standard-budget', plan: 'standard', evidenceRef: 'test-only' } }]);
  const p = developmentClass('pool-release-player', 2026, 0)[0]!;
  p.id = 'candidate'; p.teamId = null; p.status = 'freeAgent'; p.scouting.current = 40;
  const signing = createProfileMinorSigning(s, p, home, '2026-01-15', 0);
  p.contract = null; p.profileMinorPayroll = signing.minorPayroll;
  s.players = { [p.id]: p }; s.pool = [p.id];
  s.rosters[home] = { active: [], futures: [], third: [] };
  s.majorRoster = { reserve: { [home]: [] } };
  return { s, p, home };
}
function close(s: ReturnType<typeof fixture>['s'], through: string) {
  for (let date = s.profileCash!.through ? addCalendarDays(s.profileCash!.through, 1) : s.profileCash!.openedOn;
    date <= through; date = addCalendarDays(date, 1)) {
    s.profileCalendar!.date = date; finishProfileCashDay(s, date);
  }
}

it('signs through the common pool button with a valid MLB contract, reserve entry and actual payroll', () => {
  const { s, p, home } = fixture();
  expect(canSignFromPool(s, p.id)).toBeNull();
  signFromPool(s, p.id);
  expect(profileContractTermProblem(p.contract)).toBeNull();
  expect(p.contract?.major).toMatchObject({ kind: 'major', majorSalaryGuaranteed: true, signedOn: '2026-06-01' });
  expect(s.majorRoster!.reserve[home]).toEqual([p.id]);
  expect(s.pool).not.toContain(p.id);
  close(s, '2026-06-15');
  expect(s.profileCash!.payroll[2026]!.players[p.id]!.segments[0]!.from).toBe('2026-06-01');
  expect(s.user!.fund).toBeLessThan(70_000);
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
});

it('rejects insufficient budget or reserve capacity without changing the player or cash', () => {
  for (const reason of ['budget', 'reserve'] as const) {
    const { s, p, home } = fixture();
    if (reason === 'budget') s.user!.payrollBudget = 0;
    else s.majorRoster!.reserve[home] = Array.from({ length: 40 }, (_, i) => `full-${i}`);
    const before = JSON.stringify(s);
    expect(canSignFromPool(s, p.id)).not.toBeNull();
    expect(() => signFromPool(s, p.id)).toThrow();
    expect(JSON.stringify(s)).toBe(before);
  }
});

it('evaluates winter waiver claims against the coming roster including newly signed FA contracts', () => {
  const { s, p, home } = fixture(); signFromPool(s, p.id);
  const other = s.teams[1]!.id;
  const player = structuredClone(p); player.id = 'winter-waiver'; player.teamId = other; player.contract!.teamId = other;
  for (const candidate of [p, player]) {
    const salaries = [{ season: 2027, amount: 780 }], signedOn = '2026-12-01';
    candidate.contract!.salaries = salaries;
    candidate.contract!.major!.signedOn = signedOn;
    candidate.contract!.major!.term = createProfileContractTerm({ signedOn, salaries, signingBonus: 0 });
  }
  s.players[player.id] = player;
  s.rosters[other] = { active: [], futures: [player.id], third: [] };
  s.majorRoster!.reserve[other] = [player.id];
  s.phase = 'offseason'; s.offseason = { year: 2026 } as NonNullable<typeof s.offseason>;
  s.profileCalendar!.date = '2026-12-15';
  designateProfileMlbPlayers(s, other, '2026-12-15', [player]);
  const row = s.profileMlbDfa![0]!, before = JSON.stringify(s);
  expect(canClaimProfileMlbDfa(s, row, home, row.bulletin.receivedOn)).toBe(true);
  expect(JSON.stringify(s)).toBe(before);
  s.user!.payrollBudget = 1_000;
  expect(canClaimProfileMlbDfa(s, row, home, row.bulletin.receivedOn)).toBe(false);
});

it('places a 40-man release on release waivers before removing its contract', () => {
  const { s, p, home } = fixture(); signFromPool(s, p.id);
  s.twelve = { teamId: s.teams[1]!.id } as NonNullable<typeof s.twelve>;
  const contract = structuredClone(p.contract);
  releasePlayer(s, p.id);
  expect(p.teamId).toBe(home); expect(p.contract).toEqual(contract);
  expect(s.profileMlbDfa?.at(-1)).toMatchObject({ playerId: p.id, status: 'pending', release: true });
  expect(s.majorRoster!.reserve[home]).not.toContain(p.id);
  expect(s.profileMlbReleases).toBeUndefined();
  const deadline = s.profileMlbDfa!.at(-1)!.bulletin.claimsCloseOn;
  close(s, deadline);
  settleProfileMlbDfa(s, deadline);
  expect(s.profileMlbDfa!.at(-1)!.status).toBe('released');
  expect(s.profileMlbReleases?.[0]?.releasedOn).toBe(addCalendarDays(deadline, 1));
  expect(p.teamId).toBeNull();
  expect(profileMlbReleaseBookProblem(s)).toBeNull();
});

it('keeps unpaid current and future guaranteed salary after release and pays it once on P15', () => {
  let { s, p, home } = fixture(); signFromPool(s, p.id);
  p.contract!.salaries = [{ season: 2026, amount: 1_000 }, { season: 2027, amount: 2_000 }];
  p.contract!.major!.term = createProfileContractTerm({ signedOn: '2026-06-01', salaries: p.contract!.salaries, signingBonus: 0 });
  close(s, '2026-06-01');
  const balance = s.profileCash!.cash.clubs[home]!.balanceCents;
  const payments = profileMlbReleasePayments(s, p, '2026-06-02');
  expect(payments.filter(row => row.accountingYear === 2027).reduce((sum, row) => sum + row.amountCents, 0)).toBe(200_000_000);
  finishProfileMlbRelease(s, p, '2026-06-02');
  expect(p.contract).toBeNull(); expect(p.teamId).toBeNull();
  expect(s.profileCash!.cash.clubs[home]!.balanceCents).toBe(balance);
  expect(runtimeAcquisitionCash(s.profileCash!, home)).toBeLessThan(balance - 200_000_000);
  s = JSON.parse(JSON.stringify(s));
  close(s, '2026-06-15');
  expect(s.profileCash!.cash.operations[payments[0]!.id]).toMatchObject({ status: 'paid', paidOn: '2026-06-15' });
  expect(s.profileCash!.payroll[2026]!.players[p.id]!.segments.at(-1)!.through).toBe('2026-06-01');
  expect(profileCashRuntimeProblem(s.profileCash)).toBeNull();
  expect(profileMlbReleaseBookProblem(s)).toBeNull();
  const obligation = payments.find(row => row.date > '2026-06-15')!;
  delete s.profileCash!.confirmedObligations![obligation.id];
  expect(profileMlbReleaseBookProblem(s)).not.toBeNull();
});

it('releases an ordinary non-40 minor without a major guarantee or a fabricated salary charge', () => {
  const { s, p, home } = fixture();
  p.teamId = home; p.status = 'active';
  p.contract = createProfileMinorSigning(s, p, home, '2026-06-01', 0).contract;
  s.rosters[home]!.futures = [p.id]; s.pool = [];
  releasePlayer(s, p.id);
  expect(p.teamId).toBeNull(); expect(s.pool).toEqual([p.id]);
  expect(s.profileMlbReleases?.[0]?.payments).toEqual([]);
  expect(s.profileCash!.confirmedObligations).toBeUndefined();
});
