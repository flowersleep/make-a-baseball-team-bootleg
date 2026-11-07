import type { Player } from '../model/types';
import { noteMove } from './moves';
import { removeFromRoster } from './offseason';
import { keepValue } from './players';
import { orgPlayers, type LeagueState } from './state';
import type { ProfileDraftRight } from './profile-draft-rights';

/** RC1 permits replacement only of a lower-valued non-40 player on ordinary minor terms.
 * Existing major guarantees, active assignments and pending procedures keep their places. */
export function mlbRookieReplacement(s: LeagueState, right: ProfileDraftRight, year: number): Player | undefined {
  if (right.teamId === s.user?.teamId) return undefined;
  const reserve = s.majorRoster?.reserve[right.teamId];
  const roster = s.rosters[right.teamId], rookie = s.players[right.id];
  if (!reserve || !roster || !rookie) return undefined;
  const protectedIds = new Set([...reserve, ...roster.active, ...(s.waivers ?? []).map(row => row.id)]);
  const target = keepValue(rookie, year);
  let weakest: Player | undefined, lowest = target;
  for (const player of orgPlayers(s, right.teamId)) {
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
