import type { City } from '../club/cities';
import type { ParentCompanyType } from '../club/types';

/** A persisted assignment is independent from display names and UI selections. */
export interface ProfileClubAssignments {
  leagues: Record<string, string>;
  farms: Record<string, string>;
  divisions?: Record<string, string>;
  expansion?: {
    version: string;
    firstTeamYear: number;
    user: { teamId: string; cityId: string; league: string };
    companion: { teamId: string; cityId: string; league: string };
    objectiveMetres?: Record<string, number>;
    established?: {teamId:string;cityId:string;league:string}[];
  };
}

export interface FoundingAssignmentRequest {
  cityId: string;
  seed: string;
  firstTeamYear: number;
  userId: string;
  companionId: string;
}

/** Shared founding flow inputs. Money is in the profile's storage unit. */
export type FoundingFinancePlan = 'lean' | 'standard' | 'investment';
export interface FoundingBudget { fund: number; payroll: number; developmentFund: number; support: number }

export interface LeagueFoundingPolicy {
  budgetPlans?: Readonly<Record<FoundingFinancePlan, FoundingBudget>>;
  /** Pending is a deliberate blocker, never a negative opening-cash fallback. */
  entryFeeFunding?: 'operating-cash' | 'owner-contribution' | 'pending';
  /** Optional automatic geography policy. A UI-supplied league is never trusted by this path. */
  resolveAssignments?: (request: FoundingAssignmentRequest) => ProfileClubAssignments;
  cities: () => City[];
  leagues: readonly [string, string];
  baseLeagues: Readonly<Record<string, string>>;
  expansionFarmGroups: readonly [string, string];
  simultaneousCompanion: boolean;
  companionNames: () => { nicknames: readonly string[]; companies: readonly string[] };
  budgets: Readonly<Record<ParentCompanyType, { fund: number; payroll: number; developmentFund: number; support: number }>>;
  marketPayrollPerPoint: number;
  stadiumPayrollAdjustment: number;
  difficultyPayrollScale: number;
  depositReturnAfter: number;
  distribution: { rounds: number; perClubPerRound: number; salaryUnchanged: boolean };
}
