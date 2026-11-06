import type { LeagueStandingsPolicy } from '../standings';

/** Central official 2026 CS qualification rules; Pacific official 2022 agreement excerpt.
 * The Pacific newer full excerpt was unavailable: retain that verified order as the documented template. */
export const NPB_STANDINGS: LeagueStandingsPolicy = {
  byLeague: {
    central: ['wins', 'tiedPercentage', 'leaguePercentage', 'previousRank'],
    pacific: ['tiedPercentage', 'leaguePercentage', 'previousRank'],
  },
  missingPrevious: 'seededDraw',
};
