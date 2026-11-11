import type { SeasonRecord } from './rules';
/** Only new scenario saves carry this optional record; old games retain their original result path. */
export interface LeagueScenarioRun {
  id: string;
  since: number;
  seasons: SeasonRecord[];
  initialPayroll: number;
  events: string[];
  postingPlayers?: string[];
  developmentPlayers?: string[];
  scoreFrom?: number;
  rival?: string;
  rivalStreak?: number;
  temporaryParkUntil?: number;
}
