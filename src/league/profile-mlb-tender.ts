import type { Player, PlayerId, TeamId } from '../model/types';
import { minimumSalaryFor, profileOf } from '../rules/profile';
import { mlbTenderDate } from '../rules/profiles/mlb-calendar';
import { renewSalary } from './contracts';
import { addProfileNonTenderTalks } from './fa';
import { noteMove } from './moves';
import { removeFromRoster } from './offseason';
import { isPitcher, keepValue } from './players';
import { profileContractAnnual } from './profile-contract-term';
import { profileFixedMajorPayCalendar } from './profile-major-payroll';
import { profileMlbCpuAcquisitionCash } from './profile-mlb-roster-cash';
import { profileRule5RequiresActive } from './profile-mlb-rule5-roster';
import { majorRosterPolicy } from './profile-major-roster';
import { profilePayrollBudget } from './profile-organization';
import { profileServiceFreeAgent } from './profile-service-free-agency';
import { firstTeamIds, orgPlayers, type LeagueState } from './state';

export interface ProfileMlbNonTender {
  playerId: PlayerId;
  teamId: TeamId;
  date: string;
  quotedAnnual: number;
  reason: 'mandatory-roster-cash';
}

export function reviewProfileMlbTenders(s: LeagueState, date: string): void {
  const offseason = s.offseason;
  if (!s.profileCash || !s.user || !offseason || s.profileHistory || date !== mlbTenderDate(offseason.year)) return;
  const previous = (s.profileMlbNonTenders ??= {});
  if (previous[offseason.year]) return;
  const next = offseason.year + 1, minimum = minimumSalaryFor(next);
  const profile = profileOf('mlb'), policy = majorRosterPolicy(s)!;
  const opening = profileFixedMajorPayCalendar(next).majorOpening;
  const rows: ProfileMlbNonTender[] = [];
  for (const club of firstTeamIds(s, next)) {
    if (club === s.user.teamId) continue;
    const reserve = new Set(s.majorRoster?.reserve[club] ?? []);
    const owned = orgPlayers(s, club).filter(p => p.status === 'active');
    const major = owned.filter(p => p.contract?.major?.kind === 'major');
    const underControl = major.filter(p => !profileServiceFreeAgent(p, next, profile.serviceArbitration!));
    const quoted = underControl.map(p => ({
      p, wage: profileContractAnnual(p.contract, next) ?? renewSalary(p, next, s),
    }));
    const candidates = quoted.filter(({ p, wage }) => reserve.has(p.id) && wage > minimum &&
      !p.contract!.major!.majorSalaryGuaranteed && profileContractAnnual(p.contract, next) === undefined &&
      !profileRule5RequiresActive(s, p.id, opening))
      .map(row => ({ ...row, valuePerCost: keepValue(row.p, next) / (row.wage - minimum) }))
      .sort((a, b) => a.valuePerCost - b.valuePerCost || a.p.id.localeCompare(b.p.id));
    let committed = quoted.reduce((sum, row) => sum + row.wage, 0);
    let returning = underControl.filter(p => reserve.has(p.id)).length;
    const budget = profilePayrollBudget(s, club);
    const nonTendered = new Set<PlayerId>();
    const playable = (candidate: Player) => {
      const depth = owned.filter(p => p !== candidate && !nonTendered.has(p.id) &&
        (p.contract?.major?.kind === 'minor' || underControl.includes(p)) && (!s.injuries[p.id] || s.injuries[p.id]!.until <= opening));
      const arms = depth.filter(isPitcher);
      return arms.length >= policy.september.pitchers && depth.length - arms.length >= policy.september.active - policy.september.pitchers &&
        arms.filter(p => p.role === 'SP').length >= 5 && depth.filter(p => p.position === 'C').length >= 2;
    };
    for (const { p, wage } of candidates) {
      const shortfallWages = Math.max(0, policy.september.active - returning) * minimum;
      if (committed + shortfallWages <= budget && (profileMlbCpuAcquisitionCash(s, club, date, next) ?? 0) >= minimum) break;
      if (!playable(p)) continue;
      nonTendered.add(p.id);
      committed -= wage;
      returning--;
      rows.push({ playerId: p.id, teamId: club, date, quotedAnnual: wage, reason: 'mandatory-roster-cash' });
      noteMove(s, p, 'release', club, null, undefined, date);
      removeFromRoster(s, p);
      p.teamId = null;
      p.status = 'freeAgent';
      p.service.profileFaDeclaration = { year: offseason.year, declaredOn: date, from: club, retainedBy: null, overseasEligible: false };
    }
  }
  previous[offseason.year] = rows;
  if (offseason.fa) addProfileNonTenderTalks(s, offseason.fa, next);
}
