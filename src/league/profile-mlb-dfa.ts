import { finishProfileMlbRelease } from './profile-mlb-release';
import { profileAcquisitionDate } from './profile-calendar';
import { openProfileRule5ReturnNotice } from './profile-rule5-return';
import { rng } from '../draftroom';
import type { Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile } from '../rules/profile';
import { createUSWaiverBulletin, defaultUSWaiverCalendar } from '../leagues/us/waiver-calendar';
import { usWaiverPriority } from '../leagues/us/waiver-priority';
import { addCalendarDays } from './profile-calendar';
import { profileContractAnnual } from './profile-contract-term';
import { profileFixedMajorPayCalendar, projectProfileMajorPayroll } from './profile-major-payroll';
import { profileServiceDays } from './profile-service-contracts';
import { majorRegistrationAvailable, majorRosterLimits, majorRosterPolicy } from './profile-major-roster';
import { profileRule5RequiresActive } from './profile-mlb-rule5-roster';
import { profilePayrollBudget } from './profile-organization';
import { renewSalary } from './contracts';
import { profileMlbCpuAcquisitionCash } from './profile-mlb-roster-cash';
import { keepValue, isPitcher } from './players';
import { orgIds, type LeagueState } from './state';
import { standings } from './standings';
import { noteMove } from './moves';
import { managerLean, rotationFor } from './manager';

export interface ProfileMlbDfa {
  id: string;
  playerId: PlayerId;
  from: TeamId;
  designatedOn: string;
  bulletin: ReturnType<typeof createUSWaiverBulletin>;
  status: 'pending' | 'outrighted' | 'claimed' | 'return-offered' | 'returned' | 'released';
  release?: true;
  rule5Return?: true;
  claims: TeamId[];
  guaranteed: boolean;
  resolvedOn?: string;
  to?: TeamId;
}

const pendingCache = new WeakMap<LeagueState, Set<PlayerId>>();
export function invalidateProfileMlbDfa(s: LeagueState): void { pendingCache.delete(s); }
export function pendingMlbDfa(s: LeagueState, id: PlayerId): boolean {
  if (!s.profileMlbDfa?.length) return false;
  let pending = pendingCache.get(s);
  if (!pending) {
    pending = new Set(s.profileMlbDfa.filter(row => row.status === 'pending' || row.status === 'return-offered').map(row => row.playerId));
    pendingCache.set(s, pending);
  }
  return pending.has(id);
}

/** Select only a first outright under three credited years. This preserves the right to
 * refuse of veterans and previously outrighted players while that decision path is absent. */
export function mlbDfaCandidates(s: LeagueState, teamId: TeamId, date: string, pitcher: boolean): Player[] {
  const active = new Set(s.rosters[teamId]!.active);
  const rotation = new Set(rotationFor(s, [...active], managerLean(s, teamId).prefer).map(p => p.id));
  const service = leagueProfile().serviceArbitration!;
  const prior = new Set(s.profileMlbDfa?.filter(row => row.status !== 'claimed').map(row => row.playerId));
  return (s.majorRoster?.reserve[teamId] ?? []).map(id => s.players[id]!).filter(p =>
    p && p.teamId === teamId && p.status === 'active' && p.contract?.major?.kind === 'major' &&
    (!active.has(p.id) || pitcher && p.role === 'RP' && !rotation.has(p.id)) &&
    !(s.profileMlbRule5Holds?.[p.id]?.salaryShare && s.profileMlbRule5Holds[p.id]!.salaryShare!.through >= date) &&
    !s.injuries[p.id] && !prior.has(p.id) && isPitcher(p) === pitcher &&
    !profileRule5RequiresActive(s, p.id, date) && profileServiceDays(p, service) < 3 * service.serviceDaysPerYear)
    .sort((a, b) => keepValue(a, s.year) - keepValue(b, s.year) || a.id.localeCompare(b.id));
}

function prepareBulletin(s: LeagueState, date: string, kind: 'outright' | 'release') {
  const year = Number(date.slice(0, 4));
  const seasons = [year - 1, year, year + 1].map(season => {
    const calendar = profileFixedMajorPayCalendar(season);
    return { majorOpening: calendar.majorOpening, majorClosing: calendar.majorClosing, voluntaryReportDate: addCalendarDays(calendar.majorOpening, -33) };
  });
  return createUSWaiverBulletin(s.profileMlbWaiverCalendar ?? defaultUSWaiverCalendar(), date, kind, seasons);
}

export function designateProfileMlbPlayers(s: LeagueState, teamId: TeamId, date: string, players: Player[], kind: 'outright' | 'release' = 'outright'): void {
  if (!players.length) return;
  const bulletin = prepareBulletin(s, date, kind);
  const reserve = s.majorRoster!.reserve[teamId]!;
  if (new Set(players.map(p => p.id)).size !== players.length || players.some(p => !reserve.includes(p.id) || pendingMlbDfa(s, p.id) ||
      !!(s.profileMlbRule5Holds?.[p.id]?.salaryShare && s.profileMlbRule5Holds[p.id]!.salaryShare!.through >= date))) {
    throw new Error('Invalid DFA reserve transaction');
  }
  const ids = new Set(players.map(p => p.id)), roster = s.rosters[teamId]!;
  s.majorRoster!.reserve[teamId] = reserve.filter(id => !ids.has(id));
  roster.active = roster.active.filter(id => !ids.has(id));
  roster.futures = roster.futures.filter(id => !ids.has(id));
  roster.third = [...roster.third.filter(id => !ids.has(id)), ...ids];
  for (const p of players) (s.profileMlbDfa ??= []).push({
    id: `dfa:${date}:${p.id}`, playerId: p.id, from: teamId, designatedOn: date, bulletin,
    status: 'pending', ...(kind === 'release' ? { release: true as const } : {}), claims: [], guaranteed: p.contract?.major?.majorSalaryGuaranteed === true,
  });
  pendingCache.delete(s);
}

export function canClaimProfileMlbDfa(s: LeagueState, row: ProfileMlbDfa, teamId: TeamId, date: string): boolean {
  const policy = majorRosterPolicy(s), roster = s.rosters[teamId], p = s.players[row.playerId];
  const reserve = s.majorRoster?.reserve[teamId];
  if (!policy || row.status !== 'pending' || date < row.bulletin.receivedOn || date > row.bulletin.claimsCloseOn ||
      teamId === row.from || !p?.contract || p.teamId !== row.from || !reserve || !roster ||
      reserve.length >= policy.reserveLimit || orgIds(s, teamId).length >= policy.organizationLimit) return false;
  // A role that cannot enter the active list needs no whole-organization payroll forecast.
  // These are read-only admission checks; their order does not change bids or random draws.
  const limit = majorRosterLimits(s, date)!;
  const valid = reserve.filter(id => majorRegistrationAvailable(s, teamId, id, date));
  const pitchers = valid.filter(id => isPitcher(s.players[id]!)).length;
  const hitters = valid.length - pitchers;
  const fits = isPitcher(p) ? pitchers < limit.pitchers && hitters + pitchers < limit.active :
    hitters < limit.active - Math.min(limit.pitchers, pitchers);
  if (!fits) return false;
  // Winter claims join the coming roster. Its newly signed contracts need not have
  // a salary for the calendar year that just ended; use the same budget year and
  // renewal quote as the common FA and Rule 5 markets.
  const year = Math.max(Number(date.slice(0, 4)), s.offseason ? s.offseason.year + 1 : s.year);
  const amount = profileContractAnnual(p.contract, year);
  if (amount === undefined || (projectProfileMajorPayroll(s, teamId, year, { quoteAnnual: player => renewSalary(player, year, s) })?.major ?? Infinity) + amount > profilePayrollBudget(s, teamId) ||
      (profileMlbCpuAcquisitionCash(s, teamId, date, year, amount) ?? 0) < 0) return false;
  // W-legal uses a direct major placement. No assumed options, consent, or second DFA.
  return true;
}

export function claimProfileMlbDfa(s: LeagueState, id: string, teamId: TeamId, date: string): boolean {
  const row = s.profileMlbDfa?.find(item => item.id === id);
  if (!row || !canClaimProfileMlbDfa(s, row, teamId, date)) return false;
  if (!row.claims.includes(teamId)) row.claims.push(teamId);
  return true;
}

export function settleProfileMlbDfa(s: LeagueState, date: string): void {
  const expansion = s.user && s.twelve ? [s.user.teamId, s.twelve.teamId] as [string, string] : undefined;
  if (!s.profileMlbDfa || !expansion) return;
  for (const row of s.profileMlbDfa) {
    if (row.status !== 'pending' || date !== row.bulletin.claimsCloseOn) continue;
    const clubs = s.teams.map(team => team.id), year = Number(date.slice(0, 4));
    const calendar = profileFixedMajorPayCalendar(year);
    const history = [...s.history.filter(season => season.year !== year), { year, table: standings(clubs, s.scores) }];
    const records = Object.fromEntries(clubs.map(club => [club, history.flatMap(season => {
      const result = season.table.find(item => item.teamId === club);
      return result ? [{ year: season.year, wins: result.w, losses: result.l }] : [];
    })]));
    const first = profileFixedMajorPayCalendar(s.user!.firstTeamYear).majorOpening;
    const report = addCalendarDays(calendar.majorOpening, -33);
    const previousClaimsThisSpring = [...new Set(s.profileMlbDfa.flatMap(other =>
      other.playerId === row.playerId && other.to && other.resolvedOn && other.resolvedOn >= report &&
      other.resolvedOn < calendar.majorOpening ? [other.to] : []))];
    const priority = usWaiverPriority({
      clubs, waivingClub: row.from, claimsCloseOn: date, majorOpening: calendar.majorOpening, majorClosing: calendar.majorClosing,
      firstExpansionMajorOpening: first, expansion, records, previousClaimsThisSpring,
    });
    const roll = rng(`${s.seed}|profile-dfa-tie|${row.id}`);
    for (const tied of priority.unresolved) {
      const ranked = tied.map(id => ({ id, value: roll() })).sort((a, b) => a.value - b.value).map(entry => entry.id);
      priority.order.splice(priority.order.indexOf(tied[0]!), tied.length, ...ranked);
    }
    for (const club of priority.order) if (club !== s.user?.teamId && canClaimProfileMlbDfa(s, row, club, date)) row.claims.push(club);
    const to = priority.order.find(club => row.claims.includes(club) && canClaimProfileMlbDfa(s, row, club, date));
    row.resolvedOn = date;
    pendingCache.delete(s);
    if (!to) {
      if (row.release) {
        finishProfileMlbRelease(s, s.players[row.playerId]!, profileAcquisitionDate(s));
        row.status = 'released';
        continue;
      }
      row.status = row.rule5Return ? 'return-offered' : 'outrighted';
      if (row.rule5Return) openProfileRule5ReturnNotice(s, row.playerId, row.id, date);
      continue;
    }
    const p = s.players[row.playerId]!;
    const from = s.rosters[row.from]!;
    from.third = from.third.filter(id => id !== p.id);
    p.teamId = to;
    p.contract!.teamId = to;
    s.rosters[to]!.futures.push(p.id);
    s.majorRoster!.reserve[to]!.push(p.id);
    const hold = s.profileMlbRule5Holds?.[p.id];
    if (hold && !hold.restrictionEndedOn) hold.to = to;
    row.status = 'claimed';
    row.to = to;
    noteMove(s, p, 'waiver', row.from, to, undefined, date);
  }
}
