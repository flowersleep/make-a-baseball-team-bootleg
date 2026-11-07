import type { LeagueState } from './state';
import { profileOf } from '../rules/profile';
import { projectProfileMajorPayroll } from './profile-major-payroll';
import { assessProfileCbt, settleProfileF1, type ProfileCbtAssessmentRow, type ProfileCbtReceipt } from './profile-major-finance';
import { renewSalary } from './contracts';
import { profileGuaranteedContractAav } from './profile-contract-term';
import { isProfileFinancePristineStart, profileFastFinanceBounds, profileFinanceBookProblem } from './profile-finance-validation';

export type ProfileHistoryProjection = 'annual-contract-projection' | 'initial-minor-contract-projection';
export interface ProfileFinanceEstimateBook {
  schema: 1;
  basis: 'F-est';
  origin: { year: number; lastFastYear: number; source: 'approved-standard-operating-plan'; plan: 'standard'; openingCash: number; clubIds: string[] };
  clubs: Record<string, { openingCash: number; cash: number; consecutiveOverages: number }>;
  seasons: (ReturnType<typeof settleProfileF1> & { openingCash: number; closingCash: number; projection: ProfileHistoryProjection; cbt: ProfileCbtReceipt })[];
  fastClosures?: { year: number; receiptCount: number; receipts: { id: string; basePaid: number; basis: 'conservative-bootstrap' }[]; projection: ProfileHistoryProjection }[];
}
const cash = (value: number) => Math.round(value * 1_000) / 1_000;

function context(s: LeagueState, year: number) {
  const profile = profileOf(s.league ?? 'kbo');
  if (!profile.economy?.major || !profile.competitiveBalanceTax || !profile.serviceArbitration) throw new Error('F-est requires the service-contract finance profile');
  if (s.leagueVersion !== profile.version) throw new Error('F-est requires an explicitly supported profile version');
  if (s.profileHistory?.kind !== 'fast' || s.year !== year || !Number.isSafeInteger(year)) throw new Error('F-est cannot replace an actual financial year');
  const bounds = profileFastFinanceBounds(s.era ?? 0);
  if (year < bounds.firstYear || year > bounds.lastFastYear || s.profileHistory.throughYear !== bounds.lastFastYear) throw new Error('F-est bootstrap timeline is inconsistent');
  const initial = profile.founding?.budgetPlans?.standard;
  if (!initial || !Number.isFinite(initial.fund) || initial.fund < 0) throw new Error('F-est requires an explicit operating plan');
  const clubIds = s.teams.map(team => team.id);
  if (![30, 32].includes(clubIds.length) || new Set(clubIds).size !== clubIds.length) throw new Error('F-est requires all 30 or 32 clubs');
  return { profile, initial, clubIds, bounds };
}

/** Historical opening balances have an explicit origin. Unknown legacy books are not repaired. */
export function validateProfileHistoryFinanceBook(s: LeagueState, year: number, book: ProfileFinanceEstimateBook): void {
  const { profile, clubIds, bounds } = context(s, year);
  const problem = profileFinanceBookProblem(book, { profile, ...bounds, latestYear: year, clubIds, requireClosures: false });
  if (problem) throw new Error(problem);
  const last = Math.max(bounds.firstYear - 1, ...book.seasons.map(row => row.year));
  if (last !== year && last !== year - 1) throw new Error('F-est has no preceding annual closure');
  const closed = new Set(book.fastClosures?.map(row => row.year) ?? []);
  if (book.seasons.some(row => row.year < year && !closed.has(row.year))) throw new Error('F-est previous year lacks its atomic B-pay closure');
}

function openingBook(s: LeagueState, year: number): ProfileFinanceEstimateBook {
  const { initial, clubIds, bounds } = context(s, year);
  if (!isProfileFinancePristineStart(s, bounds.firstYear, bounds.lastFastYear, clubIds)) throw new Error('Missing F-est origin cannot be reconstructed for a populated or progressed state');
  return { schema:1, basis:'F-est', origin:{year,lastFastYear:bounds.lastFastYear,source:'approved-standard-operating-plan',plan:'standard',openingCash:initial.fund,clubIds:[...clubIds]},
    clubs:Object.fromEntries(clubIds.map(id=>[id,{openingCash:initial.fund,cash:initial.fund,consecutiveOverages:0}])),seasons:[] };
}

/** Opening cash only: no annual income, wage estimate, or tax charge is generated here. */
export function initializeProfileHistoryFinanceEstimate(s: LeagueState, year: number): void {
  const book = s.profileFinanceEstimates ?? openingBook(s,year);
  validateProfileHistoryFinanceBook(s,year,book);
  if (!s.profileFinanceEstimates) s.profileFinanceEstimates = book;
}

export function profileHistoryFinanceYearClosed(s: LeagueState, year: number): boolean {
  context(s,year);
  if (!s.profileFinanceEstimates) return false;
  validateProfileHistoryFinanceBook(s,year,s.profileFinanceEstimates);
  return s.profileFinanceEstimates.seasons.some(row=>row.year===year);
}

/** Only the game-less twenty-year bootstrap may use this budget ledger. It never creates games,
 * attendance receipts, salary-payment evidence, or a tax-payment record. Actual periods must use
 * their dated books. All candidate admission should read this cash in addition to annual budgets. */
export function prepareProfileHistoryFinanceEstimate(s: LeagueState, year: number, projectionBasis: ProfileHistoryProjection = 'annual-contract-projection'): ProfileFinanceEstimateBook {
  const { profile } = context(s,year);
  const policy = profile.economy!;
  const previous = s.profileFinanceEstimates;
  if (!previous) throw new Error('F-est requires its original opening book before any player contracts');
  validateProfileHistoryFinanceBook(s,year,previous);
  if (previous.seasons.some(row=>row.year===year)) return structuredClone(previous);
  if (!['annual-contract-projection','initial-minor-contract-projection'].includes(projectionBasis)) throw new Error('Unknown F-est projection basis');
  const next = structuredClone(previous);
  for (const team of s.teams) {
    const club = next.clubs[team.id]!;
    const projection = projectProfileMajorPayroll(s, team.id, year, { quoteAnnual: player => renewSalary(player, year, s) });
    if (!projection || !projection.rows.length) throw new Error('F-est cannot settle an empty club before its first contracts');
    const reserve = new Set(s.majorRoster?.reserve[team.id] ?? []);
    const charges: ProfileCbtAssessmentRow[] = projection.rows.filter(row => reserve.has(row.id)).map(row => {
      const contract = s.players[row.id]!.contract!, guarantee = contract.major?.majorSalaryGuaranteed;
      const amount = guarantee ? profileGuaranteedContractAav(contract, year)! : row.major + row.minor;
      return { id: `F-est:${year}:${row.id}`, playerId: row.id, clubId: team.id, year, amount, basis: 'contract-aav', evidenceId: `estimated-contract:${year}:${row.id}` };
    });
    const cbt = assessProfileCbt(profile.competitiveBalanceTax!, year, team.id, s.teams.length, charges, club.consecutiveOverages);
    const games = profile.rules.league.gamesPerClub / 2;
    const result = settleProfileF1({ year, clubId: team.id, plan: 'standard', basis: 'F-est', phase: 'major', homeGames: games,
      attendance: games * policy.major!.baselineAttendance, majorPayroll: projection.major, minorPayroll: projection.minor,
      bonuses: 0, construction: 0, cbt, postseasonNet: 0, transfersIn: 0, transfersOut: 0 });
    const openingCash = club.cash;
    club.cash = Math.round((club.cash + result.net) * 1_000) / 1_000;
    club.consecutiveOverages = cbt.consecutiveOverages;
    next.seasons.push({ ...result, openingCash, closingCash: club.cash, projection: projectionBasis, cbt });
  }
  validateProfileHistoryFinanceBook(s,year,next);
  return next;
}

/** Standalone F-est producer; history uses closeProfileFastHistoryYear to commit B-pay atomically. */
export function recordProfileHistoryFinanceEstimate(s: LeagueState, year: number): void {
  const profile = profileOf(s.league ?? 'kbo');
  if (!profile.economy?.major || !profile.competitiveBalanceTax) return;
  s.profileFinanceEstimates = prepareProfileHistoryFinanceEstimate(s,year);
}
