import type { PlayerId } from '../model/types';
import type { LeagueState } from './state';
import { farmLevel } from './farm';

/** This conservative game policy uses actual saved appearances, never a selected-but-unused player.
 * NPB registration alone does not bar farm participation; same-day double pitching is not simulated. */
export function pitchedProfileFarmToday(s: LeagueState, id: PlayerId, date: string): boolean {
  const level = farmLevel();
  return !!level.emergencyRegisteredPitcher && !!s[level.seasonKey]?.lines[id]?.last?.some((row) => row.date === date && row.pit);
}
