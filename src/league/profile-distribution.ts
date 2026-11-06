import { leagueProfile } from '../rules/profile';
import { farmLevel } from './farm';
import { keepValue } from './players';
import { removeFromRoster } from './offseason';
import { noteMove } from './moves';
import { registeredIds, type LeagueState, type Decision } from './state';
import type { PlayerId, TeamId } from '../model/types';

/** A persisted two-club distribution draft. Protection is fixed before either club selects. */
export interface ProfileDistributionState {
  year: number;
  clubs: TeamId[];
  newcomers: [TeamId, TeamId];
  protected: Record<TeamId, PlayerId[]>;
  round: number;
  turn: number;
  used: TeamId[];
  picks: { round: number; from: TeamId; to: TeamId; id: PlayerId }[];
  done: boolean;
}

function available(s: LeagueState, d: ProfileDistributionState): Record<TeamId, PlayerId[]> {
  return Object.fromEntries(d.clubs.filter((id) => !d.used.includes(id)).map((id) => [id, registeredIds(s, id).filter((p) => !d.protected[id]!.includes(p) && !profileDomesticFaReserved(s.players[p]!) && !pendingProfilePosting(s, p) && !s.waivers?.some((claim) => claim.id === p))]).filter(([, ids]) => (ids as PlayerId[]).length));
}

export function openProfileDistribution(s: LeagueState, next: number): ProfileDistributionState | undefined {
  const policy = leagueProfile().founding;
  if (!policy || !s.user || !s.twelve || s.year !== s.teams.find((t) => t.id === s.user!.teamId)?.founded) return s.profileDistribution;
  if (s.profileDistribution) return s.profileDistribution;
  const clubs = Object.keys(policy.baseLeagues).sort();
  const protectedLists = Object.fromEntries(clubs.map((id) => [id, registeredIds(s, id).sort((a, b) => keepValue(s.players[b]!, next) - keepValue(s.players[a]!, next) || a.localeCompare(b)).slice(0, leagueProfile().expansion.specialDraft.protected)]));
  return s.profileDistribution = { year: s.year, clubs, newcomers: [s.user.teamId, s.twelve.teamId], protected: protectedLists, round: 1, turn: 0, used: [], picks: [], done: false };
}

function pick(s: LeagueState, d: ProfileDistributionState, from: TeamId, id: PlayerId): void {
  const to = d.newcomers[d.turn % 2]!;
  if (!available(s, d)[from]?.includes(id)) throw new Error('Invalid distribution selection');
  if (registeredIds(s, to).length >= leagueProfile().rules.league.rosterLimit) throw new Error('No reserved distribution place');
  const p = s.players[id]!;
  removeFromRoster(s, p);
  noteMove(s, p, 'special', from, to);
  p.teamId = to;
  if (p.contract) p.contract.teamId = to;
  s.rosters[to]![farmLevel().rosterKey].push(id);
  d.picks.push({ round: d.round, from, to, id });
  d.used.push(from);
  d.turn++;
}

export function profileDistributionDecision(s: LeagueState, next: number): Decision | null {
  const d = openProfileDistribution(s, next);
  if (!d || d.done) return null;
  const policy = leagueProfile().founding!.distribution;
  for (let guard = 0; guard <= d.clubs.length * policy.rounds + policy.rounds; guard++) {
    const lists = available(s, d);
    if (!Object.keys(lists).length) {
      d.round++; d.used = []; d.turn = 0;
      if (d.round > policy.rounds) {
        d.done = true;
        if (s.twelve) s.twelve.picks = d.picks.filter((p) => p.to === s.twelve!.teamId).map((p) => ({ from: p.from, id: p.id, name: s.players[p.id]!.name }));
        return null;
      }
      continue;
    }
    if (d.newcomers[d.turn % 2] === s.user?.teamId) return { kind: 'specialDraft', lists, protectedCount: leagueProfile().expansion.specialDraft.protected, fee: 0, distribution: { round: d.round, turn: d.turn } };
    const candidates = Object.entries(lists).flatMap(([from, ids]) => ids.map((id) => ({ from, id }))).sort((a, b) => keepValue(s.players[b.id]!, next) - keepValue(s.players[a.id]!, next) || a.id.localeCompare(b.id));
    const chosen = candidates[0]!;
    pick(s, d, chosen.from, chosen.id);
  }
  throw new Error('Distribution draft did not advance');
}

export function submitProfileDistribution(s: LeagueState, selections: Record<TeamId, PlayerId>, next: number): Decision | null {
  const entries = Object.entries(selections);
  if (entries.length !== 1 || !s.profileDistribution || s.profileDistribution.newcomers[s.profileDistribution.turn % 2] !== s.user?.teamId) throw new Error('One distribution selection is required');
  pick(s, s.profileDistribution, entries[0]![0], entries[0]![1]);
  return profileDistributionDecision(s, next);
}

import { profileDomesticFaReserved } from './profile-free-agency';

import { pendingProfilePosting } from './profile-posting';
