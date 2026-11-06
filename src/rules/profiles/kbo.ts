/* The KBO profile: the game as it has always been. Its values are the existing tables themselves (kbo2026.ts,
   with their sources in docs/RULES.md), not copies, so the KBO game cannot drift from them. */
import type { LeagueProfile } from '../profile';
import { ELEVEN_CLUB_SCHEDULE, EXPANSION_DEFAULTS, KBO_2026, TWELVE_CLUB_SCHEDULE } from '../kbo2026';

export const KBO_PROFILE: LeagueProfile = {
  id: 'kbo',
  version: 'kbo-2026-v1',
  rules: KBO_2026,
  expansion: EXPANSION_DEFAULTS,
  schedules: { eleven: ELEVEN_CLUB_SCHEDULE, twelve: TWELVE_CLUB_SCHEDULE },
};
