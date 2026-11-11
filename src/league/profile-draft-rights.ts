import type { MlbLedgerValidationBatch } from './profile-mlb-draft-ledger';
import { k as __i18n_k } from '../i18n';
import type { Player, PlayerId, TeamId } from '../model/types';
import type { DraftDeadlinePathway } from '../rules/calendar';
import { leagueProfile } from '../rules/profile';
import { farmLevel } from './farm';
import { rookieContract } from './contracts';
import { addCalendarDays, draftRightDeadline, profileCalendarDate, profileYearDates } from './profile-calendar';
import { profilePlannedPayroll, profilePayrollBudget, profileSigningRoom } from './profile-organization';
import type { DraftSlot, DraftState, LeagueState } from './state';

export interface ProfileDraftRight {
  system?: 'mlb';
  ledgerPickId?: string;
  response?: { on: string; offered: number; asked: number; result: 'signed' | 'counter' | 'refused'; counter?: number };
  history?: { teamId: TeamId; draftYear: number; selectedOn: string; expiresOn: string; state: 'held' | 'signed' | 'expired'; bonus: number; refusedOn?: string }[];
  id: PlayerId;
  teamId: TeamId;
  draftYear: number;
  selectedOn: string;
  overall: number;
  round: number;
  kind: 'registered' | 'development';
  pathway: DraftDeadlinePathway;
  expiresOn: string;
  state: 'held' | 'signed' | 'expired';
  bonus: number;
  agreedBonus?: number;
  refusedOn?: string;
  signedOn?: string;
}

export const heldDraftRights = (s: LeagueState, teamId: TeamId, year: number) => Object.values(s.profileDraftRights ?? {}).filter((right) => right.teamId === teamId && right.draftYear === year && right.state === 'held').sort((a, b) => a.overall - b.overall || a.id.localeCompare(b.id));

export function draftRightActionDate(s: LeagueState): string {
  const date = profileCalendarDate(s), through = s.profileCash?.through;
  return through && date <= through ? addCalendarDays(through, 1) : date;
}

/** Selection changes negotiation rights only: no contract, roster, salary or service credit. */
export function recordDraftRight(s: LeagueState, d: DraftState, p: Player, slot: DraftSlot, bonus: number, batch?: MlbLedgerValidationBatch): void {
  if (d.sequential) { recordMlbDraftRight(s, d, p, slot, bonus, batch); return; }
  if (!leagueProfile().draftPolicy || !leagueProfile().calendar) throw new Error('Draft rights need explicit draft and calendar policies');
  if (s.profileDraftRights?.[p.id]) throw new Error('Draft rights already exist for this prospect');
  if (p.teamId || p.contract) throw new Error('Cannot draft a contracted player');
  const pathway: DraftDeadlinePathway = p.origin.entryCategory === 'corporate' ? 'corporate' : 'ordinary';
  const right: ProfileDraftRight = { id: p.id, teamId: slot.teamId, draftYear: d.year, selectedOn: profileYearDates(d.year).draftOn, overall: d.next + 1, round: slot.round ?? 1, kind: slot.development ? 'development' : 'registered', pathway, expiresOn: draftRightDeadline(d.year, pathway, !!slot.development), state: 'held', bonus };
  if (slot.teamId !== s.user?.teamId || slot.development) right.agreedBonus = bonus;
  (s.profileDraftRights ??= {})[p.id] = right;
}

/** Both automatic and manually retried rookie contracts start at the same reserve-publication event. */
export const draftRightContractOpensOn = (right: Pick<ProfileDraftRight, 'draftYear'> & Partial<Pick<ProfileDraftRight, 'system' | 'selectedOn'>>) => {
  if (right.system === 'mlb') { if (!right.selectedOn) throw new Error('MLB right needs its actual selection date'); return right.selectedOn; }
  return profileYearDates(right.draftYear).reservePublishedOn;
};

export function draftRightSigningProblem(s: LeagueState, right: ProfileDraftRight, date: string): string | null {
  if (right.system === 'mlb') return mlbDraftRightSigningProblem(s, right, date);
  if (right.state !== 'held' || date < right.selectedOn || date > right.expiresOn) return 'rights';
  if (date < draftRightContractOpensOn(right)) return 'notOpen';
  const p = s.players[right.id];
  if (!p || p.teamId || p.contract || right.agreedBonus === undefined || right.refusedOn) return 'agreement';
  if (right.kind === 'registered' && profileSigningRoom(s, right.teamId, right.draftYear, true) < 1) return 'roster';
  const contract = rookieContract(right.teamId, right.draftYear + 1, right.agreedBonus, right.kind === 'development');
  if (profilePlannedPayroll(s, right.teamId, right.draftYear + 1) + contract.salaries[0]!.amount > profilePayrollBudget(s, right.teamId)) return 'payroll';
  if (right.teamId === s.user?.teamId && s.user.fund < right.agreedBonus) return 'fund';
  return null;
}

/** All checks precede mutation. A held right is never abandoned merely because there is no slot today. */
export function signDraftRight(s: LeagueState, right: ProfileDraftRight, date: string, forecasts?: MlbDraftPayrollCache): boolean {
  if (right.system === 'mlb') return signMlbDraftRight(s, right, date, forecasts);
  if (draftRightSigningProblem(s, right, date)) return false;
  const p = s.players[right.id]!;
  p.status = 'active'; p.teamId = right.teamId;
  p.contract = rookieContract(right.teamId, right.draftYear + 1, right.agreedBonus!, right.kind === 'development');
  s.rosters[right.teamId]![farmLevel().rosterKey].push(p.id);
  right.state = 'signed'; right.signedOn = date;
  if (right.kind === 'development') noteProfileDevelopmentStart(s, p, date, right.draftYear + 1);
  if (right.teamId === s.user?.teamId) {
    s.user.fund -= right.agreedBonus!;
    s.user.ledger.push({ year: right.draftYear, label: __i18n_k('league.userclub.resolveAnnual.label.b640149f', { name: p.name }), amount: -right.agreedBonus! });
  }
  return true;
}

export function expireDraftRights(s: LeagueState, date: string): void {
  const expired = Object.values(s.profileDraftRights ?? {}).filter(right => right.state === 'held' && date > right.expiresOn);
  if (expired.some(right => right.ledgerPickId)) {
    if (!s.profileMlbDraftLedger) throw new Error('The expired MLB selection has no draft ledger');
    s.profileMlbDraftLedger = expireMlbLedgerSelections(s.profileMlbDraftLedger, date);
  }
  for (const right of expired) right.state = 'expired';
}

export function signAgreedDraftRights(s: LeagueState, teamId: TeamId, year: number, date: string): void {
  for (const right of heldDraftRights(s, teamId, year)) signDraftRight(s, right, date);
}

import { noteProfileDevelopmentStart } from './profile-development-rights';

/** Retry agreed but unregistered contracts while their rights are valid; one pass over saved rights per date. */
export function processAgreedDraftRights(s: LeagueState, date: string): void {
  if (!leagueProfile().calendar || !leagueProfile().draftPolicy) return;
  const ready = Object.values(s.profileDraftRights ?? {}).filter((right) => right.state === 'held' && right.agreedBonus !== undefined && !right.refusedOn && date >= draftRightContractOpensOn(right) && date <= right.expiresOn)
    .sort((a, b) => a.draftYear - b.draftYear || a.teamId.localeCompare(b.teamId) || a.overall - b.overall || a.id.localeCompare(b.id));
  const forecasts: MlbDraftPayrollCache | undefined = leagueProfile().serviceArbitration ? createMlbDraftPayrollCache() : undefined;
  for (const right of ready) signDraftRight(s, right, date, forecasts);
}

import { createMlbDraftPayrollCache, recordMlbDraftRight, mlbDraftRightSigningProblem, signMlbDraftRight, type MlbDraftPayrollCache } from './profile-mlb-draft-rights';
import { expireMlbLedgerSelections } from './profile-mlb-draft-ledger';
