import type { Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile, minimumSalaryFor } from '../rules/profile';
import { rulesFor } from '../rules/history';
import { registeredIds, orgPlayers, type LeagueState } from './state';
import { keepValue } from './players';
import { renewSalary, salaryIn } from './contracts';
import { noteMove } from './moves';
import { farmLevel } from './farm';
import { mlbExpansionPolicy } from './profile-mlb-expansion';

/** Explicit non-renewal, separate from an in-contract release or a unilateral development conversion. */
export interface ProfileRetention { year: number; teamId: TeamId; date: string; released: PlayerId[]; reservedRookies: number; reservedDistribution: number }

export function distributionPlaces(s: LeagueState, teamId: TeamId, year: number): number {
  const policy = leagueProfile().founding;
  if (!policy || !s.user || !s.twelve || ![s.user.teamId, s.twelve.teamId].includes(teamId)) return 0;
  if (s.teams.find((team) => team.id === teamId)?.founded !== year) return 0;
  const target = leagueProfile().serviceArbitration ? mlbExpansionPolicy.picksPerNewClub.reduce((sum, picks) => sum + picks, 0) :
    Object.keys(policy.baseLeagues).length * policy.distribution.rounds * policy.distribution.perClubPerRound / 2;
  return Math.max(0, target - (s.profileDistribution?.picks.filter((pick) => pick.to === teamId).length ?? 0));
}

export const pendingRookiePlaces = (s: LeagueState, teamId: TeamId, year: number) => Object.values(s.profileDraftRights ?? {}).filter((right) => right.teamId === teamId && right.draftYear === year && right.state === 'held' && right.kind === 'registered').length;

/** Held rights reserve next-season legal minimum pay, including development prospects. */
export function pendingRookiePayroll(s: LeagueState, teamId: TeamId, year: number): number {
  const policy = leagueProfile().contracts;
  if (!policy) return 0;
  return Object.values(s.profileDraftRights ?? {}).filter((right) => right.teamId === teamId && right.draftYear === year && right.state === 'held')
    .reduce((sum, right) => sum + (right.kind === 'development' ? policy.salary.developmentMinimum : minimumSalaryFor(year + 1)), 0);
}

/** R1 reserves rights without pretending the prospects are registered players. */
export function profileSigningRoom(s: LeagueState, teamId: TeamId, year: number, rookie = false): number {
  if (!leagueProfile().draftPolicy) return Infinity;
  return Math.max(0, rulesFor(year + 1).rosterLimit - registeredIds(s, teamId).length - distributionPlaces(s, teamId, year) - (rookie ? 0 : pendingRookiePlaces(s, teamId, year)));
}

export function profilePayrollBudget(s: LeagueState, teamId: TeamId): number {
  const policy = leagueProfile().founding;
  if (!policy) return Infinity;
  if (teamId === s.user?.teamId) return s.user.payrollBudget;
  const team = s.teams.find((row) => row.id === teamId);
  if (!team) throw new Error('Missing club for profile payroll plan');
  return policy.budgets[team.parent.type].payroll;
}

export function profilePlannedPayroll(s: LeagueState, teamId: TeamId, next: number, without: readonly PlayerId[] = [], quoteAnnual?: (p: Player) => number): number {
  return orgPlayers(s, teamId).filter((p) => !without.includes(p.id) && !profileFaAwaitingContract(p, next)).reduce((sum, p) => sum + (salaryIn(p, next) || (quoteAnnual ? quoteAnnual(p) : renewSalary(p, next, leagueProfile().serviceArbitration ? s : undefined))), 0);
}

/** Only expiring contracts can be left unreserved. Future guaranteed salaries and pending waivers survive. */
export function retentionCandidates(s: LeagueState, teamId: TeamId, year: number): PlayerId[] {
  const pending = new Set((s.waivers ?? []).map((row) => row.id));
  return registeredIds(s, teamId).filter((id) => {
    const p = s.players[id]!;
    return p.status === 'active' && !profileDomesticFaReserved(p) && !pendingProfilePosting(s, id) && !pending.has(id) && !p.contract?.salaries.some((salary) => salary.season > year);
  }).sort((a, b) => keepValue(s.players[a]!, year + 1) - keepValue(s.players[b]!, year + 1) || a.localeCompare(b));
}

export function recommendedRetentionCuts(s: LeagueState, teamId: TeamId, year: number): PlayerId[] {
  const reserve = pendingRookiePlaces(s, teamId, year) + distributionPlaces(s, teamId, year);
  const candidates = retentionCandidates(s, teamId, year);
  if (s.league === 'npb' && teamId !== s.user?.teamId && profilePlannedPayroll(s, teamId, year + 1) + pendingRookiePayroll(s, teamId, year) > profilePayrollBudget(s, teamId)) {
    const price = (id: PlayerId) => Math.max(1, (salaryIn(s.players[id]!, year + 1) || renewSalary(s.players[id]!, year + 1)) - minimumSalaryFor(year + 1));
    candidates.sort((a, b) => keepValue(s.players[a]!, year + 1) / price(a) - keepValue(s.players[b]!, year + 1) / price(b) || a.localeCompare(b));
  }
  const cuts: PlayerId[] = [];
  for (const id of candidates) {
    const placesFit = registeredIds(s, teamId).length - cuts.length + reserve <= rulesFor(year + 1).rosterLimit;
    const payrollFits = profilePlannedPayroll(s, teamId, year + 1, cuts) + pendingRookiePayroll(s, teamId, year) <= profilePayrollBudget(s, teamId);
    if (placesFit && (teamId === s.user?.teamId || payrollFits)) break;
    cuts.push(id);
  }
  return cuts;
}

/** Caller supplies the actual reserve-announcement date; duplicates are idempotent, invalid batches atomic. */
export function applyProfileRetention(s: LeagueState, teamId: TeamId, year: number, date: string, release: readonly PlayerId[]): void {
  if (s.profileRetentions?.some((record) => record.year === year && record.teamId === teamId)) return;
  const eligible = new Set(retentionCandidates(s, teamId, year));
  if (new Set(release).size !== release.length || release.some((id) => !eligible.has(id))) throw new Error('Invalid reserve-list removal');
  const record = { year, teamId, date, released: [...release], reservedRookies: pendingRookiePlaces(s, teamId, year), reservedDistribution: distributionPlaces(s, teamId, year) };
  for (const id of release) {
    const p = s.players[id]!, roster = s.rosters[teamId]!;
    noteProfileFreeContract(s, p, teamId, date, 'nonrenewal');
    roster.active = roster.active.filter((x) => x !== id);
    roster[farmLevel().rosterKey] = roster[farmLevel().rosterKey].filter((x) => x !== id);
    roster.third = roster.third.filter((x) => x !== id);
    noteMove(s, p, 'release', teamId, null, undefined, date);
    p.teamId = null; p.status = 'freeAgent';
    if (!(s.pool ??= []).includes(id)) s.pool.push(id);
  }
  (s.profileRetentions ??= []).push(record);
}

import { profileDomesticFaReserved, profileFaAwaitingContract } from './profile-free-agency';

import { noteProfileFreeContract } from './profile-development';

import { pendingProfilePosting } from './profile-posting';
