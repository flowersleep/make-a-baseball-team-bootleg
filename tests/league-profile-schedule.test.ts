import { afterEach, expect, it } from 'vitest';
import { setEra } from '../src/league/era';
import { makeSchedule, type ScheduledGame } from '../src/league/schedule';
import { KBO_PROFILE } from '../src/rules/profiles/kbo';
import { registerProfileForTest } from '../src/rules/profile';
import { validateSchedule, type LeagueSchedule } from '../src/rules/schedule';

afterEach(() => setEra(null));

function check(games: ScheduledGame[], ids: string[], perClub: number, counts: number[][]) {
  expect(games).toHaveLength(ids.length * perClub / 2);
  expect(new Set(games.map((g) => g.id)).size).toBe(games.length);
  for (const id of ids) {
    const own = games.filter((g) => g.home === id || g.away === id);
    expect(own).toHaveLength(perClub);
    expect(new Set(own.map((g) => g.date)).size).toBe(perClub);
    expect(Math.abs(own.filter((g) => g.home === id).length * 2 - perClub)).toBeLessThanOrEqual(1);
  }
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b, k) => {
    const home = games.filter((g) => g.home === a && g.away === b).length;
    const away = games.filter((g) => g.home === b && g.away === a).length;
    expect(home + away).toBe(counts[i]![i + k + 1]);
    expect(Math.abs(home - away)).toBeLessThanOrEqual(1);
  }));
}

// Synthetic shapes test machinery only; actual league pairing policies belong to steps 4 and 8.
for (const n of [14, 32]) it(`schedules ${n} fixture clubs with exact games, balanced venues and deterministic dates`, () => {
  const ids = Array.from({ length: n }, (_, i) => `fixture-${i}`);
  const games = n === 14 ? 143 : 162;
  const counts = ids.map((_, a) => ids.map((_, b) => a === b ? 0 : n === 14 ? 11 : 5 + Number([1, 2, 3, 16, 29, 30, 31].includes((b - a + n) % n))));
  const shape: LeagueSchedule = { games, leagues: [{ id: 'a', divisions: [ids.slice(0, n / 2)] }, { id: 'b', divisions: [ids.slice(n / 2)] }],
    opponents: { kind: 'matrix', counts, calendar: { opening: '03-01', offWeekdays: [], breaks: [{ from: '07-10', through: '07-14' }] } }, interleague: { kind: 'mixed' } };
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'npb', schedules: { plan: () => shape } });
  try {
    setEra({ league: 'npb' });
    for (const seed of ['shape-a', 'shape-b', 'shape-c']) {
      const schedule = makeSchedule(ids, 2026, seed);
      check(schedule, ids, games, counts);
      expect(schedule).toEqual(makeSchedule(ids, 2026, seed));
      expect(schedule.some((g) => g.date >= '2026-07-10' && g.date <= '2026-07-14')).toBe(false);
    }
  } finally { restore(); }
}, 30000);

it('keeps interleague games in the explicit window and rejects incomplete or impossible profiles', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const shape: LeagueSchedule = { games: 6, leagues: [{ id: 'x', divisions: [['a', 'b']] }, { id: 'y', divisions: [['c', 'd']] }],
    opponents: { kind: 'matrix', counts: ids.map((_, a) => ids.map((_, b) => a === b ? 0 : 2)), calendar: { opening: '03-01', offWeekdays: [], breaks: [] } }, interleague: { kind: 'window', from: '03-10', through: '03-13' } };
  const restore = registerProfileForTest({ ...KBO_PROFILE, id: 'mlb', schedules: { plan: () => shape } });
  try {
    setEra({ league: 'mlb' });
    const schedule = makeSchedule(ids, 2026, 'window');
    const cross = schedule.filter((g) => (ids.indexOf(g.home) < 2) !== (ids.indexOf(g.away) < 2));
    expect(cross).toHaveLength(8);
    expect(cross.every((g) => g.date >= '2026-03-10' && g.date <= '2026-03-13')).toBe(true);
    expect(() => validateSchedule({ ...shape, games: 7 }, ids)).toThrow(/symmetric/);
    expect(() => validateSchedule({ ...shape, leagues: [] }, ids)).toThrow(/exactly once/);
    shape.interleague = { kind: 'window', from: '03-10', through: '03-10' };
    expect(() => makeSchedule(ids, 2026, 'impossible')).toThrow(/window/);
  } finally { restore(); }
});
