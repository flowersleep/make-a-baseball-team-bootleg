import { mlbPlanPolicy } from './mlb-draft-policy';
import { policyCivilDate, policyWeekdayDate, shiftPolicyDate, type SequentialCalendarPolicy } from '../calendar';

/** 2026 recurring game template. See the frozen us-amateur-acquisition-proposals evidence,
 * adopted D18/R5-D/I-week/H-date, and CONTINUE (QO and Japanese declaration stages excluded).
 * Month/day reuse is a game assumption, not a claim that future official calendars are fixed. */
export const MLB_CALENDAR: SequentialCalendarPolicy = {
  kind: 'mlb',
  annual: {
    draft: { month: 7, day: 11 }, draftLastDay: { month: 7, day: 12 }, firstDayThroughRound: 4,
    draftDeadline: { month: 7, day: 27 },
    fortyManProtection: { month: 11, day: 18 }, expansionDraft: { month: 11, day: 18 },
    rule5: { month: 12, weekday: 3, occurrence: 2 },
    internationalOpens: { month: 1, day: 15 }, internationalCloses: { month: 12, day: 15 }, internationalIntervalDays: 7,
  },
  holidays: { referenceYear: 2026, fixed: [{ month: 1, day: 1 }, { month: 12, day: 25 }], nthWeekday: [], sundaySubstitute: false, betweenNationalHolidays: false },
  freeAgency: { afterSeriesDays: 6, roundOffsets: [0, 3, 6, 9, 12, 16, 20, 25, 30, 37, 44, 52, 60, 68, 76, 84], bootstrapOpens: { month: 11, day: 9 }, afterWinter: 'daily' },
};

const yearDatesCache = new Map<string, Readonly<Record<'draftOn' | 'draftLastOn' | 'draftDeadline' | 'fortyManDueOn' | 'expansionDraftOn' | 'rule5On' | 'internationalOpensOn' | 'internationalClosesOn', string>>>();
export function mlbYearDates(year: number, policy: SequentialCalendarPolicy = MLB_CALENDAR) {
  const a = policy.annual;
  // The same calendar is consulted for every selection. Key every consumed value,
  // not policy identity, so edited calendars still undergo complete date validation.
  const key = `${year}|${[a.draft, a.draftLastDay, a.draftDeadline, a.fortyManProtection, a.expansionDraft, a.internationalOpens, a.internationalCloses].map(d => `${d.month}:${d.day}`).join('|')}|${a.rule5.month}:${a.rule5.weekday}:${a.rule5.occurrence}`;
  const saved = yearDatesCache.get(key);
  if (saved) return { ...saved };
  const dates = {
    draftOn: policyCivilDate(year, a.draft), draftLastOn: policyCivilDate(year, a.draftLastDay),
    draftDeadline: policyCivilDate(year, a.draftDeadline), fortyManDueOn: policyCivilDate(year, a.fortyManProtection),
    expansionDraftOn: policyCivilDate(year, a.expansionDraft), rule5On: policyWeekdayDate(year, a.rule5),
    internationalOpensOn: policyCivilDate(year, a.internationalOpens), internationalClosesOn: policyCivilDate(year, a.internationalCloses),
  };
  if (yearDatesCache.size >= 256) yearDatesCache.clear();
  yearDatesCache.set(key, dates);
  return { ...dates };
}

/** 2022–26 CBA tender deadline: the Friday before U.S. Thanksgiving. */
export const mlbTenderDate = (year: number) => shiftPolicyDate(policyWeekdayDate(year, { month: 11, weekday: 4, occurrence: 4 }), -6);

export function mlbDraftRoundDate(year: number, round: number, policy: SequentialCalendarPolicy = MLB_CALENDAR, rounds = 20): string {
  if (!Number.isInteger(round) || round < 1 || round > mlbPlanPolicy({ rounds, lotteryPicks: 6 }).rounds) throw new Error('Invalid MLB draft round');
  const dates = mlbYearDates(year, policy);
  return round <= policy.annual.firstDayThroughRound ? dates.draftOn : dates.draftLastOn;
}

/** The final closing session is explicit even when it is not seven days after the preceding session. */
export function mlbInternationalDates(year: number, policy: SequentialCalendarPolicy = MLB_CALENDAR): string[] {
  const { internationalOpensOn: first, internationalClosesOn: last } = mlbYearDates(year, policy), step = policy.annual.internationalIntervalDays;
  if (last < first || !Number.isInteger(step) || step < 1) throw new Error('Invalid MLB international calendar');
  const dates: string[] = [];
  for (let date = first; date < last; date = shiftPolicyDate(date, step)) dates.push(date);
  dates.push(last);
  return dates;
}

export type MlbWinterEvidence = { kind: 'observed'; seriesEndedOn: string } | { kind: 'bootstrap' };
export function mlbFreeAgencyDates(year: number, evidence: MlbWinterEvidence, policy: SequentialCalendarPolicy = MLB_CALENDAR) {
  policyCivilDate(year, { month: 1, day: 1 });
  const f = policy.freeAgency;
  if (!Number.isInteger(f.afterSeriesDays) || f.afterSeriesDays < 1 || !f.roundOffsets.length || f.roundOffsets[0] !== 0 || f.roundOffsets.some((offset, i) => !Number.isInteger(offset) || offset < 0 || i > 0 && offset <= f.roundOffsets[i - 1]!)) throw new Error('Invalid MLB FA calendar');
  if (evidence.kind === 'observed' && (shiftPolicyDate(evidence.seriesEndedOn, 0).slice(0, 4) !== String(year).padStart(4, '0'))) throw new Error('MLB series end does not belong to the completed year');
  const negotiationsOpenOn = evidence.kind === 'observed' ? shiftPolicyDate(evidence.seriesEndedOn, f.afterSeriesDays) : policyCivilDate(year, f.bootstrapOpens);
  const roundDates = f.roundOffsets.map((offset) => shiftPolicyDate(negotiationsOpenOn, offset));
  return { basis: evidence.kind, seriesEndedOn: evidence.kind === 'observed' ? evidence.seriesEndedOn : null, quietThrough: shiftPolicyDate(negotiationsOpenOn, -1), negotiationsOpenOn, roundDates, winterClosesOn: roundDates.at(-1)!, dailyFrom: shiftPolicyDate(roundDates.at(-1)!, 1) };
}
