import { assessUSAcademicDraft, type USAcademicRecord } from '../leagues/us/academic-records';
import type { USEntryEligibility } from '../leagues/us/entry-eligibility';

interface Assessment {
  date: string; birthday: string; record: USAcademicRecord; prior: USEntryEligibility; eligible: boolean;
}
const assessments = new WeakMap<USAcademicRecord, Assessment>();

/** The same unsigned candidate is displayed and considered by many clubs on one
 * draft date. Observe every input scalar, including edits; ownership/consent remain
 * the caller's live checks. No assessment or cache marker enters the saved game. */
export function profileAcademicEligible(record: USAcademicRecord, prior: USEntryEligibility, birthday: string, date: string): boolean {
  const saved = assessments.get(record), old = saved?.record, before = saved?.prior;
  if (saved && old && before && saved.date === date && saved.birthday === birthday &&
      old.version === record.version && old.basis === record.basis && old.playerId === record.playerId &&
      old.createdYear === record.createdYear && old.initialYearsRemaining === record.initialYearsRemaining &&
      old.initialQualification === record.initialQualification && old.intendsCollege === record.intendsCollege &&
      !!old.enrollment === !!record.enrollment && old.enrollment?.date === record.enrollment?.date && old.enrollment?.basis === record.enrollment?.basis &&
      before.version === prior.version && before.basis === prior.basis && before.residency === prior.residency &&
      before.academic === prior.academic && before.assessedOn === prior.assessedOn) return saved.eligible;
  const eligible = assessUSAcademicDraft(record, prior, birthday, date).eligible;
  assessments.set(record, { date, birthday, record: { ...record, enrollment: record.enrollment ? { ...record.enrollment } : null }, prior: { ...prior }, eligible });
  return eligible;
}
