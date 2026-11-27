import {foreignCareerEra} from '../../league/era';
import { NPB_WEATHER } from './npb-weather';
import { NPB_POSTING_MARKET } from './npb-posting-market';
import { NPB_TRAVEL } from './npb-travel';
import { NPB_CALENDAR } from './npb-calendar';
import { NPB_WAIVERS } from './npb-waivers';
import { NPB_NATIONAL } from './npb-national';
import { NPB_FOUNDING } from './npb-founding';
import { NPB_ECONOMY } from './npb-economy';
import { NPB_CONTRACTS } from './npb-contracts';
import { NPB_REGISTRATION } from './npb-registration';
import { NPB_DRAFT } from './npb-draft';
import { NPB_POSTSEASON } from './npb-postseason';
import { NPB_STANDINGS } from './npb-standings';
import type { LeagueProfile } from '../profile';
import type { GameRuleContext, LeagueGameRules } from '../game';
import { FUTURES, INJURY } from '../../league/tuning';
import { npbClubs } from './npb-clubs';
import { NPB_CLUB_DATA } from './npb-club-data';
import { NPB_CURRENCY } from './npb-currency';
import { NPB_NAMES } from './npb-names';
import { npbFarmGroups, npbFarmSchedule } from './npb-farm';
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
    designatedHitter: (!foreignCareerEra() || context.year>=1975) && (context.phase === 'farm' || homeLeague === 'pacific' || context.year >= NPB_POLICY.designatedHitter.centralFrom),
  };
}

/** Data assembly only: every NPB numeric rule is explicit. Shared FUTURES/INJURY are the original
 * growth/injury model, not Korean roster rules. Availability is controlled by the build registry. */
import { COMMON_SCENARIOS, SCENARIO_SALARY_REFERENCE } from '../scenarios';

export const NPB_PROFILE: LeagueProfile = {
  scenarios: COMMON_SCENARIOS, scenarioSalary: SCENARIO_SALARY_REFERENCE.npb,
  id: 'npb',
  board: { ruleChanges: true, agenda: 'npb' },
  version: 'npb-2026-v7',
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
  weather: NPB_WEATHER,
  names: NPB_NAMES,
  farm: {
    levels: [{ id: 'npb-farm', rosterKey: 'futures', seasonKey: 'futures', summaryKey: 'futures', careerLevel: 'futures',
      scheduleSeed: 'npb-farm-schedule', gamePrefix: 'F', rotationSuffix: 'futures', gamesForYear: () => NPB_POLICY.farm.commonGamesTemplate, groups: npbFarmGroups, schedule: npbFarmSchedule, includeEstablished: true, emergencyRegisteredPitcher: true, emergencyRegisteredBatter: true }],
    reserveKey: 'third',
    militaryTeam: null,
    militaryLabel: () => '',
    injuryScale: () => INJURY.futures,
    settings: () => FUTURES,
  },
  national: NPB_NATIONAL,
  features: NPB_FEATURES,
  featureYears: NPB_FEATURE_FROM,
  disabledFeatures: NPB_UNAVAILABLE_FEATURES,
  engine: { bb: .80, hbp: .55, k: .985, hr: 1.06, babip: .930, advance: .20, pitcherContact: .65 },
  umpiring: NPB_POLICY.umpiring,
  expansion: NPB_EXPANSION,
  founding: NPB_FOUNDING,
  postingMarket: NPB_POSTING_MARKET,
  calendar: NPB_CALENDAR,
  waivers: NPB_WAIVERS,
  contracts: NPB_CONTRACTS,
  economy: NPB_ECONOMY,
  travel: NPB_TRAVEL,
  registration: NPB_REGISTRATION,
  draftPolicy: NPB_DRAFT,
  postseason: NPB_POSTSEASON,
  standings: NPB_STANDINGS,
  game: npbGameRules,
  schedules: { plan: npbSchedulePlan },
};
