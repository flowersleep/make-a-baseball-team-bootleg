import type { LeagueNationalPolicy } from '../national';
import resources from '../../i18n/profiles/npb-national.json';
import { KBO_NAMES } from './kbo-names';
import { kboClubs } from './kbo-clubs';

/** Fictional competition model, not reproduced real Japan results or measured title probabilities.
 * Calendar/probability assumptions and the amateur Asian Games basis: NPB-NATIONAL-MODEL.md. */
export const NPB_NATIONAL: LeagueNationalPolicy & { asia: NonNullable<LeagueNationalPolicy['asia']> } = {
  countryId: 'JPN', countryName: resources.country.ko, nationality: resources.country.ko,
  events: (event) => {
    if (event.legacyOnly) return null;
    const amateur = event.kind === 'asianGames';
    return { ...event, name: resources.events[event.kind].ko, finish: null, exempt: false,
      ...(amateur ? { amateur: true, limit: null, perClub: undefined } : {}),
      ...(event.year === 2026 && amateur ? { dates: { from: '2026-09-21', to: '2026-09-27' } } : {}),
    };
  },
  odds: {
    wbc: [['champion', 0.3], ['runnerUp', 0.2], ['third', 0.2], ['second', 0.2], ['first', 0.1]],
    premier12: [['champion', 0.35], ['runnerUp', 0.25], ['third', 0.2], ['fourth', 0.1], ['second', 0.05], ['first', 0.05]],
    olympics: [['champion', 0.35], ['runnerUp', 0.25], ['third', 0.2], ['fourth', 0.1], ['first', 0.1]],
    asianGames: [['champion', 0.25], ['runnerUp', 0.4], ['third', 0.25], ['fourth', 0.1]],
    apbc: [['champion', 0.6], ['runnerUp', 0.25], ['third', 0.1], ['fourth', 0.05]],
    worldCup: [['champion', 0.2], ['runnerUp', 0.2], ['third', 0.2], ['fourth', 0.2], ['first', 0.2]],
  },
  crowd: {
    wbc: { champion: 0.08, runnerUp: 0.04, third: 0.01, second: -0.02, first: -0.04 },
    premier12: { champion: 0.04, runnerUp: 0.02, first: -0.02 },
    olympics: { champion: 0.06, runnerUp: 0.03, third: 0.01, fourth: -0.01 },
    asianGames: {}, apbc: { champion: 0.02, runnerUp: 0.01 }, worldCup: {},
  },
  opponent: { replaceCountry: resources.country.ko, countryName: resources.opponent.ko, names: KBO_NAMES },
  // The Korean guest is explicit data; it is not a fallback rule profile for this Japanese league.
  asia: { homeLeague: 'npb', replaceGuest: 'npb', guestLeague: 'kbo', guestLabel: resources.guestLeague.ko, guestClubs: () => kboClubs().map((club) => club.name), strength: 58, names: KBO_NAMES },
};
