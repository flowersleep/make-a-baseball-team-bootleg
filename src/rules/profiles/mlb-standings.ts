import type { LeagueStandingsPolicy } from '../standings';

/** CONTINUE 3-3: tied group head-to-head, own division record, then saved-seed draw.
 * This deliberately uses the approved simplified order, not the frozen detailed-US model. */
export const MLB_STANDINGS: LeagueStandingsPolicy = {
  byLeague: { al: ['tiedPercentage', 'divisionPercentage'], nl: ['tiedPercentage', 'divisionPercentage'] },
  missingPrevious: 'seededDraw',
};
