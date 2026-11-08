import type { FUTURES } from '../league/tuning';
import type { Widen } from './profile';

/** Step 2 supports one playing level. These keys are the existing save ABI, not translated league names.
    More storage levels require the later minor-league decision and a separate migration. */
export interface FarmLevel {
  id: string;
  rosterKey: 'futures';
  seasonKey: 'futures';
  summaryKey: 'futures';
  careerLevel: 'futures';
  scheduleSeed: string;
  gamePrefix: string;
  rotationSuffix: string;
  gamesForYear: (year: number) => number;
  schedule?: (teamIds: string[], year: number, seed: string, assignments?: Readonly<Record<string, string>>) => import('./schedule').LeagueSchedule;
  includeEstablished?: boolean;
  /** A registered but unused first-team pitcher can cover a farm squad with no healthy pitcher. */
  emergencyRegisteredPitcher?: boolean;
  /** Where first-team registration permits farm appearances, fill an otherwise unplayable nine. */
  emergencyRegisteredBatter?: boolean;
  /** Optional farm divisions, independent from major league assignments. */
  groups?: (teamIds: readonly string[], assignments?: Readonly<Record<string, string>>) => { id: string; teamIds: string[] }[];
}
export interface LeagueFarm {
  levels: readonly FarmLevel[];
  reserveKey: 'third';
  militaryTeam: string | null;
  militaryLabel: () => string;
  injuryScale: () => number;
  settings: () => Widen<typeof FUTURES>;
}
