import { afterEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { storedFromUsd } from '../src/league/contracts';
import { foundingAssignments } from '../src/league/profile-founding';
import type { ExpansionSettings } from '../src/league/state';
import { resolveProfileStandings } from '../src/league/profile-standings';
import { gameRules } from '../src/rules/game';
import { profileOf, registerProfileForTest } from '../src/rules/profile';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { NPB_FOUNDING } from '../src/rules/profiles/npb-founding';
import { MLB_CURRENCY } from '../src/rules/profiles/mlb-currency';
import { MLB_CONTRACTS, MLB_SERVICE_ARBITRATION } from '../src/rules/profiles/mlb-contracts';
import { createMlbAlignment } from '../src/rules/profiles/mlb-alignment';
import { MLB_STANDINGS } from '../src/rules/profiles/mlb-standings';
import type { LeagueSchedule } from '../src/rules/schedule';
import type { GameScore } from '../src/league/standings';

afterEach(() => setEra(null));

it('keeps dollar precision without changing the existing Korean conversion', () => {
  expect(storedFromUsd(19)).toBe(3);
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'mlb', currency: MLB_CURRENCY });
  try { setEra({ league: 'mlb' }); expect(storedFromUsd(191_900)).toBe(191.9); expect(storedFromUsd(1)).toBe(0.001); }
  finally { restore(); setEra(null); }
  expect(storedFromUsd(19)).toBe(3);
});

it('rejects a service salary profile before it can silently use the legacy WAR model', () => {
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'mlb', contracts: { ...MLB_CONTRACTS, requiredSalaryModel: 'service-grade' } });
  try { expect(() => profileOf('mlb')).toThrow(/salary callbacks/); } finally { restore(); }
  const complete = registerProfileForTest({ ...KBO_PROFILE, id: 'mlb', contracts: { ...MLB_CONTRACTS, requiredSalaryModel: 'service-grade' }, serviceArbitration: MLB_SERVICE_ARBITRATION });
  try { expect(profileOf('mlb').serviceArbitration).toBe(MLB_SERVICE_ARBITRATION); } finally { complete(); }
});

it('requires saved founding context and ignores manually supplied leagues on automatic geography', () => {
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'mlb', founding: { ...NPB_FOUNDING,
    resolveAssignments: request => {
      const value = createMlbAlignment({ userCityId: request.cityId, seed: request.seed, firstTeamYear: request.firstTeamYear, userTeamId: request.userId, aiTeamId: request.companionId });
      return { leagues: value.leagues, farms: value.farms, divisions: value.divisions, expansion: value };
    },
  } });
  try {
    setEra({ league: 'mlb' });
    const input = { cityId: 'nashville', profileAssignment: { league: 'al', farmGroup: 'ignored' } } as ExpansionSettings;
    expect(() => foundingAssignments(input, 'new', 'rival')).toThrow(/saved seed/);
    const assigned = foundingAssignments(input, 'new', 'rival', { seed: 'founded', firstTeamYear: 2028 })!;
    expect(assigned.leagues.new).toBe('nl'); expect(assigned.leagues.rival).toBe('al');
    expect(assigned.expansion?.companion.cityId).toBe('portland');
    expect(foundingAssignments(input, 'new', 'rival', { seed: 'founded', firstTeamYear: 2028 })).toEqual(assigned);
  } finally { restore(); }
});

it('accepts eighth-inning runners only with explicit seven-inning fixture context', () => {
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'mlb', game: () => ({ maxInnings: null, ties: false, designatedHitter: true, ghostRunner: { from: 8, base: 2, scope: 'all' } }) });
  try {
    setEra({ league: 'mlb' });
    const context = { year: 2026, homeId: 'h', awayId: 'a', phase: 'farm' as const };
    expect(() => gameRules(context)).toThrow(/automatic runner/);
    expect(gameRules({ ...context, regulationInnings: 7 })).toEqual({ maxInnings: null, designatedHitter: true, ghostFrom: 8, ghostBase: 2 });
  } finally { restore(); }
});

it('uses each tied club own division record and keeps the final draw deterministic', () => {
  const shape: LeagueSchedule = { games: 4, leagues: [{ id: 'al', divisions: [['a', 'b'], ['c', 'd']] }], interleague: { kind: 'mixed' }, opponents: { kind: 'legacy' } };
  const game = (id: string, home: string, away: string, hs: number, as: number): GameScore => ({ id, date: '2026-05-01', home, away, hs, as });
  // a and c both 2–2; mutual record 1–1. a won its only divisional game; c lost its own.
  const games = [game('1', 'a', 'c', 1, 0), game('2', 'c', 'a', 1, 0), game('3', 'a', 'b', 1, 0), game('4', 'd', 'a', 1, 0), game('5', 'd', 'c', 1, 0), game('6', 'c', 'b', 1, 0)];
  const table = resolveProfileStandings(['a', 'b', 'c', 'd'], games, shape, MLB_STANDINGS, [], 'order', 2026);
  expect(table.findIndex(row => row.teamId === 'a')).toBeLessThan(table.findIndex(row => row.teamId === 'c'));
  expect(resolveProfileStandings(['a', 'b', 'c', 'd'], [], shape, MLB_STANDINGS, [], 'order', 2026))
    .toEqual(resolveProfileStandings(['a', 'b', 'c', 'd'], [], shape, MLB_STANDINGS, [], 'order', 2026));
});
