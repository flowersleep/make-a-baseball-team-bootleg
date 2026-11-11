import messages from '../i18n/profiles/waivers.json';
import { getDisplayLocale as getLocale } from '../i18n';
import type { Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile } from '../rules/profile';
import { farmLevel, reserveSquad, squadKeys } from './farm';
import { moneyFor } from './market';
import { keepValue } from './players';
import { removeFromRoster, rosterLimit } from './offseason';
import { settleProfileRegistrationDays } from './season';
import { registeredIds, squadOf, type LeagueState, type Squad } from './state';
import { standings } from './standings';
import { TRADES } from './tuning';
import { addCalendarDays } from './profile-calendar';
import { profileSigningRoom } from './profile-organization';
import { pendingProfilePosting } from './profile-posting';

export interface ProfileWaiverMetadata {
  posted: string;
  withdrawUntil: string;
  contractSeason: number;
  priorSquad: Squad;
  claims: TeamId[];
}
export interface ProfileWaiverEvent {
  id: PlayerId;
  from: TeamId;
  to?: TeamId;
  posted: string;
  resolved: string;
  contractSeason: number;
  outcome: 'claimed' | 'withdrawn' | 'unclaimed';
  playerResponse?: 'accept';
  feeBase: number;
  feeTax: number;
  feeGross: number;
  /** Saved final order includes the deterministic game fallback for equal/no records. */
  priority?: TeamId[];
}
type Listing = NonNullable<LeagueState['waivers']>[number];
type ProfileListing = Listing & { profile: ProfileWaiverMetadata };
export const waiverPolicy = () => leagueProfile().waivers;
const addDays = addCalendarDays;
const yearOf = (date: string) => Number(date.slice(0, 4));
export function waiverText(key: keyof typeof messages, values: Record<string, string | number> = {}, saved = false): string {
  let text: string = messages[key][saved ? 'ko' : getLocale()];
  for (const [key, value] of Object.entries(values)) text = text.replaceAll(`{${key}}`, String(value));
  return text;
}
const listing = (s: LeagueState, id: PlayerId): ProfileListing | undefined => s.waivers?.find((w): w is ProfileListing => w.id === id && !!w.profile);
/** No date shortcut: ownership/activity restriction ends only when the procedure is resolved. */
export const pendingProfileWaiver = (s: LeagueState, id: PlayerId): boolean => !!waiverPolicy() && !!listing(s, id);
export function profileWaiverFee() {
  const fee = waiverPolicy()?.transferFee;
  const base = fee?.base ?? 0, tax = Math.round(base * (fee?.taxRate ?? 0));
  return { base, tax, gross: base + tax };
}
export function profileWaiverParticipation(date: string): boolean {
  const policy = waiverPolicy();
  return !!policy && date.slice(5) >= policy.participationFrom && date.slice(5) <= policy.participationThrough;
}
export function profileWaiverProblem(s: LeagueState, id: PlayerId, date: string): string | null {
  const policy = waiverPolicy(), p = s.players[id];
  if (!policy || !p?.teamId || p.status !== 'active' || !p.contract || p.contract.kind === 'development' || !profileWaiverParticipation(date)
    || !p.contract.salaries.some((row) => row.season === yearOf(date))) return waiverText('unavailable');
  if (pendingProfileWaiver(s, id)) return waiverText('pending');
  if (pendingProfilePosting(s, id)) return waiverText('posting');
  const acquired = [...(s.profileWaiverHistory ?? [])].reverse().find((event) => event.id === id && event.to === p.teamId && event.outcome === 'claimed');
  if (acquired && date < addDays(acquired.resolved, policy.repeatWaiverAfterDays)) return waiverText('repeat', { date: addDays(acquired.resolved, policy.repeatWaiverAfterDays) });
  return null;
}
const record = (s: LeagueState, event: ProfileWaiverEvent) => { (s.profileWaiverHistory ??= []).push(event); };
function transaction(s: LeagueState, id: PlayerId, date: string, key: 'posted' | 'withdrawn' | 'claimed' | 'unclaimed', until = date) {
  const text = waiverText(key, { name: s.players[id]!.name, date: until }, true);
  (s.transactions ??= []).push({ date, text, ids: [id] });
  if (s.transactions.length > TRADES.logSize) s.transactions.splice(0, s.transactions.length - TRADES.logSize);
}

/** Announcement is not release: keep the original contract and registered-player ownership. */
export function postProfileWaiver(s: LeagueState, id: PlayerId, date: string): void {
  const problem = profileWaiverProblem(s, id, date);
  if (problem) throw new Error(problem);
  const p = s.players[id]!, from = p.teamId!, policy = waiverPolicy()!;
  const priorSquad = squadOf(s, id) ?? reserveSquad();
  settleProfileRegistrationDays(s, date);
  const roster = s.rosters[from]!;
  if (roster.active.includes(id)) (s.demoted ??= {})[id] = date;
  // Do not call removeFromRoster: a withdrawal must not destroy postseason eligibility.
  for (const key of squadKeys()) roster[key] = roster[key].filter((player) => player !== id);
  roster[reserveSquad()].push(id);
  const until = addDays(date, policy.claimDays);
  (s.waivers ??= []).push({ id, from, until, profile: { posted: date, withdrawUntil: addDays(date, policy.withdrawalDays), contractSeason: yearOf(date), priorSquad, claims: [] } });
  transaction(s, id, date, 'posted', until);
}

export function canClaimProfileWaiver(s: LeagueState, id: PlayerId, teamId: TeamId, date: string): string | null {
  const w = listing(s, id), p = s.players[id];
  if (!waiverPolicy() || !w || date < w.profile.posted || date > w.until || !p?.contract || p.teamId !== w.from || p.status !== 'active' || !s.rosters[teamId]) return waiverText('claimClosed');
  if (teamId === w.from) return waiverText('own');
  if (registeredIds(s, teamId).length >= rosterLimit(w.profile.contractSeason) || profileSigningRoom(s, teamId, w.profile.contractSeason, teamId === s.user?.teamId) <= 0) return waiverText('full');
  if (s.user?.teamId === teamId && s.user.fund < profileWaiverFee().gross) return waiverText('cash');
  return null;
}
export function claimProfileWaiver(s: LeagueState, id: PlayerId, teamId: TeamId, date: string): void {
  const problem = canClaimProfileWaiver(s, id, teamId, date);
  if (problem) throw new Error(problem);
  const claims = listing(s, id)!.profile.claims;
  if (!claims.includes(teamId)) claims.push(teamId);
}
export function canWithdrawProfileWaiver(s: LeagueState, id: PlayerId, date: string, teamId = s.user?.teamId): string | null {
  const w = listing(s, id);
  if (!waiverPolicy() || !w || s.players[id]?.teamId !== w.from || teamId !== w.from) return waiverText('unavailable');
  return date < w.profile.posted || date > w.profile.withdrawUntil ? waiverText('withdrawClosed') : null;
}
/** The player stays below the first team; normal re-registration checks apply after withdrawal. */
export function withdrawProfileWaiver(s: LeagueState, id: PlayerId, date: string, teamId = s.user?.teamId): void {
  const problem = canWithdrawProfileWaiver(s, id, date, teamId);
  if (problem) throw new Error(problem);
  const w = listing(s, id)!;
  settleProfileRegistrationDays(s, date);
  s.waivers = s.waivers!.filter((item) => item !== w);
  const roster = s.rosters[w.from]!;
  for (const key of squadKeys()) roster[key] = roster[key].filter((player) => player !== id);
  roster[w.profile.priorSquad === 'active' ? farmLevel().rosterKey : w.profile.priorSquad].push(id);
  record(s, { id, from: w.from, posted: w.profile.posted, resolved: date, contractSeason: w.profile.contractSeason, outcome: 'withdrawn', feeBase: 0, feeTax: 0, feeGross: 0 });
  transaction(s, id, date, 'withdrawn');
}

/** No shared standings tie criteria are implied by the waiver rule. Equal/no records use stable IDs. */
export function profileWaiverPriority(s: LeagueState, from: TeamId, date: string): TeamId[] {
  const ids = s.teams.map((team) => team.id), first = s.schedule[0]?.date, last = s.schedule.at(-1)?.date;
  const current = !!first && !!last && date >= first && date <= last;
  const history = s.history.filter((row) => row.year < yearOf(date) || (!current && row.year === yearOf(date))).sort((a, b) => b.year - a.year)[0];
  const table = current ? standings(ids, s.scores.filter((game) => game.date <= date && ids.includes(game.home) && ids.includes(game.away))) : history?.table ?? [];
  const pct = new Map(table.map((row) => [row.teamId, row.pct]));
  const leagueOf = (id: TeamId) => s.profileAssignments?.leagues[id] ?? leagueProfile().founding?.baseLeagues[id];
  const league = leagueOf(from);
  if (waiverPolicy()?.sameLeagueFirst && (!league || ids.some((id) => !leagueOf(id)))) throw new Error('Waiver priority requires explicit league assignments');
  return ids.filter((id) => id !== from).sort((a, b) => {
    const same = waiverPolicy()?.sameLeagueFirst ? Number(leagueOf(b) === league) - Number(leagueOf(a) === league) : 0;
    return same || (pct.get(a) ?? 0) - (pct.get(b) ?? 0) || a.localeCompare(b);
  });
}
const cpuWants = (s: LeagueState, p: Player, teamId: TeamId, season: number) => {
  const owned = registeredIds(s, teamId).map((id) => s.players[id]!).filter((player) => !pendingProfileWaiver(s, player.id));
  return !owned.length || keepValue(p, season) >= Math.min(...owned.map((player) => keepValue(player, season))) + TRADES.waiverMargin;
};

export interface ProfileWaiverResolutionHooks {
  cpuInterest?: (s: LeagueState, player: Player, teamId: TeamId, season: number) => boolean;
  /** Called before an unclaimed player's existing contract is cleared. */
  unclaimed?: (s: LeagueState, player: Player, from: TeamId, date: string) => void;
}
/** Dates passed by the calendar may skip empty days; each event retains its actual deadline. */
export function resolveProfileWaivers(s: LeagueState, date: string, hooks: ProfileWaiverResolutionHooks = {}): ProfileWaiverEvent[] {
  if (!waiverPolicy()) return [];
  const due = (s.waivers ?? []).filter((w): w is ProfileListing => !!w.profile && w.until <= date).sort((a, b) => a.until.localeCompare(b.until) || a.id.localeCompare(b.id));
  const events: ProfileWaiverEvent[] = [];
  for (const w of due) {
    const p = s.players[w.id];
    if (!p?.contract || p.teamId !== w.from || p.status !== 'active') throw new Error(`Pending waiver ownership changed: ${w.id}`);
    const priority = profileWaiverPriority(s, w.from, w.until);
    for (const teamId of priority) if (teamId !== s.user?.teamId && !canClaimProfileWaiver(s, p.id, teamId, w.until)
      && (hooks.cpuInterest ?? cpuWants)(s, p, teamId, w.profile.contractSeason) && !w.profile.claims.includes(teamId)) w.profile.claims.push(teamId);
    const to = priority.find((teamId) => w.profile.claims.includes(teamId) && !canClaimProfileWaiver(s, p.id, teamId, w.until));
    settleProfileRegistrationDays(s, w.until);
    const event: ProfileWaiverEvent = { id: p.id, from: w.from, posted: w.profile.posted, resolved: w.until, contractSeason: w.profile.contractSeason,
      outcome: to ? 'claimed' : 'unclaimed', feeBase: 0, feeTax: 0, feeGross: 0, priority };
    if (to) {
      const fee = profileWaiverFee();
      // User affordability was validated before any transfer or ledger mutation.
      moneyFor(s, to, w.from, fee.gross, waiverText('fee', { name: p.name }, true), w.profile.contractSeason);
      if (s.user?.teamId === w.from && fee.tax) {
        s.user.fund -= fee.tax;
        s.user.ledger.push({ year: w.profile.contractSeason, label: waiverText('tax', { name: p.name }, true), amount: -fee.tax });
      }
      removeFromRoster(s, p);
      p.teamId = to; p.contract.teamId = to;
      s.rosters[to]![farmLevel().rosterKey].push(p.id);
      Object.assign(event, { to, playerResponse: waiverPolicy()!.playerResponse, feeBase: fee.base, feeTax: fee.tax, feeGross: fee.gross });
    } else {
      hooks.unclaimed?.(s, p, w.from, w.until);
      removeFromRoster(s, p); p.teamId = null; p.contract = null;
      if (!(s.pool ??= []).includes(p.id)) s.pool.push(p.id);
    }
    s.waivers = s.waivers!.filter((item) => item !== w);
    record(s, event); events.push(event);
    transaction(s, p.id, w.until, to ? 'claimed' : 'unclaimed');
  }
  return events;
}

/** New contracts, unlike a transfer of the existing contract, are subject to the signing deadline. */
export function profileWaiverSigningProblem(s: LeagueState, id: PlayerId, contractSeason: number, date: string): string | null {
  const policy = waiverPolicy();
  if (!policy) return null;
  if (pendingProfileWaiver(s, id)) return waiverText('pending');
  if (policy.unclaimedContractSeasonBan && s.profileWaiverHistory?.some((event) => event.id === id && event.outcome === 'unclaimed' && event.contractSeason === contractSeason)) return waiverText('seasonBan', { season: contractSeason });
  if (contractSeason === yearOf(date) && date > `${contractSeason}-${policy.newContractThrough}`) {
    const last = s.schedule.at(-1)?.date;
    if (last && date <= addDays(last, 1)) return waiverText('contractClosed');
  }
  return null;
}
