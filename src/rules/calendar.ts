/** Civil dates are interpreted in the league's game calendar, never the host computer's timezone. */
export interface MonthDay { month: number; day: number }
export type DraftDeadlinePathway = 'ordinary' | 'corporate' | 'foreign-school';
export interface DraftDeadlineRule extends MonthDay { yearOffset: number }

export interface LeagueCalendarPolicy {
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
