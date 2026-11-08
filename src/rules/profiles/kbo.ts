import { KBO_LINEAGE, KBO_HISTORIC_PARKS } from './kbo-lineage';
import { k as __i18n_k } from '../../i18n/index';
import { FUTURES, INJURY, ENGINE } from '../../league/tuning';
import { boardValue } from '../../league/era';
import { KBO_FEATURE_FROM } from './kbo-features';
import { kboClubs, kboParkFactor, KBO_FICTIONAL_LABELS } from './kbo-clubs';
import { KBO_ALL_STAR_FIRST_SIDE, KBO_NATURAL_RIVALS, KBO_POPULARITY, KBO_BOOM, KBO_HISTORIC_BOOM, kboSponsor } from './kbo-club-data';
import { KBO_ZONES, KBO_CITY_ZONE, KBO_CLUB_ZONE, KBO_WEATHER } from './kbo-weather';
import { KBO_LAYOUTS, KBO_NEUTRAL } from './kbo-parks';
import { KBO_NAMES } from './kbo-names';
/* The KBO profile: the game as it has always been. Its values are the existing tables themselves (kbo2026.ts,
   with their sources in docs/RULES.md), not copies, so the KBO game cannot drift from them. */
import { rulesOfYear } from '../history';
import { KBO_CURRENCY } from './kbo-currency';
import type { LeagueProfile } from '../profile';
import { ELEVEN_CLUB_SCHEDULE, EXPANSION_DEFAULTS, KBO_2026, TWELVE_CLUB_SCHEDULE, salaryCapFor, minimumSalaryFor, foreignNewCapUsd, foreignTotalCapUsd, foreignReplacements, postingSeasons, futuresGamesFor } from '../kbo2026';

import { KBO_SCENARIOS, SCENARIO_SALARY_REFERENCE } from '../scenarios';

export const KBO_PROFILE: LeagueProfile = {
  scenarios: KBO_SCENARIOS, scenarioSalary: SCENARIO_SALARY_REFERENCE.kbo,
  id: 'kbo',
  version: 'kbo-2026-v1',
  board: { ruleChanges: true },
  rules: KBO_2026,
  // Lazy: history -> profile -> kbo -> history must not read a partially initialized module.
  rulesOfYear: (year, history) => rulesOfYear(year, history),
  money: { salaryCapFor, minimumSalaryFor, foreignNewCapUsd, foreignTotalCapUsd, foreignReplacements, postingSeasons },
  currency: KBO_CURRENCY,
  terms: { league: 'port.league.korean', farm: 'ui.myClub.steps.label.51439b09', finalSeries: 'league.postseason.rOUND_NAME.ks.3c8e7785', currencyUnit: 'port.profile.unitManwon' },
  clubs: () => kboClubs(),
  clubData: {
    lineage: () => KBO_LINEAGE,
    historicParks: () => KBO_HISTORIC_PARKS,
    parkFactor: kboParkFactor,
    fictionalLabels: () => KBO_FICTIONAL_LABELS,
    allStarFirstSide: KBO_ALL_STAR_FIRST_SIDE,
    naturalRivals: KBO_NATURAL_RIVALS,
    attendance: { popularity: KBO_POPULARITY, boom: KBO_BOOM, historicBoom: KBO_HISTORIC_BOOM, sponsor: kboSponsor },
    layouts: () => KBO_LAYOUTS,
    neutralLayout: () => KBO_NEUTRAL,
    weather: { zones: KBO_ZONES, cityZones: KBO_CITY_ZONE, clubZones: KBO_CLUB_ZONE, defaultZone: 'central' },
  },
  weather: KBO_WEATHER,
  names: KBO_NAMES,
  farm: {
    levels: [{ id: 'futures', rosterKey: 'futures', seasonKey: 'futures', summaryKey: 'futures', careerLevel: 'futures',
      scheduleSeed: 'futures-schedule', gamePrefix: 'F', rotationSuffix: 'futures', gamesForYear: futuresGamesFor }],
    reserveKey: 'third',
    militaryTeam: 'sangmu',
    militaryLabel: () => __i18n_k("league.views.shortName.d2a2ca0f"),
    injuryScale: () => INJURY.futures,
    settings: () => FUTURES,
  },
  features: { amateurCareer: true, nationalTeams: true, overseasKoreans: true, overseasMoves: true, asiaSeries: true },
  featureYears: KBO_FEATURE_FROM,
  engine: { bb: 1.0, hbp: 1.0, k: 1.0, hr: 1.0, babip: 1.0 },
  expansion: EXPANSION_DEFAULTS,
  postseason: { style: 'legacy' },
  game: ({ year, phase, legacyMaxInnings }) => {
    const maxInnings = legacyMaxInnings === undefined ? phase === 'postseason' ? null : ENGINE.maxInnings : legacyMaxInnings;
    return { maxInnings, ties: maxInnings !== null, designatedHitter: true,
      ...(phase === 'regular' && maxInnings !== null && boardValue('ghostRunner', year) ? { ghostRunner: { from: 10, base: 2, scope: 'regular' } as const } : {}) };
  },
  schedules: { eleven: ELEVEN_CLUB_SCHEDULE, twelve: TWELVE_CLUB_SCHEDULE,
    plan: ({ teamIds, seasonGames, sides }) => ({ games: seasonGames ?? ELEVEN_CLUB_SCHEDULE.gamesPerClub,
      leagues: sides ? [0, 1].map((side) => ({ id: side === 0 ? 'dream' : 'magic', divisions: [teamIds.filter((_, i) => sides[i] === side)] })) : [{ id: 'single', divisions: [teamIds] }],
      opponents: { kind: 'legacy' }, interleague: { kind: 'mixed' } }),
  },
};
