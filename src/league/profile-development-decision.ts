import messages from '../i18n/profiles/development-rights.json';
import { getDisplayLocale as getLocale } from '../i18n';
import type { PlayerId } from '../model/types';
import type { Decision, LeagueState } from './state';
import { keepValue } from './players';
import { profileCalendarDate } from './profile-calendar';
import { profilePlannedPayroll, profilePayrollBudget, profileSigningRoom } from './profile-organization';
import { developmentOfferProblem, pendingProfileDevelopmentRights, reviewProfileDevelopmentRight, setProfileDevelopmentOffer, suggestedDevelopmentOffer } from './profile-development-rights';

export interface DevelopmentRightsInput {
  kind: 'developmentRights';
  /** Every displayed player needs an explicit offer or null (reviewed with no proposal). */
  offers: Record<PlayerId, { kind: 'registered' | 'development'; annual: number } | null>;
}
export function developmentRightsText(key: keyof typeof messages): string { return messages[key][getLocale()]; }
export function profileDevelopmentDecision(s: LeagueState, year: number): Extract<Decision, { kind: 'developmentRights' }> | null {
  const ids = pendingProfileDevelopmentRights(s, year).filter((row) => !row.userReviewedOn).map((row) => row.id);
  return s.user && ids.length ? { kind: 'developmentRights', year, ids } : null;
}

export function checkDevelopmentRightsInput(s: LeagueState, d: Extract<Decision, { kind: 'developmentRights' }>, input: DevelopmentRightsInput): string | null {
  const user = s.user, date = profileCalendarDate(s);
  if (!user || new Set(d.ids).size !== d.ids.length || Object.keys(input.offers).length !== d.ids.length || d.ids.some((id) => !Object.hasOwn(input.offers, id))) return developmentRightsText('reviewAll');
  const rights = pendingProfileDevelopmentRights(s, d.year);
  let registered = 0, pay = 0;
  const offered: PlayerId[] = [];
  for (const id of d.ids) {
    const right = rights.find((row) => row.id === id), offer = input.offers[id];
    if (!right || date < right.openedOn || date > right.automaticOn) return developmentRightsText('unavailable');
    if (offer === null) continue;
    if (!offer || !['registered', 'development'].includes(offer.kind)) return developmentRightsText('terms');
    const problem = developmentOfferProblem(s, right, { ...offer, teamId: user.teamId, offeredOn: date });
    if (problem) return developmentRightsText(problem === 'budget' ? 'budget' : problem === 'roster' ? 'roster' : 'terms');
    registered += Number(offer.kind === 'registered'); pay += offer.annual; offered.push(id);
  }
  if (registered > profileSigningRoom(s, user.teamId, d.year, true)) return developmentRightsText('roster');
  if (offered.length && profilePlannedPayroll(s, user.teamId, d.year + 1, offered) + pay > profilePayrollBudget(s, user.teamId)) return developmentRightsText('budget');
  return null;
}

/** Validate the whole batch before any saved proposal/review changes; no binding acceptance happens here. */
export function resolveDevelopmentRightsInput(s: LeagueState, d: Extract<Decision, { kind: 'developmentRights' }>, input: DevelopmentRightsInput): void {
  const problem = checkDevelopmentRightsInput(s, d, input);
  if (problem) throw new Error(problem);
  const date = profileCalendarDate(s), user = s.user!;
  for (const id of d.ids) {
    const right = pendingProfileDevelopmentRights(s, d.year).find((row) => row.id === id)!, offer = input.offers[id];
    setProfileDevelopmentOffer(s, right, offer ? { ...offer, teamId: user.teamId, offeredOn: date } : null);
    reviewProfileDevelopmentRight(s, right, date);
  }
}

/** Called only when the user requests the original game's recommendation/auto decision. Pure until submitted. */
export function autoDevelopmentRightsInput(s: LeagueState, d: Extract<Decision, { kind: 'developmentRights' }>): DevelopmentRightsInput {
  const input: DevelopmentRightsInput = { kind: 'developmentRights', offers: Object.fromEntries(d.ids.map((id) => [id, null])) };
  if (!s.user) return input;
  for (const id of [...d.ids].sort((a, b) => keepValue(s.players[b]!, d.year + 1) - keepValue(s.players[a]!, d.year + 1) || a.localeCompare(b))) {
    const right = pendingProfileDevelopmentRights(s, d.year).find((row) => row.id === id);
    if (!right) continue;
    const offer = suggestedDevelopmentOffer(s, right, s.user.teamId, profileCalendarDate(s));
    if (!offer) continue;
    input.offers[id] = { kind: offer.kind, annual: offer.annual };
    if (checkDevelopmentRightsInput(s, d, input)) input.offers[id] = null;
  }
  return input;
}
