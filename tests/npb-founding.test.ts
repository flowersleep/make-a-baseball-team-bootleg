import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { setLocale, type Locale } from '../src/i18n';
import { setEra } from '../src/league/era';
import { foundClub, budgetFor } from '../src/league/expansion';
import { foundingAssignments, profileGameContext, refundFoundingDeposit } from '../src/league/profile-founding';
import { profileDistributionDecision, submitProfileDistribution } from '../src/league/profile-distribution';
import { settleProfileRegistrationDays } from '../src/league/season';
import { npbFarmSchedule } from '../src/rules/profiles/npb-farm';
import { profileSchedule } from '../src/league/profile-schedule';
import { NPB_CITIES } from '../src/rules/profiles/npb-cities';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { ExpansionSettings, LeagueState } from '../src/league/state';

beforeEach(() => { vi.stubEnv('VITE_LEAGUES', 'npb'); setEra({ league: 'npb' }); });
afterEach(() => { setLocale('ko'); setEra(null); vi.unstubAllEnvs(); });
const fixture = () => buildNpbProfileFixture().snapshot!.state as LeagueState;
const settings = (): ExpansionSettings => ({ name: '시즈오카 코멧츠', short: '코멧츠', color: '#6255A4', cityId: NPB_CITIES[0]!.id, parentType: 'midsize', parentName: '테스트 산업', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null, profileAssignment: { league: 'central', farmGroup: 'east' } });

it('validates assignments before mutation, founds both clubs together and refunds the deposit exactly once', () => {
  const s = fixture(), input = settings();
  const before = JSON.stringify(s);
  expect(() => foundClub(s, { ...input, profileAssignment: undefined })).toThrow();
  expect(JSON.stringify(s)).toBe(before);
  foundClub(s, input);
  expect(s.teams).toHaveLength(14);
  expect(s.twelve?.firstTeam).toBe(2027);
  expect(s.profileAssignments?.leagues.new).toBe('central');
  expect(s.profileAssignments?.leagues.rival).toBe('pacific');
  expect(s.profileAssignments?.farms).toEqual({ new: 'east', rival: 'central' });
  expect(s.user?.fund).toBe(budgetFor(input).fund - 10_000 - 40_000 - 250_000);
  const fund = s.user!.fund;
  refundFoundingDeposit(s, 2035); expect(s.user!.fund).toBe(fund);
  refundFoundingDeposit(s, 2036); refundFoundingDeposit(s, 2037);
  expect(s.user!.fund).toBe(fund + 250_000);
  expect(s.user!.foundingDeposit?.returnedIn).toBe(2036);
  expect(profileGameContext(s, { year: 2026, phase: 'regular', homeId: 'new', awayId: 'rival' }).homeLeague).toBe('central');
});

it('persists alternating two-round distribution, protects 28, and transfers the existing salary unchanged', () => {
  const s = fixture();
  for (const team of s.teams) {
    const sample = s.players[s.rosters[team.id]!.active[0]!]!;
    s.rosters[team.id] = { active: [], futures: [], third: [] };
    for (let i = 0; i < 70; i++) {
      const p = structuredClone(sample); p.id = `${team.id}-distribution-${i}`; p.contract!.kind = 'standard'; p.contract!.salaries = [{ season: 2027, amount: 420 + i * 10 }];
      s.players[p.id] = p; s.rosters[team.id]!.futures.push(p.id);
    }
  }
  foundClub(s, settings());
  const salaries = new Map(Object.values(s.players).map((p) => [p.id, JSON.stringify(p.contract?.salaries)]));
  let decision = profileDistributionDecision(s, 2027), turns = 0;
  while (decision?.kind === 'specialDraft' && turns++ < 20) {
    const [from, ids] = Object.entries(decision.lists)[0]!;
    decision = submitProfileDistribution(s, { [from]: ids[0]! }, 2027);
  }
  expect(decision).toBeNull(); expect(turns).toBe(12);
  const d = s.profileDistribution!;
  expect(d.done).toBe(true); expect(d.picks).toHaveLength(24);
  d.picks.forEach((pick, i) => {
    expect(pick.to).toBe(i % 2 ? 'rival' : 'new');
    expect(d.protected[pick.from]).not.toContain(pick.id);
    expect(JSON.stringify(s.players[pick.id]!.contract?.salaries)).toBe(salaries.get(pick.id));
  });
  for (const id of d.clubs) expect(d.picks.filter((pick) => pick.from === id)).toHaveLength(2);
  expect(profileDistributionDecision(s, 2027)).toBeNull();
});

it('plays a balanced 140-game farm template with the approved 5/5/4 groups', () => {
  const s = fixture(); foundClub(s, settings());
  const ids = s.teams.map((team) => team.id), shape = npbFarmSchedule(ids, 2027, 'farm', s.profileAssignments!.farms);
  expect(shape.leagues.map((group) => group.divisions.flat().length)).toEqual([5, 5, 4]);
  const schedule = profileSchedule(ids, 2027, 'farm', shape);
  for (const id of ids) {
    expect(schedule.filter((game) => game.home === id || game.away === id)).toHaveLength(140);
    expect(schedule.filter((game) => game.home === id)).toHaveLength(70);
  }
});

it('separates actual registration and eligible injury service days without double-counting national absence', () => {
  const s = fixture(); s.phase = 'regular';
  s.schedule = [{ id: 'first', home: 'npb-c01', away: 'npb-p01', date: '2026-03-27' }, { id: 'next', home: 'npb-c01', away: 'npb-p01', date: '2026-04-03' }]; s.next = 1; s.countedThrough = '2026-04-01';
  const active = s.rosters['npb-c01']!.active[0]!, injured = s.rosters['npb-c01']!.futures[0]!;
  s.away[active] = '2026-04-04';
  s.injuries[injured] = { until: '2026-04-06', days: 5, onList: true };
  s.players[injured]!.career = [{ year: 2025, teamId: 'npb-c01', age: 24, days: 145, registeredDays: 145, bat: null, pit: null, war: 0 }];
  settleProfileRegistrationDays(s, '2026-04-03');
  expect(s.lines[active]).toMatchObject({ days: 1, registeredDays: 1 });
  expect(s.lines[injured]).toMatchObject({ days: 0, injuryCreditDays: 1 });
  settleProfileRegistrationDays(s, '2026-04-03');
  expect(s.lines[active]!.registeredDays).toBe(1);
});

it('keeps founding data and deposit entries identical across display languages', () => {
  const states = (['ko', 'en', 'ja'] as Locale[]).map((locale) => {
    setLocale(locale);
    const s = fixture(); foundClub(s, settings()); refundFoundingDeposit(s, 2036);
    return s;
  });
  expect(states[1]).toEqual(states[0]); expect(states[2]).toEqual(states[0]);
});
