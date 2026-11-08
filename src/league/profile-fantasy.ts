import { rng } from '../draftroom';
import type { Player, PlayerId, TeamId } from '../model/types';
import { leagueProfile, minimumSalaryFor } from '../rules/profile';
import { rulesFor } from '../rules/history';
import type { FantasyDraft } from './fantasy';
import { farmLevel } from './farm';
import { ageIn, isForeign, isPitcher, keepValue } from './players';
import { salaryIn } from './contracts';
import { orgIds, type LeagueState } from './state';
import { profilePayrollBudget } from './profile-organization';
import { profileAcquisitionDate } from './profile-calendar';
import { invalidateMajorOwnership } from './profile-ownership-scope';
import { noteMove } from './moves';
import { pendingMlbDfa } from './profile-mlb-dfa';
import { profileRule5RequiresActive } from './profile-mlb-rule5-roster';
import { k } from '../i18n';

/** Annual rookie recruitment finishes before this redistribution. Its signed rookies are
 * already in the pool, so the scenario never manufactures a second year's draft class.
 * Selection is a plan until the final pick: every intermediate save keeps valid ownership. */
export function openProfileFantasy(s: LeagueState, year: number): FantasyDraft {
  const order = s.teams.filter(t => s.rosters[t.id]).map(t => t.id);
  const date = profileAcquisitionDate(s);
  const unavailable = new Set((s.waivers ?? []).map(row => row.id));
  const from: Record<PlayerId, TeamId> = {};
  for (const club of order) for (const id of orgIds(s, club)) {
    const p = s.players[id]!;
    if (p.status === 'active' && p.contract && !isForeign(p) && !unavailable.has(id) && !pendingMlbDfa(s, id) && !profileRule5RequiresActive(s, id, date) &&
      !(s.profileMlbRule5Holds?.[id]?.salaryShare?.through && s.profileMlbRule5Holds[id]!.salaryShare!.through >= date)) from[id] = club;
  }
  const random = rng(`${s.seed}|fantasy|${year}`);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return { year, order, rounds: Math.max(rulesFor(year + 1).rosterLimit, ...order.map(team => orgIds(s, team).length)), next: 0,
    pool: Object.keys(from), from, rookies: 0, picks: [] };
}

const isReserve = (s: LeagueState, f: FantasyDraft, id: string) => !!s.majorRoster?.reserve[(f.from[id] ?? s.players[id]?.teamId)!]?.includes(id);
const drafted = (f: FantasyDraft, team: TeamId) => f.picks.filter(row => row.teamId === team).map(row => row.id);
const retained = (s: LeagueState, f: FantasyDraft, team: TeamId) => orgIds(s, team).filter(id => !f.from[id]);
const pickedIds = (s: LeagueState, f: FantasyDraft, team: TeamId) => [...retained(s, f, team), ...drafted(f, team)];

interface PickCapacity {
  next: number; picks: number; pool: readonly string[]; poolSet: Set<string>; reserved: Set<string>;
  limit: number; reserveLimit: number | undefined; remainingReserve: number; totalReserveRoom: number;
  clubs: Map<string, { total: number; reserve: number }>;
}
const capacities = new WeakMap<FantasyDraft, PickCapacity>();
function pickCapacity(s: LeagueState, f: FantasyDraft): PickCapacity {
  const old = capacities.get(f);
  if (old?.next === f.next && old.picks === f.picks.length && old.pool === f.pool) return old;
  const limit = f.rounds, reserveLimit = leagueProfile().majorRoster?.reserveLimit ?? rulesFor(f.year + 1).rosterLimit;
  const reserved = new Set(s.majorRoster ? Object.values(s.majorRoster.reserve).flat()
    : f.order.flatMap(team => orgIds(s, team).filter(id => s.players[id]!.contract?.kind !== 'development')));
  const clubs = new Map(f.order.map(team => {
    const ids = pickedIds(s, f, team);
    return [team, { total: ids.length, reserve: ids.filter(id => reserved.has(id)).length }] as const;
  }));
  const value: PickCapacity = { next: f.next, picks: f.picks.length, pool: f.pool, poolSet: new Set(f.pool), reserved,
    limit, reserveLimit, remainingReserve: f.pool.filter(id => reserved.has(id)).length,
    totalReserveRoom: [...clubs.values()].reduce((sum, row) => sum + Math.max(0, Math.min(limit - row.total, (reserveLimit ?? limit) - row.reserve)), 0), clubs };
  capacities.set(f, value);
  return value;
}

/** Preserve capacity for every remaining 40-man player, even when a user picks a minor first. */
export function profileFantasyPickAllowed(s: LeagueState, f: FantasyDraft, team: TeamId, p: Player): boolean {
  const c = pickCapacity(s, f), { limit, reserveLimit } = c;
  if (!c.poolSet.has(p.id)) return false;
  const picked = c.clubs.get(team)!;
  if (picked.total >= limit) return false;
  if (!reserveLimit) return true;
  const reserve = c.reserved.has(p.id);
  if (reserve && picked.reserve >= reserveLimit) return false;
  const remainingReserve = c.remainingReserve - (reserve ? 1 : 0);
  const capacity = c.totalReserveRoom - Math.min(limit - picked.total, reserveLimit - picked.reserve)
    + Math.max(0, Math.min(limit - picked.total - 1, reserveLimit - picked.reserve - (reserve ? 1 : 0)));
  return capacity >= remainingReserve;
}

const kind = (p: Player) => isPitcher(p) ? p.role : p.position === 'C' ? 'C'
  : ['LF', 'CF', 'RF'].includes(p.position ?? '') ? 'OF' : 'IF';
export function profileFantasyCounts(s: LeagueState, f: FantasyDraft, team: TeamId) {
  const counts: Record<string, number> = {};
  for (const id of pickedIds(s, f, team)) {
    const key = kind(s.players[id]!);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
export function profileFantasyPay(s: LeagueState, f: FantasyDraft, team: TeamId) {
  return pickedIds(s, f, team).reduce((sum, id) => sum + salaryIn(s.players[id]!, f.year + 1), 0);
}
/** The existing MLB payroll budget also applies when contracts are acquired by redraft.
 * Leave the same minimum-pay September depth used by ordinary CPU recruitment. */
export function profileFantasyWithinBudget(s: LeagueState, f: FantasyDraft, team: TeamId, p: Player, pay: number): boolean {
  const policy = leagueProfile().majorRoster;
  if (!policy) return true;
  const capacity = pickCapacity(s, f), picked = capacity.clubs.get(team)!;
  const reserved = picked.reserve + (capacity.reserved.has(p.id) ? 1 : 0);
  const depth = Math.max(0, Math.min(policy.september.active, capacity.limit) - reserved) * minimumSalaryFor(f.year + 1);
  return pay + salaryIn(p, f.year + 1) + depth <= profilePayrollBudget(s, team);
}
export const profileFantasyTargets = (year: number) => Object.fromEntries(Object.entries({ SP: 13, RP: 15, C: 5, IF: 12, OF: 10 })
  .map(([key, count]) => [key, Math.round(count * rulesFor(year).rosterLimit / 55)]));
export function profileFantasyScore(s: LeagueState, f: FantasyDraft, team: TeamId, p: Player,
  counts = profileFantasyCounts(s, f, team), pay = profileFantasyPay(s, f, team)): number {
  const targets: Record<string, number> = { SP: 13, RP: 15, C: 5, IF: 12, OF: 10 };
  const scale = rulesFor(f.year + 1).rosterLimit / 55, key = kind(p);
  const need = Math.max(-6, Math.min(4, ((targets[key] ?? 10) * scale - (counts[key] ?? 0)) * .6));
  const age = ageIn(p, f.year + 1), old = age >= 33 ? (age - 32) * 1.2 : 0;
  const room = profilePayrollBudget(s, team) * 1.1 - pay;
  const over = Math.max(0, salaryIn(p, f.year + 1) - Math.max(0, room)) /
    (leagueProfile().scenarioSalary * 10_000 / 16_071);
  return keepValue(p, f.year + 1) + need - old - over * 1.5;
}

/** Same-day atomic redistribution; contracts, accrued wages and previous income stay intact. */
export function commitProfileFantasy(s: LeagueState, f: FantasyDraft): void {
  if (f.pool.length) throw new Error('Fantasy redistribution has unassigned contracts');
  const destinations = new Map(f.picks.map(pick => [pick.id, pick.teamId]));
  if (destinations.size !== Object.keys(f.from).length) throw new Error('Fantasy contract ownership is incomplete');
  const reserve = s.majorRoster ? Object.fromEntries(f.order.map(team => [team,
    [...s.majorRoster!.reserve[team]!.filter(id => !f.from[id]),
      ...drafted(f, team).filter(id => isReserve(s, f, id))]])) : undefined;
  for (const team of f.order) {
    const ids = pickedIds(s, f, team);
    if (ids.length > f.rounds || reserve && reserve[team]!.length > leagueProfile().majorRoster!.reserveLimit ||
      !reserve && ids.filter(id => s.players[id]!.contract?.kind !== 'development').length > rulesFor(f.year + 1).rosterLimit)
      throw new Error('Fantasy roster exceeds the profile limit');
  }
  const date = profileAcquisitionDate(s);
  for (const [id] of destinations) {
    const p = s.players[id];
    if (!p?.contract || p.teamId !== f.from[id]) throw new Error('Fantasy plan no longer matches its contracts');
  }
  for (const team of f.order) {
    const roster = s.rosters[team]!;
    for (const key of ['active', farmLevel().rosterKey, 'third'] as const) roster[key] = roster[key].filter(id => !f.from[id]);
  }
  for (const [id, to] of destinations) {
    const p = s.players[id]!;
    const from = f.from[id]!;
    p.teamId = to; p.contract!.teamId = to;
    s.rosters[to]![farmLevel().rosterKey].push(id);
    noteMove(s, p, 'special', from, to, k('league.fantasy.text.bc92c419'), date);
  }
  if (reserve) Object.assign(s.majorRoster!.reserve, reserve);
  invalidateMajorOwnership(s);
}
