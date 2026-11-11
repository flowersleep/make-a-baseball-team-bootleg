import type { DeclarationCalendarPolicy } from '../calendar';

/** Recurring game template based on 2026. Equinox month/days are deliberately frozen at 2026 values.
 * Development-right deadlines repeat the corresponding regular pathway pending a current primary text.
 * Sources and the explicit assumptions are recorded in docs/NPB-CALENDAR-NOTES.md. */
export const NPB_CALENDAR: DeclarationCalendarPolicy = {
  annual: {
    draft: { month: 10, day: 22 },
    developmentAnnouncement: { month: 10, day: 30 },
    reserveSubmission: { month: 11, day: 30 },
    reserveAnnouncement: { month: 12, day: 2 },
    activeDraft: { month: 12, day: 9 },
  },
  holidays: {
    referenceYear: 2026,
    fixed: [
      { month: 1, day: 1 }, { month: 2, day: 11 }, { month: 2, day: 23 },
      { month: 3, day: 20 }, { month: 4, day: 29 }, { month: 5, day: 3 },
      { month: 5, day: 4 }, { month: 5, day: 5 }, { month: 8, day: 11 },
      { month: 9, day: 23 }, { month: 11, day: 3 }, { month: 11, day: 23 },
    ],
    nthWeekday: [
      { month: 1, weekday: 1, occurrence: 2 },
      { month: 7, weekday: 1, occurrence: 3 },
      { month: 9, weekday: 1, occurrence: 3 },
      { month: 10, weekday: 1, occurrence: 2 },
    ],
    sundaySubstitute: true,
    betweenNationalHolidays: true,
  },
  freeAgency: { declarationBusinessDays: 7, announcementAfterDeadline: 1, negotiationsAfterAnnouncement: 1 },
  draftRights: {
    regular: {
      ordinary: { yearOffset: 1, month: 3, day: 31 },
      corporate: { yearOffset: 1, month: 1, day: 31 },
      'foreign-school': { yearOffset: 1, month: 7, day: 31 },
    },
    development: {
      ordinary: { yearOffset: 1, month: 3, day: 31 },
      corporate: { yearOffset: 1, month: 1, day: 31 },
      'foreign-school': { yearOffset: 1, month: 7, day: 31 },
    },
    developmentDeadlineVerified: false,
  },
  posting: { negotiationDays: 45, applicationStart: { month: 11, day: 1 } },
};
