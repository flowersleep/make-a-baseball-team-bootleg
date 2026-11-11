import {foreignCareerEra} from '../../league/era';
import type { LeagueRules, ExpansionTerms } from '../types';
import type { YearRules } from '../history';

/** Amounts are 10,000 JPY, except fields explicitly labelled USD.
 * Sources, source conflicts and unverified modelling values: docs/NPB-RULES-RESEARCH.md.
 * This is independent NPB data; it never merges another league's rules. */
export const NPB_RULES: LeagueRules = {
  season: 2026,
  league: {
    clubs: 12,
    gamesPerClub: 143,
    postseasonClubs: 6,
    firstTeam: { registered: 31, active: 26 },
    rosterLimit: 70,
    postseasonEntry: { registered: 40, active: 26, deadline: '08-31', foreignDeadline: '08-31' },
  },
  // A common game template. Official 2026 farm clubs have different scheduled totals.
  futuresGames: [{ from: 0, games: 140 }],
  development: { registerFrom: '02-01' },
  minimumSalary: [{ from: 0, amount: 420 }],
  freeAgency: {
    seasonsHighSchool: 8,
    seasonsCollege: 7,
    seasonsOverseas: 9,
    seasonsToRequalify: 4,
    daysPerSeason: 145,
    // User-approved game policy: freeze the original 2026 A/B human/cash compensation system.
    // The October 2026 reform remains research metadata; it does not alter this game's calendar.
    compensation: {
      A: { protected: 28, withPlayer: 0.5, cashOnly: 0.8 },
      B: { protected: 28, withPlayer: 0.4, cashOnly: 0.6 },
      C: { protected: null, withPlayer: null, cashOnly: 0 },
    },
    // No league-wide ranking condition. The shared consumer must use the NPB policy's salary basis.
    grade: { clubTop: [3, 10], leagueTop: [Infinity, Infinity], cFromAge: Infinity },
    externalLimit: [{ upTo: 20, signs: 2 }, { upTo: 30, signs: 3 }, { upTo: 40, signs: 4 }, { upTo: Infinity, signs: 5 }],
  },
  arbitration: { minProYears: 0, deadline: '01-10' }, // Deadline is a game calendar assumption.
  trade: { deadline: '07-31' },
  waiver: { days: 7 },
  foreign: {
    regular: 5,
    allMayPlay: false,
    maxPitchersInGame: 3,
    newContractCapUSD: Infinity,
    clubTotalCapUSD: Infinity,
    tenureRaiseUSD: 0,
    capLevies: [],
    capPickDropFrom: Infinity,
    replacementsPerSeason: Infinity,
    replacementDeadline: '07-31',
  },
  draft: { rounds: 10, month: 10, order: 'lottery-first' },
  // Individual clubs hold home broadcasting rights; there is no modelled league-wide shared pot.
  broadcast: { annual2024: 0, nextDeal: 2026, growth: 0 },
  // No unverified centralized NPB postseason revenue pool is created by the profile.
  postseasonShares: { costs: 0, regularSeasonWinner: 0, champion: 0, runnerUp: 0, third: 0, fourth: 0, fifth: 0 },
  posting: {
    seasons: 0,
    perClubPerWinter: Infinity,
    windowDays: 45,
    feeTiers: [{ upTo: 25_000_000, rate: 0.2 }, { upTo: 50_000_000, rate: 0.175 }, { upTo: null, rate: 0.15 }],
  },
  // NPB's active draft is not the Korean protected-list draft. Its policy is distinct below.
  secondaryDraft: {
    protected: 0, rounds: 2, extraPicksBottomClubs: { clubs: 0, picks: 0 },
    fees: [0, 0], laterRoundFee: 0, exemptProYears: 0, maxLossPerClub: 2, firstYear: 2022,
  },
  // Injured-player service credit is separate from a fixed 10/15-day injured list.
  injuredList: { lengths: [], countsAsRegistered: false, retroactiveClaimsPerYear: 0 },
};

/** User-selected expansion assumptions, not a real NPB expansion draft regulation. */
export const NPB_EXPANSION: ExpansionTerms = {
  entryFee: 10_000,
  deposit: 250_000,
  developmentFund: { min: 40_000, max: 40_000 },
  specialDraft: { protected: 28, perClub: 1, feePerPlayer: 0 },
  rookiePriorityPicks: 1,
  extraPicksAfterRound2: 0,
  freeAgentSigns: 2,
  // Latest user answer: keep the +1 benefit, hence registration 6 / bench 4 for two seasons.
  extraForeignPlayers: 1,
  extraFirstTeamSpots: 0,
  benefitSeasons: 2,
  promotion: 'afterFutures',
};

/** NPB-only details that cannot be represented by the original shared scalar rule contract. */
export const NPB_POLICY = {
  ruleBasis: '2026-modern' as const,
  // 2026 official plate-umpire practice; the original human framing model is retained.
  // See docs/NPB-UMPIRING-NOTES.md; unconfirmed future ABS proposals are not activated.
  umpiring: { absLevel: 0 as const },
  roster: { regular: 70, developmentSeparate: true, deregistrationDays: 10, developmentRegistrationUntil: '07-31' },
  foreign: {
    ownershipLimit: null,
    registered: 5,
    bench: 4,
    registeredPerRole: 4,
    benchPerRole: 3,
    // A bounded initial CPU recruiting target; never an ownership limit.
    cpuRecruitingTarget: 5,
    expansionRegistered: 6,
    expansionBench: 4,
    expansionSeasons: 2,
    expansionDecision: 'user-approved-registered-plus-one' as const,
  },
  salary: {
    regularMinimum: 420,
    developmentMinimum: 240,
    firstTeamAnnualMinimum: 1_600,
    firstTeamSupplementDivisor: 150,
    reductionThreshold: 10_000,
    reductionAtOrBelowThreshold: 0.25,
    reductionAboveThreshold: 0.4,
    reductionMayExceedWithConsent: true,
  },
  freeAgency: {
    adoptionStatus: 'user-approved-2026-compensation-freeze' as const,
    salaryRankBasis: 'previous-season-domestic-club-salary' as const,
    rankTieBreaks: ['fewer-registration-days', 'younger'] as const,
    collegeSevenYearsFromEntryYear: 2007,
    repeatCompensationMultiplier: 0.5,
    externalLimitGrades: ['A', 'B'] as const,
    declarationBusinessDays: 7,
    injuryCredit: { maximumDays: 60, previousYearDays: 145, start: '02-01', end: '11-30' },
    announcedReform: {
      announced: '2026-10-30',
      source: 'https://jpbpa.net/2026/10/30/13504/',
      humanCompensationAbolitionAgreed: true,
      draftPickCompensationAgreed: true,
      reviewOffseason: 2029,
      // The official agreement announcement omits its effective date and monetary/pick details.
      implementationDetailsVerified: false,
    },
  },
  draft: {
    firstRound: 'simultaneous-repeat-lottery' as const,
    laterRounds: 'alternating-reverse-standings' as const,
    leaguePriority2026: 'pacific' as const,
    defaultPerClubPicks: 10,
    totalCountedPicks: 120,
    extraPicksIfOtherClubsPass: true,
    excludedFromTotal: ['farm-only-club', 'domestic-independent', 'foreign-professional'] as const,
    developmentDraftSeparate: true,
  },
  activeDraft: {
    firstYear: 2022,
    month: 12,
    minimumCandidates: 2,
    minimumSelections: 1,
    optionalSecondRound: true,
    exchangeFee: 0,
    salaryUnchanged: true,
    excludes: ['foreign', 'development', 'multi-year', 'previous-active-draft', 'fa-right-holder', 'fa-acquisition'] as const,
    baseSalaryMaximum: 5_000,
    oneExceptionSalaryMaximum: 10_000,
    highSalaryExceptionNeedsExtraCandidate: true,
    // Latest candidate-exemption changes must be checked before the 2026 active draft is played.
    latestCandidateExemptionsVerified: false,
  },
  postseason: {
    clubsPerLeague: 3,
    first: { games: 3, wins: 2, home: 'higher-seed' as const },
    final: { games: 6, wins: 4, advantage: 1, home: 'league-winner' as const },
    enhancedFinal: { from: 2026, gamesBehindAtLeast: 10, challengerWinRateBelow: 0.5, games: 7, wins: 5, advantage: 2 },
    tiedSeriesWinner: 'higher-seed' as const,
    clinchWhenLowerSeedCannotPass: true,
    championship: { wins: 4, scheduledGames: 7, extraInningsThroughGame7: 12, extraInningsFromGame8: null, homePattern: [0, 0, 1, 1, 1, 0, 0] as const },
  },
  designatedHitter: { pacific: true, centralFrom: 2027, interleague: 'home-league' as const, championship: 'home-league' as const },
  expansion: { depositReturnAfterSeasons: 10, existingClubs: 12, rounds: 2, picksPerNewClub: 12, userFirst: true, salaryUnchanged: true },
  posting: { clubConsentRequired: true, feeCurrency: 'USD' as const, minorContractBonusRate: 0.25 },
  waiver: { withdrawalDays: 3, sameLeagueFirst: true, claimOrder: 'reverse-win-percentage' as const, transferFeeBeforeTax: 390, cannotSignSameYearIfUnclaimed: true, repeatWaiverAfterDays: 60 },
  farm: {
    adoptionStatus: 'user-approved-affiliates-only' as const,
    official2026: { leagues: 1, districts: 3, clubs: 14 },
    game: { farmOnlyClubs: false, expandedAffiliates: 14, expandedDistrictSizes: [5, 5, 4] as const },
    commonGamesTemplate: 140,
    commonGamesAreAssumption: true,
  },
} as const;

/** Modern NPB rules repeated into generated history; this does not claim to reconstruct historic NPB.
 * DH still follows the game's actual calendar through the profile's game callback. */
export function npbRulesOfYear(year: number, _history = false): YearRules {
  return {
    year,
    gamesPerClub: 143,
    halves: false,
    twoLeagues: true,
    postseason: 'twoLeagues', // Legacy shape only; profile.postseason supplies Climax stages.
    series: { wildCard: null, semi: 3, playoff: 6, final: 7 },
    extraInnings: 12,
    ties: 'excluded',
    firstTeam: { registered: 31, active: 26 },
    rosterLimit: 70,
    futuresLeague: true,
    futuresSimulated: true,
    development: !foreignCareerEra() || year>=2005,
    territorialPicks: 0,
    draftRounds: 10,
    // Shared legacy field is a bounded CPU target. Legal ownership is NPB_POLICY.foreign.ownershipLimit.
    foreign: { hold: 5, play: 4, asia: 0, signing: 'free', capUsd: null },
    kyopo: { allowed: false, maxPlay: null, maxEntry: null },
    freeAgencySeasons: 8,
    secondDraft: true,
    posting: true,
    overseasDraftInterest: true,
    salaryCap: false,
  };
}
