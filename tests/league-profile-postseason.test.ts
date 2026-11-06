import { expect, it } from 'vitest';
import { drawProfilePostseason, advanceProfilePostseason } from '../src/league/profile-postseason';
import { result, seriesOver, type LiveSeries } from '../src/league/postseason';
import type { ProfilePostseason, SeriesRules } from '../src/rules/postseason';
import type { StandingRow } from '../src/league/standings';
import type { LeagueSchedule } from '../src/rules/schedule';

const series = (games: number): SeriesRules => ({ wins: Math.floor(games / 2) + 1, homes: Array.from({ length: games }, (_, i) => i < 2 || i >= games - 2), atLimit: 'extend' });
const finish = (xs: LiveSeries[]) => xs.forEach((x) => { x.hw = x.need; x.i = x.need; });
const ids = Array.from({ length: 32 }, (_, i) => `t${i}`);
const table = ids.map((teamId, i) => ({ teamId, rank: i + 1, w: 100 - i, l: 62 + i, pct: (100 - i) / 162 })) as StandingRow[];
const shape: LeagueSchedule = { games: 162, opponents: { kind: 'legacy' }, interleague: { kind: 'mixed' }, leagues: [0, 16].map((offset, i) => ({ id: `league-${i}`, divisions: [ids.slice(offset, offset + 6), ids.slice(offset + 6, offset + 11), ids.slice(offset + 11, offset + 16)] })) };

it('qualifies six teams from three or four divisions per league, with two byes and fixed MLB12 rounds', () => {
  const format: ProfilePostseason = { style: 'mlb12', wildcard: series(3), division: series(5), leagueFinal: series(7), final: series(7), roundRestDays: 1, finalRestDays: 2 };
  const fourDivisions: LeagueSchedule = { ...shape, leagues: [0, 16].map((offset, i) => ({ id: `league-${i}`, divisions: [0, 4, 8, 12].map((d) => ids.slice(offset + d, offset + d + 4)) })) };
  for (const fixture of [
    { schedule: shape, seeds: ['t0', 't6', 't11', 't1', 't2', 't3'], wildcard: [['t11', 't3'], ['t1', 't2'], ['t27', 't19'], ['t17', 't18']], division: [['t0', 't1'], ['t6', 't11']], leagueFinal: [['t0', 't6'], ['t16', 't22']] },
    { schedule: fourDivisions, seeds: ['t0', 't4', 't8', 't12', 't1', 't2'], wildcard: [['t8', 't2'], ['t12', 't1'], ['t24', 't18'], ['t28', 't17']], division: [['t0', 't12'], ['t4', 't8']], leagueFinal: [['t0', 't4'], ['t16', 't20']] },
  ]) {
    const b = drawProfilePostseason(2026, '2026-10-01', table, fixture.schedule, format);
    expect(b.seeds.slice(0, 6)).toEqual(fixture.seeds);
    expect(b.seeds).toHaveLength(12);
    expect(b.live.map((x) => [x.high, x.low])).toEqual(fixture.wildcard);
    expect(b.live.every((x) => x.need === 2 && x.homes.length === 3)).toBe(true);
    finish(b.live);
    b.live = advanceProfilePostseason(b, b.live, table, format)!; b.stage++;
    expect(b.live.slice(0, 2).map((x) => [x.high, x.low])).toEqual(fixture.division);
    expect(b.live.every((x) => x.need === 3 && x.homes.length === 5)).toBe(true);
    finish(b.live);
    b.live = advanceProfilePostseason(b, b.live, table, format)!; b.stage++;
    expect(b.live.map((x) => [x.high, x.low])).toEqual(fixture.leagueFinal);
    expect(b.live.every((x) => x.need === 4 && x.homes.length === 7)).toBe(true);
    finish(b.live);
    b.live = advanceProfilePostseason(b, b.live, table, format)!; b.stage++;
    expect(b.live[0]).toMatchObject({ round: 'ks', high: 't0', low: 't16', need: 4 });
    finish(b.live);
    expect(advanceProfilePostseason(b, b.live, table, format)).toBeNull();
  }
});

it('carries Climax head starts, tied series advancement and an extendable final without altering legacy brackets', () => {
  const format: ProfilePostseason = { style: 'climax', first: { ...series(3), homes: [true, true, true], atLimit: 'higherSeed' }, leagueFinal: { ...series(7), homes: Array(6).fill(true), headStart: 1, atLimit: 'higherSeed' }, final: { ...series(7), decisiveAfter: 7 }, roundRestDays: 1, finalRestDays: 2 };
  const b = drawProfilePostseason(2026, '2026-10-01', table, shape, format);
  for (const x of b.live) { x.i = 3; x.hw = 1; x.lw = 1; expect(seriesOver(x)).toBe(true); expect(result(x).winner).toBe(x.high); }
  b.live = advanceProfilePostseason(b, b.live, table, format)!; b.stage++;
  expect(b.live.every((x) => x.hw === 1 && x.need === 4 && x.homes.length === 6)).toBe(true);
  finish(b.live);
  b.live = advanceProfilePostseason(b, b.live, table, format)!; b.stage++;
  const final = b.live[0]!;
  final.i = 10; final.hw = 3; final.lw = 3;
  expect(seriesOver(final)).toBe(false);
  final.hw++;
  expect(seriesOver(final)).toBe(true);
  expect(advanceProfilePostseason(b, b.live, table, format)).toBeNull();
});
