import type { LeagueContractPolicy } from '../contracts';

export interface ServiceContractInput {
  publicGrade: number;
  age: number;
  /** Cumulative recorded/explicitly estimated service days, with each year capped at 172. */
  serviceDays: number;
  /** Number of arbitration awards already received; prolonged minor stays do not reset this. */
  arbitrationAwards?: number;
  onReserve: boolean;
  subsequentMajorContract?: boolean;
  previousSalary?: number;
  twoYearsAgoSalary?: number;
  /** Known existing guarantee, never replaced by a new C1 estimate. */
  guaranteedSalary?: number;
  /** Required for a non-reserve player: supplied by that player's actual payroll calendar. */
  minorAnnualSalary?: number;
}
export interface ServiceContractQuote {
  kind: 'guaranteed' | 'minor' | 'preArbitration' | 'arbitration' | 'freeAgent';
  annual: number;
  years: number;
  /** Minimum contractual split rate, not a claim that this annual amount was paid. */
  minorAnnualMinimum: number | null;
}
export interface LeagueServiceArbitrationPolicy {
  model: 'service-grade';
  serviceDaysPerYear: number;
  arbitrationYears: number;
  freeAgencyYears: number;
  superTwo: false;
  qualifyingOffer: false;
  majorMinimum: number;
  fortyManMinor: { first: number; subsequentOrService: number };
  salaryByGrade: readonly (readonly [number, number])[];
  arbitrationFractions: readonly number[];
  salaryReduction: { previousYearMinimumShare: number; twoYearsAgoMinimumShare: number; minorPreviousPaidMinimumShare: number };
  marketSalary: (publicGrade: number) => number;
  contractYears: (age: number) => number;
  quote: (input: ServiceContractInput) => ServiceContractQuote;
}

/** Previously accepted C1 values, converted from USD to 1,000 USD exactly.
 * These are fictional player prices, not the observed salaries of real MLB players. */
export const MLB_SALARY_BY_GRADE = [
  [40, 780], [45, 1_500], [50, 4_000], [55, 8_000], [60, 15_000],
  [65, 23_000], [70, 32_000], [75, 40_000], [80, 45_000],
] as const;
const validNonnegative = (n: number) => Number.isFinite(n) && n >= 0;
const roundDollar = (n: number) => Math.round(n * 1_000) / 1_000;

export function mlbMarketSalary(publicGrade: number): number {
  if (!Number.isFinite(publicGrade) || publicGrade < 20 || publicGrade > 80) throw new Error('Invalid MLB public grade');
  if (publicGrade <= 40) return 780;
  for (let i = 1; i < MLB_SALARY_BY_GRADE.length; i++) {
    const [grade, amount] = MLB_SALARY_BY_GRADE[i]!, [previousGrade, previousAmount] = MLB_SALARY_BY_GRADE[i - 1]!;
    if (publicGrade <= grade) return roundDollar(previousAmount + (amount - previousAmount) * (publicGrade - previousGrade) / (grade - previousGrade));
  }
  return 45_000;
}

/** T1: the original age-based 1–4-year offer duration. */
export function mlbContractYears(age: number): number {
  if (!Number.isSafeInteger(age) || age < 0) throw new Error('Invalid MLB contract age');
  return age <= 31 ? 4 : age <= 33 ? 3 : age <= 35 ? 2 : 1;
}

export function mlbFortyManMinorMinimum(hasMajorService: boolean, subsequentMajorContract: boolean): number {
  return hasMajorService || subsequentMajorContract ? 127.1 : 63.6;
}

/** Pure quote only: no player mutation, invented service, or random negotiation draw.
 * A multi-year guarantee is preserved; FA market prices are not subject to the former club's tender floor. */
export function mlbContractQuote(input: ServiceContractInput, freeAgencyYears = 6): ServiceContractQuote {
  mlbMarketSalary(input.publicGrade); mlbContractYears(input.age);
  if (!Number.isSafeInteger(input.serviceDays) || input.serviceDays < 0 || typeof input.onReserve !== 'boolean' ||
    input.arbitrationAwards !== undefined && (!Number.isSafeInteger(input.arbitrationAwards) || input.arbitrationAwards < 0) ||
    [input.previousSalary, input.twoYearsAgoSalary, input.guaranteedSalary, input.minorAnnualSalary].some(n => n !== undefined && !validNonnegative(n))) throw new Error('Invalid MLB contract context');
  const minorAnnualMinimum = input.onReserve ? mlbFortyManMinorMinimum(input.serviceDays > 0, input.subsequentMajorContract === true) : null;
  if (input.guaranteedSalary !== undefined) return { kind: 'guaranteed', annual: input.guaranteedSalary, years: 1, minorAnnualMinimum };
  if (!input.onReserve) {
    if (input.minorAnnualSalary === undefined) throw new Error('MLB minor salary requires an explicit payroll calendar');
    return { kind: 'minor', annual: input.minorAnnualSalary, years: 1, minorAnnualMinimum };
  }
  const market = mlbMarketSalary(input.publicGrade);
  if (input.serviceDays >= freeAgencyYears * 172) return { kind: 'freeAgent', annual: market, years: mlbContractYears(input.age), minorAnnualMinimum };
  const eligible = input.serviceDays >= 3 * 172;
  // C4 keeps the final ordinary arbitration fraction after the first three awards. No Super Two.
  if (eligible && input.arbitrationAwards === undefined) throw new Error('MLB arbitration requires recorded award participation');
  const award = input.arbitrationAwards ?? 0;
  const fraction = [0.3, 0.5, 0.7][Math.min(award, 2)]!;
  const floor = Math.max(780, (input.previousSalary ?? 0) * 0.8, (input.twoYearsAgoSalary ?? 0) * 0.7);
  const annual = Math.max(Math.ceil(floor * 1_000) / 1_000, roundDollar(eligible ? market * fraction : 780));
  return { kind: eligible ? 'arbitration' : 'preArbitration', annual, years: 1, minorAnnualMinimum };
}

export const MLB_SERVICE_ARBITRATION: LeagueServiceArbitrationPolicy = {
  model: 'service-grade', serviceDaysPerYear: 172, arbitrationYears: 3, freeAgencyYears: 6,
  superTwo: false, qualifyingOffer: false,
  majorMinimum: 780, fortyManMinor: { first: 63.6, subsequentOrService: 127.1 },
  salaryByGrade: MLB_SALARY_BY_GRADE, arbitrationFractions: [0.3, 0.5, 0.7],
  salaryReduction: { previousYearMinimumShare: 0.8, twoYearsAgoMinimumShare: 0.7, minorPreviousPaidMinimumShare: 0.5 },
  marketSalary: mlbMarketSalary, contractYears: mlbContractYears, quote: mlbContractQuote,
};

/** Rates only, from the 2023–2027 Minor CBA at the fixed 2026 baseline.
 * T0/P-pay calendars determine paid periods; these must never be multiplied by an invented 52 weeks. */
export const MLB_MINOR_PAY = {
  championshipWeekly: { AAA: 1.25, AA: 1.04, 'High-A': 0.935, A: 0.885, Rookie: 0.71 },
  trainingWeekly: { spring: 0.66, onSite: 0.66, offSite: 0.26, deadPeriod: 0 },
  championshipMinimumWeeks: { AAA: 24, AA: 23, 'High-A': 22, A: 22, Rookie: 16 },
} as const;

/** Common negotiation machinery only. Service-grade callbacks above MUST handle salary quotes;
 * zero WAR coefficients deliberately do not invent a replacement for accepted C1 prices.
 * Rookie slots are supplied by the MLB draft policy, not this legacy round-price adapter. */
export const MLB_CONTRACTS: LeagueContractPolicy = {
  requiredSalaryModel: 'service-grade',
  salary: {
    developmentMinimum: 0,
    rounding: { small: 0.001, large: 0.001, threshold: 780 },
    model: { raisePerWar: 0, perServiceYear: 0, freeAgentBase: 0, freeAgentPerWar: 0, freeAgentMax: 45_000, veteranStar: 0, estimatedGrowth: 0 },
    reduction: { threshold: 0, atOrBelow: 0.2, above: 0.2 },
    firstTeamSupplement: { annualMinimum: 0, divisor: 172 },
    demotionCut: null,
    rookieBonus: { first: 0, firstStep: 0, firstFloor: 0, laterRounds: [0], negotiation: { rankWeight: 0, intentMultiplier: { none: 1, college: 1, abroad: 1 }, round: 0.001, responseUnit: 0.001 } },
  },
  fa: {
    salaryRankYears: 0, rankTies: 'shared', domesticCollegeCategories: [], collegeEntryFrom: 0,
    annualCreditLimit: 172, repeatCompensationMultiplier: 0, externalLimitGrades: ['A', 'B', 'C'],
    overseasYears: 6, foreignEligibility: true, foundingCompensationExempt: false,
    price: { base: 0, perWar: 0, max: 45_000, min: 780, ageFrom: Infinity, perAge: 0 },
    // C2 starts at bonus zero; explicit later player offers remain actual negotiated records.
    bonus: [{ from: 0, share: [0, 0] }],
    negotiationMoney: { bonusDemandThreshold: Infinity, minimumRaise: 0.001, guaranteeStep: 0.001 },
  },
  posting: { destinations: [], retryNextWinter: false, returnRights: 'none' },
};
