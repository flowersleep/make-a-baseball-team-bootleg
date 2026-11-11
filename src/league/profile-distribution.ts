import { leagueProfile } from '../rules/profile';
import { farmLevel } from './farm';
import { isPitcher, keepValue } from './players';
import { removeFromRoster } from './offseason';
import { noteMove } from './moves';
import { registeredIds, type LeagueState, type Decision } from './state';
import type { PlayerId, TeamId } from '../model/types';
import { mlbExpansionPolicy, mlbRoundProtection, snapshotMlbExpansionPool, type MlbExpansionPool } from './profile-mlb-expansion';
import { mlbYearDates } from '../rules/profiles/mlb-calendar';
import { profileCalendarDate } from './profile-calendar';
import { addMajorReserve, majorReserveRoleTargets } from './profile-major-roster';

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
  mlb?: MlbExpansionPool;
}

function available(s: LeagueState, d: ProfileDistributionState): Record<TeamId, PlayerId[]> {
  if (d.mlb) {
    const taken = new Set(d.picks.map(pick => pick.id));
    return Object.fromEntries(d.clubs.filter(id => !d.used.includes(id)).map(id => [
      id, d.mlb!.eligible[id]!.filter(player => !taken.has(player) && !d.protected[id]!.includes(player)),
    ]).filter(([, ids]) => ids!.length));
  }
  return Object.fromEntries(d.clubs.filter((id) => !d.used.includes(id)).map((id) => [id, registeredIds(s, id).filter((p) => !d.protected[id]!.includes(p) && !profileDomesticFaReserved(s.players[p]!) && !pendingProfilePosting(s, p) && !s.waivers?.some((claim) => claim.id === p))]).filter(([, ids]) => (ids as PlayerId[]).length));
}

export function openProfileDistribution(s: LeagueState, next: number): ProfileDistributionState | undefined {
  const policy = leagueProfile().founding;
  if (!policy || !s.user || !s.twelve || s.year !== s.teams.find((t) => t.id === s.user!.teamId)?.founded) return s.profileDistribution;
  if (s.profileDistribution) return s.profileDistribution;
  const clubs = [...Object.keys(policy.baseLeagues),...(s.profileAssignments?.expansion?.established??[]).map(c=>c.teamId)].sort();
  const date = profileCalendarDate(s);
  const mlb = leagueProfile().serviceArbitration ? snapshotMlbExpansionPool(s, clubs, date) : undefined;
  if (mlb && (date !== mlbYearDates(s.year).expansionDraftOn || [s.user.teamId, s.twelve.teamId].some(id =>
    (s.majorRoster?.reserve[id]?.length ?? Infinity) + mlbExpansionPolicy.picksPerNewClub.reduce((a, b) => a + b, 0) > leagueProfile().majorRoster!.reserveLimit))) {
    throw new Error('MLB expansion needs its scheduled date and 35 reserved places per new club');
  }
  const protectedLists = mlb ? mlbRoundProtection(s, mlb, 1, {}, new Set()) :
    Object.fromEntries(clubs.map((id) => [id, registeredIds(s, id).sort((a, b) => keepValue(s.players[b]!, next) - keepValue(s.players[a]!, next) || a.localeCompare(b)).slice(0, leagueProfile().expansion.specialDraft.protected)]));
  return s.profileDistribution = { year: s.year, clubs, newcomers: [s.user.teamId, s.twelve.teamId], protected: protectedLists, round: 1, turn: 0, used: [], picks: [], done: false, ...(mlb ? { mlb } : {}) };
}

function pick(s: LeagueState, d: ProfileDistributionState, from: TeamId, id: PlayerId): void {
  const to = d.newcomers[d.turn % 2]!;
  if (!available(s, d)[from]?.includes(id)) throw new Error('Invalid distribution selection');
  if (registeredIds(s, to).length >= leagueProfile().rules.league.rosterLimit) throw new Error('No reserved distribution place');
  const p = s.players[id]!;
  if (d.mlb && (p.teamId !== from || !p.contract || !s.majorRoster?.reserve[to] ||
      s.majorRoster.reserve[to]!.length >= leagueProfile().majorRoster!.reserveLimit)) {
    throw new Error('The MLB expansion selection cannot transfer its contract and registration');
  }
  removeFromRoster(s, p);
  noteMove(s, p, 'special', from, to, undefined, d.mlb?.date);
  p.teamId = to;
  if (p.contract) p.contract.teamId = to;
  s.rosters[to]![farmLevel().rosterKey].push(id);
  if (d.mlb) addMajorReserve(s, to, [id]);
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
    const exhausted = !Object.keys(lists).length;
    const roundComplete = d.mlb ? d.turn === 2 * mlbExpansionPolicy.picksPerNewClub[d.round - 1]! : exhausted;
    if (d.mlb && exhausted && !roundComplete) throw new Error('MLB expansion round has too few eligible clubs');
    if (roundComplete) {
      d.round++; d.used = []; d.turn = 0;
      if (d.round > policy.rounds) {
        d.done = true;
        if (s.twelve) s.twelve.picks = d.picks.filter((p) => p.to === s.twelve!.teamId).map((p) => ({ from: p.from, id: p.id, name: s.players[p.id]!.name }));
        return null;
      }
      if (d.mlb) d.protected = mlbRoundProtection(s, d.mlb, d.round, d.protected, new Set(d.picks.map(p => p.id)));
      continue;
    }
    if (d.newcomers[d.turn % 2] === s.user?.teamId) {
      const protectedCount = d.mlb ? mlbExpansionPolicy.protectedByRound[d.round - 1]! : leagueProfile().expansion.specialDraft.protected;
      return { kind: 'specialDraft', lists, protectedCount, fee: 0, distribution: { round: d.round, turn: d.turn } };
    }
    const candidates = Object.entries(lists).flatMap(([from, ids]) => ids.map((id) => ({ from, id }))).sort((a, b) => keepValue(s.players[b.id]!, next) - keepValue(s.players[a.id]!, next) || a.id.localeCompare(b.id));
    const reserve = d.mlb ? s.majorRoster!.reserve[d.newcomers[1]]! : undefined;
    const targets = d.mlb ? majorReserveRoleTargets(leagueProfile().majorRoster!) : undefined;
    const pitchers = reserve?.filter(id => isPitcher(s.players[id]!)).length ?? 0;
    const chosen = (targets && reserve ? candidates.find(({ id }) => isPitcher(s.players[id]!) ? pitchers < targets.pitchers : reserve.length - pitchers < targets.hitters) : undefined) ?? candidates[0]!;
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
