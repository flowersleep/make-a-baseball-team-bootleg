import type { Feature } from '../../league/features';
import type { LeagueFeatures } from '../features';

/** User-approved scope (ROADMAP step 4). Dates are not borrowed from the Korean profile. */
export const NPB_FEATURES: LeagueFeatures = {
  amateurCareer: true,
  nationalTeams: true,
  overseasKoreans: false,
  overseasMoves: true,
  asiaSeries: true,
};

/** Zero means a generic game facility, not a claim about its historical introduction.
 * Infinity marks unavailable rules; modern-game callers must also consult NPB_UNAVAILABLE_FEATURES.
 * Historical NPB rule changes are not reconstructed by the modern profile. */
export const NPB_FEATURE_FROM: Readonly<Record<Feature, number>> = {
  trip: 0,
  extension: 0,
  pickTrade: Infinity,
  combine: Infinity,
  namingRights: 0,
  premium: 0,
  scoreboard: 0,
  analytics: 0,
  futuresPark: 0,
  tempForeign: Infinity,
  foreignCap: Infinity,
  faGrades: 1993,
  asiaSeries: 2005,
  fallLeague: 2004,
  abl: 2010,
  campAbroad: 0,
};

/** Pick compensation announced in October 2026 is not permission to trade arbitrary picks. */
export const NPB_UNAVAILABLE_FEATURES: readonly Feature[] = ['pickTrade', 'combine', 'tempForeign', 'foreignCap'];
