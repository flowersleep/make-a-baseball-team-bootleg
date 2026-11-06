import type { LeagueSchedule, ScheduleRequest } from '../schedule';
import { validateSchedule } from '../schedule';

/** Repeating game calendar. The interleague window is the user-approved late-May/mid-June window. */
export const NPB_CALENDAR = { opening: '03-27', offWeekdays: [1], breaks: [] };
export const NPB_INTERLEAGUE = { kind: 'window', from: '05-24', through: '06-20' } as const;
export const NPB_BASE_SIDES = Object.fromEntries(['c', 'p'].flatMap((side, index) =>
  Array.from({ length: 6 }, (_, n) => [`npb-${side}${String(n + 1).padStart(2, '0')}`, index])));

/** Base clubs keep their IDs in circular order; expansion clubs follow them on their explicit side. */
export function npbSchedulePlan(request: ScheduleRequest): LeagueSchedule {
  const { teamIds, sides } = request;
  if (![12, 14].includes(teamIds.length)) throw new Error('NPB schedule requires 12 or 14 clubs');
  const sideOf = (id: string) => NPB_BASE_SIDES[id] ?? sides?.[teamIds.indexOf(id)];
  if (teamIds.some((id) => ![0, 1].includes(sideOf(id)!))) throw new Error('NPB expansion clubs need explicit league assignments');
  const groups = [0, 1].map((side) => teamIds.filter((id) => sideOf(id) === side).sort((a, b) =>
    Number(NPB_BASE_SIDES[a] === undefined) - Number(NPB_BASE_SIDES[b] === undefined) || a.localeCompare(b)));
  if (groups.some((group) => group.length !== teamIds.length / 2)) throw new Error('NPB leagues must have equal club counts');
  const count = (a: string, b: string) => {
    if (a === b) return 0;
    if (sideOf(a) !== sideOf(b)) return 3;
    if (teamIds.length === 12) return 25;
    const group = groups[sideOf(a)!]!;
    const distance = (group.indexOf(a) - group.indexOf(b) + group.length) % group.length;
    return distance === 1 || distance === group.length - 1 ? 21 : 20;
  };
  const shape: LeagueSchedule = {
    games: 143,
    leagues: groups.map((ids, i) => ({ id: i === 0 ? 'central' : 'pacific', divisions: [ids] })),
    opponents: { kind: 'matrix', counts: teamIds.map((a) => teamIds.map((b) => count(a, b))), calendar: NPB_CALENDAR },
    interleague: NPB_INTERLEAGUE,
  };
  validateSchedule(shape, teamIds);
  return shape;
}
