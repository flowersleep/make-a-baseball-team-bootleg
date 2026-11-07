import type { LeagueFoundingPolicy } from '../founding';
import { createMlbAlignment } from './mlb-alignment';
import { mlbCities } from './mlb-cities';
import { MLB_BASE_LEAGUES, MLB_CLUBS, mlbOwnerName } from './mlb-clubs';

/** Previously approved operating plans, in 1,000 USD. Parent-company flavour does not select a plan. */
export const MLB_FOUNDING_BUDGETS = {
  lean: { fund: 40_000, payroll: 75_000, developmentFund: 0, support: 20_000 },
  standard: { fund: 70_000, payroll: 125_000, developmentFund: 0, support: 35_000 },
  investment: { fund: 100_000, payroll: 175_000, developmentFund: 0, support: 50_000 },
} as const;

export const MLB_FOUNDING: LeagueFoundingPolicy = {
  cities: mlbCities,
  leagues: ['al', 'nl'], baseLeagues: MLB_BASE_LEAGUES,
  expansionFarmGroups: ['aaa-a', 'aaa-b'], simultaneousCompanion: true,
  resolveAssignments: ({ cityId, seed, firstTeamYear, userId, companionId }) => {
    const { leagues, farms, divisions, ...expansion } = createMlbAlignment({ userCityId: cityId, seed, firstTeamYear, userTeamId: userId, aiTeamId: companionId });
    return { leagues, farms, divisions, expansion };
  },
  companionNames: () => ({ nicknames: MLB_CLUBS.map(club => club.nickname.ko), companies: MLB_CLUBS.map(club => mlbOwnerName(club)) }),
  budgetPlans: MLB_FOUNDING_BUDGETS,
  budgets: { conglomerate: MLB_FOUNDING_BUDGETS.standard, midsize: MLB_FOUNDING_BUDGETS.standard, namingRights: MLB_FOUNDING_BUDGETS.standard, citizen: MLB_FOUNDING_BUDGETS.standard },
  // The relationship between the $2.2bn fee and operating capital requires the pending user decision.
  entryFeeFunding: 'pending',
  marketPayrollPerPoint: 0, stadiumPayrollAdjustment: 0, difficultyPayrollScale: 175_000,
  depositReturnAfter: 0,
  // MLB's three-round eligibility/protection procedure is dispatched separately from NPB distribution.
  distribution: { rounds: 3, perClubPerRound: 1, salaryUnchanged: true },
};
