import { afterEach, expect, it, vi } from 'vitest';
import * as randomSource from '../src/draftroom';
import { profileSchedule, spreadScheduleDates } from '../src/league/profile-schedule';
import type { ScheduledGame } from '../src/league/schedule';
import { validateSchedule, type LeagueSchedule, type ScheduleCalendar } from '../src/rules/schedule';
import { createMlbAlignment } from '../src/rules/profiles/mlb-alignment';
import { MLB_BASE_IDS } from '../src/rules/profiles/mlb-clubs';
import { mlbSchedulePlan, MLB_EXPANDED_CALENDAR } from '../src/rules/profiles/mlb-schedule';
import { mlbFarmSchedule } from '../src/rules/profiles/mlb-farm';

const cities = ['portland', 'nashville', 'charlotte', 'salt-lake-city'] as const;
afterEach(() => vi.restoreAllMocks());
const datesOnly = (games: readonly ScheduledGame[]) => [...new Set(games.map(game => game.date))];
const matchupsOnly = (games: readonly ScheduledGame[]) => games.map(({ date: _date, ...game }) => game);
function compact(shape: LeagueSchedule): LeagueSchedule {
  const copy = structuredClone(shape);
  if (copy.opponents.kind !== 'matrix') throw new Error('Expected expanded matrix');
  delete copy.opponents.calendar.distribution;
  return copy;
}
function checkWindow(games: ScheduledGame[], ids: string[], count: number, opening: string, closing: string) {
  expect(games[0]!.date).toBe(opening);
  expect(games.at(-1)!.date).toBe(closing);
  expect(games).toHaveLength(ids.length * count / 2);
  expect(new Set(games.map(game => game.id)).size).toBe(games.length);
  expect(games.map(game => game.date)).toEqual(games.map(game => game.date).sort());
  for (const id of ids) {
    const own = games.filter(game => game.home === id || game.away === id);
    expect(own).toHaveLength(count);
    expect(new Set(own.map(game => game.date)).size).toBe(count);
    expect(own.filter(game => game.home === id)).toHaveLength(count / 2);
  }
}

for (const [cityIndex, city] of cities.entries()) it(`uses the full approved major and AAA windows for ${city}, preserving every original matchup`, () => {
  for (const year of [2026, 2028]) {
    const seed = `spread-${cityIndex}-${year}`;
    const saved = createMlbAlignment({ userCityId: city, seed, firstTeamYear: year });
    const ids = [...MLB_BASE_IDS, saved.user.teamId, saved.companion.teamId];
    const plans = [
      { shape: mlbSchedulePlan({ teamIds: ids, year, seed, assignments: saved }), count: 162, opening: '03-26', closing: '09-27' },
      { shape: mlbFarmSchedule(ids, year, seed, saved.farms), count: 150, opening: '04-01', closing: '09-20' },
    ];
    for (const { shape, count, opening, closing } of plans) {
      const original = profileSchedule(ids, year, seed, compact(shape));
      const spread = profileSchedule(ids, year, seed, shape);
      checkWindow(spread, ids, count, `${year}-${opening}`, `${year}-${closing}`);
      // Exact matching of every ID, opponent and venue also preserves all pair totals and game order.
      expect(matchupsOnly(spread)).toEqual(matchupsOnly(original));
      const before = datesOnly(original), after = datesOnly(spread);
      expect(after).toHaveLength(before.length);
      expect(after.every((date, index) => index === 0 || date > after[index - 1]!)).toBe(true);
      if (count === 162) expect(spread.some(game => game.date >= `${year}-07-13` && game.date <= `${year}-07-16`)).toBe(false);
    }
  }
}, 30_000);

it('makes the same scheduling random draws before the opt-in date mapping', () => {
  const seed = 'spread-rng';
  const saved = createMlbAlignment({ userCityId: 'portland', seed, firstTeamYear: 2026 });
  const ids = [...MLB_BASE_IDS, saved.user.teamId, saved.companion.teamId];
  const shape = mlbSchedulePlan({ teamIds: ids, year: 2026, seed, assignments: saved });
  const real = randomSource.rng;
  const values: number[] = [];
  vi.spyOn(randomSource, 'rng').mockImplementation((seed) => {
    const next = real(seed);
    return () => { const value = next(); values.push(value); return value; };
  });
  profileSchedule(ids, 2026, seed, compact(shape));
  const original = [...values]; values.length = 0;
  profileSchedule(ids, 2026, seed, shape);
  expect(original.length).toBeGreaterThan(0);
  expect(values).toEqual(original);
});

it('keeps date groups strictly ordered for every feasible group count, including no spare dates', () => {
  const calendar: ScheduleCalendar = { ...MLB_EXPANDED_CALENDAR, offWeekdays: [], breaks: MLB_EXPANDED_CALENDAR.breaks.map(row => ({ ...row })) };
  const available: string[] = [];
  for (const day = new Date('2026-03-26T00:00:00Z'); day.toISOString().slice(0, 10) <= '2026-09-27'; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if (date < '2026-07-13' || date > '2026-07-16') available.push(date);
  }
  for (let count = 2; count <= available.length; count++) {
    const source = available.slice(0, count).flatMap((date, day) => [{ date, id: `${day}:a` }, { date, id: `${day}:b` }]);
    const before = JSON.stringify(source);
    const spread = spreadScheduleDates(source, 2026, calendar);
    const mapped = [...new Set(spread.map(game => game.date))];
    expect(mapped).toHaveLength(count);
    expect(mapped[0]).toBe('2026-03-26'); expect(mapped.at(-1)).toBe('2026-09-27');
    expect(mapped.every((date, index) => available.includes(date) && (index === 0 || date > mapped[index - 1]!))).toBe(true);
    expect(spread.map(game => game.id)).toEqual(source.map(game => game.id));
    expect(spread.every((game, index) => index % 2 === 0 || game.date === spread[index - 1]!.date)).toBe(true);
    expect(JSON.stringify(source)).toBe(before);
  }
});

it('rejects insufficient slots, invalid years/endpoints and unsupported interleague windows', () => {
  const calendar: ScheduleCalendar = { opening: '03-01', closing: '03-03', distribution: 'spread-over-window', offWeekdays: [], breaks: [{ from: '03-02', through: '03-02' }] };
  const games = ['01', '02', '03'].map(day => ({ date: `2026-03-${day}` }));
  expect(() => spreadScheduleDates(games, 2026, calendar)).toThrow(/more game days/);
  expect(() => spreadScheduleDates([], 2026, calendar)).toThrow(/game days/);
  expect(() => spreadScheduleDates(games.slice(0, 1), 2026, calendar)).toThrow(/both endpoints/);
  expect(() => spreadScheduleDates([...games].reverse(), 2026, calendar)).toThrow(/ordered/);
  expect(() => spreadScheduleDates(games, 2026, { ...calendar, closing: undefined })).toThrow(/endpoints/);
  expect(() => spreadScheduleDates([{ date: '2025-02-29' }], 2025, { ...calendar, opening: '02-29' })).toThrow(/endpoints/);
  expect(() => spreadScheduleDates([games[0]!, games[2]!], 2026, { ...calendar, breaks: [{ from: '03-01', through: '03-01' }] })).toThrow(/both endpoints/);
  expect(spreadScheduleDates([games[0]!], 2026, { ...calendar, closing: '03-01', breaks: [] })).toEqual([games[0]!]);
  const shape: LeagueSchedule = { games: 2, leagues: [{ id: 'one', divisions: [['a', 'b']] }], opponents: { kind: 'matrix', counts: [[0, 2], [2, 0]], calendar }, interleague: { kind: 'mixed' } };
  expect(() => validateSchedule({ ...shape, interleague: { kind: 'window', from: '03-01', through: '03-03' } }, ['a', 'b'])).toThrow(/mixed interleague/);
  expect(() => validateSchedule({ ...shape, opponents: { kind: 'matrix', counts: [[0, 2], [2, 0]], calendar: { ...calendar, closing: undefined } } }, ['a', 'b'])).toThrow(/closing date/);
});
