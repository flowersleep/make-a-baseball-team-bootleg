import geography from './mlb-geography.json';
import { MLB_BASE_DIVISIONS, MLB_BASE_IDS, MLB_BASE_LEAGUES, type MlbLeagueId } from './mlb-clubs';
import type { MlbCityId } from './mlb-cities';
import type { ScheduleLeague } from '../schedule';

export interface MlbPoint { id: string; latitude: number; longitude: number }
export interface MlbExpansionSite { teamId: string; cityId: MlbCityId; league: MlbLeagueId }
export interface MlbAlignment {
  version: 'mlb-alignment-2026-v1';
  firstTeamYear: number;
  user: MlbExpansionSite;
  companion: MlbExpansionSite;
  leagues: Record<string, MlbLeagueId>;
  divisions: Record<string, string>;
  farms: Record<string, string>;
  /** Sum of all six rounded-metre pair distances inside each four-club division. Not travel mileage. */
  objectiveMetres: Record<MlbLeagueId, number>;
}
export interface MlbSeasonAlignment {
  kind: 'historical' | 'expanded';
  leagues: Record<string, MlbLeagueId>;
  divisions: Record<string, string>;
  groups: ScheduleLeague[];
}
const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const yearIsValid = (year: number) => Number.isInteger(year) && year >= 1 && year <= 9999;
const validPoint = (point: MlbPoint) => !!point.id && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90 && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
const cityPoint = (id: string) => {
  const city = geography.cities.find((row) => row.id === id);
  if (!city) throw new Error(`Unknown MLB founding city: ${id}`);
  return city;
};

/** Public coordinates; the radius/rounding and their use in expansion are explicit game assumptions. */
export function mlbDistanceMetres(a: MlbPoint, b: MlbPoint): number {
  if (!validPoint(a) || !validPoint(b)) throw new Error('Invalid MLB geographic point');
  const radians = Math.PI / 180, lat = (b.latitude - a.latitude) * radians, lon = (b.longitude - a.longitude) * radians;
  const haversine = Math.sin(lat / 2) ** 2 + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(lon / 2) ** 2;
  return Math.round(2 * 6_371_008.8 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, haversine)))));
}

/** Same-distance venues use stable profile IDs, never localized names or ambient RNG. */
export function nearestMlbVenue(cityId: string): { teamId: string; league: MlbLeagueId; metres: number } {
  const city = cityPoint(cityId);
  const choices = geography.clubs.map((club) => ({ teamId: club.id, league: MLB_BASE_LEAGUES[club.id]!, metres: mlbDistanceMetres(city, club) }));
  choices.sort((a, b) => a.metres - b.metres || compareId(a.teamId, b.teamId));
  if (!choices[0]?.league) throw new Error('Missing MLB venue/league correspondence');
  return choices[0];
}

/** Exact small-set partition: retain each league, minimize within-division pair-distance sum,
 * and break ties by sorted IDs. The smallest remaining ID anchors every candidate group,
 * eliminating permutations of the same partition. At most 16 points: no heuristic/unstable convergence. */
export function mlbGeographicGroups(points: readonly MlbPoint[]): { groups: string[][]; objectiveMetres: number } {
  const ordered = [...points].sort((a, b) => compareId(a.id, b.id)), n = ordered.length;
  if (!n || n > 16 || n % 4 || new Set(ordered.map((point) => point.id)).size !== n || ordered.some((point) => !validPoint(point))) throw new Error('MLB geographic groups require 4, 8, 12 or 16 distinct valid points');
  const distance = ordered.map((a) => ordered.map((b) => mlbDistanceMetres(a, b)));
  const count = 1 << n, costs = new Float64Array(count).fill(NaN), groupCost = new Float64Array(count), choice = new Uint32Array(count);
  costs[0] = 0;
  for (let a = 0; a < n - 3; a++) for (let b = a + 1; b < n - 2; b++) for (let c = b + 1; c < n - 1; c++) for (let d = c + 1; d < n; d++) {
    const mask = (1 << a) | (1 << b) | (1 << c) | (1 << d);
    groupCost[mask] = distance[a]![b]! + distance[a]![c]! + distance[a]![d]! + distance[b]![c]! + distance[b]![d]! + distance[c]![d]!;
  }
  const solve = (mask: number): number => {
    if (!Number.isNaN(costs[mask]!)) return costs[mask]!;
    let first = 0; while (!(mask & (1 << first))) first++;
    const rest: number[] = [];
    for (let at = first + 1; at < n; at++) if (mask & (1 << at)) rest.push(at);
    let best = Infinity, chosen = 0;
    for (let b = 0; b < rest.length - 2; b++) for (let c = b + 1; c < rest.length - 1; c++) for (let d = c + 1; d < rest.length; d++) {
      const group = (1 << first) | (1 << rest[b]!) | (1 << rest[c]!) | (1 << rest[d]!);
      const cost = groupCost[group]! + solve(mask ^ group);
      // Enumeration is already lexicographic; equality retains the first complete partition.
      if (cost < best) { best = cost; chosen = group; }
    }
    costs[mask] = best; choice[mask] = chosen;
    return best;
  };
  let mask = count - 1;
  const objectiveMetres = solve(mask), groups: MlbPoint[][] = [];
  while (mask) {
    const selected = choice[mask]!;
    if (!selected) throw new Error('Incomplete MLB geographic partition');
    groups.push(ordered.filter((_, index) => selected & (1 << index)));
    mask ^= selected;
  }
  // Display division numbers run west → east; latitude and member IDs resolve centroid ties.
  const mean = (group: MlbPoint[], key: 'longitude' | 'latitude') => group.reduce((sum, point) => sum + point[key], 0) / group.length;
  groups.sort((a, b) => mean(a, 'longitude') - mean(b, 'longitude') || mean(a, 'latitude') - mean(b, 'latitude') || compareId(a.map((point) => point.id).join('|'), b.map((point) => point.id).join('|')));
  return { groups: groups.map((group) => group.map((point) => point.id)), objectiveMetres };
}

/** Isolated seeded draw. Does not consume the season, player generation or UI preview RNG stream. */
function drawIndex(seed: string, length: number): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < seed.length; at++) { hash ^= seed.charCodeAt(at); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0) % length;
}

export function createMlbAlignment({ userCityId, seed, firstTeamYear, userTeamId = 'new', aiTeamId = 'rival' }: {
  userCityId: string; seed: string; firstTeamYear: number; userTeamId?: string; aiTeamId?: string;
}): MlbAlignment {
  if (!seed || !yearIsValid(firstTeamYear) || !userTeamId || !aiTeamId || userTeamId === aiTeamId || MLB_BASE_IDS.includes(userTeamId) || MLB_BASE_IDS.includes(aiTeamId)) throw new Error('Invalid MLB expansion alignment input');
  const userPoint = cityPoint(userCityId), userLeague = nearestMlbVenue(userCityId).league;
  const candidates = geography.cities.filter((city) => city.id !== userCityId && nearestMlbVenue(city.id).league !== userLeague).sort((a, b) => compareId(a.id, b.id));
  if (!candidates.length) throw new Error('No approved opposite-league MLB expansion city');
  const companionPoint = candidates[drawIndex(`${seed}|mlb-companion-city-v1|${userCityId}`, candidates.length)]!;
  const companionLeague: MlbLeagueId = userLeague === 'al' ? 'nl' : 'al';
  const leagues: MlbAlignment['leagues'] = { ...MLB_BASE_LEAGUES, [userTeamId]: userLeague, [aiTeamId]: companionLeague };
  const divisions: MlbAlignment['divisions'] = {}, objectiveMetres = { al: 0, nl: 0 };
  for (const league of ['al', 'nl'] as const) {
    const points = geography.clubs.filter((club) => leagues[club.id] === league).map((club) => ({ ...club }));
    const site = league === userLeague ? userPoint : companionPoint;
    const result = mlbGeographicGroups([...points, { id: league === userLeague ? userTeamId : aiTeamId, latitude: site.latitude, longitude: site.longitude }]);
    result.groups.forEach((group, index) => group.forEach((id) => { divisions[id] = `${league}-${index + 1}`; }));
    objectiveMetres[league] = result.objectiveMetres;
  }
  const alignment: MlbAlignment = { version: 'mlb-alignment-2026-v1', firstTeamYear,
    user: { teamId: userTeamId, cityId: userCityId as MlbCityId, league: userLeague },
    companion: { teamId: aiTeamId, cityId: companionPoint.id as MlbCityId, league: companionLeague },
    leagues, divisions, farms: Object.fromEntries(Object.entries(leagues).map(([id, league]) => [id, league === 'al' ? 'aaa-a' : 'aaa-b'])), objectiveMetres };
  validateMlbAlignment(alignment);
  return alignment;
}

/** Validate stored assignments without solving again: save/resume must never redraw or realign. */
export function validateMlbAlignment(alignment: MlbAlignment): void {
  if (!alignment || alignment.version !== 'mlb-alignment-2026-v1' || !yearIsValid(alignment.firstTeamYear)) throw new Error('Unsupported MLB expansion alignment');
  const { user, companion, leagues, divisions, farms } = alignment;
  if (!user || !companion || !user.teamId || !companion.teamId || user.teamId === companion.teamId || MLB_BASE_IDS.includes(user.teamId) || MLB_BASE_IDS.includes(companion.teamId) || user.cityId === companion.cityId) throw new Error('Invalid MLB expansion identities');
  if (nearestMlbVenue(user.cityId).league !== user.league || nearestMlbVenue(companion.cityId).league !== companion.league || user.league === companion.league) throw new Error('Invalid MLB expansion city/league assignments');
  const ids = [...MLB_BASE_IDS, user.teamId, companion.teamId];
  for (const mapping of [leagues, divisions, farms]) if (!mapping || Object.keys(mapping).length !== 32 || ids.some((id) => !Object.hasOwn(mapping, id))) throw new Error('MLB alignment must list all 32 clubs exactly once');
  for (const id of ids) {
    const expected = id === user.teamId ? user.league : id === companion.teamId ? companion.league : MLB_BASE_LEAGUES[id];
    if (leagues[id] !== expected || !new RegExp(`^${expected}-[1-4]$`).test(divisions[id]!) || farms[id] !== (expected === 'al' ? 'aaa-a' : 'aaa-b')) throw new Error(`Invalid saved MLB assignment: ${id}`);
  }
  for (const league of ['al', 'nl'] as const) {
    for (const division of [1, 2, 3, 4]) if (ids.filter((id) => divisions[id] === `${league}-${division}`).length !== 4) throw new Error('MLB expanded divisions must contain four clubs');
    if (!Number.isSafeInteger(alignment.objectiveMetres?.[league]) || alignment.objectiveMetres[league] < 0) throw new Error('Invalid saved MLB alignment distance');
  }
}

/** Historical/preparation major seasons retain the existing 30-club 3×5 alignment.
 * The frozen 32-club assignments become effective only in the chosen first major season. */
export function mlbAlignmentForSeason(alignment: MlbAlignment | undefined, year: number): MlbSeasonAlignment {
  if (!yearIsValid(year)) throw new Error('Invalid MLB alignment season');
  if (alignment) validateMlbAlignment(alignment);
  const expanded = !!alignment && year >= alignment.firstTeamYear;
  const leagues = { ...(expanded ? alignment!.leagues : MLB_BASE_LEAGUES) };
  const divisions = { ...(expanded ? alignment!.divisions : MLB_BASE_DIVISIONS) };
  const labels = expanded ? ['1', '2', '3', '4'] : ['east', 'central', 'west'];
  return { kind: expanded ? 'expanded' : 'historical', leagues, divisions, groups: (['al', 'nl'] as const).map((id) => ({ id,
    divisions: labels.map((division) => Object.keys(leagues).filter((teamId) => divisions[teamId] === `${id}-${division}`).sort(compareId)),
  })) };
}
