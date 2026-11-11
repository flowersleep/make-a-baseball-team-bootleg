import { afterEach, expect, it } from 'vitest';
import { setLocale } from '../src/i18n';
import { MLB_CLUBS, MLB_BASE_IDS, MLB_BASE_LEAGUES, MLB_BASE_DIVISIONS, mlbClubs, mlbClubName, mlbOwnerName, mlbParkName } from '../src/rules/profiles/mlb-clubs';
import { MLB_CITIES, MLB_CITY_LABELS, mlbCities } from '../src/rules/profiles/mlb-cities';
import resources from '../src/i18n/profiles/mlb-catalog.json';
import locations from '../src/leagues/us/data/locations.json';
import legacyNames from '../src/rules/data/overseas-clubs.json';

afterEach(() => setLocale('ko'));

it('preserves all thirty source IDs, original league/division membership and existing fictional nicknames', () => {
  expect(MLB_CLUBS).toHaveLength(30); expect(new Set(MLB_BASE_IDS).size).toBe(30);
  expect(new Set(MLB_CLUBS.map((club) => club.officialId)).size).toBe(30);
  for (const [code, league, division] of locations) {
    const club = MLB_CLUBS.find((item) => item.id === `mlb-${code}`)!;
    expect(club.sourceId).toBe(`us:${code}`);
    expect(MLB_BASE_LEAGUES[club.id]).toBe(league === 'A' ? 'al' : 'nl');
    expect(MLB_BASE_DIVISIONS[club.id]).toBe(`${league === 'A' ? 'al' : 'nl'}-${division}`);
    const old = legacyNames.clubs.find((item) => item.id === club.sourceId);
    if (old?.defaults) for (const locale of ['ko', 'en', 'ja'] as const) expect(old.defaults[locale]).toContain(club.nickname[locale]);
  }
  for (const league of ['al', 'nl']) for (const division of ['east', 'central', 'west']) expect(Object.values(MLB_BASE_DIVISIONS).filter((value) => value === `${league}-${division}`)).toHaveLength(5);
});

it('uses only fictional nicknames/colors and canonical save labels with independent fresh club objects', () => {
  const realNicknames = ['Orioles', 'Red Sox', 'Yankees', 'Rays', 'Blue Jays', 'White Sox', 'Guardians', 'Tigers', 'Royals', 'Twins', 'Astros', 'Angels', 'Athletics', 'Mariners', 'Rangers', 'Braves', 'Marlins', 'Mets', 'Phillies', 'Nationals', 'Cubs', 'Reds', 'Brewers', 'Pirates', 'Cardinals', 'Diamondbacks', 'Rockies', 'Dodgers', 'Padres', 'Giants'];
  const knownOtherSportCollisions = ['Atlanta Falcons', 'Los Angeles Sparks', 'Chicago Wolves'];
  expect(new Set(MLB_CLUBS.map((club) => club.nickname.en)).size).toBe(30);
  for (const club of MLB_CLUBS) {
    expect(realNicknames).not.toContain(club.nickname.en); expect(knownOtherSportCollisions).not.toContain(mlbClubName(club, 'en'));
    expect(club.color).toMatch(/^#[0-9a-f]{6}$/);
    for (const locale of ['ko', 'en', 'ja'] as const) {
      expect(mlbClubName(club, locale)).toContain(club.city[locale]);
      expect(mlbOwnerName(club, locale)).toContain(club.nickname[locale]);
      expect(mlbParkName(club, locale)).toContain(club.city[locale]);
    }
  }
  const saved = JSON.stringify(mlbClubs());
  for (const locale of ['en', 'ja'] as const) { setLocale(locale); expect(JSON.stringify(mlbClubs())).toBe(saved); }
  const changed = mlbClubs(); changed[0]!.parent.name = 'edited'; changed[0]!.stadium.capacity = 1;
  expect(JSON.stringify(mlbClubs())).toBe(saved);
});

it('exposes exactly the four approved founding cities with explicitly fictional parks and three-language labels', () => {
  expect(MLB_CITIES.map((city) => city.id)).toEqual(['portland', 'nashville', 'charlotte', 'salt-lake-city']);
  for (const city of MLB_CITIES) {
    expect(city.stadium.real).toBe(false); expect(city.stadium.seats).toBe(35_000);
    expect(city.note).toBe(resources.cityModelNote.ko); expect(city.market).toBe(70);
    for (const locale of ['ko', 'en', 'ja'] as const) expect(MLB_CITY_LABELS[city.id]!.stadium[locale]).toContain(MLB_CITY_LABELS[city.id]!.name[locale]);
  }
  const changed = mlbCities(); changed[0]!.stadium.name = 'custom'; expect(mlbCities()[0]!.stadium.name).not.toBe('custom');
});

it('has nonempty ko/en/ja for every localized catalog row and identical placeholder sets', () => {
  let rows = 0;
  function check(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    const row = value as Record<string, unknown>;
    if ('ko' in row || 'en' in row || 'ja' in row) {
      rows++;
      for (const locale of ['ko', 'en', 'ja']) {
        expect(typeof row[locale]).toBe('string'); expect((row[locale] as string).trim()).not.toBe('');
        expect(((row[locale] as string).match(/\{\w+\}/g) ?? []).sort()).toEqual(((row.ko as string).match(/\{\w+\}/g) ?? []).sort());
      }
      expect(row.en).not.toMatch(/[가-힣]/); expect(row.ja).not.toMatch(/[가-힣]/); return;
    }
    for (const next of Object.values(row)) check(next);
  }
  check(resources); expect(rows).toBeGreaterThan(60);
});
