import { writeFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import majorSource from '../src/leagues/us/data/historical-major-schedule-2026.json';
import minorSource from '../src/leagues/us/data/historical-minor-schedule-2026.json';
import affiliates from '../src/leagues/us/data/domestic-affiliates-2026.json';
import { MLB_BASE_IDS, MLB_BASE_LEAGUES } from '../src/rules/profiles/mlb-clubs';
import { createMlbAlignment } from '../src/rules/profiles/mlb-alignment';
import { mlbSchedulePlan } from '../src/rules/profiles/mlb-schedule';
import { mlbFarmGroups, mlbFarmSchedule } from '../src/rules/profiles/mlb-farm';
import { profileSchedule } from '../src/league/profile-schedule';
import { makeSchedule, type ScheduledGame } from '../src/league/schedule';
import { registerProfileForTest } from '../src/rules/profile';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { setEra } from '../src/league/era';
import { validateSchedule, type LeagueSchedule, type ScheduleAssignments } from '../src/rules/schedule';

afterEach(() => setEra(null));
const ids = [...MLB_BASE_IDS];
const expanded = [...ids, 'expansion-user', 'expansion-ai'];
function assignments(userLeague = 'al'): ScheduleAssignments {
  const leagues: Record<string, string> = { ...MLB_BASE_LEAGUES, 'expansion-user': userLeague, 'expansion-ai': userLeague === 'al' ? 'nl' : 'al' };
  const divisions = Object.fromEntries(['al', 'nl'].flatMap((league) => expanded.filter((id) => leagues[id] === league).map((id, index) => [id, `${league}-${Math.floor(index / 4) + 1}`])));
  return { leagues, divisions, farms: Object.fromEntries(expanded.map((id) => [id, leagues[id] === 'al' ? 'aaa-a' : 'aaa-b'])) };
}
function check(games: ScheduledGame[], teams: readonly string[], count: number, uniqueDays: boolean) {
  expect(games).toHaveLength(teams.length * count / 2);
  expect(new Set(games.map((game) => game.id)).size).toBe(games.length);
  expect(games.map((game) => game.date)).toEqual(games.map((game) => game.date).sort());
  for (const id of teams) {
    const own = games.filter((game) => game.home === id || game.away === id);
    expect(own).toHaveLength(count);
    expect(own.filter((game) => game.home === id)).toHaveLength(count / 2);
    if (uniqueDays) expect(new Set(own.map((game) => game.date)).size).toBe(count);
  }
}

it('retains every historical major fixture date, venue and doubleheader in arbitrary requested years', () => {
  const shape = mlbSchedulePlan({ teamIds: ids, year: 2026, seed: 'history' });
  expect(shape.leagues.map((league) => league.divisions.map((division) => division.length))).toEqual([[5, 5, 5], [5, 5, 5]]);
  for (const year of [2015, 2026]) {
    const games = profileSchedule(ids, year, 'history', shape);
    check(games, ids, 162, false);
    expect(games).toEqual(majorSource.games.map((row) => ({ id: `${year}-M${row[0]}`, date: `${year}-${row[1]}`, home: String(row[2]).replace('us:', 'mlb-'), away: String(row[3]).replace('us:', 'mlb-'), regulationInnings: 9, gameNumber: row[4] })));
    expect(games.filter((game) => game.gameNumber === 2)).toHaveLength(3);
    expect(profileSchedule([...ids].reverse(), year, 'unrelated-seed', shape)).toEqual(games);
  }
});

it('keeps historical three-division membership even when the saved future expansion has four divisions', () => {
  const request = { teamIds: ids, year: 2027, seed: 'preparation' };
  expect(mlbSchedulePlan({ ...request, assignments: assignments() })).toEqual(mlbSchedulePlan(request));
});

it.each(['portland', 'nashville', 'charlotte', 'salt-lake-city'])('consumes the approved saved geographic assignment for %s without redraws', (userCityId) => {
  const saved = createMlbAlignment({ userCityId, seed: 'schedule-cities', firstTeamYear: 2028 });
  const clubs = [...ids, saved.user.teamId, saved.companion.teamId], snapshot = JSON.stringify(saved);
  const shape = mlbSchedulePlan({ teamIds: clubs, year: 2028, seed: 'cities', assignments: saved });
  const games = profileSchedule(clubs, 2028, 'cities', shape);
  check(games, clubs, 162, true);
  expect(shape.leagues.flatMap((league) => league.divisions).every((division) => new Set(division.map((id) => saved.divisions[id])).size === 1)).toBe(true);
  check(profileSchedule(clubs, 2027, 'prep-farm', mlbFarmSchedule(clubs, 2027, 'prep-farm', saved.farms)), clubs, 150, true);
  expect(JSON.stringify(saved)).toBe(snapshot);
});

it('preserves all AAA source games, the official 10/20 groups, and four seven-inning games', () => {
  const parents = new Map(affiliates.affiliates.filter((row) => row.level === 'AAA').map((row) => [row.id, row.club.replace('us:', 'mlb-')]));
  const expected = minorSource.games.filter((row) => parents.has(Number(row[2])) && parents.has(Number(row[3]))).map((row) => ({
    id: `2025-A${row[0]}`, date: `2025-${row[1]}`, home: parents.get(Number(row[2]))!, away: parents.get(Number(row[3]))!, regulationInnings: row[4], gameNumber: row[5],
  }));
  const shape = mlbFarmSchedule(ids, 2025, 'aaa');
  const games = profileSchedule(ids, 2025, 'aaa', shape);
  check(games, ids, 150, false);
  expect(games).toEqual(expected);
  expect(games.filter((game) => game.regulationInnings === 7)).toHaveLength(4);
  expect(mlbFarmGroups(ids).map((group) => group.teamIds.length)).toEqual([10, 20]);
  expect(mlbFarmGroups(ids, assignments().farms)).toEqual(mlbFarmGroups(ids));
  const dates = games.flatMap((game) => [`${game.date}:${game.home}`, `${game.date}:${game.away}`]);
  expect(dates.length - new Set(dates).size).toBe(4);
});

it('schedules the approved expanded 14/6/3 matrix with 162 games, 81 homes, saved divisions and no daily collision', () => {
  for (const userLeague of ['al', 'nl']) {
    const saved = assignments(userLeague), before = JSON.stringify(saved);
    const shape = mlbSchedulePlan({ teamIds: expanded, year: 2027, seed: 'expanded', assignments: saved });
    expect(shape.leagues.map((league) => league.divisions.map((division) => division.length))).toEqual([[4, 4, 4, 4], [4, 4, 4, 4]]);
    if (shape.opponents.kind !== 'matrix') throw new Error('Expected expanded matrix');
    for (const seed of ['expanded-a', 'expanded-b']) {
      const games = profileSchedule(expanded, 2027, seed, shape);
      check(games, expanded, 162, true);
      expect(games[0]!.date).toBe('2027-03-26');
      expect(games.at(-1)!.date <= '2027-09-27').toBe(true);
      expect(games.some((game) => game.date >= '2027-07-13' && game.date <= '2027-07-16')).toBe(false);
      for (let a = 0; a < expanded.length; a++) for (let b = a + 1; b < expanded.length; b++) {
        const expected = saved.leagues![expanded[a]!] !== saved.leagues![expanded[b]!] ? 3 : saved.divisions![expanded[a]!] === saved.divisions![expanded[b]!] ? 14 : 6;
        const home = games.filter((game) => game.home === expanded[a] && game.away === expanded[b]).length;
        const away = games.filter((game) => game.home === expanded[b] && game.away === expanded[a]).length;
        expect(home + away).toBe(expected); expect(Math.abs(home - away)).toBeLessThanOrEqual(1);
      }
      expect(profileSchedule(expanded, 2027, seed, shape)).toEqual(games);
    }
    expect(JSON.stringify(saved)).toBe(before);
  }
}, 30_000);

it('plays all 32 AAA affiliates during preparation with exactly ten meetings per group opponent and 150/75', () => {
  const saved = assignments(), shape = mlbFarmSchedule(expanded, 2027, 'farm', saved.farms);
  const games = profileSchedule(expanded, 2027, 'farm', shape);
  check(games, expanded, 150, true);
  expect(games.every((game) => saved.farms![game.home] === saved.farms![game.away])).toBe(true);
  expect(games[0]!.date).toBe('2027-04-01'); expect(games.at(-1)!.date <= '2027-09-20').toBe(true);
  expect(mlbFarmGroups(expanded, saved.farms).map((group) => group.teamIds.length)).toEqual([16, 16]);
  expect(mlbSchedulePlan({ teamIds: ids, year: 2027, seed: 'prep', assignments: saved }).opponents.kind).toBe('fixtures');
  for (const a of expanded) for (const b of expanded.filter((id) => id !== a && saved.farms![id] === saved.farms![a])) {
    expect(games.filter((game) => game.home === a && game.away === b)).toHaveLength(5);
  }
});

it('rejects missing or conflicting major/farm assignments instead of silently inventing a group', () => {
  const saved = assignments();
  expect(() => mlbSchedulePlan({ teamIds: expanded, year: 2027, seed: 'bad' })).toThrow(/explicit/);
  expect(() => mlbSchedulePlan({ teamIds: expanded, year: 2027, seed: 'bad', assignments: { leagues: saved.leagues } })).toThrow(/four-club/);
  expect(() => mlbSchedulePlan({ teamIds: expanded, year: 2027, seed: 'bad', assignments: { ...saved, leagues: { ...saved.leagues, 'mlb-bal': 'nl' } } })).toThrow(/conflicts/);
  expect(() => mlbSchedulePlan({ teamIds: [...ids.slice(1), 'replacement'], year: 2027, seed: 'bad' })).toThrow(/base/);
  expect(() => mlbFarmSchedule(expanded, 2027, 'bad')).toThrow(/explicit/);
  expect(() => mlbFarmGroups(expanded, { ...saved.farms, 'expansion-ai': 'aaa-a' })).toThrow(/sixteen/);
  expect(() => mlbFarmGroups(expanded, { ...saved.farms, 'mlb-bal': 'aaa-b' })).toThrow(/conflicts/);
  expect(() => mlbFarmGroups(expanded, { ...saved.farms, extra: 'aaa-a' })).toThrow(/Invalid/);
});

it('validates explicit fixture integrity while allowing an intentional doubleheader', () => {
  const shape: LeagueSchedule = { games: 2, leagues: [{ id: 'test', divisions: [['a', 'b']] }], interleague: { kind: 'mixed' }, opponents: { kind: 'fixtures', fixtures: [
    { id: 'g1', monthDay: '02-29', home: 'a', away: 'b', regulationInnings: 7, gameNumber: 1 },
    { id: 'g2', monthDay: '02-29', home: 'b', away: 'a', regulationInnings: 9, gameNumber: 2 },
  ] } };
  expect(() => validateSchedule(shape, ['a', 'b'])).not.toThrow();
  expect(profileSchedule(['a', 'b'], 2024, 'leap', shape)).toHaveLength(2);
  expect(() => profileSchedule(['a', 'b'], 2025, 'not-leap', shape)).toThrow(/date/);
  if (shape.opponents.kind !== 'fixtures') throw new Error('Expected fixtures');
  for (const change of [{ id: 'g2' }, { monthDay: '02-30' }, { home: 'absent' }, { regulationInnings: 0 }, { gameNumber: 0 }]) {
    const invalid = { ...shape, opponents: { kind: 'fixtures' as const, fixtures: [{ ...shape.opponents.fixtures[0]!, ...change }, shape.opponents.fixtures[1]!] } };
    expect(() => validateSchedule(invalid, ['a', 'b'])).toThrow(/fixture/);
  }
  expect(() => validateSchedule({ ...shape, games: 3 }, ['a', 'b'])).toThrow(/game count/);
});

it('passes the saved assignment through the public makeSchedule entry point', () => {
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'mlb', schedules: { plan: mlbSchedulePlan } });
  try {
    setEra({ league: 'mlb' });
    const saved = assignments(), shape = mlbSchedulePlan({ teamIds: expanded, year: 2027, seed: 'entry', assignments: saved });
    expect(makeSchedule(expanded, 2027, 'entry', undefined, undefined, undefined, saved)).toEqual(profileSchedule(expanded, 2027, 'entry', shape));
    expect(makeSchedule(ids, 2026, 'entry')).toHaveLength(2430);
  } finally { restore(); }
});

it('records schedule construction only, separately from the later complete-season performance gate', () => {
  const saved = assignments();
  const rows = Array.from({ length: 3 }, (_, repeat) => [
    ['major30', ids, () => mlbSchedulePlan({ teamIds: ids, year: 2027, seed: 'timing' })],
    ['major32', expanded, () => mlbSchedulePlan({ teamIds: expanded, year: 2027, seed: 'timing', assignments: saved })],
    ['aaa30', ids, () => mlbFarmSchedule(ids, 2027, 'timing')],
    ['aaa32', expanded, () => mlbFarmSchedule(expanded, 2027, 'timing', saved.farms)],
  ].map(([label, clubs, plan]) => {
    const began = performance.now();
    const games = profileSchedule(clubs as string[], 2027, 'timing', (plan as () => LeagueSchedule)());
    return { label, repeat, milliseconds: performance.now() - began, games: games.length };
  })).flat();
  expect(rows.every((row) => Number.isFinite(row.milliseconds) && row.games > 0)).toBe(true);
  if (process.env.MLB_SCHEDULE_REPORT) writeFileSync(process.env.MLB_SCHEDULE_REPORT, JSON.stringify({ scope: 'Schedule construction only; not the <=4x season criterion', rows }, null, 2) + '\n');
}, 30_000);
