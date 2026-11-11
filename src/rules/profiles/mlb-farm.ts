import affiliates from '../../leagues/us/data/domestic-affiliates-2026.json';
import historical from '../../leagues/us/data/historical-minor-schedule-2026.json';
import { MLB_BASE_IDS, MLB_BASE_LEAGUES } from './mlb-clubs';
import { validateSchedule, type LeagueSchedule, type ScheduleFixture } from '../schedule';

const tripleA = affiliates.affiliates.filter((team) => team.level === 'AAA');
const parents = new Map(tripleA.map((team) => [team.id, team.club.replace(/^us:/, 'mlb-')]));
const historicalFixtures: readonly ScheduleFixture[] = Object.freeze(historical.games.filter((row) => parents.has(row[2] as number) && parents.has(row[3] as number)).map((row) => {
  const [id, monthDay, home, away, regulationInnings, gameNumber] = row as [number, string, number, number, number, number];
  return Object.freeze({ id: `A${id}`, monthDay, home: parents.get(home)!, away: parents.get(away)!, regulationInnings, gameNumber });
}));

export interface MlbFarmGroup { id: string; teamIds: string[] }

/** Pre-expansion uses the official 10/20 affiliate leagues. Expanded M1's two groups follow
 * parent AL/NL membership (the already-approved frozen-US rule), not the new four major divisions. */
export function mlbFarmGroups(teamIds: readonly string[], assignments: Readonly<Record<string, string>> = {}): MlbFarmGroup[] {
  if (![30, 32, 34].includes(teamIds.length) || new Set(teamIds).size !== teamIds.length || teamIds.some((id) => !id || id.trim() !== id)) throw new Error('MLB farm requires 30 or 32 unique parent clubs');
  if (MLB_BASE_IDS.some((id) => !teamIds.includes(id))) throw new Error('MLB farm must retain every base parent club');
  if (teamIds.length === 30) return [112, 117].map((league) => ({ id: `aaa-${league}`, teamIds: tripleA.filter((team) => team.league === league).map((team) => parents.get(team.id)!).sort() }));
  const own = (map: Readonly<Record<string, string>>, id: string) => Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined;
  const baseGroup = (id: string) => own(MLB_BASE_LEAGUES, id) === 'al' ? 'aaa-a' : own(MLB_BASE_LEAGUES, id) === 'nl' ? 'aaa-b' : undefined;
  for (const [id, group] of Object.entries(assignments)) {
    if (!teamIds.includes(id) || !['aaa-a', 'aaa-b'].includes(group)) throw new Error('Invalid expanded AAA group assignment');
    if (baseGroup(id) && baseGroup(id) !== group) throw new Error('Expanded AAA group conflicts with parent league');
  }
  const groupOf = (id: string) => baseGroup(id) ?? own(assignments, id);
  if (teamIds.some((id) => !groupOf(id))) throw new Error('Expansion farm clubs need explicit group assignments');
  const groups = ['aaa-a', 'aaa-b'].map((id) => ({ id, teamIds: teamIds.filter((team) => groupOf(team) === id).sort() }));
  if (groups.some((group) => group.teamIds.length !== teamIds.length/2)) throw new Error('Expanded AAA groups require sixteen clubs each');
  return groups;
}

/** D1 keeps only the AAA playing stage. Historical 7-inning games and doubleheaders are not normalized
 * away. The expanded M1 matrix is ten games per group opponent, exact 150/75, using the approved April template. */
export function mlbFarmSchedule(teamIds: string[], _year: number, _seed: string, assignments?: Readonly<Record<string, string>>): LeagueSchedule {
  const groups = mlbFarmGroups(teamIds, assignments);
  const groupOf = new Map(groups.flatMap((group) => group.teamIds.map((id) => [id, group.id] as const)));
  const pairCount=(a:string,b:string)=>{
    if(a===b||groupOf.get(a)!==groupOf.get(b))return 0;
    if(teamIds.length!==34)return 10;
    const ids=groups.find(g=>g.id===groupOf.get(a))!.teamIds;const gap=Math.abs(ids.indexOf(a)-ids.indexOf(b));
    return 9+(Math.min(gap,ids.length-gap)<=3?1:0);
  };
  const shape: LeagueSchedule = {
    games: 150, leagues: groups.map((group) => ({ id: group.id, divisions: [group.teamIds] })), interleague: { kind: 'mixed' },
    opponents: teamIds.length === 30 ? { kind: 'fixtures', fixtures: historicalFixtures }
      : { kind: 'matrix', counts: teamIds.map((a) => teamIds.map((b) => pairCount(a,b))),
        calendar: { opening: '04-01', closing: '09-20', distribution: 'spread-over-window', offWeekdays: [], breaks: [] } },
  };
  validateSchedule(shape, teamIds);
  return shape;
}
