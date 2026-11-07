import type { Action } from '../league/actions';
import type { LeagueState } from '../league/state';
import { profileCalendarDate } from '../league/profile-calendar';
import { draftPolicy } from '../league/profile-draft';
import { draftRightActionDate, draftRightContractOpensOn, draftRightSigningProblem } from '../league/profile-draft-rights';
import { profileAvailableAcquisitionCash } from '../league/profile-cash-state';
import { profilePayrollBudget, profilePlannedPayroll, profileSigningRoom } from '../league/profile-organization';
import { canClaimProfileWaiver, canWithdrawProfileWaiver, profileWaiverFee } from '../league/profile-waivers';
import { shortName } from '../league/views';
import { money } from './format';
import { profileAdminText as text } from './profile-admin';

type Props = { league: LeagueState; onPlayer: (id: string) => void; onAct: (action: Action) => void };
const confirmed = (message: string) => typeof window === 'undefined' || window.confirm(message);

export function ProfileWaivers({ league, onPlayer, onAct }: Props) {
  const user = league.user!, date = profileCalendarDate(league), fee = profileWaiverFee();
  const listings = (league.waivers ?? []).filter((row) => row.profile);
  if (!listings.length) return null;
  return <>
    <p class="muted">{text('waiverIntro')}</p>
    <p class="muted">{text('waiverFee', { base: money(fee.base), tax: money(fee.tax), gross: money(fee.gross) })}</p>
    <ul class="club-log">
      {listings.map((row) => {
        const mine = row.from === user.teamId, claimed = row.profile!.claims.includes(user.teamId);
        const problem = mine ? canWithdrawProfileWaiver(league, row.id, date) : canClaimProfileWaiver(league, row.id, user.teamId, date);
        const name = league.players[row.id]?.name ?? row.id;
        return <li key={row.id}>
          <button type="button" class="link" onClick={() => onPlayer(row.id)}>{name}</button>{' '}
          <span class="muted">{shortName(league, row.from)} · {text('waiverDates', { claim: row.until, withdraw: row.profile!.withdrawUntil })}</span>{' '}
          <button type="button" disabled={!!problem || !mine && claimed} title={problem ?? ''} onClick={() => {
            if (confirmed(text(mine ? 'withdrawConfirm' : 'claimConfirm', { name, cost: money(fee.gross) }))) onAct({ kind: mine ? 'waiverWithdraw' : 'waiverClaim', id: row.id });
          }}>{text(mine ? 'withdraw' : claimed ? 'claimed' : 'claim')}</button>
          {problem && <span class="muted small"> {problem}</span>}
        </li>;
      })}
    </ul>
  </>;
}

export function HeldRookieRights({ league, onPlayer, onAct }: Props) {
  if (!draftPolicy() || !league.user) return null;
  const user = league.user, date = draftRightActionDate(league);
  const rights = Object.values(league.profileDraftRights ?? {}).filter((right) => right.teamId === user.teamId && right.state === 'held')
    .sort((a, b) => a.draftYear - b.draftYear || a.overall - b.overall || a.id.localeCompare(b.id));
  if (!rights.length) return null;
  const reasons = { notOpen: 'rightNotOpen', rights: 'rightExpired', agreement: 'rightAgreement', roster: 'rightRoster', payroll: 'rightPayroll', fund: 'rightFund' } as const;
  return <section aria-labelledby="held-rookie-rights">
    <h3 id="held-rookie-rights">{text('heldRights')}</h3>
    <p class="muted">{text('heldIntro')}</p>
    {[...new Set(rights.map((right) => right.draftYear))].map((year) => <p key={year} class="muted small">{text('rightsBudget', {
      year: year + 1, room: profileSigningRoom(league, user.teamId, year, true), payroll: money(profilePlannedPayroll(league, user.teamId, year + 1)),
      budget: money(profilePayrollBudget(league, user.teamId)), fund: money(profileAvailableAcquisitionCash(league, user.teamId) ?? user.fund),
    })}</p>)}
    <div class="table-wrap" tabIndex={0}><table class="record-table">
      <thead><tr>{(['player', 'contract', 'bonus', 'deadline', 'status'] as const).map((key) => <th key={key}>{text(key)}</th>)}<th aria-label={text('retry')} /></tr></thead>
      <tbody>{rights.map((right) => {
        const problem = draftRightSigningProblem(league, right, date);
        const reason = problem ? text(reasons[problem as keyof typeof reasons] ?? 'rightExpired', { from: draftRightContractOpensOn(right) }) : null;
        return <tr key={right.id}>
          <td><button type="button" class="link" onClick={() => onPlayer(right.id)}>{league.players[right.id]?.name ?? right.id}</button></td>
          <td>{text(right.kind)}</td><td class="num">{money(right.agreedBonus ?? right.bonus)}</td><td>{right.expiresOn}</td>
          <td>{text(right.refusedOn ? 'refused' : right.agreedBonus === undefined ? 'unagreed' : 'agreed')}{reason && <p class="muted small">{reason}</p>}</td>
          <td><button type="button" disabled={!!problem} title={reason ?? ''} onClick={() => onAct({ kind: 'retryDraftRight', id: right.id })}>{text('retry')}</button></td>
        </tr>;
      })}</tbody>
    </table></div>
  </section>;
}
