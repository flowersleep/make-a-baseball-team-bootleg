import { isFantasyWinter } from './fantasy';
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

/** Early championships can open declarations/negotiations before the fixed rookie draft. Keep one market,
 * stop its pre-draft segment strictly before draft day, then resume the same round after that day's draft. */
const EARLY_PROFILE_OFFSEASON_STEPS: readonly OffseasonStep[] = [
  'board', 'international', 'develop', 'retire', 'military', 'posting', 'freeAgency', 'draft', 'faAfterDraft',
  'retentionPlan', 'faBeforeRegistration', 'retention', 'rookieContracts',
  'special', 'faBeforeActiveDraft', 'secondDraft', 'faFinish', 'renew', 'limits',
  'released', 'foreign', 'check', 'camp',
];

function seasonEndDate(s: LeagueState): string {
  return s.postseason.flatMap((series) => series.games).map((game) => game.date).sort().at(-1) ?? s.schedule.at(-1)?.date ?? `${s.year}-10-01`;
}
function declarationsBeforeDraft(s: LeagueState): boolean {
  const calendar = s.profileCalendar;
  const dates = calendar?.freeAgency ?? freeAgencyDates(calendar?.seriesEndedOn ?? seasonEndDate(s));
  return dates.declarationOpensOn < profileYearDates(s.offseason?.year ?? s.year).draftOn;
}

/** Chosen only from fixed season dates, never from a mutable step, round or draft-completion flag. */
export const profileOffseasonSteps = (s: LeagueState): readonly OffseasonStep[] => {
  const steps = leagueProfile().calendar?.kind === 'mlb' ? MLB_OFFSEASON_STEPS : declarationsBeforeDraft(s) ? EARLY_PROFILE_OFFSEASON_STEPS : PROFILE_OFFSEASON_STEPS;
  if (!isFantasyWinter(s, s.offseason?.year ?? s.year)) return steps;
  // Recruitment and renewal use the normal league rules; redistribute their signed contracts once.
  return steps.flatMap(step => step === 'renew' ? [step, 'fantasy' as const] : [step]);
};

/** Map a v1 numeric cursor by its old meaning; never replay an unprocessed round in the past.
 * The caller preserves/rejects the original save when a chronological checkpoint cannot be recovered. */
export function migrateProfileOffseasonStep(s: LeagueState): { step: number } | { problem: string } {
  const o = s.offseason;
  if (!o) return { step: 0 };
  const steps = profileOffseasonSteps(s);
  if (!Number.isInteger(o.step) || o.step < 0 || o.step > PROFILE_OFFSEASON_STEPS.length) return { problem: 'invalid-offseason-step' };
  if (o.step === PROFILE_OFFSEASON_STEPS.length) return { step: steps.length };
  const dates = s.profileCalendar?.freeAgency ?? freeAgencyDates(s.profileCalendar?.seriesEndedOn ?? seasonEndDate(s));
  const date = s.profileCalendar?.date;
  if (!o.faDone && !o.fa?.closed && date) {
    const offset = o.fa ? FA.rounds[o.fa.round] : 0;
    if (offset === undefined) return { problem: 'invalid-market-round' };
    const due = o.fa ? faDate(o.fa, offset) : dates.negotiationsOpenOn;
    if (date > due) return { problem: 'market-round-already-overtaken' };
    if (!o.fa && date > dates.declarationDeadline) return { problem: 'declaration-window-already-overtaken' };
  }
  let step = PROFILE_OFFSEASON_STEPS[o.step]!;
  if (declarationsBeforeDraft(s)) {
    if (step === 'freeAgency') step = 'faAfterDraft';
    // Before the old draft started, its newly earlier market segment must run first.
    else if (step === 'draft' && !o.draft && !o.fa) step = 'freeAgency';
  }
  return { step: steps.indexOf(step) };
}

export function initializeProfileOffseason(s: LeagueState): void {
  if (!leagueProfile().calendar) return;
  if (leagueProfile().calendar?.kind === 'mlb') { initializeMlbOffseason(s); return; }
  const last = seasonEndDate(s);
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
  if (leagueProfile().calendar?.kind === 'mlb') { prepareMlbOffseasonStep(s, step); return; }
  initializeProfileOffseason(s);
  // A declaration is recorded when the market is prepared, within its existing legal window. New seasons
  // reach its opening day; a migrated still-open window may already be partway through it.
  if ((step === 'freeAgency' || step === 'faAfterDraft') && !s.offseason!.fa && !s.offseason!.faDone) {
    const declaration = s.profileCalendar!.freeAgency!;
    if (s.profileCalendar!.date < declaration.declarationOpensOn) advanceProfileOffseasonDate(s, declaration.declarationOpensOn);
    else if (s.profileCalendar!.date > declaration.declarationDeadline) throw new Error('Profile declaration window has already passed');
    return;
  }
  const dates = profileYearDates(s.offseason!.year);
  const date = step === 'draft' && !s.offseason?.draft ? dates.draftOn : step === 'retentionPlan' ? dates.reserveDueOn
    : ['retention', 'rookieContracts', 'special'].includes(step) ? dates.reservePublishedOn
      : step === 'secondDraft' ? dates.activeDraftOn : undefined;
  if (date) advanceProfileOffseasonDate(s, date);
}

function boundary(s: LeagueState, step: OffseasonStep): string | undefined {
  if (leagueProfile().calendar?.kind === 'mlb') return mlbOffseasonBoundary(s, step);
  const dates = profileYearDates(s.offseason!.year);
  return step === 'freeAgency' && declarationsBeforeDraft(s) ? dates.draftOn
    : step === 'freeAgency' || step === 'faAfterDraft' ? dates.reserveDueOn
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
  if (leagueProfile().calendar?.kind === 'mlb') throw new Error('MLB H1 history does not create live rookie selections or Japanese retention events');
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

import { MLB_OFFSEASON_STEPS, initializeMlbOffseason, prepareMlbOffseasonStep, mlbOffseasonBoundary } from './profile-mlb-offseason';
