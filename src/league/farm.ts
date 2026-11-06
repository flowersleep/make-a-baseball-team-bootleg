import { militaryServiceOn } from '../rules/access';
/* The one-level farm adapter. Storage stays active/futures/third and LeagueState.futures, so old saves and
   the golden projection remain byte-for-byte compatible. Do not silently collapse a future multi-level profile. */
import { leagueProfile } from '../rules/profile';
import type { Squad } from './state';

export function farmLevels() {
  const levels = leagueProfile().farm.levels;
  if (levels.length !== 1) throw new Error('This build supports exactly one playing farm level');
  return levels;
}
export const farmLevel = () => farmLevels()[0]!;
export const farmSettings = () => leagueProfile().farm.settings();
export const reserveSquad = () => leagueProfile().farm.reserveKey;
export const militaryFarmTeam = () => militaryServiceOn() ? leagueProfile().farm.militaryTeam : null;
export const squadKeys = (): Squad[] => ['active', ...farmLevels().map((level) => level.rosterKey), reserveSquad()];
export const farmInjuryScale = () => leagueProfile().farm.injuryScale();
export const militaryFarmLabel = () => leagueProfile().farm.militaryLabel();
export const isMilitaryFarmTeam = (id: string | null) => id !== null && id === militaryFarmTeam();
