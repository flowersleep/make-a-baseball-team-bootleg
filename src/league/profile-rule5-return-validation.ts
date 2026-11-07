import { validateUSRule5SalaryShare } from '../leagues/us/rule5-return-salary';
import { validProfileCivilDate } from './profile-civil-date';
import { addCalendarDays } from './profile-calendar';
import type { LeagueState } from './state';

/** Optional evidence on old holds is never synthesized. Once a return is recorded, its
 * trial, cleared waiver, choice, fee and salary-share references must agree on reload. */
export function profileRule5ReturnSaveProblem(raw: unknown): string | null {
  try {
    const s = raw as LeagueState;
    if (!s || s.league !== 'mlb' || s.profileMlbRule5Holds === undefined) return null;
    if (!s.profileMlbRule5Holds || typeof s.profileMlbRule5Holds !== 'object' || Array.isArray(s.profileMlbRule5Holds)) return 'Invalid Rule 5 holds';
    const clubs = new Set(s.teams.map(t => t.id));
    for (const [id, hold] of Object.entries(s.profileMlbRule5Holds)) {
      if (!hold || !clubs.has(hold.from) || !clubs.has(hold.to) || !validProfileCivilDate(hold.selectedOn)) return 'Invalid Rule 5 ownership';
      if (hold.originalWeekly !== undefined && (!Number.isFinite(hold.originalWeekly) || hold.originalWeekly < 0)) return 'Invalid selected salary evidence';
      if (hold.trialDates !== undefined && (!Array.isArray(hold.trialDates) || hold.trialDates.length > 15 ||
          new Set(hold.trialDates).size !== hold.trialDates.length || hold.trialDates.some((date, i) =>
            !validProfileCivilDate(date) || date <= hold.selectedOn || date > (s.profileCash?.through ?? '') ||
            i > 0 && date <= hold.trialDates![i - 1]!))) return 'Invalid observed Rule 5 trial';
      const notice = hold.returnNotice;
      if (!notice) {
        if (hold.restrictionEndedOn || hold.salaryShare) return 'Rule 5 return has no notice';
        continue;
      }
      const waiver = s.profileMlbDfa?.find(row => row.id === notice.dfaId);
      if (!waiver?.rule5Return || waiver.playerId !== id || waiver.from !== hold.to || !waiver.resolvedOn ||
          !validProfileCivilDate(notice.offeredOn) || notice.offeredOn !== addCalendarDays(waiver.resolvedOn, 1) ||
          hold.trialDates?.length !== 15 || hold.trialDates.some(date => date >= waiver.designatedOn)) return 'Rule 5 notice contradicts its waiver or trial';
      if (!notice.outcome) {
        if (waiver.status !== 'return-offered' || notice.resolvedOn || notice.by || notice.replacement || hold.restrictionEndedOn || hold.salaryShare) return 'Unresolved Rule 5 return has a result';
        continue;
      }
      if (!['accepted', 'declined'].includes(notice.outcome) || notice.resolvedOn !== notice.offeredOn ||
          hold.restrictionEndedOn !== notice.resolvedOn || !['user', 'cpu'].includes(notice.by ?? '')) return 'Invalid Rule 5 return response';
      if (notice.outcome === 'declined') {
        if (waiver.status !== 'outrighted' || hold.salaryShare) return 'Declined Rule 5 return changed its contract payer';
        continue;
      }
      const share = hold.salaryShare;
      if (!share) return 'Accepted Rule 5 return has no salary share';
      validateUSRule5SalaryShare(share);
      const receipt = s.profileCash?.cash.operations[share.receiptId], payment = receipt?.request;
      if (waiver.status !== 'returned' || waiver.to !== hold.from || share.playerId !== id || share.noticeId !== notice.dfaId ||
          share.originalClub !== hold.from || share.returningClub !== hold.to || share.selectedOn !== hold.selectedOn ||
          share.from !== notice.resolvedOn || receipt?.status !== 'paid' || payment?.kind !== 'payment' ||
          payment.category !== 'rule5-return' || payment.amountCents !== 5_000_000 || payment.fromClubId !== hold.from ||
          payment.toClubId !== hold.to || payment.evidenceRef !== notice.dfaId || payment.date !== notice.resolvedOn) return 'Rule 5 return fee or salary evidence differs';
    }
    return null;
  } catch { return 'Invalid Rule 5 return evidence'; }
}
