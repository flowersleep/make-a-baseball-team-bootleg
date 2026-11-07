import { MLB_POLICY } from '../rules/profiles/mlb-rules';
import type { PlayerId, TeamId } from '../model/types';
import { registeredIds, type LeagueState } from './state';
import { freeAgentsFor } from './offseason';
import { keepValue } from './players';
import { profileServiceDays } from './profile-service-contracts';
import { leagueProfile } from '../rules/profile';

export const mlbExpansionPolicy = MLB_POLICY.expansion;

export interface MlbExpansionPool {
  date: string;
  eligible: Record<TeamId, PlayerId[]>;
  reserveAtOpening: Record<TeamId, PlayerId[]>;
  mandatory: Record<TeamId, PlayerId[]>;
  protections: Record<number, Record<TeamId, PlayerId[]>>;
}

/** X1 counts seasons with recorded game or major registration activity. Estimated service
 * and paid lower-minor training alone do not imply a played professional season. */
export function snapshotMlbExpansionPool(s: LeagueState, clubs: TeamId[], date: string): MlbExpansionPool {
  const year = Number(date.slice(0, 4));
  const unavailable = new Set([...freeAgentsFor(s, year + 1).map(p => p.id), ...(s.waivers ?? []).map(row => row.id)]);
  const service = leagueProfile().serviceArbitration!;
  const eligible: MlbExpansionPool['eligible'] = {}, reserveAtOpening: MlbExpansionPool['reserveAtOpening'] = {}, mandatory: MlbExpansionPool['mandatory'] = {};
  for (const clubId of clubs) {
    const reserve = s.majorRoster?.reserve[clubId];
    if (!reserve) throw new Error('Expansion protection requires the existing 40-man lists');
    reserveAtOpening[clubId] = [...reserve];
    eligible[clubId] = [];
    mandatory[clubId] = [];
    for (const id of registeredIds(s, clubId)) {
      const p = s.players[id]!;
      if (p.status !== 'active' || !p.contract || unavailable.has(id)) continue;
      const right = s.profileDraftRights?.[id];
      if (right?.system === 'mlb' && right.draftYear === year - 1) continue;
      const activity = p.career.filter(row => row.year <= year &&
        (row.days > 0 || (row.registeredDays ?? 0) > 0 || (row.bat?.g ?? 0) > 0 || (row.pit?.g ?? 0) > 0));
      if (new Set(activity.map(row => row.year)).size <= mlbExpansionPolicy.exemptProSeasons) continue;
      const tenYears = profileServiceDays(p, service) >= 10 * service.serviceDaysPerYear;
      const fiveHere = tenYears && Array.from({ length: 5 }, (_, offset) => year - offset).every(season =>
        activity.some(row => row.year === season && row.teamId === clubId) &&
        activity.filter(row => row.year === season).every(row => row.teamId === clubId && !row.parts?.some(part => part.teamId !== clubId)));
      (fiveHere ? mandatory : eligible)[clubId]!.push(id);
    }
  }
  return { date, eligible, reserveAtOpening, mandatory, protections: {} };
}

export function mlbRoundProtection(
  s: LeagueState, pool: MlbExpansionPool, round: number, previous: Record<TeamId, PlayerId[]>, picked: ReadonlySet<PlayerId>,
): Record<TeamId, PlayerId[]> {
  const maximum = mlbExpansionPolicy.protectedByRound[round - 1];
  if (maximum === undefined) throw new Error('Invalid expansion protection round');
  const next = Object.fromEntries(Object.entries(pool.reserveAtOpening).map(([clubId, reserve]) => {
    const fixed = new Set([...(previous[clubId] ?? []), ...pool.mandatory[clubId]!.filter(id => reserve.includes(id))]);
    const ranked = reserve.filter(id => !fixed.has(id) && !picked.has(id) && !pool.mandatory[clubId]!.includes(id))
      .sort((a, b) => Number(pool.eligible[clubId]!.includes(b)) - Number(pool.eligible[clubId]!.includes(a)) ||
        keepValue(s.players[b]!, s.year + 1) - keepValue(s.players[a]!, s.year + 1) || a.localeCompare(b));
    return [clubId, [...fixed, ...ranked.slice(0, Math.max(0, maximum - fixed.size))]];
  }));
  pool.protections[round] = next;
  return next;
}
