import type { LeagueProfile } from '../profile';
import type { GameRuleContext, LeagueGameRules } from '../game';
import { FUTURES, INJURY } from '../../league/tuning';
import { npbClubs } from './npb-clubs';
import { NPB_CLUB_DATA } from './npb-club-data';
import { NPB_CURRENCY } from './npb-currency';
import { NPB_NAMES } from './npb-names';
import { npbFarmGroups } from './npb-farm';
import { NPB_FEATURES, NPB_FEATURE_FROM, NPB_UNAVAILABLE_FEATURES } from './npb-features';
import { NPB_RULES, NPB_EXPANSION, NPB_POLICY, npbRulesOfYear } from './npb-rules';
import { NPB_BASE_SIDES, npbSchedulePlan } from './npb-schedule';

/** Expansion clubs must carry their actual league assignment; neither their name nor an unknown ID
 * determines a league. Base IDs have an authoritative assignment in the profile's schedule data. */
export function npbGameRules(context: GameRuleContext & { homeLeague?: string }): LeagueGameRules {
  const baseSide = NPB_BASE_SIDES[context.homeId];
  const baseLeague = baseSide === undefined ? undefined : baseSide === 0 ? 'central' : 'pacific';
  if (baseLeague && context.homeLeague && baseLeague !== context.homeLeague) throw new Error('NPB home league conflicts with base club assignment');
  const homeLeague = context.homeLeague ?? baseLeague;
  if (homeLeague !== 'central' && homeLeague !== 'pacific') throw new Error('NPB home club needs an explicit league assignment');
  return {
    maxInnings: 12,
    ties: true,
    designatedHitter: context.phase === 'farm' || homeLeague === 'pacific' || context.year >= NPB_POLICY.designatedHitter.centralFrom,
  };
}

/** Data assembly only: every NPB numeric rule is explicit. Shared FUTURES/INJURY are the original
 * growth/injury model, not Korean roster rules. Availability is controlled by the build registry. */
export const NPB_PROFILE: LeagueProfile = {
  id: 'npb',
  version: 'npb-2026-v1',
  rules: NPB_RULES,
  rulesOfYear: npbRulesOfYear,
  money: {
    salaryCapFor: () => Infinity,
    minimumSalaryFor: () => NPB_POLICY.salary.regularMinimum,
    foreignNewCapUsd: () => Infinity,
    foreignTotalCapUsd: () => Infinity,
    foreignReplacements: () => Infinity,
    postingSeasons: () => 0,
  },
  currency: NPB_CURRENCY,
  terms: { league: 'port.profile.npbLeague', farm: 'port.profile.npbFarm', finalSeries: 'port.profile.npbFinal', currencyUnit: 'port.profile.unitManyen' },
  clubs: npbClubs,
  clubData: NPB_CLUB_DATA,
  names: NPB_NAMES,
  farm: {
    levels: [{ id: 'npb-farm', rosterKey: 'futures', seasonKey: 'futures', summaryKey: 'futures', careerLevel: 'futures',
      scheduleSeed: 'npb-farm-schedule', gamePrefix: 'F', rotationSuffix: 'futures', gamesForYear: () => NPB_POLICY.farm.commonGamesTemplate, groups: npbFarmGroups }],
    reserveKey: 'third',
    militaryTeam: null,
    militaryLabel: () => '',
    injuryScale: () => INJURY.futures,
    settings: () => FUTURES,
  },
  features: NPB_FEATURES,
  featureYears: NPB_FEATURE_FROM,
  disabledFeatures: NPB_UNAVAILABLE_FEATURES,
  engine: { bb: 1, hbp: 1, k: 1, hr: 1, babip: 1 },
  expansion: NPB_EXPANSION,
  postseason: {
    style: 'climax',
    first: { wins: 2, homes: [true, true, true], atLimit: 'higherSeed' },
    leagueFinal: { wins: 4, homes: [true, true, true, true, true, true], headStart: 1, atLimit: 'higherSeed' },
    final: { wins: 4, homes: [true, true, false, false, false, true, true], atLimit: 'extend', decisiveAfter: 7 },
    // Repeating game-calendar assumptions; official seasonal dates are not replayed.
    roundRestDays: 1,
    finalRestDays: 2,
  },
  game: npbGameRules,
  schedules: { plan: npbSchedulePlan },
};
