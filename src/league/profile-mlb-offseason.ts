import type { LeagueState } from './state';
import type { OffseasonStep } from './offseason';
import { mlbFreeAgencyDates, mlbYearDates } from '../rules/profiles/mlb-calendar';
import { beginProfileGameDay } from './profile-game-calendar';
import { prepareProfileRule5 } from './profile-mlb-rule5';

/** Summer recruitment is already complete. November protection/expansion and December Rule 5
 * interrupt one shared winter market instead of replacing it or replaying past negotiation dates. */
export const MLB_OFFSEASON_STEPS: readonly OffseasonStep[] = [
  'board', 'international', 'develop', 'retire', 'freeAgency', 'special',
  'faBeforeActiveDraft', 'secondDraft', 'faFinish', 'renew', 'limits', 'released', 'check', 'camp',
];

export function initializeMlbOffseason(s: LeagueState): void {
  const year = s.offseason?.year ?? s.year;
  const final = (s.history.find((summary) => summary.year === year)?.series ?? s.postseason).filter((series) => series.round === 'ks')
    .flatMap((series) => series.games).map((game) => game.date).sort().at(-1);
  if (!final && s.profileHistory?.kind !== 'fast') throw new Error('MLB offseason needs the actual final-series closing date');
  const dates = mlbFreeAgencyDates(year, s.profileHistory?.kind === 'fast' ? { kind: 'bootstrap' } : { kind: 'observed', seriesEndedOn: final! });
  const calendar = s.profileCalendar ??= { year, date: final ?? dates.negotiationsOpenOn, completed: [] };
  if (calendar.year !== year) throw new Error('MLB offseason calendar belongs to a different season');
  if (calendar.sequentialFreeAgency && JSON.stringify(calendar.sequentialFreeAgency) !== JSON.stringify(dates)) throw new Error('Saved MLB market calendar differs from observed season evidence');
  calendar.sequentialFreeAgency ??= dates;
  if (final) calendar.seriesEndedOn ??= final;
}

export function prepareMlbOffseasonStep(s: LeagueState, step: OffseasonStep): void {
  initializeMlbOffseason(s);
  const calendar = s.profileCalendar!, dates = mlbYearDates(s.offseason!.year);
  const due = step === 'freeAgency' && !s.offseason!.fa && !s.offseason!.faDone ? calendar.sequentialFreeAgency!.negotiationsOpenOn
    : step === 'special' ? dates.expansionDraftOn : step === 'secondDraft' ? dates.rule5On : undefined;
  if (!due) return;
  if (due < calendar.date) throw new Error(`MLB annual event was overtaken: ${calendar.date} -> ${due}`);
  if (beginProfileGameDay(s, due) && step === 'special') prepareProfileRule5(s, s.offseason!.year);
}

export function mlbOffseasonBoundary(s: LeagueState, step: OffseasonStep): string | undefined {
  const dates = mlbYearDates(s.offseason!.year);
  return step === 'freeAgency' ? dates.fortyManDueOn : step === 'faBeforeActiveDraft' ? dates.rule5On : undefined;
}
