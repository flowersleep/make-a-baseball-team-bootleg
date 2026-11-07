import { draftContracts } from '../draftroom';
import { invalidateMajorOwnership } from './profile-ownership-scope';
import { k as message } from '../i18n';
import type { Player, TeamId } from '../model/types';
import { leagueProfile } from '../rules/profile';
import { mlbYearDates } from '../rules/profiles/mlb-calendar';
import { addCalendarDays } from './profile-calendar';
import { usAmateurLastSigningDate } from '../leagues/us/amateur-deadlines';
import { assessUSAcademicDraft } from '../leagues/us/academic-records';
import type { DraftSlot, DraftState, LeagueState } from './state';
import { orgIds } from './state';
import { projectProfileMajorPayroll } from './profile-major-payroll';
import type { ProfileDraftRight } from './profile-draft-rights';
import { createProfileMinorSigning } from './profile-service-contracts';
import { selectMlbLedgerPick, createMlbLedgerValidationBatch, type MlbLedgerValidationBatch } from './profile-mlb-draft-ledger';
import { recordProfileDraftSigning } from './profile-mlb-draft-cash';
import { mlbRookieReplacement, mlbWeakestReplaceableMinor, releaseMlbRookieReplacement } from './profile-mlb-draft-roster';
import { syncProfileCashMirror } from './profile-cash-state';
import { PROFILE_CASH_CENTS_PER_NATIVE, profileCashToNative, profileNativeToCashCents } from './profile-cash-book';
import { profileMlbCpuAcquisitionCash } from './profile-mlb-roster-cash';
import { keepValue } from './players';

/** Selection is a negotiation right. It does not confer 40-man status, a salary or July activity. */
export function recordMlbDraftRight(s: LeagueState, d: DraftState, p: Player, slot: DraftSlot, bonus: number, batch?: MlbLedgerValidationBatch): void {
  const previous = s.profileDraftRights?.[p.id], row = s.profileAmateurs?.prospects[p.id];
  if (!d.sequential || !row?.academic || !p.origin.entryEligibility || p.teamId || p.contract || !slot.scheduledOn || slot.round === undefined) throw new Error('Incomplete MLB draft right');
  if (previous && previous.state !== 'expired') throw new Error('An unexpired draft right already exists');
  const assessed = assessUSAcademicDraft(row.academic, p.origin.entryEligibility, p.birthday, slot.scheduledOn);
  if (!assessed.eligible || row.priorSelectingClubs.includes(slot.teamId) && !row.consentedClubs.includes(slot.teamId)) throw new Error('Ineligible MLB draft selection');
  const expiresOn = usAmateurLastSigningDate({ selected: true, collegeEligibilityExhausted: assessed.yearsRemaining === 0, ordinaryDeadline: mlbYearDates(d.year).draftDeadline, nextDraftDate: mlbYearDates(d.year + 1).draftOn, ineligibleFrom: null });
  const history = previous ? [...(previous.history ?? []), { teamId: previous.teamId, draftYear: previous.draftYear, selectedOn: previous.selectedOn, expiresOn: previous.expiresOn, state: previous.state, bonus: previous.bonus, ...(previous.refusedOn ? { refusedOn: previous.refusedOn } : {}) }] : undefined;
  const right: ProfileDraftRight = { system: 'mlb', id: p.id, teamId: slot.teamId, draftYear: d.year, selectedOn: slot.scheduledOn, overall: d.next + 1, round: slot.round,
    kind: 'registered', pathway: 'ordinary', expiresOn, state: 'held', bonus, ...(history ? { history } : {}),
    ...(slot.ledgerPickId ? { ledgerPickId: slot.ledgerPickId } : {}) };
  if (slot.ledgerPickId && s.profileMlbDraftLedger) {
    s.profileMlbDraftLedger = selectMlbLedgerPick(s.profileMlbDraftLedger, slot.ledgerPickId,
      { playerId: p.id, selectedOn: right.selectedOn, expiresOn }, batch);
  } else if (s.profileCash && !s.profileHistory) throw new Error('The live MLB selection has no draft ledger');
  (s.profileDraftRights ??= {})[p.id] = right;
  if (!row.priorSelectingClubs.includes(slot.teamId)) row.priorSelectingClubs.push(slot.teamId);
  p.origin.entryEligibility = assessed.eligibility;
  p.origin.draftYear = d.year;
}

interface DraftPayroll {
  minorCents: number;
  byPlayer: Map<string, number>;
}
/** One synchronous batch on one civil date. Each signing updates the signing club's minor commitments. */
export interface MlbDraftPayrollCache {
  payroll: Map<TeamId, DraftPayroll>;
  owned?: Map<TeamId, Player[]>;
  weakest: Map<TeamId, Player | undefined>;
  cash: Map<TeamId, number | undefined>;
  counts: Map<TeamId, number>;
  ledger: MlbLedgerValidationBatch;
}
export function createMlbDraftPayrollCache(): MlbDraftPayrollCache {
  return { payroll: new Map(), weakest: new Map(), cash: new Map(), counts: new Map(), ledger: createMlbLedgerValidationBatch() };
}
function draftAcquisitionCash(s: LeagueState, teamId: TeamId, date: string, forecasts?: MlbDraftPayrollCache): number | undefined {
  if (!forecasts) return profileMlbCpuAcquisitionCash(s, teamId, date);
  if (!forecasts.cash.has(teamId)) forecasts.cash.set(teamId, profileMlbCpuAcquisitionCash(s, teamId, date));
  return forecasts.cash.get(teamId);
}
function draftOrganizationSize(s: LeagueState, teamId: TeamId, forecasts?: MlbDraftPayrollCache): number {
  const cached = forecasts?.counts.get(teamId);
  if (cached !== undefined) return cached;
  const count = orgIds(s, teamId).length;
  forecasts?.counts.set(teamId, count);
  return count;
}
/** Lazy: dates with no payable rights must not scan the entire historical population. */
function draftPayrollPlayers(s: LeagueState, teamId: TeamId, forecasts?: MlbDraftPayrollCache): Player[] | undefined {
  if (!forecasts) return undefined;
  if (!forecasts.owned) {
    forecasts.owned = new Map();
    for (const id of Object.keys(s.players)) {
      const p = s.players[id]!;
      if (!p.teamId || p.status !== 'active') continue;
      const club = forecasts.owned.get(p.teamId);
      if (club) club.push(p); else forecasts.owned.set(p.teamId, [p]);
    }
  }
  return forecasts.owned.get(teamId) ?? [];
}
function draftReplacement(s: LeagueState, teamId: TeamId, rookie: Player | undefined, year: number, forecasts?: MlbDraftPayrollCache): Player | undefined {
  if (!forecasts) return mlbRookieReplacement(s, teamId, rookie, year);
  if (!forecasts.weakest.has(teamId)) forecasts.weakest.set(teamId, mlbWeakestReplaceableMinor(s, teamId, year));
  const weakest = forecasts.weakest.get(teamId);
  return weakest && rookie && keepValue(weakest, year) < keepValue(rookie, year) ? weakest : undefined;
}

/** M-budget keeps minor projections separate from major commitments, including non-guaranteed split pay. */
export function mlbDraftRightSigningProblem(s: LeagueState, right: ProfileDraftRight, date: string, replacement?: Player, forecasts?: MlbDraftPayrollCache): string | null {
  if (right.system !== 'mlb' || right.state !== 'held' || date < right.selectedOn || date > right.expiresOn) return 'rights';
  const p = s.players[right.id], roster = s.rosters[right.teamId], major = leagueProfile().majorRoster;
  if (!p || !roster || p.teamId || p.contract || right.agreedBonus === undefined || !Number.isFinite(right.agreedBonus) || right.agreedBonus < 0 || right.refusedOn) return 'agreement';
  if (s.profileCash && (Math.round(right.agreedBonus * 1_000) / 1_000 !== right.agreedBonus ||
      date !== (s.profileCash.through ? addCalendarDays(s.profileCash.through, 1) : s.profileCash.openedOn))) return 'agreement';
  if (!major) throw new Error('MLB signing requires an organization policy');
  const full = draftOrganizationSize(s, right.teamId, forecasts) >= major.organizationLimit;
  if (full && !replacement) return 'roster';
  const projection = createProfileMinorSigning(s, p, right.teamId, date, right.agreedBonus);
  const minorBudget = leagueProfile().economy?.farm;
  if (minorBudget === undefined) throw new Error('MLB signing requires an explicit minor payroll budget');
  const year = Number(date.slice(0, 4));
  const cached = forecasts?.payroll.get(right.teamId);
  const payroll = cached ?? (() => {
    const projected = projectProfileMajorPayroll(s, right.teamId, year, { signedTermsOnly: true, players: draftPayrollPlayers(s, right.teamId, forecasts) });
    if (!projected) throw new Error('MLB signing requires a service payroll policy');
    return { minorCents: profileNativeToCashCents(projected.minor), byPlayer: new Map(projected.rows.map(row => [row.id, row.minor])) };
  })();
  if (!cached) forecasts?.payroll.set(right.teamId, payroll);
  const minorTotal = profileCashToNative(payroll.minorCents) - (replacement ? payroll.byPlayer.get(replacement.id) ?? 0 : 0);
  if (minorTotal + projection.contract.salaries[0]!.amount > minorBudget) return 'payroll';
  const available = draftAcquisitionCash(s, right.teamId, date, forecasts) ?? (right.teamId === s.user?.teamId ? s.user.fund : Infinity);
  if (right.agreedBonus > available) return 'fund';
  return null;
}

/** Atomic admission: unsigned amateurs occupy no organization place; successful contracts occupy one lower-minor place. */
export function signMlbDraftRight(s: LeagueState, right: ProfileDraftRight, date: string, forecasts?: MlbDraftPayrollCache): boolean {
  const major = leagueProfile().majorRoster!;
  const year = Number(date.slice(0, 4));
  const size = draftOrganizationSize(s, right.teamId, forecasts);
  const replacement = s.profileCash && right.teamId !== s.user?.teamId && size === major.organizationLimit
    ? draftReplacement(s, right.teamId, s.players[right.id], year, forecasts) : undefined;
  // An admission without a legal place cannot spend cash. Check this unchanged RC1 result
  // before building the expensive mandatory-roster cash forecast for each failed retry.
  if (size >= major.organizationLimit && !replacement) return false;
  if (s.profileCash && right.teamId !== s.user?.teamId && right.agreedBonus !== undefined &&
      right.agreedBonus > draftAcquisitionCash(s, right.teamId, date, forecasts)!) return false;
  if (mlbDraftRightSigningProblem(s, right, date, replacement, forecasts)) return false;
  const p = s.players[right.id]!, plan = createProfileMinorSigning(s, p, right.teamId, date, right.agreedBonus!);
  if (s.profileCash) {
    if (!right.ledgerPickId) throw new Error('The live MLB signing has no draft selection ID');
    const bonusUSD = Math.round(right.agreedBonus! * 1_000);
    recordProfileDraftSigning(s, right.ledgerPickId, right.id, right.teamId, right.draftYear, date, bonusUSD, forecasts?.ledger);
    syncProfileCashMirror(s);
  }
  if (replacement) releaseMlbRookieReplacement(s, replacement, date);
  invalidateMajorOwnership(s);
  p.teamId = right.teamId; p.status = 'active'; p.contract = plan.contract; p.profileMinorPayroll = plan.minorPayroll;
  p.proSince = Number(date.slice(0, 4));
  s.rosters[right.teamId]!.third.push(p.id);
  forecasts?.weakest.delete(right.teamId);
  forecasts?.cash.delete(right.teamId);
  forecasts?.counts.delete(right.teamId);
  const payroll = forecasts?.payroll.get(right.teamId);
  if (payroll && plan.minorPayroll.firstSignedOn > date) { forecasts!.payroll.delete(right.teamId); forecasts!.owned = undefined; }
  else if (payroll) {
    if (replacement) {
      payroll.minorCents -= profileNativeToCashCents(payroll.byPlayer.get(replacement.id) ?? 0);
      payroll.byPlayer.delete(replacement.id);
    }
    // Match the forecast's cent-rounded row without changing the contract's raw projection.
    const minorCents = Math.round(plan.contract.salaries[0]!.amount * PROFILE_CASH_CENTS_PER_NATIVE);
    payroll.minorCents += minorCents;
    payroll.byPlayer.set(right.id, profileCashToNative(minorCents));
  }
  right.state = 'signed'; right.signedOn = date;
  if (right.teamId === s.user?.teamId) {
    if (!s.profileCash) s.user.fund -= right.agreedBonus!;
    s.user.ledger.push({ year: Number(date.slice(0, 4)), label: message('league.userclub.resolveAnnual.label.b640149f', { name: p.name }), amount: -right.agreedBonus! });
  }
  return true;
}


/** Original deterministic response and counter logic; no new refusal probability. A failed admission
 * leaves the accepted right pending for the existing daily retry, and never creates player ownership. */
export function processMlbCpuDraftAgreements(s: LeagueState, date: string): void {
  if (leagueProfile().draftPolicy?.firstRound !== 'weighted-order-lottery') return;
  const forecasts = createMlbDraftPayrollCache();
  for (const right of Object.values(s.profileDraftRights ?? {}).filter((right) => right.system === 'mlb' && right.state === 'held' && right.teamId !== s.user?.teamId && right.agreedBonus === undefined && !right.refusedOn && right.selectedOn <= date && date <= right.expiresOn)
    .sort((a, b) => a.draftYear - b.draftYear || a.overall - b.overall || a.id.localeCompare(b.id))) {
    const p = s.players[right.id];
    if (!p || p.teamId || p.contract) throw new Error('CPU rookie negotiation has no unsigned prospect');
    const unit = leagueProfile().contracts?.salary.rookieBonus.negotiation.responseUnit;
    if (!unit || !Number.isFinite(unit)) throw new Error('MLB rookie response needs a native money unit');
    const response = draftContracts.respond({ id: p.id, intent: p.origin.sourceAmateurIntent ?? null }, right.bonus / unit, right.bonus / unit, 'normal', false, `${s.seed}|bonus|${right.draftYear}`);
    right.response = { on: date, offered: right.bonus, asked: right.bonus, result: response.result, ...(response.counter === undefined ? {} : { counter: Math.round(response.counter * unit * 1000) / 1000 }) };
    if (response.result === 'refused') { right.refusedOn = date; continue; }
    right.agreedBonus = response.result === 'counter' ? right.response.counter! : right.bonus;
    signMlbDraftRight(s, right, date, forecasts);
  }
}
