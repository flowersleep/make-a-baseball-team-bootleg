import historical from '../../leagues/us/data/historical-major-schedule-2026.json';
import { MLB_BASE_IDS, MLB_BASE_LEAGUES, MLB_BASE_DIVISIONS } from './mlb-clubs';
import { validateSchedule, type LeagueSchedule, type ScheduleCalendar, type ScheduleFixture, type ScheduleRequest } from '../schedule';

/** Approved D1 template for the fictional expansion. Historical fixtures retain their original dates. */
export const MLB_EXPANDED_CALENDAR: ScheduleCalendar = {
  opening: '03-26', closing: '09-27', distribution: 'spread-over-window', offWeekdays: [], breaks: [{ from: '07-13', through: '07-16' }],
};

const historicalFixtures: readonly ScheduleFixture[] = Object.freeze(historical.games.map((row) => {
  const [id, monthDay, home, away, gameNumber] = row as [number, string, string, string, number];
  return Object.freeze({ id: `M${id}`, monthDay, home: home.replace(/^us:/, 'mlb-'), away: away.replace(/^us:/, 'mlb-'), regulationInnings: 9, gameNumber });
}));

/** The stored 2026 source retains earliest available dates, not an invented reconstruction of weather.
 * Expansion does not rewrite the three historical divisions. A saved 32-team division map is used only
 * once both newcomers participate in the majors, independent of when their farm clubs begin playing. */
export function mlbSchedulePlan(request: ScheduleRequest): LeagueSchedule {
  const { teamIds, assignments } = request;
  if (![30, 32, 34].includes(teamIds.length) || new Set(teamIds).size !== teamIds.length || teamIds.some((id) => !id || id.trim() !== id)) throw new Error('MLB schedule requires 30, 32 or 34 unique clubs');
  if (MLB_BASE_IDS.some((id) => !teamIds.includes(id))) throw new Error('MLB schedule must retain every base club');
  const own = (map: Readonly<Record<string, string>>, id: string) => Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined;
  const leagueOf = (id: string) => own(MLB_BASE_LEAGUES, id) ?? (assignments?.leagues ? own(assignments.leagues, id) : undefined);
  for (const id of teamIds) {
    if (!['al', 'nl'].includes(leagueOf(id) ?? '')) throw new Error('MLB expansion clubs need explicit league assignments');
    if (assignments?.leagues?.[id] !== undefined && assignments.leagues[id] !== leagueOf(id)) throw new Error('MLB league assignment conflicts with a base club');
  }
  const leagues = ['al', 'nl'].map((id) => {
    const members = teamIds.filter((team) => leagueOf(team) === id);
    if (members.length !== teamIds.length / 2) throw new Error('MLB leagues must have equal club counts');
    const divisions = teamIds.length === 30 ? ['east', 'central', 'west'].map((division) =>
      members.filter((team) => MLB_BASE_DIVISIONS[team] === `${id}-${division}`).sort())
      : [1, 2, 3, 4].map((division) => members.filter((team) => assignments?.divisions?.[team] === `${id}-${division}`).sort());
    if (teamIds.length===34 ? divisions.map(d=>d.length).sort().join(',')!=='4,4,4,5' : divisions.some((division) => division.length !== (teamIds.length === 30 ? 5 : 4))) throw new Error('MLB expansion needs saved four-club divisions in each league');
    return { id, divisions };
  });
  const pairs=new Map<string,string>();
  if(teamIds.length===34){const [a,b]=['al','nl'].map(side=>teamIds.filter(id=>leagueOf(id)===side).sort());a!.forEach((id,i)=>{pairs.set(id,b![i]!);pairs.set(b![i]!,id);});}
  const shape: LeagueSchedule = teamIds.length === 30 ? {
    games: 162, leagues, opponents: { kind: 'fixtures', fixtures: historicalFixtures }, interleague: { kind: 'mixed' },
  } : {
    games: 162, leagues,
    opponents: { kind: 'matrix', counts: teamIds.map((a) => teamIds.map((b) => a === b ? 0
      : teamIds.length===34 ? leagueOf(a)===leagueOf(b)?6:pairs.get(a)===b?2:4 : leagueOf(a) !== leagueOf(b) ? 3 : assignments!.divisions![a] === assignments!.divisions![b] ? 14 : 6)),
    calendar: { ...MLB_EXPANDED_CALENDAR, offWeekdays: [], breaks: MLB_EXPANDED_CALENDAR.breaks.map((row) => ({ ...row })) } },
    interleague: { kind: 'mixed' },
  };
  validateSchedule(shape, teamIds);
  return shape;
}
