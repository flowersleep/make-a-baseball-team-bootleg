import type { Team, TeamId } from '../model/types';
import type { ClubLabel } from '../league/clubs';
import type { ClubState } from '../league/state';
import type { Lineage, ParkEra } from '../league/lineage';
import type { ParkLayout } from '../league/layout';

export interface Climate { rain: number; heat: number; snow: number }
export interface LeagueClubData {
  lineage: () => readonly Lineage[];
  historicParks: () => Readonly<Record<string, ParkEra[]>>;
  parkFactor: (teamId: string) => number;
  fictionalLabels: () => Record<string, ClubLabel>;
  allStarFirstSide: readonly TeamId[];
  naturalRivals: readonly (readonly [TeamId, TeamId])[];
  attendance: {
    popularity: Readonly<Record<TeamId, number>>;
    boom: Readonly<Record<number, number>>;
    historicBoom: Readonly<Record<number, number>>;
    sponsor: (teamId: string, startYear: number) => ClubState['sponsor'];
  };
  layouts: () => Record<string, ParkLayout>;
  neutralLayout: () => ParkLayout;
  weather: {
    zones: Readonly<Record<string, Climate>>;
    clubZones: Readonly<Record<string, string>>;
    cityZones: Readonly<Record<string, string>>;
    defaultZone: string;
    /** Used only by a profile that explicitly chooses ID-based dome fallback. */
    domeClubIds?: readonly TeamId[];
  };
}
export type LeagueClubs = () => Team[];
