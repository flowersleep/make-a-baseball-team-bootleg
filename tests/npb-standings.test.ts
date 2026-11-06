import { afterEach, expect, it } from 'vitest';
import { resolveProfileStandings, profileStandings } from '../src/league/profile-standings';
import { standings, type GameScore, type StandingRow } from '../src/league/standings';
import type { LeagueSchedule } from '../src/rules/schedule';
import { NPB_STANDINGS } from '../src/rules/profiles/npb-standings';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { registerProfileForTest } from '../src/rules/profile';
import { setEra } from '../src/league/era';
import { buildNpbProfileFixture } from './fixtures/npb-profile-fixture';
import type { LeagueState } from '../src/league/state';

afterEach(() => setEra(null));
const ids = ['ca', 'cb', 'cc', 'cd', 'pa', 'pb', 'pc', 'pd'];
const schedule: LeagueSchedule = { games: 143, opponents: { kind: 'legacy' }, interleague: { kind: 'mixed' },
  leagues: [{ id: 'central', divisions: [ids.slice(0, 4)] }, { id: 'pacific', divisions: [ids.slice(4)] }] };
const score = (winner: string, loser: string, runs = 1): GameScore => ({ id: `${winner}-${loser}`, date: '2026-06-01', home: winner, away: loser, hs: runs, as: 0 });
const previous = (order: string[]): StandingRow[] => order.map((teamId, i) => ({ teamId, rank: i + 1, w: 0, l: 0, t: 0, pct: 0, gb: 0, rs: 0, ra: 0 }));
const resolve = (games: GameScore[], prior = previous(ids), seed = 'npb-standings') => resolveProfileStandings(ids, games, schedule, NPB_STANDINGS, prior, seed, 2026);
const order = (rows: StandingRow[], prefix: string) => rows.filter((row) => row.teamId.startsWith(prefix)).map((row) => row.teamId);

it('uses wins before head-to-head only in the Central league', () => {
  const games = ['c', 'p'].flatMap((side) => [score(`${side}a`, `${side}c`), score(`${side}a`, `${side}c`), score(`${side}b`, `${side}a`), score(`${side}d`, `${side}a`), score(`${side}c`, `${side}b`)]);
  const rows = resolve(games);
  expect(order(rows, 'c')).toEqual(['cd', 'ca', 'cb', 'cc']);
  expect(order(rows, 'p')).toEqual(['pd', 'pb', 'pa', 'pc']);
  expect(rows.map((row) => row.pct)).toEqual([...rows].sort((a, b) => b.pct - a.pct).map((row) => row.pct));
});

it('resolves a three-club cycle with combined tied-club percentage rather than pairwise sorting or run margin', () => {
  const games = [score('ca', 'cb'), score('ca', 'cb'), score('cb', 'cc'), score('cb', 'cc'), score('cc', 'ca', 100), score('pa', 'ca'), score('cc', 'pb')];
  const ranked = order(resolve(games, previous([...ids].reverse())), 'c');
  expect(ranked.slice(0, 3)).toEqual(['ca', 'cb', 'cc']);
  expect(order(resolve([...games].reverse(), previous([...ids].reverse())), 'c')).toEqual(ranked);
});

it('uses intra-league percentage and then prior rank, excluding interleague games from the former', () => {
  const games = [score('ca', 'cb'), score('cb', 'ca'), score('ca', 'cc'), score('cc', 'cb'), score('pa', 'ca'), score('cb', 'pb'), score('pa', 'cc'), score('pa', 'cc')];
  expect(order(resolve(games, previous(['cb', 'ca', 'cc', 'cd', ...ids.slice(4)])), 'c').slice(0, 2)).toEqual(['ca', 'cb']);
  expect(order(resolve([], previous(['cb', 'cc', 'ca', 'cd', ...ids.slice(4)])), 'c')).toEqual(['cb', 'cc', 'ca', 'cd']);
});

it('keeps missing-history draws deterministic without changing the original score records', () => {
  const games = [score('ca', 'cb'), score('cb', 'ca')];
  const before = JSON.stringify(games);
  expect(resolve(games, [])).toEqual(resolve(JSON.parse(before), []));
  expect(JSON.stringify(games)).toBe(before);
  const orders = new Set(Array.from({ length: 12 }, (_, index) => order(resolve([], [], `seed-${index}`), 'c').join(',')));
  expect(orders.size).toBeGreaterThan(1);
});

it('routes actual profile standings through explicit expansion assignments and leaves KBO ordering unchanged', () => {
  const s = buildNpbProfileFixture().snapshot!.state as LeagueState;
  const restore = registerProfileForTest(NPB_PROFILE);
  try {
    setEra(s);
    const first = profileStandings(s);
    expect(first).toHaveLength(12);
    expect(profileStandings(s)).toEqual(first);
    s.teams.push({ ...s.teams[0]!, id: 'expansion-central', firstTeamFrom: 2026 }, { ...s.teams[6]!, id: 'expansion-pacific', firstTeamFrom: 2026 });
    s.profileAssignments = { leagues: { 'expansion-central': 'central', 'expansion-pacific': 'pacific' }, farms: {} };
    expect(profileStandings(s)).toHaveLength(14);
    setEra(null);
    expect(profileStandings(s)).toEqual(standings(s.teams.map((team) => team.id), s.scores));
  } finally { restore(); }
});
