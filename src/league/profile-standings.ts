import { rng } from '../draftroom';
import { leagueProfile, scheduleShapes } from '../rules/profile';
import type { LeagueStandingsPolicy, StandingTieCriterion } from '../rules/standings';
import type { LeagueSchedule } from '../rules/schedule';
import { firstTeamIds, type LeagueState } from './state';
import { standings, type GameScore, type StandingRow } from './standings';

const pct = (wins: number, losses: number) => wins + losses ? wins / (wins + losses) : 0;
function percentage(id: string, opponents: ReadonlySet<string>, games: readonly GameScore[]): number {
  let wins = 0, losses = 0;
  for (const game of games) {
    const home = game.home === id;
    if ((!home && game.away !== id) || !opponents.has(home ? game.away : game.home) || game.hs === game.as) continue;
    if (home === (game.hs > game.as)) wins++; else losses++;
  }
  return pct(wins, losses);
}

/** Resolve whole tied groups, never a non-transitive pairwise head-to-head comparator.
 * Once a criterion splits a group, the remaining equal subgroup proceeds to the next criterion. */
export function resolveProfileStandings(teamIds: string[], games: GameScore[], schedule: LeagueSchedule, policy: LeagueStandingsPolicy,
  previous: readonly StandingRow[], seed: string, year: number): StandingRow[] {
  const combined = standings(teamIds, games);
  const leagueOf = new Map<string, string>();
  const ordered = new Map<string, StandingRow[]>();
  for (const league of schedule.leagues) {
    const members = new Set(league.divisions.flat());
    for (const id of members) leagueOf.set(id, league.id);
    const divisionOf = new Map(league.divisions.flatMap((ids) => ids.map((id) => [id, new Set(ids)] as const)));
    const criteria = policy.byLeague[league.id];
    if (!criteria) throw new Error(`Missing standings policy for ${league.id}`);
    const rank = new Map(previous.filter((row) => members.has(row.teamId)).map((row) => [row.teamId, row.rank]));
    const draw = (rows: StandingRow[]) => {
      const sorted = [...rows].sort((a, b) => a.teamId.localeCompare(b.teamId));
      const random = rng(`${seed}|profile-standings|${year}|${league.id}|${sorted.map((row) => row.teamId).join('|')}`);
      return sorted.map((row) => ({ row, draw: random() })).sort((a, b) => a.draw - b.draw || a.row.teamId.localeCompare(b.row.teamId)).map(({ row }) => row);
    };
    const resolve = (rows: StandingRow[], step = -1): StandingRow[] => {
      if (rows.length < 2) return rows;
      if (step >= criteria.length) return draw(rows);
      const criterion: StandingTieCriterion | 'percentage' = step < 0 ? 'percentage' : criteria[step]!;
      // A missing rank is unknown, not an invented previous last-place finish.
      if (criterion === 'previousRank' && rows.some((row) => !rank.has(row.teamId))) return resolve(rows, step + 1);
      const tied = new Set(rows.map((row) => row.teamId));
      const value = (row: StandingRow) => criterion === 'percentage' ? row.pct : criterion === 'wins' ? row.w
        : criterion === 'tiedPercentage' ? percentage(row.teamId, tied, games)
          : criterion === 'leaguePercentage' ? percentage(row.teamId, members, games)
            : criterion === 'divisionPercentage' ? percentage(row.teamId, divisionOf.get(row.teamId)!, games) : -rank.get(row.teamId)!;
      const groups = new Map<number, StandingRow[]>();
      for (const row of rows) { const key = value(row); groups.set(key, [...(groups.get(key) ?? []), row]); }
      return [...groups].sort(([a], [b]) => b - a).flatMap(([, group]) => resolve(group, step + 1));
    };
    ordered.set(league.id, resolve(combined.filter((row) => members.has(row.teamId))));
  }
  if (combined.some((row) => !leagueOf.has(row.teamId))) throw new Error('Standings league assignments are incomplete');
  // Preserve the existing combined table's league slots, replacing each league with its legal order.
  // Equal-percentage cross-league ordering is display-only, not an official league tiebreaker.
  const result = combined.map((row) => ordered.get(leagueOf.get(row.teamId)!)!.shift()!);
  const top = result[0];
  return result.map((row, index) => ({ ...row, rank: index + 1, gb: top ? (top.w - row.w + row.l - top.l) / 2 : 0 }));
}

export function profileStandings(s: LeagueState): StandingRow[] {
  const teamIds = firstTeamIds(s), policy = leagueProfile().standings;
  if (!policy) return standings(teamIds, s.scores);
  const founding = leagueProfile().founding;
  const sides = founding ? teamIds.map((id) => founding.leagues.indexOf(s.profileAssignments?.leagues[id] ?? founding.baseLeagues[id]!)) : undefined;
  const schedule = scheduleShapes().plan({ teamIds, year: s.year, seed: s.seed, ...(sides ? { sides } : {}), ...(s.profileAssignments ? { assignments: s.profileAssignments } : {}) });
  const previous = s.history.findLast((season) => season.year === s.year - 1)?.table ?? [];
  return resolveProfileStandings(teamIds, s.scores, schedule, policy, previous, s.seed, s.year);
}

/** The club's own pennant race; combined cross-league rank is not a playoff position. */
export function profileClubTable(s: LeagueState, teamId: string, rows = profileStandings(s)): StandingRow[] | undefined {
  const profile = leagueProfile();
  if (!profile.standings || !profile.founding) return undefined;
  const leagueOf = (id: string) => s.profileAssignments?.leagues[id] ?? profile.founding!.baseLeagues[id];
  const league = leagueOf(teamId);
  if (!league) return undefined;
  const own = rows.filter((row) => leagueOf(row.teamId) === league);
  const first = own[0];
  return own.map((row, i) => ({ ...row, rank: i + 1, gb: first ? (first.w - row.w + row.l - first.l) / 2 : 0 }));
}
