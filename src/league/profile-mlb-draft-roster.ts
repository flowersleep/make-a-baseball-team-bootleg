import type { Player, TeamId } from '../model/types';
import { noteMove } from './moves';
import { removeFromRoster } from './offseason';
import { keepValue } from './players';
import { orgPlayers, type LeagueState } from './state';

/** RC1 permits replacement only of a lower-valued non-40 player on ordinary minor terms.
 * Existing major guarantees, active assignments and pending procedures keep their places. */
export function mlbRookieReplacement(s: LeagueState, teamId: TeamId, rookie: Player | undefined, year: number): Player | undefined {
  const weakest = mlbWeakestReplaceableMinor(s, teamId, year);
  return weakest && rookie && keepValue(weakest, year) < keepValue(rookie, year) ? weakest : undefined;
}

export function mlbWeakestReplaceableMinor(s: LeagueState, teamId: TeamId, year: number): Player | undefined {
  if (teamId === s.user?.teamId) return undefined;
  const reserve = s.majorRoster?.reserve[teamId];
  const roster = s.rosters[teamId];
  if (!reserve || !roster) return undefined;
  const protectedIds = new Set([...reserve, ...roster.active, ...(s.waivers ?? []).map(row => row.id)]);
  let weakest: Player | undefined, lowest = Infinity;
  for (const player of orgPlayers(s, teamId)) {
    const contract = player.contract?.major;
    if (player.status !== 'active' || protectedIds.has(player.id) || s.injuries[player.id] || contract?.kind !== 'minor' ||
        contract.majorSalaryGuaranteed || player.contract?.salaries.some(salary => salary.season > year)) continue;
    const value = keepValue(player, year);
    if (value < lowest || value === lowest && weakest && player.id < weakest.id) {
      weakest = player;
      lowest = value;
    }
  }
  return weakest;
}

export function releaseMlbRookieReplacement(s: LeagueState, player: Player, date: string): void {
  noteMove(s, player, 'release', player.teamId, null, undefined, date);
  removeFromRoster(s, player);
  player.teamId = null;
  player.contract = null;
  player.status = 'freeAgent';
  if (!(s.pool ??= []).includes(player.id)) s.pool.push(player.id);
}
