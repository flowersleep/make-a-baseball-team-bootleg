import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../src/i18n';
import { setEra } from '../src/league/era';
import { registeredIds, type LeagueState, type UserClub } from '../src/league/state';
import { available, chooseActive } from '../src/league/manager';
import { canMove } from '../src/league/entry';
import { assignSquads, futuresSquad } from '../src/league/futures';
import { profileActivityBlocked, registrationAvailable } from '../src/league/profile-registration';
import { settleProfileRegistrationDays } from '../src/league/season';
import { canRelease, checkTrade, clearPool, leaveForeign, releasePlayer, tradableOf } from '../src/league/trade';
import { checkTrip, finishTrips } from '../src/league/training';
import { devCandidates, springCamp, suggestCampGroups } from '../src/league/development';
import { canClaimProfileWaiver, canWithdrawProfileWaiver, claimProfileWaiver, pendingProfileWaiver, postProfileWaiver, profileWaiverFee, profileWaiverPriority, profileWaiverProblem, profileWaiverSigningProblem, resolveProfileWaivers, waiverText, withdrawProfileWaiver } from '../src/league/profile-waivers';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import messages from '../src/i18n/profiles/waivers.json';

const home = 'npb-c01', same = 'npb-c02', other = 'npb-p01';
const noCpu = { cpuInterest: () => false };
beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); setLocale('ko'); });
afterEach(() => { setEra(null); setLocale('ko'); vi.unstubAllEnvs(); });
function fixture(): LeagueState {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.phase = 'regular'; s.year = 2026;
  s.schedule = [{ id: 'w1', date: '2026-04-01', home, away: other }, { id: 'w2', date: '2026-09-30', home: same, away: other }];
  s.futures = { teams: [], schedule: [], next: 0, scores: [], lines: {}, training: {} };
  for (const p of Object.values(s.players)) {
    p.proSince = 2020;
    p.contract = { teamId: p.teamId!, kind: 'standard', signedIn: 2025, signingBonus: 500,
      salaries: [{ season: 2026, amount: 1_000 }, { season: 2027, amount: 1_200 }] };
  }
  s.user = { teamId: home, firstTeamYear: 2026, entry: 'manual', fund: 10_000, payrollBudget: 100_000, ledger: [], log: [],
    settings: { name: 'Test', short: 'T', color: '#123456', cityId: 'shizuoka', parentType: 'midsize', parentName: 'Test', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null } } as UserClub;
  return s;
}
const candidate = (s: LeagueState) => s.rosters[home]!.futures[0]!;
function fill(s: LeagueState, teamId: string, size: number) {
  const p = s.players[s.rosters[teamId]!.futures[0]!]!;
  while (registeredIds(s, teamId).length < size) {
    const clone = structuredClone(p); clone.id = `${teamId}-extra-${registeredIds(s, teamId).length}`;
    s.players[clone.id] = clone; s.rosters[teamId]!.third.push(clone.id);
  }
}

it('blocks ownership changes during posting without imposing waiver activity restrictions', () => {
  const s = fixture(), id = candidate(s), beforeAvailable = available(s, id);
  s.profilePosting = { version: 1, clubs: [], periods: {}, registrations: [], windows: [{
    id: `posting:2026:${id}`, playerId: id, teamId: home, winter: 2026, requestedOn: '2026-04-01', openedOn: '2026-04-01', deadline: '2026-05-15', expiresOn: '2026-05-16', status: 'open',
    eligibility: { route: 'major', basis: 'age-and-recorded-seasons', checkedOn: '2026-04-01', age: 30, professionalYears: [2020, 2021, 2022, 2023, 2024, 2025] },
  }] };
  const before = JSON.stringify(s);
  expect(canRelease(s, id)).toBe(waiverText('posting'));
  expect(profileWaiverProblem(s, id, '2026-04-02')).toBe(waiverText('posting'));
  expect(checkTrade(s, other, [id], [s.rosters[other]!.futures[0]!]).problem).toBe(waiverText('posting'));
  expect(tradableOf(s, home).map((p) => p.id)).not.toContain(id);
  expect(profileActivityBlocked(s, id)).toBe(false); expect(available(s, id)).toBe(beforeAvailable);
  expect(JSON.stringify(s)).toBe(before);
  s.profilePosting!.windows[0]!.status = 'failed';
  expect(profileWaiverProblem(s, id, '2026-04-02')).toBeNull();
});

it('keeps a pending player owned inside70, blocks all activity and preserves contract/post eligibility', () => {
  const s = fixture(), id = candidate(s); fill(s, home, 70);
  const contract = structuredClone(s.players[id]!.contract);
  s.postEntry = { year: s.year, domestic: { [home]: [id] } };
  s.countedThrough = '2026-04-01';
  postProfileWaiver(s, id, '2026-04-02');
  expect(registeredIds(s, home)).toHaveLength(70);
  expect(s.players[id]!.teamId).toBe(home); expect(s.players[id]!.contract).toEqual(contract);
  expect(s.rosters[home]!.third).toContain(id);
  expect(s.postEntry.domestic?.[home]).toContain(id);
  expect(pendingProfileWaiver(s, id)).toBe(true);
  expect(available(s, id)).toBe(false); expect(registrationAvailable(s, id, '2026-04-20')).toBe(false);
  expect(canMove(s, id, 'futures')).toContain('웨이버');
  expect(chooseActive(s, home)).not.toContain(id);
  expect(tradableOf(s, home).map((p) => p.id)).not.toContain(id);
  expect(checkTrip(s, id, 'florida')).toContain('훈련');
  expect(devCandidates(s, 'fall').map((p) => p.id)).not.toContain(id);
  expect(suggestCampGroups(s, [id], 2026)).toEqual({});
  const tools = structuredClone(s.players[id]!.hidden);
  springCamp(s, { [id]: 'second' }, 2026);
  s.user!.trips = [{ id, site: 'florida', from: '2026-03-01', until: '2026-04-03', season: 2026, inSeason: true, cost: 0 }];
  finishTrips(s, '2026-04-04');
  expect(s.user!.trips[0]!.result?.gains).toEqual({}); expect(s.players[id]!.hidden).toEqual(tools);
  assignSquads(s, home);
  expect(s.rosters[home]!.third).toContain(id); expect(futuresSquad(s, home)).not.toContain(id);
  settleProfileRegistrationDays(s, '2026-04-05');
  expect(s.futures!.training[id] ?? 0).toBe(0); expect(s.lines[id]?.days ?? 0).toBe(0);
  expect(s.user!.deadMoney).toBeUndefined();
  const saved = JSON.parse(JSON.stringify(s)) as LeagueState;
  expect(pendingProfileWaiver(saved, id)).toBe(true);
  expect(resolveProfileWaivers(saved, '2026-04-08', noCpu)).toHaveLength(0);
});

it('retains an unsigned domestic FA inside ownership but blocks games, registration and training', () => {
  const s = fixture(), id = candidate(s), p = s.players[id]!;
  p.service.profileFaDeclaration = { year: 2025, declaredOn: '2025-11-10', from: home, overseasEligible: false, retainedBy: home };
  p.contract!.salaries = [{ season: 2025, amount: 1000 }];
  s.countedThrough = '2026-04-01';
  const owned = registeredIds(s, home).length;
  expect(available(s, id)).toBe(false); expect(registrationAvailable(s, id, '2026-04-02')).toBe(false);
  expect(canMove(s, id, 'futures')).not.toBeNull(); expect(chooseActive(s, home)).not.toContain(id);
  assignSquads(s, home);
  expect(s.rosters[home]!.third).toContain(id); expect(futuresSquad(s, home)).not.toContain(id);
  settleProfileRegistrationDays(s, '2026-04-05');
  expect(s.futures!.training[id] ?? 0).toBe(0); expect(s.lines[id]?.days ?? 0).toBe(0);
  expect(registeredIds(s, home)).toHaveLength(owned); expect(p.teamId).toBe(home);
  delete p.service.profileFaDeclaration;
  expect(available(s, id)).toBe(true);
});

it('allows withdrawal through day3, preserves normal call-up delay and rejects a late withdrawal unchanged', () => {
  const s = fixture(), id = s.rosters[home]!.active[0]!;
  postProfileWaiver(s, id, '2026-04-01');
  claimProfileWaiver(s, id, same, '2026-04-02');
  expect(canWithdrawProfileWaiver(s, id, '2026-04-04')).toBeNull();
  withdrawProfileWaiver(s, id, '2026-04-04');
  expect(s.rosters[home]!.futures).toContain(id);
  expect(registrationAvailable(s, id, '2026-04-10')).toBe(false);
  expect(registrationAvailable(s, id, '2026-04-11')).toBe(true);
  expect(resolveProfileWaivers(s, '2026-04-08', noCpu)).toEqual([]);
  postProfileWaiver(s, id, '2026-04-05');
  const before = JSON.stringify(s);
  expect(() => withdrawProfileWaiver(s, id, '2026-04-09')).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  expect(s.profileWaiverHistory?.[0]?.outcome).toBe('withdrawn');
});

it('uses same-league priority, saves acceptance and transfers the unchanged contract with390/39/429 accounting once', () => {
  const s = fixture(), id = candidate(s), contract = structuredClone(s.players[id]!.contract!);
  s.postEntry = { year: s.year, domestic: { [home]: [id] } };
  s.scores = [{ id: 'rank', date: '2026-04-07', home: same, away: other, hs: 9, as: 0 }];
  postProfileWaiver(s, id, '2026-04-01');
  claimProfileWaiver(s, id, other, '2026-04-02'); claimProfileWaiver(s, id, same, '2026-04-07');
  const order = profileWaiverPriority(s, home, '2026-04-08');
  expect(order.indexOf(same)).toBeLessThan(order.indexOf(other));
  const events = resolveProfileWaivers(s, '2026-04-08', noCpu);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ to: same, outcome: 'claimed', playerResponse: 'accept', feeBase: 390, feeTax: 39, feeGross: 429 });
  expect(s.players[id]!.contract).toEqual({ ...contract, teamId: same });
  expect(registeredIds(s, home)).not.toContain(id); expect(registeredIds(s, same)).toContain(id);
  expect(s.postEntry.domestic?.[home]).not.toContain(id);
  expect(s.user!.ledger.map((row) => row.amount)).toEqual([429, -39]); expect(s.user!.fund).toBe(10_390);
  expect(profileWaiverProblem(s, id, '2026-06-06')).toContain('2026-06-07');
  expect(profileWaiverProblem(s, id, '2026-06-07')).toBeNull();
  const after = JSON.stringify(s); expect(resolveProfileWaivers(s, '2026-04-09', noCpu)).toEqual([]);
  expect(JSON.stringify(s)).toBe(after);
});

it('checks user cash and roster before accepting a claim and debits429 when the user acquires', () => {
  const s = fixture(), id = candidate(s); s.user!.teamId = same; s.user!.fund = 428;
  postProfileWaiver(s, id, '2026-04-01');
  let before = JSON.stringify(s);
  expect(() => claimProfileWaiver(s, id, same, '2026-04-02')).toThrow(); expect(JSON.stringify(s)).toBe(before);
  s.user!.fund = 429; fill(s, same, 70);
  expect(canClaimProfileWaiver(s, id, same, '2026-04-02')).toContain('빈자리');
  s.rosters[same]!.third.pop();
  claimProfileWaiver(s, id, same, '2026-04-02');
  expect(s.user!.fund).toBe(429);
  resolveProfileWaivers(s, '2026-04-08', noCpu);
  expect(s.user!.fund).toBe(0); expect(s.user!.ledger.map((row) => row.amount)).toEqual([-429]);
  expect(profileWaiverFee()).toEqual({ base: 390, tax: 39, gross: 429 });
});

it('keeps unclaimed players available for a following-season contract and retains unfinished late waivers', () => {
  const s = fixture(), id = candidate(s);
  postProfileWaiver(s, id, '2026-04-01');
  resolveProfileWaivers(s, '2026-04-08', noCpu);
  expect(s.players[id]!.contract).toBeNull(); expect(s.players[id]!.teamId).toBeNull(); expect(s.pool).toContain(id);
  expect(profileWaiverSigningProblem(s, id, 2026, '2026-07-01')).toContain('2026');
  expect(profileWaiverSigningProblem(s, id, 2027, '2026-11-01')).toBeNull();
  const late = s.rosters[home]!.third[0]!;
  postProfileWaiver(s, late, '2026-09-29'); clearPool(s);
  expect(s.pool).toContain(id); expect(s.players[id]!.status).toBe('active');
  expect(pendingProfileWaiver(s, late)).toBe(true); expect(registeredIds(s, home)).toContain(late);
  expect(resolveProfileWaivers(s, '2026-10-06', noCpu)[0]?.resolved).toBe('2026-10-06');
});

it('does not bypass the procedure for foreigners and distinguishes new contracts from waiver transfers afterJuly31', () => {
  const s = fixture(), id = candidate(s), p = s.players[id]!;
  p.origin.kind = 'foreign'; p.origin.nationality = '미국'; p.contract!.kind = 'foreign';
  releasePlayer(s, id); leaveForeign(s, p, home);
  expect(pendingProfileWaiver(s, id)).toBe(true); expect(p.teamId).toBe(home); expect(s.pool ?? []).not.toContain(id);
  expect(profileWaiverSigningProblem(s, 'new-player', 2026, '2026-07-31')).toBeNull();
  expect(profileWaiverSigningProblem(s, 'new-player', 2026, '2026-08-01')).toContain('종료');
  const another = s.rosters[home]!.third.find((player) => player !== id)!;
  postProfileWaiver(s, another, '2026-08-01');
  expect(canClaimProfileWaiver(s, another, same, '2026-08-02')).toBeNull();
});

it('keeps legacy state untouched and supplies all new text in three languages', () => {
  const s = fixture(), before = JSON.stringify(s); setEra(null);
  expect(resolveProfileWaivers(s, '2026-04-08')).toEqual([]); expect(JSON.stringify(s)).toBe(before);
  expect(profileWaiverSigningProblem(s, candidate(s), 2026, '2026-08-01')).toBeNull();
  for (const row of Object.values(messages)) for (const locale of ['ko', 'en', 'ja'] as const) expect(row[locale].trim()).not.toBe('');
  setLocale('en'); expect(waiverText('pending')).toContain('waivers');
  expect(waiverText('claimed', { name: 'X' }, true)).toContain('승낙');
});
