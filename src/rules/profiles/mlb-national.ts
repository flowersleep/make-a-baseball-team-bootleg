import resource from '../../i18n/profiles/npb-national.json';
import type { LeagueNationalPolicy } from '../national';
import type { Finish } from '../../league/international';
import { NPB_NAMES } from './npb-names';

/** A fictional USA national-team model. Probabilities are explicit game assumptions, not forecasts
 * or historical US results. Only tournaments open to the USA remain; Asian-only events are absent.
 * Non-WBC events retain the last confirmed non-40-man model; hypothetical Olympic access is not assumed. */
const ordinary: [Finish, number][] = [['champion', 0.2], ['runnerUp', 0.2], ['third', 0.2], ['second', 0.2], ['first', 0.2]];
const minor: [Finish, number][] = [['champion', 0.1], ['runnerUp', 0.15], ['third', 0.2], ['fourth', 0.2], ['first', 0.35]];
export const MLB_NATIONAL: LeagueNationalPolicy = {
  countryId: 'USA', countryName: '미국', nationality: '미국',
  events: event => event.legacyOnly || event.kind === 'asianGames' || event.kind === 'apbc' ? null : {
    ...event, name: resource.events[event.kind].ko, finish: null, exempt: false, limit: null, perClub: undefined,
    ...(event.kind === 'wbc' ? { squad: 30 } : {}),
  },
  playerEligible: (_player, { kind, onMajorReserve }) => kind === 'wbc' || !onMajorReserve,
  odds: { wbc: ordinary, premier12: minor, olympics: minor, worldCup: minor, asianGames: [], apbc: [] },
  // Approved F1 attendance keeps the national-event interest component neutral.
  crowd: { wbc: {}, premier12: {}, olympics: {}, worldCup: {}, asianGames: {}, apbc: {} },
  opponent: { replaceCountry: '미국', countryName: '일본', names: NPB_NAMES },
};
