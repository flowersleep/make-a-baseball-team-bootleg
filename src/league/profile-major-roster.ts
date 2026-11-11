import { validProfileCivilDate as validDate } from './profile-civil-date';
import type { Player, PlayerId, TeamId } from '../model/types';
import type { LeagueMajorRosterPolicy } from '../rules/profiles/mlb-rules';
import { profileOf } from '../rules/profile';
import type { LeagueState } from './state';
import { indexedMajorOwnership, type MajorOwnershipIndex } from './profile-major-ownership';
import { offRoster } from './injuries';
import { currentValue, isPitcher, keepValue, starterValue } from './players';
import { profileActivityBlocked } from './profile-registration';
import { profileCalendarDate } from './profile-calendar';
import { getDisplayLocale as getLocale } from '../i18n';
import messages from '../i18n/profiles/mlb-roster.json';
import { profileRule5ActiveIds } from './profile-mlb-rule5-roster';

export type MajorRosterProblem = { kind: keyof typeof messages; maximum?: number };
export const majorRosterPolicy = (s: LeagueState) => profileOf(s.league ?? 'kbo').majorRoster;
export function majorReserveRoleTargets(policy: LeagueMajorRosterPolicy) {
  const pitchers = Math.floor(policy.reserveLimit * policy.regular.pitchers / policy.regular.active);
  return { pitchers, hitters: policy.reserveLimit - pitchers };
}

export function majorRosterProblemText(problem: MajorRosterProblem): string {
  return messages[problem.kind][getLocale()].replaceAll('{maximum}', String(problem.maximum ?? ''));
}

/** September expansion applies to regular-season play only, never to an October playoff list. */
export function majorRosterLimits(s: LeagueState, date: string) {
  const policy = majorRosterPolicy(s);
  if (!policy) return undefined;
  if (!validDate(date)) throw new Error('Major roster selection requires a real calendar date');
  if (s.phase === 'postseason') return { ...policy.postseason, minimum: policy.regular.minimum };
  if (s.phase === 'regular' && date.slice(5) >= policy.september.from) return { active: policy.september.active, pitchers: policy.september.pitchers, minimum: policy.september.active };
  return { ...policy.regular };
}

/** Count ownership, not 40-man registration or the contract kind inherited from the shared game. */
export function majorOrganizationIds(s: LeagueState, teamId: TeamId): PlayerId[] | undefined {
  if (!majorRosterPolicy(s)) return undefined;
  return Object.values(s.players).filter(p => p.teamId === teamId && p.status === 'active').map(p => p.id);
}

export function majorReserveIds(s: LeagueState, teamId: TeamId): PlayerId[] | undefined {
  if (!majorRosterPolicy(s)) return undefined;
  return [...(s.majorRoster?.reserve[teamId] ?? [])];
}

export function majorReserveProblem(s: LeagueState, teamId: TeamId, ids: readonly PlayerId[], ownership?: MajorOwnershipIndex): MajorRosterProblem | null {
  const policy = majorRosterPolicy(s);
  if (!policy) return null;
  const owned = ownership ? indexedMajorOwnership(s, teamId, ownership) : new Set(majorOrganizationIds(s, teamId)!);
  if (!s.teams.some(t => t.id === teamId) || new Set(ids).size !== ids.length || ids.some(id => !owned.has(id))) return { kind: 'invalid' };
  if (owned.size > policy.organizationLimit) return { kind: 'organization', maximum: policy.organizationLimit };
  if (ids.length > policy.reserveLimit) return { kind: 'reserve', maximum: policy.reserveLimit };
  return null;
}

/** D1 omits option years and the Korean ten-day re-registration delay. Actual absences still apply.
 * `twoWay` alone does not prove MLB two-way qualification, so pitcher roles count toward the cap. */
export function majorRegistrationAvailable(s: LeagueState, teamId: TeamId, id: PlayerId, date = profileCalendarDate(s)): boolean {
  if (!majorRosterPolicy(s)) return false;
  const p = s.players[id];
  return !!p && p.teamId === teamId && p.status === 'active' && (!p.profileMinorPayroll || p.profileMinorPayroll.firstSignedOn <= date) &&
    !offRoster(s, id, s.phase === 'postseason' ? date : undefined) && !profileActivityBlocked(s, id);
}

export function majorActiveProblem(s: LeagueState, teamId: TeamId, ids: readonly PlayerId[], date: string, complete = false, ownership?: MajorOwnershipIndex): MajorRosterProblem | null {
  const limits = majorRosterLimits(s, date);
  if (!limits) return null;
  if (!s.majorRoster?.reserve[teamId]) return { kind: 'missingReserve' };
  const reserve = s.majorRoster.reserve[teamId];
  const reserveProblem = majorReserveProblem(s, teamId, reserve, ownership);
  if (reserveProblem) return reserveProblem;
  if (new Set(ids).size !== ids.length || ids.some(id => !s.players[id] || s.players[id]!.teamId !== teamId)) return { kind: 'invalid' };
  if (ids.length > limits.active) return { kind: 'active', maximum: limits.active };
  if (ids.some(id => !reserve.includes(id))) return { kind: 'notReserved' };
  if (ids.some(id => !majorRegistrationAvailable(s, teamId, id, date))) return { kind: 'unavailable' };
  if (s.phase === 'regular' && profileRule5ActiveIds(s, teamId, date)
      .some(id => !ids.includes(id) && majorRegistrationAvailable(s, teamId, id, date))) return { kind: 'unavailable' };
  if (ids.filter(id => isPitcher(s.players[id]!)).length > limits.pitchers) return { kind: 'pitchers', maximum: limits.pitchers };
  if (complete && ids.length < limits.minimum) return { kind: 'incomplete', maximum: limits.minimum };
  return null;
}

/** Callers can preserve their current public-ranking order; no hidden skills or RNG are consulted. */
export function filterMajorActive(s: LeagueState, teamId: TeamId, ranked: readonly PlayerId[], date: string, ownership?: MajorOwnershipIndex): PlayerId[] {
  const limits = majorRosterLimits(s, date);
  if (!limits) return [...ranked];
  const reserve = s.majorRoster?.reserve[teamId];
  if (!reserve) throw new Error(majorRosterProblemText({ kind: 'missingReserve' }));
  const problem = majorReserveProblem(s, teamId, reserve, ownership);
  if (problem) throw new Error(majorRosterProblemText(problem));
  const reserved = new Set(reserve);
  const chosen: PlayerId[] = [];
  let pitchers = 0;
  const required = s.phase === 'regular' ? profileRule5ActiveIds(s, teamId, date) : [];
  for (const id of required.length ? [...required, ...ranked] : ranked) {
    if (chosen.length >= limits.active) break;
    if (chosen.includes(id) || !reserved.has(id) || !majorRegistrationAvailable(s, teamId, id, date)) continue;
    const pitcher = isPitcher(s.players[id]!);
    if (pitcher && pitchers >= limits.pitchers) continue;
    chosen.push(id); if (pitcher) pitchers++;
  }
  return chosen;
}

function publicOrder(s: LeagueState, ids: readonly PlayerId[]): Player[] {
  const players = [...new Set(ids)].map(id => s.players[id]!).filter(Boolean);
  const values = new Map(players.map(p => [p, currentValue(p) * 0.8 + keepValue(p, s.year) * 0.2]));
  return players.sort((a, b) => values.get(b)! - values.get(a)! || a.id.localeCompare(b.id));
}

/** Original public current/keep weights, five starters and two catchers. No nationality bonus. */
function selectFromPool(s: LeagueState, teamId: TeamId, ids: readonly PlayerId[], date: string): PlayerId[] {
  const limits = majorRosterLimits(s, date)!;
  const pool = publicOrder(s, ids).filter(p => majorRegistrationAvailable(s, teamId, p.id));
  const pitchers = pool.filter(isPitcher), hitters = pool.filter(p => !isPitcher(p));
  const arms = [...pitchers].sort((a, b) => starterValue(b.scouting.tools) - starterValue(a.scouting.tools) || a.id.localeCompare(b.id)).slice(0, Math.min(5, limits.pitchers));
  for (const p of pitchers) if (arms.length < limits.pitchers && !arms.includes(p)) arms.push(p);
  const bats = hitters.filter(p => p.position === 'C').slice(0, 2);
  for (const p of hitters) if (arms.length + bats.length < limits.active && !bats.includes(p)) bats.push(p);
  return [...arms, ...bats].slice(0, limits.active).map(p => p.id);
}

/** Selection never promotes an unreserved player or replaces existing 40-man rights implicitly. */
export function rankMajorActive(s: LeagueState, teamId: TeamId, date: string): PlayerId[] | undefined {
  if (!majorRosterPolicy(s)) return undefined;
  if (!s.majorRoster?.reserve[teamId]) throw new Error(majorRosterProblemText({ kind: 'missingReserve' }));
  return selectFromPool(s, teamId, s.majorRoster.reserve[teamId], date);
}

export function selectMajorActive(s: LeagueState, teamId: TeamId, date: string, ownership?: MajorOwnershipIndex): PlayerId[] | undefined {
  const ranked = rankMajorActive(s, teamId, date);
  return ranked && filterMajorActive(s, teamId, ranked, date, ownership);
}

/** Initial history construction only. Repeated calls preserve the existing reserve list exactly.
 * This initializes registration, not salaries, contracts, service time or active/farm assignment. */
export function initializeMajorReserve(s: LeagueState, teamId: TeamId, date: string): PlayerId[] | undefined {
  const policy = majorRosterPolicy(s);
  if (!policy) return undefined;
  const existing = s.majorRoster?.reserve[teamId];
  if (existing) {
    const problem = majorReserveProblem(s, teamId, existing);
    if (problem) throw new Error(majorRosterProblemText(problem));
    return [...existing];
  }
  const owned = majorOrganizationIds(s, teamId)!;
  const initial = selectFromPool(s, teamId, owned, date);
  const remaining = publicOrder(s, owned).sort((a, b) => keepValue(b, s.year) - keepValue(a, s.year) || a.id.localeCompare(b.id));
  // Reuse the source CPU's balanced-depth preference at initial construction only. Project
  // the 13/26 active mix onto 40 places (20/20), preserving the initial active selection and
  // each role's existing public keep/current order. This is not a reserve-roster legal quota.
  const { pitchers: preferredPitchers, hitters: preferredHitters } = majorReserveRoleTargets(policy);
  let pitchers = initial.filter(id => isPitcher(s.players[id]!)).length;
  let hitters = initial.length - pitchers;
  for (const p of remaining) {
    if (initial.length >= policy.reserveLimit || initial.includes(p.id)) continue;
    const pitcher = isPitcher(p);
    if (pitcher ? pitchers >= preferredPitchers : hitters >= preferredHitters) continue;
    initial.push(p.id);
    if (pitcher) pitchers++; else hitters++;
  }
  // A thin source pool can still initialize legally; the preference never rejects or releases
  // an owned player, and the existing-list early return above never rebalances saved rights.
  for (const p of remaining) if (initial.length < policy.reserveLimit && !initial.includes(p.id)) initial.push(p.id);
  const problem = majorReserveProblem(s, teamId, initial);
  if (problem) throw new Error(majorRosterProblemText(problem));
  (s.majorRoster ??= { reserve: {} }).reserve[teamId] = [...initial];
  return [...initial];
}

/** Registration admission only. The caller must first validate/sign the major contract and budget.
 * A failed batch does not partially register anyone; no incumbent is silently removed. */
export function addMajorReserve(s: LeagueState, teamId: TeamId, additions: readonly PlayerId[]): void {
  if (!majorRosterPolicy(s)) return;
  if (!s.majorRoster?.reserve[teamId]) throw new Error(majorRosterProblemText({ kind: 'missingReserve' }));
  if (new Set(additions).size !== additions.length) throw new Error(majorRosterProblemText({ kind: 'invalid' }));
  const next = [...new Set([...s.majorRoster.reserve[teamId], ...additions])];
  const problem = majorReserveProblem(s, teamId, next);
  if (problem) throw new Error(majorRosterProblemText(problem));
  s.majorRoster.reserve[teamId] = next;
}
