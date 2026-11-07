import { k } from '../i18n';
import type { PlayerId, TeamId } from '../model/types';
import type { LeagueState } from './state';
import { orgIds } from './state';
import { profileAcquisitionDate } from './profile-calendar';
import { assertProfileCashMirror, profileNativeToCashCents } from './profile-cash-book';
import { applyProfileRuntimePayment } from './profile-cash-runtime';
import { profileAvailableAcquisitionCash, syncProfileCashMirror } from './profile-cash-state';
import { majorRegistrationAvailable, majorRosterLimits, majorRosterPolicy, majorRosterProblemText } from './profile-major-roster';
import { pendingMlbDfa } from './profile-mlb-dfa';
import { profileRule5RequiresActive } from './profile-mlb-rule5-roster';
import { profileMlbCpuAcquisitionCash } from './profile-mlb-roster-cash';
import { isPitcher } from './players';
import { movePlayer } from './market';

/** One synchronous exchange, including both directions. A full reserve list may exchange
 * players without needing an artificial empty place between its outgoing/incoming moves. */
function tradePlan(s: LeagueState, a: TeamId, b: TeamId, give: readonly PlayerId[], get: readonly PlayerId[]) {
  const date = profileAcquisitionDate(s);
  const sides = [[a, give, get, b], [b, get, give, a]] as const;
  return sides.map(([club, outgoing, incoming, from]) => {
    const leaving = new Set(outgoing), reserved = new Set(s.majorRoster?.reserve[from] ?? []);
    const reserve = [...(s.majorRoster?.reserve[club] ?? []).filter(id => !leaving.has(id)), ...incoming.filter(id => reserved.has(id))];
    const required = incoming.filter(id => profileRule5RequiresActive(s, id, date) && majorRegistrationAvailable(s, from, id, date));
    const active = [...s.rosters[club]!.active.filter(id => !leaving.has(id)), ...required];
    return { club, outgoing, incoming, reserve, required, active };
  });
}

export function profileTradeProblem(s: LeagueState, a: TeamId, b: TeamId, give: readonly PlayerId[], get: readonly PlayerId[], cash = 0): string | null {
  if (s.league !== 'mlb') return null;
  const ids = [...give, ...get];
  if (a === b || !s.rosters[a] || !s.rosters[b] || new Set(ids).size !== ids.length ||
      give.some(id => s.players[id]?.teamId !== a || s.players[id]?.status !== 'active') ||
      get.some(id => s.players[id]?.teamId !== b || s.players[id]?.status !== 'active') || !Number.isFinite(cash)) {
    return majorRosterProblemText({ kind: 'invalid' });
  }
  if (ids.some(id => { const share = s.profileMlbRule5Holds?.[id]?.salaryShare; return share && share.through >= profileAcquisitionDate(s); })) return k('port.mlb.return.transfer');
  if (ids.some(id => pendingMlbDfa(s, id))) return k('port.mlb.trade.pending');
  const policy = majorRosterPolicy(s);
  if (s.majorRoster && policy) {
    if (!s.majorRoster.reserve[a] || !s.majorRoster.reserve[b]) return majorRosterProblemText({ kind: 'missingReserve' });
    const limit = majorRosterLimits(s, profileAcquisitionDate(s))!;
    for (const side of tradePlan(s, a, b, give, get)) {
      if (orgIds(s, side.club).length - side.outgoing.length + side.incoming.length > policy.organizationLimit)
        return majorRosterProblemText({ kind: 'organization', maximum: policy.organizationLimit });
      if (side.reserve.length > policy.reserveLimit) return majorRosterProblemText({ kind: 'reserve', maximum: policy.reserveLimit });
      if (side.required.length && (side.active.length > limit.active || side.active.filter(id => isPitcher(s.players[id]!)).length > limit.pitchers))
        return k('port.mlb.trade.rule5');
    }
  }
  if (cash && s.profileCash) {
    const payer = cash > 0 ? a : b, date = profileAcquisitionDate(s);
    // The CPU keeps the already-approved mandatory-roster buffer; the user sees actual cash.
    const available = profileMlbCpuAcquisitionCash(s, payer, date) ?? profileAvailableAcquisitionCash(s, payer)!;
    if (Math.abs(cash) > Math.max(0, available)) return k('port.mlb.trade.cash');
  }
  return null;
}

/** Returns false only for the unmodified legacy path. All fallible checks and the paired cash
 * payment happen before ownership changes; no draft picks, new contracts or RNG are created. */
export function executeProfileTrade(s: LeagueState, a: TeamId, b: TeamId, give: readonly PlayerId[], get: readonly PlayerId[], cash = 0): boolean {
  if (s.league !== 'mlb' || !s.profileCash && !s.majorRoster) return false;
  const problem = profileTradeProblem(s, a, b, give, get, cash);
  if (problem) throw new Error(problem);
  const plans = s.majorRoster ? tradePlan(s, a, b, give, get) : [];
  if (s.profileCash && s.user) assertProfileCashMirror(s.profileCash.cash, s.user.teamId, s.user.fund);
  if (cash && s.profileCash) {
    const date = profileAcquisitionDate(s), id = `trade:${date}:${s.profileCash.cash.revision}`;
    applyProfileRuntimePayment(s.profileCash, {
      id, basis: 'actual', kind: 'payment', date, accountingYear: Number(date.slice(0, 4)),
      category: 'trade', evidenceRef: `${a}:${give.join(',')}|${b}:${get.join(',')}`,
      fromClubId: cash > 0 ? a : b, toClubId: cash > 0 ? b : a,
      amountCents: profileNativeToCashCents(Math.abs(cash)), admission: 'elective',
    });
  }
  for (const [ids, to] of [[give, b], [get, a]] as const) for (const id of ids) {
    movePlayer(s, s.players[id]!, to);
    const hold = s.profileMlbRule5Holds?.[id];
    if (hold && !hold.restrictionEndedOn) hold.to = to;
  }
  for (const side of plans) {
    s.majorRoster!.reserve[side.club] = side.reserve;
    if (side.required.length) {
      s.rosters[side.club]!.active = side.active;
      s.rosters[side.club]!.futures = s.rosters[side.club]!.futures.filter(id => !side.required.includes(id));
    }
  }
  syncProfileCashMirror(s);
  return true;
}
