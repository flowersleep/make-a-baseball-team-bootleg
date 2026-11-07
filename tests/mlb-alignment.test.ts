import { afterEach, expect, it, vi } from 'vitest';
import { createMlbAlignment, mlbAlignmentForSeason, mlbDistanceMetres, mlbGeographicGroups, nearestMlbVenue, validateMlbAlignment, type MlbAlignment, type MlbPoint } from '../src/rules/profiles/mlb-alignment';
import { MLB_BASE_DIVISIONS, MLB_BASE_IDS, MLB_BASE_LEAGUES } from '../src/rules/profiles/mlb-clubs';
import geography from '../src/rules/profiles/mlb-geography.json';

afterEach(() => vi.restoreAllMocks());

it('uses approved city points and nearest official home venues for the league decision', () => {
  const expected = [
    ['portland', 'mlb-sea', 'al', 229.7], ['nashville', 'mlb-atl', 'nl', 329.9],
    ['charlotte', 'mlb-atl', 'nl', 363.9], ['salt-lake-city', 'mlb-col', 'nl', 598.9],
  ] as const;
  for (const [city, teamId, league, km] of expected) {
    const actual = nearestMlbVenue(city);
    expect(actual).toMatchObject({ teamId, league }); expect(actual.metres / 1000).toBeCloseTo(km, 0);
  }
  expect(geography.clubs).toHaveLength(30); expect(geography.cities).toHaveLength(4);
  expect(new Set(geography.clubs.map((club) => club.officialId)).size).toBe(30);
  expect(geography.sources.venues.url).toContain('season=2026');
  expect(() => nearestMlbVenue('unapproved-city')).toThrow();
});

it('minimizes distance under exact four-club capacity, independent of input order', () => {
  // Four tightly packed regions with enormous separation have an unambiguous optimum.
  const points: MlbPoint[] = Array.from({ length: 16 }, (_, n) => ({ id: `club-${String(n).padStart(2, '0')}`, latitude: 30 + n % 4 / 100, longitude: -120 + Math.floor(n / 4) * 20 }));
  const result = mlbGeographicGroups(points);
  expect(result.groups).toEqual(Array.from({ length: 4 }, (_, group) => points.slice(group * 4, group * 4 + 4).map((point) => point.id)));
  expect(mlbGeographicGroups([...points].reverse())).toEqual(result);
  const distance = result.groups.reduce((sum, group) => sum + group.reduce((part, id, n) => part + group.slice(n + 1).reduce((pairs, other) => pairs + mlbDistanceMetres(points.find((p) => p.id === id)!, points.find((p) => p.id === other)!), 0), 0), 0);
  expect(result.objectiveMetres).toBe(distance);
  // Coordinate ties have equal cost; deterministic IDs select the same full partition.
  const tied = points.slice(0, 8).map((point) => ({ ...point, latitude: 0, longitude: 0 }));
  expect(mlbGeographicGroups(tied).groups).toEqual([tied.slice(0, 4).map((point) => point.id), tied.slice(4).map((point) => point.id)]);
  expect(mlbDistanceMetres(tied[0]!, tied[1]!)).toBe(0);
  expect(() => mlbGeographicGroups(points.slice(1))).toThrow();
  expect(() => mlbGeographicGroups([points[0]!, points[0]!, ...points.slice(2)])).toThrow();
  expect(() => mlbGeographicGroups([{ ...points[0]!, longitude: NaN }, ...points.slice(1)])).toThrow();
});

it.each(['portland', 'nashville', 'charlotte', 'salt-lake-city'])('creates a reproducible saved 32-club alignment for %s without touching ambient randomness', (userCityId) => {
  vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Ambient RNG must not be used'); });
  const input = { userCityId, seed: 'mlb-approved-alignment', firstTeamYear: 2028 }, snapshot = createMlbAlignment(input);
  expect(createMlbAlignment(input)).toEqual(snapshot);
  expect(snapshot.user.teamId).toBe('new'); expect(snapshot.companion.teamId).toBe('rival');
  expect(snapshot.user.league).not.toBe(snapshot.companion.league);
  if (userCityId !== 'portland') expect(snapshot.companion.cityId).toBe('portland');
  else expect(['nashville', 'charlotte', 'salt-lake-city']).toContain(snapshot.companion.cityId);
  expect(snapshot.leagues).toMatchObject(MLB_BASE_LEAGUES);
  const shape = mlbAlignmentForSeason(snapshot, 2028);
  expect(shape.groups).toHaveLength(2);
  expect(shape.groups.every((group) => group.divisions.length === 4 && group.divisions.every((division) => division.length === 4))).toBe(true);
  expect(new Set(shape.groups.flatMap((group) => group.divisions.flat())).size).toBe(32);
  expect(Object.values(snapshot.farms).filter((group) => group === 'aaa-a')).toHaveLength(16);
  expect(Object.values(snapshot.farms).filter((group) => group === 'aaa-b')).toHaveLength(16);
  const preserved = JSON.stringify(snapshot), restored: MlbAlignment = JSON.parse(preserved);
  expect(mlbAlignmentForSeason(restored, 2050)).toEqual(shape);
  shape.groups[0]!.divisions[0]!.pop(); shape.divisions.new = 'edited';
  expect(JSON.stringify(snapshot)).toBe(preserved);
  expect(mlbAlignmentForSeason(restored, 2028)).toEqual(mlbAlignmentForSeason(snapshot, 2028));
});

it('retains the real 30-club three-division alignment in history and the preparation year', () => {
  const snapshot = createMlbAlignment({ userCityId: 'portland', seed: 'preparation', firstTeamYear: 2028 });
  for (const year of [1995, 2026, 2027]) {
    const historic = mlbAlignmentForSeason(snapshot, year);
    expect(historic.kind).toBe('historical'); expect(historic.divisions).toEqual(MLB_BASE_DIVISIONS);
    expect(historic.leagues).toEqual(MLB_BASE_LEAGUES);
    expect(historic.groups.every((league) => league.divisions.length === 3 && league.divisions.every((division) => division.length === 5))).toBe(true);
    expect(Object.keys(historic.leagues)).toHaveLength(30); expect(historic.leagues.new).toBeUndefined();
    expect(mlbAlignmentForSeason(undefined, year)).toEqual(historic);
  }
  expect(mlbAlignmentForSeason(snapshot, 2028).kind).toBe('expanded');
  const immediate = { ...snapshot, firstTeamYear: 2027 };
  expect(mlbAlignmentForSeason(immediate, 2027).kind).toBe('expanded');
});

it('rejects malformed saved membership instead of silently drawing or falling back', () => {
  const original = createMlbAlignment({ userCityId: 'charlotte', seed: 'validation', firstTeamYear: 2027 });
  const clone = (): MlbAlignment => JSON.parse(JSON.stringify(original));
  const missing = clone(); delete missing.divisions[MLB_BASE_IDS[0]!]; expect(() => validateMlbAlignment(missing)).toThrow();
  const crowded = clone(); const al = MLB_BASE_IDS.filter((id) => crowded.leagues[id] === 'al');
  const from = al.find((id) => crowded.divisions[id] !== crowded.divisions[al[0]!])!; crowded.divisions[from] = crowded.divisions[al[0]!]!;
  expect(() => validateMlbAlignment(crowded)).toThrow();
  const shiftedLeague = clone(); shiftedLeague.leagues['mlb-sea'] = 'nl'; expect(() => validateMlbAlignment(shiftedLeague)).toThrow();
  const badFarm = clone(); badFarm.farms.new = 'wrong'; expect(() => validateMlbAlignment(badFarm)).toThrow();
  const badCity = clone(); badCity.companion.cityId = 'nashville'; expect(() => validateMlbAlignment(badCity)).toThrow();
  const badVersion = { ...clone(), version: 'future' } as unknown as MlbAlignment; expect(() => mlbAlignmentForSeason(badVersion, 2027)).toThrow();
  expect(() => createMlbAlignment({ userCityId: 'portland', seed: '', firstTeamYear: 2027 })).toThrow();
  expect(() => createMlbAlignment({ userCityId: 'portland', seed: 'a', firstTeamYear: 2027, aiTeamId: 'new' })).toThrow();
});
