import type { LeagueRules, ExpansionTerms } from '../types';
import type { YearRules } from '../history';

/** The 40-man reserve list is independent of club ownership and the daily active roster. */
export interface LeagueMajorRosterPolicy {
  organizationLimit: number;
  reserveLimit: number;
  regular: { active: number; pitchers: number; minimum: number };
  september: { from: string; active: number; pitchers: number };
  postseason: { active: number; pitchers: number };
  aaa: { active: number; games: number };
  lower: { playing: false; payrollGroups: readonly { level: string; target: number }[] };
  options: false;
  nationalityQuota: false;
}

/** D2 taxes the one 2026 threshold. It is not a salary cap or a spending prohibition. */
export interface LeagueCompetitiveBalanceTaxPolicy {
  threshold: number;
  rates: readonly [number, number, number];
  resetWhenNotOver: boolean;
  payrollBasis: 'contract-aav-plus-benefits';
  surcharges: false;
  draftPenalties: false;
  benefits: {
    basis: 'B1-B-fixed-game-estimate';
    baseTotal: number;
    extendedBaseTotal: number;
    extendedAnnualGrowth: number;
    extendedGrowthYears: number;
    preArbitrationPool: number;
  };
}

/** Official 2026 26/13, September 28/14 and 40; RC1 total 175 retained by user approval.
 * D1 removes games below AAA, not the approved players or their payroll classifications. */
export const MLB_MAJOR_ROSTER: LeagueMajorRosterPolicy = {
  organizationLimit: 175,
  reserveLimit: 40,
  regular: { active: 26, pitchers: 13, minimum: 25 },
  september: { from: '09-01', active: 28, pitchers: 14 },
  postseason: { active: 26, pitchers: 13 },
  aaa: { active: 28, games: 150 },
  lower: { playing: false, payrollGroups: [{ level: 'AA', target: 28 }, { level: 'High-A', target: 30 }, { level: 'A', target: 30 }, { level: 'Rookie', target: 33 }] },
  options: false,
  nationalityQuota: false,
};

/** All monetary values in this module use 1,000 USD, including benefit totals.
 * B1/B-fixed are previously approved estimates, not observed 2026 benefit expenditure. */
export const MLB_COMPETITIVE_BALANCE_TAX: LeagueCompetitiveBalanceTaxPolicy = {
  threshold: 244_000,
  rates: [0.2, 0.3, 0.5],
  resetWhenNotOver: true,
  payrollBasis: 'contract-aav-plus-benefits',
  surcharges: false,
  draftPenalties: false,
  benefits: { basis: 'B1-B-fixed-game-estimate', baseTotal: 207_140, extendedBaseTotal: 276_861.21, extendedAnnualGrowth: 0.04, extendedGrowthYears: 4, preArbitrationPool: 50_000 },
};

/** D2 assessment only. AAV/benefits are supplied by the accounting consumer; this
 * never substitutes cash payroll or the KBO top-salary cap for the assessment base. */
export function mlbCompetitiveBalanceTax(assessmentBase: number, previousConsecutiveOverages: number) {
  if (!Number.isFinite(assessmentBase) || assessmentBase < 0 || !Number.isSafeInteger(previousConsecutiveOverages) || previousConsecutiveOverages < 0) throw new Error('Invalid MLB CBT assessment');
  const excess = Math.max(0, assessmentBase - MLB_COMPETITIVE_BALANCE_TAX.threshold);
  const rate = excess ? MLB_COMPETITIVE_BALANCE_TAX.rates[Math.min(previousConsecutiveOverages, 2)]! : 0;
  return { assessmentBase, excess, rate, tax: Math.round(excess * rate * 1_000) / 1_000, consecutiveOverages: excess ? previousConsecutiveOverages + 1 : 0 };
}

/** Independent simplified MLB data. See docs/LEAGUE-PROFILE-CONTINUE.md 3-3/3-4,
 * ROADMAP step 8 and ../audits/cba-2022-2026.txt. No KBO numeric defaults. */
export const MLB_RULES: LeagueRules = {
  season: 2026,
  league: {
    clubs: 30, gamesPerClub: 162, postseasonClubs: 12,
    firstTeam: { registered: 26, active: 26 },
    rosterLimit: 175,
    // 40-man eligibility is state.majorRoster; this shared field is the actual postseason roster.
    postseasonEntry: { registered: 26, active: 26, deadline: '08-31', foreignDeadline: '08-31' },
  },
  futuresGames: [{ from: 0, games: 150 }],
  minimumSalary: [{ from: 0, amount: 780 }],
  freeAgency: { seasonsHighSchool: 6, seasonsCollege: 6, seasonsOverseas: 6, seasonsToRequalify: 0, daysPerSeason: 172 },
  // 2026 salary-figure exchange date; repeating the month/day is a game calendar assumption.
  arbitration: { minProYears: 3, deadline: '01-09' },
  // MLB's announced 2026 deadline is August 3, not the older July 31 convention.
  trade: { deadline: '08-03' },
  waiver: { days: 2 },
  draft: { rounds: 20, month: 7, order: 'lottery-six' },
  // F1 club broadcasting income belongs to the economy, not a second shared revenue pot.
  broadcast: { annual2024: 0, nextDeal: 2026, growth: 0 },
  // The KBO placement-share pool must not be used for MLB postseason settlements.
  postseasonShares: { costs: 0, regularSeasonWinner: 0, champion: 0, runnerUp: 0, third: 0, fourth: 0, fifth: 0 },
  injuredList: { lengths: [10, 15, 60], countsAsRegistered: false, retroactiveClaimsPerYear: 0 },
};

/** CONTINUE expansion assumptions. The common special-draft scalar is a compatibility
 * description only; MLB_POLICY.expansion supplies the three-round procedure. */
export const MLB_EXPANSION: ExpansionTerms = {
  entryFee: 2_200_000,
  deposit: 0,
  developmentFund: { min: 0, max: 0 },
  specialDraft: { protected: 15, perClub: 1, feePerPlayer: 0 },
  rookiePriorityPicks: 0,
  extraPicksAfterRound2: 0,
  freeAgentSigns: 3,
  extraForeignPlayers: 0,
  extraFirstTeamSpots: 0,
  benefitSeasons: 0,
  promotion: 'immediate',
};

export const MLB_POLICY = {
  ruleBasis: '2026-simplified' as const,
  umpiring: { absLevel: 1 as const }, // Approved P1: original challenge framing weight 0.5; no fabricated challenge log.
  game: { designatedHitter: true, ties: false, maxInnings: null, regularGhostRunner: { from: 10, base: 2 as const }, threeBatterMinimum: true },
  expansion: {
    existingClubs: 30, addedClubs: 2, rounds: 3,
    picksPerNewClub: [15, 15, 5] as const,
    protectedByRound: [15, 18, 21] as const,
    maxLossPerClubPerRound: 1,
    excludePreviousDraftYear: true,
    exemptProSeasons: 2,
    feeDistribution: 'record-only' as const,
    firstDraft: { lotteryEligible: false, afterLotteryPicks: 6 },
    firstMajorSeasonOffset: 1,
  },
  postseason: { leagues: 2, divisionsPerLeague: 4, divisionWinners: 4, wildCards: 2, byes: 2, wildCard: 3, divisionSeries: 5, leagueChampionship: 7, championship: 7 },
  rule5: { month: 12, youngerEntryMaximumAge: 18, youngerEligibilitySeasons: 5, olderEligibilitySeasons: 4, reserveProtection: 40, remainActiveAllSeason: true, otherwiseReturn: true },
  internationalAmateur: { annualPool: true, nationalityQuota: false },
} as const;

/** Modern fixed rules in generated history; historical alignment/schedules remain separate. */
export function mlbRulesOfYear(year: number, _history = false): YearRules {
  return {
    year, gamesPerClub: 162, halves: false, twoLeagues: true,
    postseason: 'twoLeagues', // Profile mlb12 bracket owns the actual division/wild-card structure.
    series: { wildCard: 3, semi: 5, playoff: 7, final: 7 },
    extraInnings: null, ties: 'excluded',
    firstTeam: { registered: 26, active: 26 }, rosterLimit: 175,
    futuresLeague: true, futuresSimulated: true, development: false,
    territorialPicks: 0, draftRounds: 20,
    // No separate nationality-restricted recruiting subsystem. This is not a ban on foreign-born players.
    foreign: { hold: 0, play: 0, asia: 0, signing: 'none', capUsd: null },
    kyopo: { allowed: false, maxPlay: null, maxEntry: null },
    freeAgencySeasons: 6, secondDraft: false, posting: false, overseasDraftInterest: false, salaryCap: false,
  };
}
