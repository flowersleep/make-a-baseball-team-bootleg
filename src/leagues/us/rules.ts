import type { MinorLevel } from './types';

/** Published 2026 rules, frozen independently of the chosen founding/entry year. */
export const US_RULES = {
  version: 'us-2026-v1', baseSeason: 2026,
  game: {framing:0.5,threeBatter:true,regularGhostFrom:10,maximumInnings:null},
  major: { games: 162, homeGames: 81, roster: 26, pitchers: 13, septemberRoster: 28, septemberPitchers: 14, reserve: 40, serviceYear: 172, arbitrationYears: 3, freeAgencyYears: 6 },
  expansion: { existingClubs: 30, addedClubs: 2, perClub: [15, 15, 5], protection: [15, 18, 21], maxLossPerRound: 1 },
  minorGames: { AAA: 150, AA: 138, 'High-A': 132, A: 132, Rookie: 60 } satisfies Record<MinorLevel, number>,
  postseason: { qualifiersPerLeague: 6, divisionWinners: 3, wildCards: 3, byes: 2, wildCardWins: 2, divisionWins: 3, championshipWins: 4, finalWins: 4 },
} as const;

/** User-approved game budgets; not official league limits or a hard salary cap. */
export const US_FINANCE_PROFILES = {
  lean: { cash: 40_000_000, payrollBudget: 75_000_000, annualOwnerSupport: 20_000_000 },
  standard: { cash: 70_000_000, payrollBudget: 125_000_000, annualOwnerSupport: 35_000_000 },
  ambitious: { cash: 100_000_000, payrollBudget: 175_000_000, annualOwnerSupport: 50_000_000 },
} as const;
export type USFinanceProfile = keyof typeof US_FINANCE_PROFILES;
export const DEFAULT_US_FINANCE: USFinanceProfile = 'standard';
