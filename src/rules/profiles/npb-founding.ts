import type { LeagueFoundingPolicy } from '../founding';
import resource from '../../i18n/profiles/npb-founding.json';
import { NPB_CITIES, NPB_CITY_LABELS } from './npb-cities';
import { NPB_BASE_SIDES } from './npb-schedule';

/** Explicit financial game assumptions, calibrated separately from Korean amounts. Units: 10,000 JPY. */
export const NPB_FOUNDING: LeagueFoundingPolicy = {
  cities: () => NPB_CITIES.map((city) => ({ ...city, name: NPB_CITY_LABELS[city.id]!.name.ko, province: NPB_CITY_LABELS[city.id]!.name.ko, stadium: { ...city.stadium, name: NPB_CITY_LABELS[city.id]!.stadium.ko } })),
  leagues: ['central', 'pacific'],
  baseLeagues: Object.fromEntries(Object.entries(NPB_BASE_SIDES).map(([id, side]) => [id, side === 0 ? 'central' : 'pacific'])),
  expansionFarmGroups: ['east', 'central'],
  simultaneousCompanion: true,
  companionNames: () => ({ nicknames: resource.nicknames.ko, companies: resource.companies.ko }),
  budgets: {
    conglomerate: { fund: 1_000_000, payroll: 450_000, developmentFund: 40_000, support: 160_000 },
    midsize: { fund: 800_000, payroll: 380_000, developmentFund: 40_000, support: 120_000 },
    namingRights: { fund: 650_000, payroll: 300_000, developmentFund: 40_000, support: 80_000 },
    citizen: { fund: 600_000, payroll: 280_000, developmentFund: 40_000, support: 100_000 },
  },
  marketPayrollPerPoint: 160,
  stadiumPayrollAdjustment: 20_000,
  difficultyPayrollScale: 450_000,
  depositReturnAfter: 10,
  distribution: { rounds: 2, perClubPerRound: 1, salaryUnchanged: true },
};
