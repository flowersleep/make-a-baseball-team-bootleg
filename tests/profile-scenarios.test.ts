import { afterEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { setLocale } from '../src/i18n';
import { profileOf, registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { COMMON_SCENARIOS } from '../src/rules/scenarios';
import { SCENARIOS, scenarioDef, fantasyPoints, withScenario } from '../src/league/scenarios';
import { fantasySeasonsFor, fantasyYearFor, scenarioMoney, scenarioMoneyText } from '../src/league/profile-scenarios';
import { foundingScenarioChoices } from '../src/ui/profile-scenarios';
import { aiFantasyChoice, openFantasy, makeFantasyPick, runFantasy, fantasyTeamAt } from '../src/league/fantasy';
import { profileCashOperatingPlans } from '../src/league/profile-cash-state';
import { profileMonthlyFixedCash } from '../src/league/profile-cash-calendar';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import { loadSave } from './helpers';
import type { LeagueState } from '../src/league/state';
import { mlbRulesOfYear } from '../src/rules/profiles/mlb-rules';

const restores: (() => void)[] = [];
afterEach(() => { setLocale('ko'); setEra(null); while (restores.length) restores.pop()!(); });

it('keeps the MLB scout redraft choice within its existing payroll budget when an affordable player is available', () => {
  restores.push(registerProfileForTest(MLB_PROFILE)); setEra({ league: 'mlb' });
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.year = 2027; s.user = null;
  const club = s.teams[0]!.id, sample = structuredClone(Object.values(s.players)[0]!);
  s.players = {}; s.teams = s.teams.slice(0, 1);
  s.rosters = { [club]: { active: [], futures: ['expensive', 'affordable'], third: [] } };
  s.majorRoster = { reserve: { [club]: ['expensive', 'affordable'] } };
  s.profileCalendar = { year: 2027, date: '2027-12-15', completed: [] };
  for (const [id, amount] of [['expensive', 200_000], ['affordable', 780]] as const) {
    const p = structuredClone(sample); p.id = id; p.teamId = club; p.status = 'active'; p.origin.kind = 'draftClass';
    p.contract = { teamId: club, kind: 'standard', signedIn: 2027, signingBonus: 0, salaries: [{ season: 2028, amount }] };
    s.players[id] = p;
  }
  expect(aiFantasyChoice(s, openFantasy(s, 2027), club)?.id).toBe('affordable');
});

it('keeps all fifteen Korean definitions and exposes only six generic scenarios elsewhere', () => {
  restores.push(registerProfileForTest(NPB_PROFILE), registerProfileForTest(MLB_PROFILE));
  const original = JSON.stringify(SCENARIOS);
  expect(foundingScenarioChoices('kbo')).toBe(SCENARIOS);
  for (const league of ['npb', 'mlb'] as const) {
    setEra({ league });
    const choices = foundingScenarioChoices(league);
    expect(choices.map(row => row.id)).toEqual(COMMON_SCENARIOS);
    for (const def of choices) {
      const old = SCENARIOS.find(row => row.id === def.id)!;
      expect([def.fixed, def.locked, def.money, def.crowd, def.owner]).toEqual([old.fixed, old.locked, old.money, old.crowd, old.owner]);
    }
    expect(() => withScenario(loadSave('2.0.76').user!.settings, 'legacy')).toThrow('not supported');
  }
  setEra(null);
  for (const def of SCENARIOS) expect(scenarioDef(def.id)).toBe(def);
  expect(JSON.stringify(SCENARIOS)).toBe(original);
});

it('scales event money by native average salary and keeps canonical text independent of display language', () => {
  for (const profile of [NPB_PROFILE, MLB_PROFILE]) {
    restores.push(registerProfileForTest(profile)); setEra({ league: profile.id });
    const value = scenarioMoney(300_000);
    expect(value / profile.scenarioSalary).toBeCloseTo(300_000 / 16_071, 3);
    const text = scenarioMoneyText(value); setLocale('ja');
    expect(scenarioMoneyText(value)).toBe(text); setLocale('ko');
  }
  setEra(null); expect(scenarioMoney(300_000)).toBe(300_000);
});

it('uses the selected founding calendar and keeps the original eleven-club score scale', () => {
  restores.push(registerProfileForTest(MLB_PROFILE)); setEra({ league: 'mlb', era: -2 });
  expect(fantasyYearFor()).toBe(2025);
  const s = { league: 'mlb', user: { firstTeamYear: 2040 }, history: [{ year: 2040, table: Array.from({ length: 32 }, (_, i) => ({ teamId: String(i), rank: i + 1 })), champion: '0', series: [] }] } as unknown as LeagueState;
  expect(fantasySeasonsFor(s)).toEqual([2040, 2041, 2042]);
  expect(fantasyPoints(s, 2040, '0')).toBe(150);
  setEra(null); expect(fantasyYearFor({ ...s, league: undefined })).toBe(2027);
});

it('applies the existing support multiplier only to the user monthly cash plan', () => {
  restores.push(registerProfileForTest(MLB_PROFILE)); setEra({ league: 'mlb' });
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  s.league = 'mlb'; s.year = 2028;
  s.user = { ...loadSave('2.0.76').user!, teamId: s.teams[0]!.id, firstTeamYear: 2027,
    settings: { ...loadSave('2.0.76').user!.settings, financePlan: 'standard', scenario: 'recession' } };
  const plans = profileCashOperatingPlans(s, '2028-01-31');
  const base = profileMonthlyFixedCash('2028-01-31', { plan: 'standard', phase: 'major' });
  const mine = profileMonthlyFixedCash('2028-01-31', plans[s.user.teamId]!);
  expect(mine.support).toBe(Math.round(base.support * scenarioDef('recession')!.money!.support!));
  expect(plans[s.teams[1]!.id]!.supportMultiplier).toBeUndefined();
});

it('keeps every contract owned through save/reload during the redraft and commits legal rosters together', () => {
  const profile = { ...MLB_PROFILE, rulesOfYear: (year: number, history: boolean) => ({ ...mlbRulesOfYear(year, history), rosterLimit: 4 }),
    majorRoster: { ...MLB_PROFILE.majorRoster!, reserveLimit: 2, organizationLimit: 4 } };
  restores.push(registerProfileForTest(profile)); setEra({ league: 'mlb' });
  let s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const sample = structuredClone(Object.values(s.players)[0]!);
  s.league = 'mlb'; s.year = 2027; s.user = null;
  s.teams = s.teams.slice(0, 2); s.players = {}; s.rosters = {}; s.majorRoster = { reserve: {} };
  s.profileCalendar = { year: 2027, date: '2027-12-15', completed: [] };
  for (const team of s.teams) {
    s.rosters[team.id] = { active: [], futures: [], third: [] }; s.majorRoster.reserve[team.id] = [];
    for (let i = 0; i < 4; i++) {
      const id = `${team.id}-${i}`, p = structuredClone(sample);
      p.id = id; p.teamId = team.id; p.status = 'active'; p.origin.kind = 'draftClass';
      p.contract = { teamId: team.id, kind: 'standard', signedIn: 2027, signingBonus: 0, salaries: [{ season: 2028, amount: 780 }] };
      s.players[id] = p; s.rosters[team.id]!.futures.push(id);
      if (i < 2) s.majorRoster.reserve[team.id]!.push(id);
    }
  }
  const f = openFantasy(s, 2027), original = JSON.stringify({ rosters: s.rosters, contracts: Object.values(s.players).map(p => p.contract) });
  const team = fantasyTeamAt(f, 0), id = f.pool.find(id => f.from[id] !== team)!;
  makeFantasyPick(s, f, s.players[id]!);
  expect(JSON.stringify({ rosters: s.rosters, contracts: Object.values(s.players).map(p => p.contract) })).toBe(original);
  s.offseason = { year: 2027, step: 0, draft: null, fantasy: f, released: [], done: [] };
  s = JSON.parse(JSON.stringify(s)); setEra(s);
  const resumed = s.offseason!.fantasy!; resumed.autoUntil = resumed.rounds;
  expect(runFantasy(s, resumed)).toBe('done');
  expect(resumed.picks).toHaveLength(8);
  for (const club of s.teams) {
    expect(s.rosters[club.id]!.futures).toHaveLength(4);
    expect(s.majorRoster!.reserve[club.id]).toHaveLength(2);
  }
  for (const pick of resumed.picks) {
    expect(s.players[pick.id]!.contract).toMatchObject({ teamId: pick.teamId, salaries: [{ season: 2028, amount: 780 }] });
    expect(s.players[pick.id]!.teamId).toBe(pick.teamId);
  }
  expect(profileOf('mlb').majorRoster!.reserveLimit).toBe(2);
});
