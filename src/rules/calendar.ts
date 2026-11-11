/** Civil dates are interpreted in the league's game calendar, never the host computer's timezone. */
export interface MonthDay { month: number; day: number }
export type DraftDeadlinePathway = 'ordinary' | 'corporate' | 'foreign-school';
export interface DraftDeadlineRule extends MonthDay { yearOffset: number }

export interface DeclarationCalendarPolicy {
  /** Omitted in existing Japanese profiles and saves. */
  kind?: 'declaration';
  annual: {
    draft: MonthDay;
    developmentAnnouncement: MonthDay;
    reserveSubmission: MonthDay;
    reserveAnnouncement: MonthDay;
    activeDraft: MonthDay;
  };
  holidays: {
    /** The rules of this reference year are repeated, not historical holiday legislation. */
    referenceYear: number;
    fixed: readonly MonthDay[];
    nthWeekday: readonly { month: number; weekday: number; occurrence: number }[];
    sundaySubstitute: boolean;
    betweenNationalHolidays: boolean;
  };
  freeAgency: {
    declarationBusinessDays: number;
    announcementAfterDeadline: number;
    negotiationsAfterAnnouncement: number;
  };
  draftRights: {
    regular: Readonly<Record<DraftDeadlinePathway, DraftDeadlineRule>>;
    development: Readonly<Record<DraftDeadlinePathway, DraftDeadlineRule>>;
    developmentDeadlineVerified: boolean;
  };
  posting: { negotiationDays: number; applicationStart?: MonthDay };
}

/** Sequential July draft and series-relative FA clock. Unsupported Japanese events are absent. */
export interface SequentialCalendarPolicy {
  kind: 'mlb';
  annual: {
    draft: MonthDay;
    draftLastDay: MonthDay;
    firstDayThroughRound: number;
    draftDeadline: MonthDay;
    fortyManProtection: MonthDay;
    expansionDraft: MonthDay;
    rule5: { month: number; weekday: number; occurrence: number };
    internationalOpens: MonthDay;
    internationalCloses: MonthDay;
    internationalIntervalDays: number;
  };
  holidays: DeclarationCalendarPolicy['holidays'];
  freeAgency: {
    afterSeriesDays: number;
    roundOffsets: readonly number[];
    bootstrapOpens: MonthDay;
    afterWinter: 'daily';
  };
}

export type LeagueCalendarPolicy = DeclarationCalendarPolicy | SequentialCalendarPolicy;

/** Pure civil-date helpers for policies; no active league or machine-local timezone. */
export function policyCivilDate(year: number, day: MonthDay): string {
  if (!Number.isSafeInteger(year) || year < 1 || year > 9999 || !Number.isInteger(day.month) || !Number.isInteger(day.day)) throw new Error('Invalid policy calendar date');
  const value = `${String(year).padStart(4, '0')}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`;
  checkedCivilDate(value);
  return value;
}

function checkedCivilDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid policy calendar date');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.toISOString().slice(0, 10) !== value) throw new Error('Invalid policy calendar date');
  return date;
}

export function shiftPolicyDate(value: string, days: number): string {
  const date = checkedCivilDate(value);
  if (!Number.isSafeInteger(days)) throw new Error('Invalid policy calendar offset');
  date.setUTCDate(date.getUTCDate() + days);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) throw new Error('Policy date outside supported range');
  return date.toISOString().slice(0, 10);
}

export function policyWeekdayDate(year: number, rule: { month: number; weekday: number; occurrence: number }): string {
  if (!Number.isInteger(rule.weekday) || rule.weekday < 0 || rule.weekday > 6 || !Number.isInteger(rule.occurrence) || rule.occurrence < 1 || rule.occurrence > 5) throw new Error('Invalid policy weekday');
  const first = checkedCivilDate(policyCivilDate(year, { month: rule.month, day: 1 }));
  return policyCivilDate(year, { month: rule.month, day: 1 + (rule.weekday - first.getUTCDay() + 7) % 7 + 7 * (rule.occurrence - 1) });
}
