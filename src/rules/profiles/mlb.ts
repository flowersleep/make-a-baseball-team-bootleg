import {foreignCareerEra} from '../../league/era';
import {MLB_BASE_LEAGUES} from './mlb-clubs';
import type { LeagueProfile } from '../profile';
import type { GameRuleContext, LeagueGameRules } from '../game';
import { FUTURES, INJURY } from '../../league/tuning';
import { mlbClubs } from './mlb-clubs';
import { MLB_CLUB_DATA } from './mlb-club-data';
import { MLB_CURRENCY } from './mlb-currency';
import { MLB_NAMES } from './mlb-names';
import { mlbFarmGroups, mlbFarmSchedule } from './mlb-farm';
import { MLB_FEATURES, MLB_FEATURE_FROM, MLB_UNAVAILABLE_FEATURES } from './mlb-features';
import { MLB_RULES, MLB_EXPANSION, MLB_POLICY, MLB_MAJOR_ROSTER, MLB_COMPETITIVE_BALANCE_TAX, mlbRulesOfYear } from './mlb-rules';
import { MLB_CONTRACTS, MLB_SERVICE_ARBITRATION } from './mlb-contracts';
import { MLB_WEATHER } from './mlb-weather';
import { MLB_FOUNDING } from './mlb-founding';
import { MLB_ECONOMY } from './mlb-economy';
import { MLB_NATIONAL } from './mlb-national';
import { MLB_DRAFT } from './mlb-draft';
import { MLB_CALENDAR } from './mlb-calendar';
import { MLB_POSTSEASON } from './mlb-postseason';
import { MLB_STANDINGS } from './mlb-standings';
import { mlbSchedulePlan } from './mlb-schedule';

export function mlbGameRules(context: GameRuleContext): LeagueGameRules {
  const runner = context.phase === 'regular' || context.phase === 'farm';
  return { maxInnings: null, ties: false, designatedHitter: !foreignCareerEra() || context.year>=2022 || context.year>=1973&&(context.homeLeague??MLB_BASE_LEAGUES[context.homeId])==='al', threeBatterMinimum: true,
    ...(runner ? { ghostRunner: { from: (context.regulationInnings ?? 9) + 1, base: 2, scope: 'all' } as const } : {}) };
}

/** Deliberately not registered for production yet. Actual annual play must be verified first.
 * Every rule is independently declared; shared FUTURES/INJURY are the original growth model. */
import { COMMON_SCENARIOS, SCENARIO_SALARY_REFERENCE } from '../scenarios';

export const MLB_PROFILE: LeagueProfile = {
  scenarios: COMMON_SCENARIOS, scenarioSalary: SCENARIO_SALARY_REFERENCE.mlb,
  id: 'mlb', version: 'mlb-2026-v8', board: { ruleChanges: true, agenda: 'mlb' },
  rules: MLB_RULES, rulesOfYear: mlbRulesOfYear,
  money: { salaryCapFor: () => Infinity, minimumSalaryFor: () => 780,
    foreignNewCapUsd: () => Infinity, foreignTotalCapUsd: () => Infinity, foreignReplacements: () => Infinity, postingSeasons: () => 0 },
  currency: MLB_CURRENCY,
  terms: { league: 'port.profile.mlbLeague', farm: 'port.profile.mlbFarm', finalSeries: 'port.profile.mlbFinal', currencyUnit: 'port.profile.unitThousandDollars' },
  clubs: mlbClubs, clubData: MLB_CLUB_DATA, weather: MLB_WEATHER, names: MLB_NAMES,
  farm: {
    levels: [{ id: 'mlb-aaa', rosterKey: 'futures', seasonKey: 'futures', summaryKey: 'futures', careerLevel: 'futures',
      scheduleSeed: 'mlb-aaa-schedule', gamePrefix: 'A', rotationSuffix: 'futures', gamesForYear: () => 150,
      groups: mlbFarmGroups, schedule: mlbFarmSchedule, includeEstablished: true, emergencyRegisteredPitcher: true }],
    reserveKey: 'third', militaryTeam: null, militaryLabel: () => '', injuryScale: () => INJURY.futures,
    settings: () => ({ ...FUTURES, squad: { pitchers: 14, catchers: 2, hitters: 14 } }),
  },
  national: MLB_NATIONAL, features: MLB_FEATURES, featureYears: MLB_FEATURE_FROM, disabledFeatures: MLB_UNAVAILABLE_FEATURES,
  engine: { bb: .86, hbp: .7, k: 1.18, hr: 1.36, babip: .949 }, umpiring: MLB_POLICY.umpiring,
  expansion: MLB_EXPANSION, founding: MLB_FOUNDING, economy: MLB_ECONOMY,
  contracts: MLB_CONTRACTS, majorRoster: MLB_MAJOR_ROSTER, serviceArbitration: MLB_SERVICE_ARBITRATION,
  competitiveBalanceTax: MLB_COMPETITIVE_BALANCE_TAX,
  calendar: MLB_CALENDAR, draftPolicy: MLB_DRAFT, postseason: MLB_POSTSEASON, standings: MLB_STANDINGS,
  game: mlbGameRules, schedules: { plan: mlbSchedulePlan },
};
