/* The takeover card's record (TakeoverClubs.tsx): difficulty from the last finish, the five-season run, titles and the pick. */
import { expect, it } from 'vitest';
import { clubRecord } from '../src/ui/setup/TakeoverClubs';
import type { LeagueState } from '../src/league/state';

const row = (teamId: string, rank: number) => ({ teamId, w: 80 - rank, l: 60 + rank, t: 4, pct: 0, gb: 0, rs: 0, ra: 0, rank });
const season = (year: number, order: string[], champion: string) => ({ year, table: order.map((id, i) => row(id, i + 1)), series: [], champion });
const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const state = {
  teams: ids.map((id) => ({ id })),
  history: [
    season(2019, ['f', 'a', 'b', 'c', 'd', 'e'], 'f'),
    season(2020, ['a', 'b', 'c', 'd', 'e', 'f'], 'a'),
    season(2021, ['a', 'b', 'c', 'd', 'e', 'f'], 'b'),
    season(2022, ['b', 'a', 'c', 'd', 'e', 'f'], 'b'),
    season(2023, ['b', 'c', 'a', 'd', 'e', 'f'], 'c'),
    season(2024, ['f', 'b', 'c', 'd', 'a', 'e'], 'f'),
  ],
} as unknown as LeagueState;

it('rates the job by last season and lists the run and titles', () => {
  const f = clubRecord(state, 'f');
  expect(f).toMatchObject({ lastYear: 2024, rank: 1, w: 79, difficulty: 'easy', pick: 6, titles: [2019, 2024] });
  expect(f.recent.map((y) => y.rank)).toEqual([6, 6, 6, 6, 1]);
  expect(f.recent.at(-1)!.champion).toBe(true);
  expect(f.rise).toEqual({ from: 6, to: 1 });
  const e = clubRecord(state, 'e');
  expect(e).toMatchObject({ rank: 6, difficulty: 'hard', pick: 1, titles: [], lastPlaceRun: 1 });
  expect(clubRecord(state, 'c').difficulty).toBe('normal');
});
