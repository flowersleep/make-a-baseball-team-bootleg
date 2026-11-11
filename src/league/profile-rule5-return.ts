import { inMajorDayScope } from './profile-ownership-scope';
import type { ProfilePayrollAccrualBook } from './profile-payroll-accrual';
import { k } from '../i18n';
import type { PlayerId } from '../model/types';
import type { LeagueState } from './state';
import { orgIds } from './state';
import { addCalendarDays, profileAcquisitionDate } from './profile-calendar';
import { profileContractAnnual, requireProfileContractTerm } from './profile-contract-term';
import { profileFixedMajorPayCalendar, projectProfileMajorPayroll } from './profile-major-payroll';
import { majorRegistrationAvailable, majorRosterPolicy, rankMajorActive, filterMajorActive } from './profile-major-roster';
import { createMajorOwnershipIndex, type MajorOwnershipIndex } from './profile-major-ownership';
import { designateProfileMlbPlayers, invalidateProfileMlbDfa, pendingMlbDfa } from './profile-mlb-dfa';
import { profileRule5ActiveIds, profileRule5RequiresActive, type ProfileMlbRule5Hold } from './profile-mlb-rule5-roster';
import { mlbRookieReplacement, releaseMlbRookieReplacement } from './profile-mlb-draft-roster';
import { profileAvailableAcquisitionCash, syncProfileCashMirror } from './profile-cash-state';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import { assertProfileCashMirror } from './profile-cash-book';
import { profileMlbCpuAcquisitionCash } from './profile-mlb-roster-cash';
import { profilePayrollBudget } from './profile-organization';
import { removeFromRoster } from './offseason';
import { renewSalary } from './contracts';
import { noteMove } from './moves';
import { copyProfileRule5SalaryShare, type ProfileRule5SalaryShare } from './profile-rule5-payroll';
import type { USRule5SalaryBaseline } from '../leagues/us/rule5-return-salary';

export interface ProfileRule5ReturnNotice {
  dfaId: string;
  offeredOn: string;
  outcome?: 'accepted' | 'declined';
  resolvedOn?: string;
  by?: 'user' | 'cpu';
  replacement?: PlayerId;
}

/** Only days actually completed in the common calendar count toward T-camp's 15-day trial. */
export function observeProfileRule5Trials(s: LeagueState, date: string): void {
  if (s.league !== 'mlb' || s.profileHistory) return;
  const calendar = profileFixedMajorPayCalendar(Number(date.slice(0, 4)));
  if (date < addCalendarDays(calendar.majorOpening, -33) || date > calendar.majorClosing) return;
  for (const [id, hold] of Object.entries(s.profileMlbRule5Holds ?? {})) {
    const p = s.players[id];
    if (!p || p.teamId !== hold.to || hold.restrictionEndedOn || date <= hold.selectedOn ||
        (hold.trialDates?.length ?? 0) >= 15 || s.injuries[id] || !majorRegistrationAvailable(s, hold.to, id, date)) continue;
    if (date >= calendar.majorOpening && !s.rosters[hold.to]?.active.includes(id)) continue;
    const dates = hold.trialDates ??= [];
    if (!dates.includes(date)) dates.push(date);
  }
}

/** The selected contract's weekly rate is captured before January promotion. A prior Major
 * UPC instead needs completed, paid salary evidence; no annual rate substitutes for receipts. */
// A closed payroll year cannot gain new batches. Receipts may later be paid, so
// cache only their fixed player amounts and read payment status live on every call.
const closedPayRows = new WeakMap<ProfilePayrollAccrualBook['batches'], Map<string, {id:string; amountCents:number}[]>>();
function priorPayRows(s: LeagueState, payroll: ProfilePayrollAccrualBook, id: string) {
  let index = inMajorDayScope(s) ? closedPayRows.get(payroll.batches) : undefined;
  if (!index) {
    index = new Map();
    for (const batch of Object.values(payroll.batches)) for (const row of batch.players) {
      let entries = index.get(row.playerId); if (!entries) index.set(row.playerId, entries = []);
      entries.push({ id: batch.id, amountCents: row.amountCents });
    }
    if (inMajorDayScope(s)) closedPayRows.set(payroll.batches, index);
  }
  return index.get(id) ?? [];
}

function returnBaseline(s: LeagueState, id: PlayerId, hold: ProfileMlbRule5Hold): USRule5SalaryBaseline | undefined {
  const year = Number(hold.selectedOn.slice(0, 4));
  const payroll = s.profileCash?.payroll[year], evidence = payroll?.players[id];
  if (!payroll || !evidence || payroll.through !== `${year}-12-31`) return undefined;
  const major = evidence.segments.some(row => row.assignment.contractKind === 'major');
  if (major) {
    let paid = 0;
    for (const row of priorPayRows(s, payroll, id)) {
      if (s.profileCash!.cash.operations[row.id]?.status !== 'paid') return undefined;
      paid += row.amountCents;
    }
    return { kind: 'priorMajorUPC', actualBaseballSalaryUSD: paid / 100 };
  }
  const previous = evidence.segments.findLast(row => row.through < hold.selectedOn && row.assignment.teamId === hold.from);
  const weekly = hold.originalWeekly ?? previous?.assignment.minorWeekly;
  if (weekly === undefined || !Number.isFinite(weekly) || weekly < 0) return undefined;
  return { kind: 'minorUPC', originalWeeklyUSD: Math.round(weekly * 1_000) };
}

export function profileRule5ReturnProblem(s: LeagueState, id: PlayerId, date = profileAcquisitionDate(s)): string | null {
  const hold = s.profileMlbRule5Holds?.[id], p = s.players[id];
  if (!s.profileCash || !hold || hold.from === hold.to || !p?.contract?.major || p.teamId !== hold.to || hold.returnNotice ||
      hold.restrictionEndedOn || !profileRule5RequiresActive(s, id, date) || pendingMlbDfa(s, id)) return k('port.mlb.return.unavailable');
  if ((hold.trialDates?.filter(day => day < date).length ?? 0) < 15) return k('port.mlb.return.trial');
  if (s.injuries[id] || !returnBaseline(s, id, hold)) return k('port.mlb.return.evidence');
  return null;
}

export function requestProfileRule5Return(s: LeagueState, id: PlayerId, date = profileAcquisitionDate(s)): void {
  const problem = profileRule5ReturnProblem(s, id, date);
  if (problem) throw new Error(problem);
  const p = s.players[id]!;
  designateProfileMlbPlayers(s, p.teamId!, date, [p]);
  s.profileMlbDfa!.at(-1)!.rule5Return = true;
}

/** The next open civil day follows a waiver close. User responses pause that day's progression;
 * the game does not silently treat an unanswered prompt as a declined purchase. */
export function openProfileRule5ReturnNotice(s: LeagueState, id: PlayerId, dfaId: string, closedOn: string): void {
  const hold = s.profileMlbRule5Holds?.[id];
  if (!hold || hold.returnNotice || hold.restrictionEndedOn) throw new Error('Invalid Rule 5 return notice');
  hold.returnNotice = { dfaId, offeredOn: addCalendarDays(closedOn, 1) };
}

function returnPlan(s: LeagueState, id: PlayerId, date: string) {
  const hold = s.profileMlbRule5Holds?.[id], p = s.players[id], policy = majorRosterPolicy(s);
  const notice = hold?.returnNotice;
  if (!hold || hold.from === hold.to || !s.rosters[hold.from] || !notice || notice.outcome || date !== notice.offeredOn || p?.teamId !== hold.to ||
      !p.contract?.major || !p.profileMinorPayroll || !policy || !s.profileCash) return undefined;
  const source = s.profileMlbDfa?.find(row => row.id === notice.dfaId);
  if (!source || source.status !== 'return-offered' || source.playerId !== id) return undefined;
  const size = orgIds(s, hold.from).length;
  const replacement = size === policy.organizationLimit ? mlbRookieReplacement(s, hold.from, p, Number(date.slice(0, 4))) : undefined;
  if (size > policy.organizationLimit || size === policy.organizationLimit && !replacement) return undefined;
  const baseline = returnBaseline(s, id, hold);
  if (!baseline) return undefined;
  const year = Number(date.slice(0, 4));
  const budgetYear = Math.max(year, s.offseason ? s.offseason.year + 1 : s.year);
  const annual = p.contract.major.majorSalaryGuaranteed ? profileContractAnnual(p.contract, budgetYear) ?? 0 : 0;
  if ((profileAvailableAcquisitionCash(s, hold.from) ?? -Infinity) < 50 ||
      (profileMlbCpuAcquisitionCash(s, hold.from, date, budgetYear, annual) ?? -Infinity) < 50 ||
      hold.from !== s.user?.teamId && (projectProfileMajorPayroll(s, hold.from, budgetYear,
        { quoteAnnual: player => renewSalary(player, budgetYear, s) })?.major ?? 0) + annual > profilePayrollBudget(s, hold.from)) return undefined;
  const term = requireProfileContractTerm(p.contract);
  if (term.lastSeason < year) return undefined;
  const salaryShare: ProfileRule5SalaryShare = {
    version: 1, policy: 'R-pay', noticeId: notice.dfaId, receiptId: `rule5-return:${notice.dfaId}`, playerId: id,
    originalClub: hold.from, returningClub: hold.to, from: date, through: `${term.lastSeason}-12-31`,
    selectedOn: hold.selectedOn, sourceYear: Number(hold.selectedOn.slice(0, 4)),
    evidenceReceiptId: `payroll:${hold.selectedOn.slice(0, 4)}:${id}`, returnedLevel: p.profileMinorPayroll.level, baseline,
  };
  copyProfileRule5SalaryShare(salaryShare);
  return { hold, p, source, replacement, salaryShare };
}

export function canAcceptProfileRule5Return(s: LeagueState, id: PlayerId, date = profileAcquisitionDate(s)): boolean {
  return !!returnPlan(s, id, date);
}

export function answerProfileRule5Return(s: LeagueState, id: PlayerId, accept: boolean, date = profileAcquisitionDate(s)): void {
  const hold = s.profileMlbRule5Holds?.[id], notice = hold?.returnNotice;
  if (!hold || !s.profileCash || !notice || notice.outcome || date !== notice.offeredOn ||
      s.players[id]?.teamId !== hold.to) throw new Error(k('port.mlb.return.unavailable'));
  const source = s.profileMlbDfa?.find(row => row.id === notice.dfaId);
  if (source?.status !== 'return-offered' || source.playerId !== id || source.from !== hold.to) throw new Error(k('port.mlb.return.unavailable'));
  if (s.user) assertProfileCashMirror(s.profileCash.cash, s.user.teamId, s.user.fund);
  if (accept) {
    const plan = returnPlan(s, id, date);
    if (!plan) throw new Error(k('port.mlb.return.capacity'));
    const { p, replacement, salaryShare } = plan;
    applyProfileRuntimePayment(s.profileCash!, {
      id: salaryShare.receiptId, kind: 'payment', basis: 'actual', date, accountingYear: Number(date.slice(0, 4)),
      category: 'rule5-return', evidenceRef: notice.dfaId, fromClubId: hold.from, toClubId: hold.to,
      amountCents: 5_000_000, admission: 'elective',
    });
    if (replacement) { releaseMlbRookieReplacement(s, replacement, date); notice.replacement = replacement.id; }
    removeFromRoster(s, p);
    p.teamId = hold.from; p.contract!.teamId = hold.from;
    s.rosters[hold.from]!.third.push(id);
    hold.salaryShare = salaryShare;
    source.status = 'returned'; source.to = hold.from;
    noteMove(s, p, 'waiver', hold.to, hold.from, undefined, date);
  } else source.status = 'outrighted';
  hold.restrictionEndedOn = date;
  notice.outcome = accept ? 'accepted' : 'declined'; notice.resolvedOn = date;
  notice.by = hold.from === s.user?.teamId ? 'user' : 'cpu';
  invalidateProfileMlbDfa(s);
  syncProfileCashMirror(s);
}

export function processProfileRule5Returns(s: LeagueState, date: string): boolean {
  if (!s.profileCash || s.profileHistory) return true;
  for (const [id, hold] of Object.entries(s.profileMlbRule5Holds ?? {})) {
    const notice = hold.returnNotice;
    if (!notice || notice.outcome || date < notice.offeredOn) continue;
    if (date !== notice.offeredOn) throw new Error('An unresolved Rule 5 return cannot skip its response date');
    if (hold.from === s.user?.teamId) { s.pending = { kind: 'rule5Return', id }; return false; }
    answerProfileRule5Return(s, id, canAcceptProfileRule5Return(s, id, date), date);
  }
  // Responses above can transfer ownership. The recommendation loop below only
  // designates players, so one fresh ownership index serves this synchronous batch.
  let ownership: MajorOwnershipIndex | undefined;
  const rankings = new Map<string, PlayerId[]>();
  for (const [id, hold] of Object.entries(s.profileMlbRule5Holds ?? {})) {
    if (hold.to === s.user?.teamId || profileRule5ReturnProblem(s, id, date)) continue;
    // Game assumption: the same public-grade roster recommendation, with this hold removed,
    // decides whether the CPU still has a major role. There is no new ability or random draw.
    let ranked = rankings.get(hold.to);
    if (!ranked) { ranked = rankMajorActive(s, hold.to, date); if (ranked) rankings.set(hold.to, ranked); }
    // If every mandatory player is already in the desired roster, removing this
    // player's hold cannot displace him. No return or ownership validation is needed.
    if (ranked?.includes(id) && profileRule5ActiveIds(s, hold.to, date).every(other => ranked!.includes(other))) continue;
    const holds = { ...s.profileMlbRule5Holds }; delete holds[id];
    const view = { ...s, profileMlbRule5Holds: holds };
    ownership ??= createMajorOwnershipIndex(s);
    const wanted = ranked && filterMajorActive(view, hold.to, ranked, date, ownership && { ...ownership, state: view });
    if (wanted && !wanted.includes(id)) {
      requestProfileRule5Return(s, id, date);
      // DFA changes the available reserve list, so the next player sees a new ranking.
      rankings.delete(hold.to);
    }
  }
  return true;
}
