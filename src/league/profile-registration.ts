import {careerScenario} from './league-scenario-effects';
import messages from '../i18n/profiles/registration.json';
import { getDisplayLocale as getLocale } from '../i18n';
import type { Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile, minimumSalaryFor } from '../rules/profile';
import { rulesFor } from '../rules/history';
import { offRoster } from './injuries';
import { isForeign, isPitcher } from './players';
import { hasBenefits, isDevelopment, orgPlayers, registeredIds, type LeagueState } from './state';
import { pendingProfileWaiver } from './profile-waivers';
import { profileDomesticFaReserved } from './profile-free-agency';
import { pendingMlbDfa } from './profile-mlb-dfa';

export type RegistrationScope = 'registered' | 'game' | 'candidates';
export interface RegistrationProblem { kind: keyof typeof messages; values?: Record<string, string | number> }
export const profileRegistration = () => leagueProfile().registration;
/** Retained ownership alone does not authorize game participation or training. */
export function profileActivityBlocked(s: LeagueState, id: PlayerId): boolean {
  const p = s.players[id];
  return pendingProfileWaiver(s, id) || pendingMlbDfa(s, id) || !!(profileRegistration() && p && profileDomesticFaReserved(p));
}

/** Snapshot only for a synchronous accounting pass that cannot resolve transactions. */
export function profileActivityCheck(s: LeagueState): (id: PlayerId) => boolean {
  if (s.league !== 'mlb') return id => profileActivityBlocked(s, id);
  const profile = leagueProfile();
  const blocked = new Set(s.profileMlbDfa?.filter(row => row.status === 'pending' || row.status === 'return-offered').map(row => row.playerId));
  if (profile.waivers) for (const row of s.waivers ?? []) if (row.profile) blocked.add(row.id);
  return profile.registration
    ? id => blocked.has(id) || !!(s.players[id] && profileDomesticFaReserved(s.players[id]!))
    : id => blocked.has(id);
}
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
export const registrationDate = (s: LeagueState) => (profileRegistration() ? s.profileCalendar?.date : undefined) ?? (s.phase === 'postseason' ? s.bracket?.live.map((x) => x.date).sort()[0] : undefined) ?? s.schedule[s.next]?.date ?? s.schedule.at(-1)?.date ?? `${s.year}-03-01`;
/** Qualification is made effective next season, not retroactively on the day it was earned. */
export const countsAsRegistrationForeign = (s: LeagueState, p: Player, year = s.year) => isForeign(p) && !(profileRegistration()?.foreign.domesticAfterSeasons !== undefined && p.service.foreignDomesticFrom !== undefined && year >= p.service.foreignDomesticFrom);

export function registrationProblemText(problem: RegistrationProblem, saved = false): string {
  let text: string = messages[problem.kind][saved ? 'ko' : getLocale()];
  for (const [key, value] of Object.entries(problem.values ?? {})) text = text.replaceAll(`{${key}}`, String(value));
  return text;
}

/** A date check independent of user/manual mode, used by the CPU and emergency replacements too. */
export function registrationAvailable(s: LeagueState, id: PlayerId, date: string): boolean {
  const p = s.players[id];
  if (!p || p.status !== 'active' || isDevelopment(p) || offRoster(s, id) || profileActivityBlocked(s, id)) return false;
  const policy = profileRegistration();
  return !policy || !s.demoted?.[id] || date >= addDays(s.demoted[id]!, policy.deregistrationDays);
}

export function profileRosterProblem(s: LeagueState, teamId: TeamId, ids: readonly PlayerId[], scope: RegistrationScope, date = registrationDate(s), vetted = false, size?: number): RegistrationProblem | null {
  const policy = profileRegistration();
  if (!policy) return null;
  if (new Set(ids).size !== ids.length || ids.some((id) => !s.players[id] || s.players[id]!.teamId !== teamId || isDevelopment(s.players[id]!) || s.players[id]!.status !== 'active')) return { kind: 'invalid' };
  const max = size ?? (scope === 'candidates' ? policy.postseason.championshipRegistered : scope === 'game' ? rulesFor(s.year).firstTeam.active : rulesFor(s.year).firstTeam.registered);
  if (ids.length > max) return { kind: 'size', values: { max } };
  if (ids.some((id) => profileActivityBlocked(s, id))) return { kind: 'unavailable' };
  // Championship candidates are not an active registration list. Today's game list is checked separately.
  if (scope === 'candidates') return null;
  if (!vetted && ids.some((id) => !registrationAvailable(s, id, date))) {
    const id = ids.find((id) => s.demoted?.[id] && date < addDays(s.demoted[id]!, policy.deregistrationDays));
    return id ? { kind: 'demoted', values: { until: addDays(s.demoted![id]!, policy.deregistrationDays) } } : { kind: 'unavailable' };
  }
  const foreign = ids.map((id) => s.players[id]!).filter((p) => countsAsRegistrationForeign(s, p));
  const usualForeignMax = scope === 'game' ? policy.foreign.game : hasBenefits(s, teamId) ? policy.foreign.expansionRegistered : policy.foreign.registered;
  const foreignMax = Math.min(usualForeignMax,teamId===s.user?.teamId?careerScenario(s)?.mods.foreignMax??Infinity:Infinity);
  if (foreign.length > foreignMax) return { kind: 'foreign', values: { max: foreignMax } };
  const roleMax = scope === 'game' ? policy.foreign.gamePerRole : policy.foreign.registeredPerRole;
  const pitchers = foreign.filter(isPitcher).length;
  if (Math.max(pitchers, foreign.length - pitchers) > roleMax) return { kind: 'foreignRole', values: { max: roleMax } };
  return null;
}

/** A deterministic admission filter. Callers pass a ranked list and may then fill from lower choices. */
export function filterProfileRoster(s: LeagueState, teamId: TeamId, ids: readonly PlayerId[], scope: RegistrationScope, date = registrationDate(s), vetted = false, size?: number): PlayerId[] {
  if (!profileRegistration()) return [...ids];
  const chosen: PlayerId[] = [];
  for (const id of ids) if (!chosen.includes(id) && !profileRosterProblem(s, teamId, [...chosen, id], scope, date, vetted, size)) chosen.push(id);
  return chosen;
}

/** Call before replacing the registered first team, never for selecting a daily game list. */
export function noteProfileDemotions(s: LeagueState, teamId: TeamId, nextIds: readonly PlayerId[], date: string) {
  if (!profileRegistration()) return;
  for (const id of s.rosters[teamId]?.active ?? []) if (!nextIds.includes(id)) (s.demoted ??= {})[id] = date;
}

/** Legal ownership room, bounded by the ordinary roster even when foreign ownership is unlimited. */
export function foreignOwnershipRoom(s: LeagueState, teamId: TeamId, year = s.year, except?: PlayerId): number | undefined {
  const policy = profileRegistration();
  if (!policy) return undefined;
  const registered = registeredIds(s, teamId).filter((id) => id !== except);
  const organizationRoom = Math.max(0, rulesFor(year).rosterLimit - registered.length);
  const foreignCount = orgPlayers(s, teamId).filter((p) => p.id !== except && countsAsRegistrationForeign(s, p, year) && !isDevelopment(p)).length;
  const maximum=Math.min(policy.foreign.ownershipLimit??Infinity,teamId===s.user?.teamId?careerScenario(s)?.mods.foreignMax??Infinity:Infinity);
  return Math.min(organizationRoom,Math.max(0,maximum-foreignCount));
}

export function profileDevelopmentProblem(s: LeagueState, teamId: TeamId, date: string): RegistrationProblem | null {
  const policy = profileRegistration();
  if (!policy) return null;
  const year = Number(date.slice(0, 4));
  const from = `${year}-${policy.development.registerFrom}`, through = `${year}-${policy.development.registerThrough}`;
  if (date < from || date > through) return { kind: 'developmentWindow', values: { from, through } };
  const max = rulesFor(year).rosterLimit;
  return registeredIds(s, teamId).length >= max ? { kind: 'organization', values: { max } } : null;
}

/** Promoting a development contract preserves its agreed pay, raising only a below-minimum amount. */
export function promoteProfileDevelopment(s: LeagueState, p: Player, year = s.year) {
  if (!profileRegistration() || !p.contract) return;
  if(s.user?.leagueScenario&&p.teamId===s.user.teamId&&p.contract.kind==='development'){
    const ids=s.user.leagueScenario.developmentPlayers??=[];if(!ids.includes(p.id))ids.push(p.id);
  }
  p.contract.kind = isForeign(p) ? 'foreign' : 'standard';
  const salary = p.contract.salaries.find((row) => row.season === year);
  if (salary) salary.amount = Math.max(salary.amount, minimumSalaryFor(year));
  else p.contract.salaries.push({ season: year, amount: minimumSalaryFor(year) });
}

/** Losing club membership after the cutoff cannot be undone by re-signing with that club. */
export function revokeProfilePostEligibility(s: LeagueState, id: PlayerId, teamId: TeamId | null) {
  if (!profileRegistration() || !teamId || s.postEntry?.year !== s.year) return;
  for (const kind of ['domestic', 'foreign'] as const) {
    const list = s.postEntry[kind]?.[teamId];
    if (list) s.postEntry[kind]![teamId] = list.filter((player) => player !== id);
  }
}
