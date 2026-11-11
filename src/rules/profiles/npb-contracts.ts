import type { LeagueContractPolicy } from '../contracts';

/** Explicit yen model: legal floors/administration are sourced in NPB-RULES-RESEARCH;
 * all pricing coefficients/bonus steps are initial game assumptions, calibrated separately from FX.
 * The original WAR/age/evaluation curve and negotiation draws remain unchanged.
 * Comparison target: domestic registered players, official 2026 mean 5216 / median 2000 (10,000 JPY).
 * This target is not a claim that the initial model already reproduces those statistics. */
export const NPB_CONTRACTS: LeagueContractPolicy = {
  salary: {
    developmentMinimum: 240,
    rounding: { small: 10, large: 100, threshold: 1_000 },
    model: { raisePerWar: 4_800, perServiceYear: 640, freeAgentBase: 3_840, freeAgentPerWar: 16_000, freeAgentMax: 100_000, veteranStar: 10_000, estimatedGrowth: 2_200 },
    reduction: { threshold: 10_000, atOrBelow: 0.25, above: 0.4 },
    firstTeamSupplement: { annualMinimum: 1_600, divisor: 150 },
    demotionCut: null,
    rookieBonus: { first: 10_000, firstStep: 250, firstFloor: 6_000, laterRounds: [7_000, 5_000, 4_000, 3_000, 2_500, 2_000, 1_500, 1_000, 500], negotiation: { rankWeight: 0.6, intentMultiplier: { none: 1, college: 1.35, abroad: 2.2 }, round: 100, responseUnit: 20 } },
  },
  fa: {
    salaryRankYears: 1,
    rankTies: 'registration-days-age',
    domesticCollegeCategories: ['college', 'corporate'],
    collegeEntryFrom: 2007,
    annualCreditLimit: 145,
    injuryCredit: { maximumDays: 60, previousYearDays: 145, start: '02-01', end: '11-30' },
    repeatCompensationMultiplier: 0.5,
    externalLimitGrades: ['A', 'B'],
    overseasYears: 9,
    foreignEligibility: true,
    foundingCompensationExempt: false,
    price: { base: 3_200, perWar: 17_600, max: 65_000, min: 800, ageFrom: 32, perAge: 0.05 },
    negotiationMoney: { bonusDemandThreshold: 15_000, minimumRaise: 50, guaranteeStep: 100 },
    bonus: [{ from: 100_000, share: [0.15, 0.25] }, { from: 30_000, share: [0.1, 0.2] }, { from: 0, share: [0, 0.15] }],
  },
  posting: { destinations: ['mlb'], retryNextWinter: true, returnRights: 'none' },
};
