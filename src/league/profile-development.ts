import messages from '../i18n/profiles/development-contracts.json';
import { getDisplayLocale as getLocale } from '../i18n';
import type { Contract, Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile } from '../rules/profile';
import { farmLevel } from './farm';
import { addCalendarDays } from './profile-calendar';
import { profilePlannedPayroll, profilePayrollBudget } from './profile-organization';
import { pendingProfileWaiver, profileWaiverParticipation, profileWaiverSigningProblem, waiverText } from './profile-waivers';
import { profileDomesticFaReserved } from './profile-free-agency';
import type { LeagueState } from './state';
import { poolAsk } from './trade';
import { TRADES } from './tuning';
import { noteProfileDevelopmentStart } from './profile-development-rights';

export interface ProfileFreeContractNotice {
  id: PlayerId; from: TeamId; date: string; contractSeason: number;
  reason: 'waiver' | 'release' | 'nonrenewal' | 'development-period';
  previousRegistered: boolean;
  /** Historical contract only: the releasing path separately preserves its guaranteed pay. */
  contract: Contract | null;
}
export interface ProfileDevelopmentContractRecord {
  id: PlayerId; teamId: TeamId; signedOn: string; season: number; annual: number;
  previousRegistered: boolean; response: 'accept'; responseModel: 'pool-ask';
}
export const profileDevelopmentReentry = () => leagueProfile().registration?.development.freeContractReentry;
/** Preserve the released contract as the asking-price history, even when ownership cleared its live reference. */
export function profileDevelopmentAsk(s: LeagueState, id: PlayerId): number {
  const p = s.players[id]!;
  const notice = s.profileFreeContracts?.filter((row) => row.id === id).at(-1);
  return Math.max(leagueProfile().registration?.development.minimumSalary ?? 0, poolAsk(s, { ...p, contract: p.contract ?? notice?.contract ?? null }));
}
export function developmentContractText(key: keyof typeof messages, values: Record<string, string | number> = {}, saved = false): string {
  let text: string = messages[key][saved ? 'ko' : getLocale()];
  for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

/** Called before clearing a released contract. Recording is idempotent; it does not release the player. */
export function noteProfileFreeContract(s: LeagueState, p: Player, from: TeamId, date: string, reason: ProfileFreeContractNotice['reason']): void {
  if (!profileDevelopmentReentry()) return;
  addCalendarDays(date, 0);
  if (s.profileFreeContracts?.some((row) => row.id === p.id && row.from === from && row.date === date && row.reason === reason)) return;
  const year = Number(date.slice(0, 4));
  (s.profileFreeContracts ??= []).push({ id: p.id, from, date, contractSeason: p.contract?.salaries.find((row) => row.season === year)?.season ?? year,
    reason, previousRegistered: p.contract?.kind !== 'development', contract: p.contract ? structuredClone(p.contract) : null });
}

/** This accepts the original pool's asking amount; it never invents player consent or lowers an owned contract. */
export function profileDevelopmentSigningProblem(s: LeagueState, id: PlayerId, teamId: TeamId, season: number, date: string): string | null {
  const policy = profileDevelopmentReentry(), p = s.players[id];
  if (!policy || !p || !s.rosters[teamId] || !['active', 'freeAgent'].includes(p.status)) return developmentContractText('unavailable');
  if (pendingProfileWaiver(s, id)) return waiverText('pending');
  if (p.teamId || profileDomesticFaReserved(p)) return developmentContractText('freeContractFirst');
  const notice = s.profileFreeContracts?.filter((row) => row.id === id).at(-1);
  if (!notice || !(s.pool ?? []).includes(id)) return developmentContractText('freeContractFirst');
  const until = addCalendarDays(notice.date, policy.waitDays);
  if (date < until) return developmentContractText('wait', { until });
  if (policy.participationReleaseSameSeasonBan && notice.previousRegistered && notice.from === teamId
    && profileWaiverParticipation(notice.date) && season === notice.contractSeason) return developmentContractText('sameSeason', { season });
  const waiver = profileWaiverSigningProblem(s, id, season, date);
  if (waiver) return waiver;
  const amount = profileDevelopmentAsk(s, id);
  if (profilePlannedPayroll(s, teamId, season) + amount > profilePayrollBudget(s, teamId)) return developmentContractText('budget');
  return null;
}

/** Separate new agreement after publication. The original poolAsk supplies the accepted demand. */
export function signProfileDevelopment(s: LeagueState, id: PlayerId, teamId: TeamId, season: number, date: string): void {
  const problem = profileDevelopmentSigningProblem(s, id, teamId, season, date);
  if (problem) throw new Error(problem);
  const p = s.players[id]!, notice = s.profileFreeContracts!.filter((row) => row.id === id).at(-1)!;
  const askingAmount = profileDevelopmentAsk(s, id);
  p.teamId = teamId; p.status = 'active';
  p.contract = { teamId, kind: 'development', signedIn: Number(date.slice(0, 4)), signingBonus: 0, salaries: [{ season, amount: askingAmount }] };
  delete p.service.profileFaDeclaration;
  s.rosters[teamId]![farmLevel().rosterKey].push(id);
  s.pool = (s.pool ?? []).filter((player) => player !== id);
  (s.profileDevelopmentContracts ??= []).push({ id, teamId, signedOn: date, season, annual: askingAmount, previousRegistered: notice.previousRegistered,
    response: 'accept', responseModel: 'pool-ask' });
  noteProfileDevelopmentStart(s, p, date, season, notice.previousRegistered);
  const text = developmentContractText('signed', { name: p.name, season }, true);
  (s.transactions ??= []).push({ date, text, ids: [id] });
  if (s.transactions.length > TRADES.logSize) s.transactions.splice(0, s.transactions.length - TRADES.logSize);
  if (teamId === s.user?.teamId) (s.user.log ??= []).push({ year: s.year, text });
}
