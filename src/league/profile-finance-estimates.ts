import type { LeagueState } from './state';
import { profileOf } from '../rules/profile';
import { projectProfileMajorPayroll } from './profile-major-payroll';
import { assessProfileCbt, settleProfileF1, type ProfileCbtAssessmentRow } from './profile-major-finance';
import { renewSalary } from './contracts';

export interface ProfileFinanceEstimateBook {
  basis: 'F-est';
  clubs: Record<string, { openingCash: number; cash: number; consecutiveOverages: number }>;
  seasons: (ReturnType<typeof settleProfileF1> & { openingCash: number; closingCash: number })[];
}

/** Only the game-less twenty-year bootstrap may use this budget ledger. It never creates games,
 * attendance receipts, salary-payment evidence, or a tax-payment record. Actual periods must use
 * their dated books. All candidate admission should read this cash in addition to annual budgets. */
export function recordProfileHistoryFinanceEstimate(s: LeagueState, year: number): void {
  const profile = profileOf(s.league ?? 'kbo');
  if (!profile.economy?.major || !profile.competitiveBalanceTax) return;
  if (s.profileHistory?.kind !== 'fast' || s.year !== year) throw new Error('F-est cannot replace an actual financial year');
  const policy = profile.economy, initial = profile.founding?.budgetPlans?.standard;
  if (!initial) throw new Error('F-est requires an explicit operating plan');
  const previous = s.profileFinanceEstimates ?? { basis: 'F-est' as const, clubs: {}, seasons: [] };
  if (s.teams.every(team => previous.seasons.some(row => row.year === year && row.clubId === team.id))) return;
  if (previous.seasons.some(row => row.year === year)) throw new Error('Partial F-est year cannot be silently overwritten');
  const next = structuredClone(previous);
  for (const team of s.teams) {
    const club = next.clubs[team.id] ??= { openingCash: initial.fund, cash: initial.fund, consecutiveOverages: 0 };
    const projection = projectProfileMajorPayroll(s, team.id, year, { quoteAnnual: player => renewSalary(player, year, s) });
    if (!projection) throw new Error('Missing native contract forecast');
    const reserve = new Set(s.majorRoster?.reserve[team.id] ?? []);
    const charges: ProfileCbtAssessmentRow[] = projection.rows.filter(row => reserve.has(row.id)).map(row => {
      const contract = s.players[row.id]!.contract!, guarantee = contract.major?.majorSalaryGuaranteed;
      const amount = guarantee ? (contract.salaries.reduce((sum, salary) => sum + salary.amount, 0) + contract.signingBonus) / contract.salaries.length : row.major + row.minor;
      return { id: `F-est:${year}:${row.id}`, playerId: row.id, clubId: team.id, year, amount, basis: 'contract-aav', evidenceId: `estimated-contract:${year}:${row.id}` };
    });
    const cbt = assessProfileCbt(profile.competitiveBalanceTax, year, team.id, s.teams.length, charges, club.consecutiveOverages);
    const games = profile.rules.league.gamesPerClub / 2;
    const result = settleProfileF1({ year, clubId: team.id, plan: 'standard', basis: 'F-est', phase: 'major', homeGames: games,
      attendance: games * policy.major!.baselineAttendance, majorPayroll: projection.major, minorPayroll: projection.minor,
      bonuses: 0, construction: 0, cbt, postseasonNet: 0, transfersIn: 0, transfersOut: 0 });
    const openingCash = club.cash;
    club.cash = Math.round((club.cash + result.net) * 1_000) / 1_000;
    club.consecutiveOverages = cbt.consecutiveOverages;
    next.seasons.push({ ...result, openingCash, closingCash: club.cash });
  }
  s.profileFinanceEstimates = next;
}
