import { minimumSalaryFor } from '../rules/profile';
import type { Player, TeamId } from '../model/types';
import { orgPlayers, type LeagueState } from './state';
import { currentValue, isPitcher } from './players';
import { majorRosterLimits, majorRosterPolicy } from './profile-major-roster';
import { createProfileMajorPromotion, recordProfileContract } from './profile-service-contracts';
import { createProfileMajorPayCalendar, projectProfileMajorPayroll } from './profile-major-payroll';
import { profileAvailableAcquisitionCash } from './profile-cash-state';
import { profilePayrollBudget } from './profile-organization';

type Addition = { player: Player; promoted: Player; overBudget: boolean };

/** Replace only the missing playable positions, using owned players and open 40-man places. */
export function planProfileGameReserve(
  s: LeagueState, teamId: TeamId, date: string, healthyReserve: string[], readyToday: (id: string) => boolean,
): Addition[] {
  const policy = majorRosterPolicy(s)!, reserve = s.majorRoster!.reserve[teamId]!;
  const limits = majorRosterLimits(s, date)!;
  if (!s.profileCash || !s.user || reserve.length >= policy.reserveLimit) return [];
  const budget = profilePayrollBudget(s, teamId);
  const calendar = createProfileMajorPayCalendar(s.year);
  let annual = projectProfileMajorPayroll(s, teamId, s.year, { calendar })!.major;
  let cash = profileAvailableAcquisitionCash(s, teamId)!;
  const daysLeft = Math.max(0, (Date.parse(calendar.majorClosing) - Date.parse(date)) / 86_400_000 + 1);
  const periodDays = (Date.parse(calendar.majorClosing) - Date.parse(calendar.majorOpening)) / 86_400_000 + 1;
  const candidates = orgPlayers(s, teamId).filter(p => p.status === 'active' && p.contract?.major?.kind === 'minor' &&
    !reserve.includes(p.id) && readyToday(p.id)).sort((a, b) => currentValue(b) - currentValue(a) || a.id.localeCompare(b.id));
  const additions: Addition[] = [];
  let hitters = healthyReserve.filter(id => !isPitcher(s.players[id]!)).length;
  let pitchers = healthyReserve.length - hitters;
  while (reserve.length + additions.length < policy.reserveLimit &&
      (hitters < 9 || pitchers === 0 || hitters + Math.min(limits.pitchers, pitchers) < limits.minimum)) {
    const needHitter = hitters < Math.max(9, limits.minimum - limits.pitchers);
    const needPitcher = pitchers === 0;
    let accepted = false;
    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i]!, pitcher = isPitcher(p);
      if ((needHitter || pitchers >= limits.pitchers) && pitcher || !needHitter && needPitcher && !pitcher) continue;
      const promoted = { ...p, service: structuredClone(p.service) };
      const plan = createProfileMajorPromotion(s, promoted, s.year, date);
      const overBudget = annual + plan.quote.annual > budget;
      const remainingPay = plan.quote.annual * daysLeft / periodDays;
      const september = s.phase === 'regular' && date.slice(5) >= policy.september.from;
      if (overBudget && (!september || plan.quote.annual !== minimumSalaryFor(s.year) || remainingPay > cash)) continue;
      recordProfileContract(s, promoted, plan.contract, s.year, date, plan.quote, {
        guarantee: plan.contract.major!.majorSalaryGuaranteed, basis: 'C1-T1-C2', term: plan.contract.major!.term!,
      });
      promoted.contract = plan.contract;
      additions.push({ player: p, promoted, overBudget });
      annual += plan.quote.annual;
      if (overBudget) cash -= remainingPay;
      if (pitcher) pitchers++; else hitters++;
      candidates.splice(i, 1);
      accepted = true;
      break;
    }
    if (!accepted) break;
  }
  return additions;
}

export function commitProfileGameReserve(s: LeagueState, teamId: TeamId, date: string, additions: Addition[]): void {
  const reserve = s.majorRoster!.reserve[teamId]!;
  for (const { player, promoted, overBudget } of additions) {
    player.contract = promoted.contract;
    player.service = promoted.service;
    reserve.push(player.id);
    if (overBudget) (s.profileMlbMinimumPromotions ??= []).push({ date, teamId, playerId: player.id });
  }
}
