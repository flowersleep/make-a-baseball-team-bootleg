import { processProfileRule5Returns } from './profile-rule5-return';
import { createMlbLedgerValidationBatch } from './profile-mlb-draft-ledger';
import type { LeagueState } from './state';
import { mlbYearDates } from '../rules/profiles/mlb-calendar';
import { aiDraftChoice, makePick, openProfileCalendarDraft, renewControlledMlbContracts, type DraftScoutingSnapshot } from './offseason';
import { mlbRookieBonusDecision, prepareMlbDraftPlan, runMlbDraft, updateMlbUnsignedAcademics } from './profile-mlb-draft';
import { processMlbCpuDraftAgreements } from './profile-mlb-draft-rights';
import { processAgreedDraftRights } from './profile-draft-rights';
import { settleProfileDraftPools } from './profile-mlb-draft-cash';
import { runProfileInternational } from './profile-mlb-international';
import { reviewProfileMlbOpeningRoster } from './profile-mlb-game-roster';
import { reviewProfileMlbTenders } from './profile-mlb-tender';

/** July interruption within the same common daily loop. History generates only an evidence-bearing
 * lottery plan; H1 players/contracts are retained. Live drafts preserve their two separate civil dates. */
export function runMlbCalendarDraft(s: LeagueState, date: string): boolean {
  const calendar = s.profileCalendar ??= { year: s.year, date, completed: [] };
  if (s.pending) return false;
  renewControlledMlbContracts(s, date);
  if (s.profileHistory?.kind === 'fast') return true;
  const dates = mlbYearDates(s.year), key = `draft:${s.year}`;
  if (s.profileHistory?.kind === 'simulated') {
    if (date >= dates.draftOn && !calendar.completed.includes(key)) {
      // The first recorded year has no actual previous standings. Never label an estimated lottery as actual.
      if (s.history.some((summary) => summary.year === s.year - 1)) prepareMlbDraftPlan(s, s.year);
      else calendar.completed.push(`draft-history-unavailable:${s.year}`);
      calendar.completed.push(key);
    }
    return true;
  }
  if (!processProfileRule5Returns(s, date)) return false;
  reviewProfileMlbTenders(s, date);
  reviewProfileMlbOpeningRoster(s, date);
  runProfileInternational(s, date);
  updateMlbUnsignedAcademics(s, date);
  settleProfileDraftPools(s, date);
  if (date >= dates.draftOn && !calendar.completed.includes(key)) {
    calendar.draft ??= openProfileCalendarDraft(s, s.year);
    const draft = calendar.draft;
    if (!draft.sequential || draft.year !== s.year) throw new Error('Sequential calendar draft does not match its year');
    const scouting: DraftScoutingSnapshot = new Map(), ledgerBatch = createMlbLedgerValidationBatch();
    const result = runMlbDraft(s, draft, {
      choose: (teamId, eligible, key) => aiDraftChoice(s, { ...draft, pool: eligible }, teamId, draft.next + 1, key, scouting),
      commit: (player) => makePick(s, draft, player, ledgerBatch),
      bonuses: () => mlbRookieBonusDecision(s, draft),
    });
    if (result === 'wait') return false;
    if (result === 'done') calendar.completed.push(key);
  }
  processMlbCpuDraftAgreements(s, date);
  processAgreedDraftRights(s, date);
  settleProfileDraftPools(s, date);
  return true;
}
