import type { PlayerId, TeamId } from '../model/types';
import { profileOf } from '../rules/profile';
import type { LeagueState } from './state';
import { scopedMajorOwnership, rememberMajorOwnership } from './profile-ownership-scope';

/** Transient ownership snapshot for a synchronous roster batch. Never attach this to LeagueState.
 * Rebuild after calendar events, trades, waivers, signings, releases or a players-map replacement.
 * Injuries, reserve/active choices and contract amounts are deliberately NOT cached. */
export interface MajorOwnershipIndex {
  readonly state: LeagueState;
  readonly players: LeagueState['players'];
  readonly ordered: readonly PlayerId[];
  readonly byTeam: ReadonlyMap<TeamId, ReadonlySet<PlayerId>>;
}

export function createMajorOwnershipIndex(s: LeagueState): MajorOwnershipIndex | undefined {
  if (!profileOf(s.league ?? 'kbo').majorRoster) return undefined;
  const cached = scopedMajorOwnership(s);
  if (cached) return cached;
  const byTeam = new Map<TeamId, Set<PlayerId>>(), ordered: PlayerId[] = [];
  for (const id of Object.keys(s.players)) {
    const p = s.players[id]!;
    if (!p.teamId || p.status !== 'active') continue;
    let ids = byTeam.get(p.teamId);
    if (!ids) { ids = new Set(); byTeam.set(p.teamId, ids); }
    ids.add(p.id);
    ordered.push(id);
  }
  const index = { state: s, players: s.players, byTeam, ordered };
  rememberMajorOwnership(s, index);
  return index;
}

export function indexedMajorOwnership(s: LeagueState, teamId: TeamId, index: MajorOwnershipIndex): ReadonlySet<PlayerId> {
  if (index.state !== s || index.players !== s.players) throw new Error('Roster ownership index belongs to a different state or player collection');
  return index.byTeam.get(teamId) ?? new Set<PlayerId>();
}
