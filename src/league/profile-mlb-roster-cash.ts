import { scenarioOf } from './scenarios';
import type { TeamId } from '../model/types';
import { minimumSalaryFor, profileOf } from '../rules/profile';
import { MLB_ECONOMY } from '../rules/profiles/mlb-economy';
import { MLB_FOUNDING_BUDGETS } from '../rules/profiles/mlb-founding';
import { profileAvailableAcquisitionCash } from './profile-cash-state';
import { profileContractAnnual } from './profile-contract-term';
import { renewSalary } from './contracts';
import { profileFixedMajorPayCalendar } from './profile-major-payroll';
import { majorRosterPolicy } from './profile-major-roster';
import { profileServiceFreeAgent } from './profile-service-free-agency';
import { orgIds, type LeagueState } from './state';

const day = 86_400_000;
const calendarDays = (from: string, to: string) => Math.max(0, (Date.parse(to) - Date.parse(from)) / day + 1);
const later = (a: string, b: string) => a > b ? a : b;
const earlier = (a: string, b: string) => a < b ? a : b;
interface CachedRosterForecast {
  active: readonly string[];
  reserve?: readonly string[];
  forecastYear: number;
  low: number;
}
const forecasts = new WeakMap<LeagueState, { date: string; clubs: Map<TeamId, CachedRosterForecast> }>();
const homeSchedules = new WeakMap<LeagueState, { date: string; schedule: LeagueState['schedule']; next: number; length: number; counts: Map<TeamId, number[]> }>();
function remainingHomeMonths(s: LeagueState, club: TeamId, date: string): readonly number[] {
  let saved = homeSchedules.get(s);
  if (!saved || saved.date !== date || saved.schedule !== s.schedule || saved.next !== s.next || saved.length !== s.schedule.length) {
    const counts = new Map<TeamId, number[]>();
    for (const game of s.schedule) {
      if (game.date < date) continue;
      let months = counts.get(game.home);
      if (!months) { months = new Array<number>(12).fill(0); counts.set(game.home, months); }
      months[Number(game.date.slice(5, 7)) - 1]!++;
    }
    saved = { date, schedule: s.schedule, next: s.next, length: s.schedule.length, counts };
    homeSchedules.set(s, saved);
  }
  return saved.counts.get(club) ?? [];
}

/** Conservative planning estimate. This does not reserve or post cash in the player's ledger. */
export function profileMlbCpuAcquisitionCash(s: LeagueState, club: TeamId, date: string, targetYear = Number(date.slice(0, 4)),
  additionalMajorAnnual = 0): number | undefined {
  const available = profileAvailableAcquisitionCash(s, club);
  const policy = majorRosterPolicy(s);
  const team = s.teams.find(t => t.id === club), roster = s.rosters[club];
  if (available === undefined || !s.user || s.profileHistory || s.user.teamId === club || !policy || !team || !roster) return available;
  const dateYear = Number(date.slice(0, 4)), firstTeamYear = team.firstTeamFrom ?? Infinity;
  const forecastYear = Math.max(dateYear, targetYear, s.offseason ? s.offseason.year + 1 : dateYear + 1);
  // Minor intake does not alter major contracts. Reuse the forecast for this day's
  // several hundred rookie rights, while always re-reading actual acquisition cash.
  let memo = additionalMajorAnnual === 0 ? forecasts.get(s) : undefined;
  if (additionalMajorAnnual === 0 && memo?.date !== date) {
    memo = { date, clubs: new Map() };
    forecasts.set(s, memo);
  }
  const reserve = s.majorRoster?.reserve[club], cached = memo?.clubs.get(club);
  if (cached && cached.active === roster.active && cached.reserve === reserve && cached.forecastYear === forecastYear) return available + cached.low;
  const netGate = MLB_ECONOMY.major!.baselineAttendance * (scenarioOf(s)?.crowd ?? 1) * (MLB_ECONOMY.ticket.price + MLB_ECONOMY.concessions.operator) - MLB_ECONOMY.perHomeGame;
  const costs = MLB_ECONOMY.major!.annualStaff + MLB_ECONOMY.major!.annualMaintenance + MLB_ECONOMY.major!.cashBenefits + MLB_ECONOMY.farm;
  const netFixedRevenue = MLB_ECONOMY.localBroadcast.base + MLB_ECONOMY.sponsor.base + MLB_ECONOMY.major!.annualMerchandise;
  const plan = club === s.twelve?.teamId ? s.user.settings.financePlan ?? 'standard' : 'standard';
  const service = profileOf('mlb').serviceArbitration!;
  const active = new Set(roster.active);
  const owned = orgIds(s, club).map(id => s.players[id]!).filter(p => p.status === 'active' && p.contract?.major?.kind === 'major');
  let balance = 0, low = 0;
  for (let year = dateYear; year <= forecastYear; year++) {
    const playing = year >= firstTeamYear;
    const season = profileFixedMajorPayCalendar(year);
    const denominator = calendarDays(season.majorOpening, season.majorClosing);
    const wageFloor = minimumSalaryFor(year);
    const founding = team.founded === year && s.profileCash!.cash.clubs[club]!.opening.openedOn.startsWith(`${year}-`);
    const opening = s.profileCash!.cash.clubs[club]!.opening.openedOn;
    const fixedNet = (MLB_FOUNDING_BUDGETS[plan].support - costs + (playing ? netFixedRevenue : 0)) / 12;
    let annualWages = 0, paidMajors = 0;
    for (const p of owned) {
      const regular = active.has(p.id) || s.injuries[p.id]?.onList;
      if (!regular && !p.contract!.major!.majorSalaryGuaranteed) continue;
      const renewal = regular && year > dateYear && !profileServiceFreeAgent(p, year, service);
      const annual = profileContractAnnual(p.contract, year) ?? (renewal ? renewSalary(p, year, s) : 0);
      annualWages += annual;
      if (regular && annual > 0) paidMajors++;
    }
    // Fully paid minimum salaries for projected shortfalls cover September's 28 places.
    if (playing) annualWages += Math.max(0, policy.september.active - paidMajors) * wageFloor;
    if (year === targetYear) annualWages += additionalMajorAnnual;
    const scheduled = playing && s.schedule[0]?.date.startsWith(`${year}-`) ? s.schedule : undefined;
    const homeByMonth = scheduled ? remainingHomeMonths(s, club, date) : [];
    for (let month = year === dateYear ? Number(date.slice(5, 7)) : 1; month <= 12; month++) {
      const start = `${year}-${String(month).padStart(2, '0')}-01`;
      const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
      const wageDays = calendarDays(later(later(start, date), season.majorOpening), earlier(end, season.majorClosing));
      const games = scheduled ? homeByMonth[month - 1] ?? 0 : playing ? wageDays * 81 / denominator : 0;
      const fixed = founding ? fixedNet * 12 * calendarDays(later(start, opening), end) / calendarDays(`${year}-01-01`, `${year}-12-31`) : fixedNet;
      balance += fixed + games * netGate - annualWages * wageDays / denominator;
      low = Math.min(low, balance);
    }
  }
  memo?.clubs.set(club, { active: roster.active, reserve, forecastYear, low });
  return available + low;
}
