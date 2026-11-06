import type { City } from '../club/cities';
import type { ParentCompanyType } from '../club/types';

/** Shared founding flow inputs. Money is in the profile's storage unit. */
export interface LeagueFoundingPolicy {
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
