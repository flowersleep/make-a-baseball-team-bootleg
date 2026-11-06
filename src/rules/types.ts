/* Shared rule contracts. Absence means that a subsystem is not used; it never selects KBO defaults.
   Currency amounts are in the profile's storage unit unless a field explicitly says USD. */
export interface SalaryCapRules {
  from: number;
  topPlayers: number;
  years: readonly { year: number; cap: number }[];
  growthAfter2028: number;
  firstOverageLevy: number;
  levies: readonly number[];
  pickDropFrom: number;
  pickDrop: number;
  floor?: { from: number; amount: number; growth: number };
  exceptionPlayerShare: number;
}

export interface FaCompensation {
  protected: number | null;
  withPlayer: number | null;
  cashOnly: number;
}
export interface FreeAgencyRules {
  seasonsHighSchool: number;
  seasonsCollege: number;
  seasonsOverseas: number;
  seasonsToRequalify: number;
  daysPerSeason: number;
  compensation?: Readonly<Record<'A' | 'B' | 'C', FaCompensation>>;
  grade?: { clubTop: readonly [number, number]; leagueTop: readonly [number, number]; cFromAge: number };
  externalLimit?: readonly { upTo: number; signs: number }[];
}

export interface ForeignPlayerRules {
  regular: number;
  asiaQuota?: number;
  allMayPlay: boolean;
  maxPitchersInGame: number;
  newContractCapUSD: number;
  clubTotalCapUSD: number;
  tenureRaiseUSD: number;
  capLevies: readonly number[];
  capPickDropFrom: number;
  asiaQuotaCapUSD?: number;
  asiaQuotaRaisePerYearUSD?: number;
  asiaQuotaReplacementsPerYear?: number;
  replacementsPerSeason: number;
  replacementDeadline: string;
}

export interface PostingRules {
  seasons: number;
  perClubPerWinter: number;
  windowDays: number;
  feeTiers: readonly { upTo: number | null; rate: number }[];
}
export interface SecondaryDraftRules {
  protected: number;
  rounds: number;
  extraPicksBottomClubs: { clubs: number; picks: number };
  fees: readonly number[];
  laterRoundFee: number;
  exemptProYears: number;
  maxLossPerClub: number;
  firstYear: number;
}

export interface LeagueRules {
  season: number;
  league: {
    clubs: number;
    gamesPerClub: number;
    postseasonClubs: number;
    firstTeam: { registered: number; active: number };
    rosterLimit: number;
    postseasonEntry: { registered: number; active: number; deadline: string; foreignDeadline: string };
  };
  futuresGames: readonly { from: number; games: number }[];
  development?: { registerFrom: string };
  minimumSalary: readonly { from: number; amount: number }[];
  salaryCap?: SalaryCapRules;
  freeAgency: FreeAgencyRules;
  arbitration: { minProYears: number; deadline: string };
  trade: { deadline: string };
  waiver: { days: number };
  foreign?: ForeignPlayerRules;
  draft: { rounds: number; month: number; order: 'reverse-standings' | 'lottery-first' | 'lottery-six' };
  broadcast: { annual2024: number; nextDeal: number; growth: number };
  postseasonShares: { costs: number; regularSeasonWinner: number; champion: number; runnerUp: number; third: number; fourth: number; fifth: number };
  posting?: PostingRules;
  secondaryDraft?: SecondaryDraftRules;
  military?: { system: 'conscription' };
  injuredList: { lengths: readonly number[]; countsAsRegistered: boolean; retroactiveClaimsPerYear: number };
}

export interface ExpansionTerms {
  entryFee: number;
  deposit: number;
  developmentFund: { min: number; max: number };
  specialDraft: { protected: number; perClub: number; feePerPlayer: number };
  rookiePriorityPicks: number;
  extraPicksAfterRound2: number;
  freeAgentSigns: number;
  extraForeignPlayers: number;
  extraFirstTeamSpots: number;
  benefitSeasons: number;
  promotion: 'afterFutures' | 'immediate';
}
