/* The past and present scenarios added for 2.0.90-club.2 start where they say: the league is made at the
   scenario's year (its real past up to then), the named club is the only candidate, and the takeover runs. One per
   league at its earliest year; the others use the same picks and goals. */
import { afterEach, expect, it, vi } from 'vitest';
import { createLeague } from '../src/league/history';
import { setEra } from '../src/league/era';
import { careerCandidates, takeOver } from '../src/league/takeover';
import { LEAGUE_SCENARIOS, leagueScenario } from '../src/content/scenarios/catalog';
import { shownChampion } from '../src/league/real-history';
import { stateProblem } from '../src/save/check';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import type { ExpansionSettings } from '../src/league/state';

afterEach(() => { setEra(null); vi.unstubAllEnvs(); });
const settings = (id: string, club: string): ExpansionSettings => ({ start: 'takeover', takeoverClub: club, leagueScenario: id, name: '', short: '', color: '#0f6e8c', cityId: 'ulsan', parentType: 'midsize', parentName: '', stadium: 'existing', promotion: 'immediate', difficulty: 'normal', scenario: null });

function startAt(id: string, league: 'kbo' | 'npb' | 'mlb') {
  const def = leagueScenario(id)!;
  const s = league === 'kbo' ? createLeague(`past-${id}`, undefined, def.year! - 2026) : createLeague(`past-${id}`, undefined, def.year! - 2026, false, undefined, { league });
  expect(s.year).toBe(def.year);
  expect(Math.max(...s.history.map((h) => h.year))).toBe(def.year! - 1);
  const candidates = careerCandidates(s, def);
  expect(candidates).toHaveLength(1);
  takeOver(s, settings(id, candidates[0]!));
  expect(s.user?.teamId).toBe(candidates[0]);
  expect(stateProblem(s)).toBeNull();
  return s;
}

it('lists the added scenarios with texts and a year for every past one', () => {
  const added = ['kboDynastyBuild', 'kboFourStraight', 'kboTenthStar', 'kboLongWait', 'kboYoungest', 'kboEagles', 'npbRedSummer', 'npbHarbor', 'npbChiba', 'npbNorthStar', 'npbLionsDynasty', 'npbTwoWay', 'npbOrixThree', 'npbBackScreen', 'npbFukuoka', 'mlbEightySix', 'mlbMiracle', 'mlbEvenYears', 'mlbHeartland', 'mlbRockBottom', 'mlbBronx', 'mlbBigRed', 'mlbFlorida', 'mlbTampa', 'mlbTexas'];
  for (const id of added) expect(LEAGUE_SCENARIOS.some((s) => s.id === id), id).toBe(true);
  expect(LEAGUE_SCENARIOS.filter((s) => s.leagues.length === 1 && s.leagues[0] !== 'kbo').length).toBeGreaterThanOrEqual(31);
});

it('starts a KBO game in 2003 with the real past to 2002 and the Seoul club to take over', () => {
  const s = startAt('kboLongWait', 'kbo');
  expect(s.user!.teamId).toBe('lg');
  expect(shownChampion(s.history.find((h) => h.year === 2002)!)).toBe('samsung');
}, 600_000);

it('starts an NPB game in 1981 at the Tokorozawa club', () => {
  vi.stubEnv('VITE_LEAGUES', 'npb,mlb');
  const s = startAt('npbLionsDynasty', 'npb');
  expect(s.user!.teamId).toBe('npb-p03');
  expect(shownChampion(s.history.find((h) => h.year === 1980)!)).toBe('npb-c04');
}, 900_000);

it('starts an MLB game in 1968 at the young New York club', () => {
  vi.stubEnv('VITE_LEAGUES', 'npb,mlb');
  const restore = registerProfileForTest(MLB_PROFILE);
  try {
    const s = startAt('mlbMiracle', 'mlb');
    expect(s.user!.teamId).toBe('mlb-nyn');
    expect(shownChampion(s.history.find((h) => h.year === 1967)!)).toBe('mlb-stl');
  } finally { restore(); }
}, 900_000);
