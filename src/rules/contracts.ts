/** Optional policy for a league whose contract administration differs from the original game.
 * Amounts use that profile's storage currency. No unspecified field selects another league's values. */
export interface LeagueContractPolicy {
  /** Reject a legacy WAR quote when a profile requires explicit service-time prices. */
  requiredSalaryModel?: 'service-grade';
  salary: {
    developmentMinimum: number;
    rounding: { small: number; large: number; threshold: number };
    model: { raisePerWar: number; perServiceYear: number; freeAgentBase: number; freeAgentPerWar: number; freeAgentMax: number; veteranStar: number; estimatedGrowth: number };
    reduction: { threshold: number; atOrBelow: number; above: number };
    firstTeamSupplement: { annualMinimum: number; divisor: number };
    demotionCut: null | { from: number; divisor: number; share: number };
    rookieBonus: { first: number; firstStep: number; firstFloor: number; laterRounds: readonly number[]; negotiation: { rankWeight: number; intentMultiplier: { none: number; college: number; abroad: number }; round: number; responseUnit: number } };
  };
  fa: {
    salaryRankYears: number;
    rankTies: 'registration-days-age' | 'shared';
    domesticCollegeCategories: readonly string[];
    collegeEntryFrom: number;
    annualCreditLimit: number;
    injuryCredit?: { maximumDays: number; previousYearDays: number; start: string; end: string };
    repeatCompensationMultiplier: number;
    externalLimitGrades: readonly ('A' | 'B' | 'C')[];
    overseasYears: number;
    foreignEligibility: boolean;
    foundingCompensationExempt: boolean;
    price: { base: number; perWar: number; max: number; min: number; ageFrom: number; perAge: number };
    bonus: readonly { from: number; share: readonly [number, number] }[];
    negotiationMoney: { bonusDemandThreshold: number; minimumRaise: number; guaranteeStep: number };
  };
  posting: { destinations: readonly ('mlb' | 'npb')[]; retryNextWinter: boolean; returnRights?: 'none' };
}
