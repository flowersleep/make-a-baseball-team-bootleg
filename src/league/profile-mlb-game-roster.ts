import { minimumSalaryFor } from '../rules/profile';
import type { Player, TeamId } from '../model/types';
import { firstTeamIds, orgPlayers, type LeagueState } from './state';
import { currentValue, isPitcher, keepValue } from './players';
import { majorRegistrationAvailable, majorRosterLimits, majorRosterPolicy } from './profile-major-roster';
import { createProfileMajorPromotion, recordProfileContract } from './profile-service-contracts';
import { profileFixedMajorPayCalendar, projectProfileMajorPayroll } from './profile-major-payroll';
import { profileAvailableAcquisitionCash } from './profile-cash-state';
import { profilePayrollBudget } from './profile-organization';
import { designateProfileMlbPlayers, mlbDfaCandidates, pendingMlbDfa } from './profile-mlb-dfa';
import { profileRule5RequiresActive } from './profile-mlb-rule5-roster';
import { addCalendarDays } from './profile-calendar';
import { available } from './manager';

type Addition = { player: Player; promoted: Player; overBudget: boolean };
export interface ProfileGameReservePlan {
  additions: Addition[];
  designations: Player[];
  releases?: Player[];
}

/** Replace only missing playable positions using owned players and available reserve places. */
export function planProfileGameReserve(
  s: LeagueState, teamId: TeamId, date: string, healthyReserve: string[], readyToday: (id: string) => boolean,
): ProfileGameReservePlan {
  const policy = majorRosterPolicy(s)!, reserve = s.majorRoster!.reserve[teamId]!;
  const limits = majorRosterLimits(s, date)!;
  const plan: ProfileGameReservePlan = { additions: [], designations: [] };
  if (!s.profileCash || !s.user) return plan;
  const budget = profilePayrollBudget(s, teamId);
  const calendar = profileFixedMajorPayCalendar(s.year);
  let annual = projectProfileMajorPayroll(s, teamId, s.year, { calendar })!.major;
  let cash = profileAvailableAcquisitionCash(s, teamId)!;
  const from = date < calendar.majorOpening ? calendar.majorOpening : date;
  const daysLeft = Math.max(0, (Date.parse(calendar.majorClosing) - Date.parse(from)) / 86_400_000 + 1);
  const periodDays = (Date.parse(calendar.majorClosing) - Date.parse(calendar.majorOpening)) / 86_400_000 + 1;
  const candidates = orgPlayers(s, teamId).filter(p => p.status === 'active' && p.contract?.major?.kind === 'minor' &&
    !reserve.includes(p.id) && readyToday(p.id)).sort((a, b) => currentValue(b) - currentValue(a) || a.id.localeCompare(b.id));
  const { additions, designations } = plan;
  const replacement = new Map<boolean, Player[]>();
  let hitters = healthyReserve.filter(id => !isPitcher(s.players[id]!)).length;
  let pitchers = healthyReserve.length - hitters;
  const legal = new Set(reserve.filter(id => majorRegistrationAvailable(s, teamId, id, date)));
  let legalPitchers = [...legal].filter(id => isPitcher(s.players[id]!)).length;
  let legalHitters = legal.size - legalPitchers;
  while (hitters < 9 || pitchers === 0 || legalHitters + Math.min(limits.pitchers, legalPitchers) < limits.minimum) {
    const needHitter = hitters < 9 || legalHitters < limits.minimum - limits.pitchers;
    const needPitcher = pitchers === 0;
    let accepted = false;
    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i]!, pitcher = isPitcher(p);
      if ((needHitter || !needPitcher && legalPitchers >= limits.pitchers) && pitcher || !needHitter && needPitcher && !pitcher) continue;
      let designated: Player | undefined;
      if (reserve.length + additions.length - designations.length >= policy.reserveLimit) {
        if (teamId === s.user.teamId) continue;
        let options = replacement.get(!pitcher);
        if (!options) { options = mlbDfaCandidates(s, teamId, date, !pitcher); replacement.set(!pitcher, options); }
        designated = options.find(row => !designations.includes(row) &&
          (pitcher ? hitters > 9 && legalHitters > limits.minimum - limits.pitchers : pitchers > limits.pitchers));
        // An injured non-regular cannot clear outright waivers as a healthy player.
        // Use the existing release-waiver path, retaining every owed salary, only
        // when no ordinary designation can restore the mandatory playable roster.
        designated ??= reserve.map(id => s.players[id]!).filter(row =>
          s.injuries[row.id]?.onList && !s.rosters[teamId]!.active.includes(row.id) &&
          !designations.includes(row) && !pendingMlbDfa(s, row.id) &&
          !profileRule5RequiresActive(s, row.id, date) &&
          !(s.profileMlbRule5Holds?.[row.id]?.salaryShare?.through && s.profileMlbRule5Holds[row.id]!.salaryShare!.through >= date))
          .sort((a, b) => keepValue(a, s.year) - keepValue(b, s.year) || a.id.localeCompare(b.id))[0];
        if (!designated) continue;
      }
      const promoted = { ...p, service: structuredClone(p.service) };
      const contractPlan = createProfileMajorPromotion(s, promoted, s.year, date);
      const overBudget = annual + contractPlan.quote.annual > budget;
      const remainingPay = contractPlan.quote.annual * daysLeft / periodDays;
      const regular = s.phase === 'regular' && date >= calendar.majorOpening && date <= calendar.majorClosing;
      if (overBudget && (!regular || contractPlan.quote.annual !== minimumSalaryFor(s.year) || remainingPay > cash)) continue;
      recordProfileContract(s, promoted, contractPlan.contract, s.year, date, contractPlan.quote, {
        guarantee: contractPlan.contract.major!.majorSalaryGuaranteed, basis: 'C1-T1-C2', term: contractPlan.contract.major!.term!,
      });
      promoted.contract = contractPlan.contract;
      additions.push({ player: p, promoted, overBudget });
      if (designated) {
        designations.push(designated);
        if (s.injuries[designated.id]?.onList) (plan.releases ??= []).push(designated);
        if (healthyReserve.includes(designated.id)) {
          if (isPitcher(designated)) pitchers--; else hitters--;
        }
        if (legal.has(designated.id)) {
          if (isPitcher(designated)) legalPitchers--; else legalHitters--;
        }
      }
      annual += contractPlan.quote.annual;
      cash -= remainingPay;
      if (pitcher) { pitchers++; legalPitchers++; }
      else { hitters++; legalHitters++; }
      candidates.splice(i, 1);
      accepted = true;
      break;
    }
    if (!accepted) break;
  }
  return plan;
}

export function reviewProfileMlbOpeningRoster(s: LeagueState, date: string): void {
  const opening = s.schedule[0]?.date;
  if (!s.profileCash || s.phase !== 'regular' || !opening || addCalendarDays(date, 33) !== opening) return;
  const limits = majorRosterLimits(s, date)!;
  const canField = (ids: string[]) => {
    const pitchers = ids.filter(id => isPitcher(s.players[id]!)).length;
    const hitters = ids.length - pitchers;
    return pitchers > 0 && hitters >= 9 && hitters + Math.min(limits.pitchers, pitchers) >= limits.minimum;
  };
  for (const teamId of firstTeamIds(s)) {
    const reserve = s.majorRoster?.reserve[teamId];
    if (teamId === s.user?.teamId || !reserve) continue;
    const ready = (id: string) => available(s, id) && majorRegistrationAvailable(s, teamId, id, date);
    const healthy = reserve.filter(ready);
    if (canField(healthy)) continue;
    const plan = planProfileGameReserve(s, teamId, date, healthy, ready);
    const designated = new Set(plan.designations.map(p => p.id));
    const combined = [...healthy.filter(id => !designated.has(id)), ...plan.additions.map(({ player }) => player.id)];
    if (plan.additions.length && canField(combined)) commitProfileGameReserve(s, teamId, date, plan);
  }
}

export function commitProfileGameReserve(s: LeagueState, teamId: TeamId, date: string, plan: ProfileGameReservePlan): void {
  const releases = new Set(plan.releases ?? []);
  designateProfileMlbPlayers(s, teamId, date, plan.designations.filter(p => !releases.has(p)));
  designateProfileMlbPlayers(s, teamId, date, [...releases], 'release');
  const reserve = s.majorRoster!.reserve[teamId]!;
  for (const { player, promoted, overBudget } of plan.additions) {
    player.contract = promoted.contract;
    player.service = promoted.service;
    reserve.push(player.id);
    if (overBudget) (s.profileMlbMinimumPromotions ??= []).push({ date, teamId, playerId: player.id, reason: 'active-roster-minimum' });
  }
}
