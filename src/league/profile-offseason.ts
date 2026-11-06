import { leagueProfile } from '../rules/profile';
import type { LeagueState } from './state';
import type { OffseasonStep } from './offseason';
import { faDate, type FaMarket } from './fa';
import { FA } from './tuning';
import { freeAgencyDates, profileYearDates } from './profile-calendar';
import { applyProfileRetention, recommendedRetentionCuts } from './profile-organization';
import { expireDraftRights, signAgreedDraftRights } from './profile-draft-rights';

/** Fixed-date registration events interrupt the same shared FA market, without moving dates backwards. */
export const PROFILE_OFFSEASON_STEPS: readonly OffseasonStep[] = [
  'board', 'international', 'develop', 'retire', 'military', 'posting', 'draft',
  'freeAgency', 'retentionPlan', 'faBeforeRegistration', 'retention', 'rookieContracts',
  'special', 'faBeforeActiveDraft', 'secondDraft', 'faFinish', 'renew', 'limits',
  'released', 'foreign', 'check', 'camp',
];

export function initializeProfileOffseason(s: LeagueState): void {
  if (!leagueProfile().calendar) return;
  const last = s.postseason.flatMap((series) => series.games).map((game) => game.date).sort().at(-1) ?? s.schedule.at(-1)?.date ?? `${s.year}-10-01`;
  s.profileCalendar ??= { year: s.year, date: last, completed: [] };
  const calendar = s.profileCalendar;
  calendar.seriesEndedOn ??= last;
  calendar.freeAgency ??= freeAgencyDates(calendar.seriesEndedOn!);
}

/** Each skipped offseason day still processes the outstanding legal deadlines. */
export function advanceProfileOffseasonDate(s: LeagueState, date: string): boolean {
  if (!leagueProfile().calendar) return true;
  initializeProfileOffseason(s);
  const calendar = s.profileCalendar!;
  if (date < calendar.date) throw new Error(`Profile calendar cannot reverse: ${calendar.date} -> ${date}`);
  return beginProfileGameDay(s, date);
}

export function prepareProfileOffseasonStep(s: LeagueState, step: OffseasonStep): void {
  if (!leagueProfile().calendar) return;
  const dates = profileYearDates(s.offseason!.year);
  const date = step === 'draft' && !s.offseason?.draft ? dates.draftOn : step === 'retentionPlan' ? dates.reserveDueOn
    : ['retention', 'rookieContracts', 'special'].includes(step) ? dates.reservePublishedOn
      : step === 'secondDraft' ? dates.activeDraftOn : undefined;
  if (date) advanceProfileOffseasonDate(s, date);
}

function boundary(s: LeagueState, step: OffseasonStep): string | undefined {
  const dates = profileYearDates(s.offseason!.year);
  return step === 'freeAgency' ? dates.reserveDueOn
    : step === 'faBeforeRegistration' ? dates.reservePublishedOn
      : step === 'faBeforeActiveDraft' ? dates.activeDraftOn : undefined;
}

export function profileMarketRoundBeforeBoundary(s: LeagueState, market: FaMarket, step: OffseasonStep): boolean {
  if (!leagueProfile().calendar) return true;
  const until = boundary(s, step);
  return !until || faDate(market, FA.rounds[market.round]!) < until;
}

export function advanceProfileMarketRound(s: LeagueState, market: FaMarket, step: OffseasonStep): boolean {
  if (!profileMarketRoundBeforeBoundary(s, market, step)) return false;
  return !leagueProfile().calendar || advanceProfileOffseasonDate(s, faDate(market, FA.rounds[market.round]!));
}

export function runProfileAdministrativeStep(s: LeagueState, step: OffseasonStep): void {
  const year = s.offseason!.year, date = s.profileCalendar!.date;
  for (const team of s.teams.filter((team) => s.rosters[team.id])) {
    const key = `${year}:${team.id}`;
    if (step === 'retentionPlan') {
      const plans = s.profileRetentionPlans ??= {};
      plans[key] ??= { year, teamId: team.id, submittedOn: date, release: team.id === s.user?.teamId ? [] : recommendedRetentionCuts(s, team.id, year) };
    } else if (step === 'retention') {
      applyProfileRetention(s, team.id, year, date, s.profileRetentionPlans?.[key]?.release ?? []);
    } else if (step === 'rookieContracts') {
      signAgreedDraftRights(s, team.id, year, date);
    }
  }
}

/** Fast history has no games; record its explicit reserve and contract dates without inventing activity. */
export function settleProfileBootstrapDraft(s: LeagueState, year: number): void {
  const dates = profileYearDates(year);
  // These are generated administrative actions, never invented games or service days.
  s.profileCalendar = { year, date: dates.developmentPublishedOn, completed: [`draft:${year}`] };
  const development = developmentRenewalPolicy();
  if (development) openProfileDevelopmentRights(s, year, dates.developmentPublishedOn);
  if (dates.postingOpensOn) {
    s.profileCalendar.date = dates.postingOpensOn;
    processProfilePostings(s, dates.postingOpensOn);
  }
  if (development) {
    s.profileCalendar.date = `${year}-${development.automaticReleaseOn}`;
    if (!settleProfileDevelopmentRights(s, year, s.profileCalendar.date)) throw new Error('Unresolved bootstrap development rights');
  }
  s.profileCalendar.date = dates.reservePublishedOn;
  for (const team of s.teams) {
    if (!s.rosters[team.id]) continue;
    applyProfileRetention(s, team.id, year, dates.reservePublishedOn, recommendedRetentionCuts(s, team.id, year));
    signAgreedDraftRights(s, team.id, year, dates.reservePublishedOn);
  }
  expireDraftRights(s, dates.reservePublishedOn);
}

import { beginProfileGameDay } from './profile-game-calendar';

import { developmentRenewalPolicy, openProfileDevelopmentRights, settleProfileDevelopmentRights } from './profile-development-rights';

import { processProfilePostings } from './posting';
