import type { Feature } from '../../league/features';
import type { LeagueFeatures } from '../features';

/** ROADMAP step 8: amateur and national play, without Korean emigration/Asia-Series systems. */
export const MLB_FEATURES: LeagueFeatures = {
  amateurCareer: true, nationalTeams: true, overseasKoreans: false, overseasMoves: false, asiaSeries: false,
};

/** Zero denotes an available generic game activity, not its real introduction year.
 * The existing Korean combine and Miyazaki/ABL programmes are not American league rules. */
export const MLB_FEATURE_FROM: Readonly<Record<Feature, number>> = {
  trip: 0, extension: 0, pickTrade: Infinity, combine: Infinity,
  namingRights: 0, premium: 0, scoreboard: 0, analytics: 0, futuresPark: 0,
  tempForeign: Infinity, foreignCap: Infinity, faGrades: Infinity, asiaSeries: Infinity,
  fallLeague: Infinity, abl: Infinity, campAbroad: 0,
};
export const MLB_UNAVAILABLE_FEATURES: readonly Feature[] = [
  'pickTrade', 'combine', 'tempForeign', 'foreignCap', 'faGrades', 'asiaSeries', 'fallLeague', 'abl',
];
