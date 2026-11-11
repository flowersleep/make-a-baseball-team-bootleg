import {leagueScenario} from '../content/scenarios/catalog';
import {leagueProfile,expansionTerms} from '../rules/profile';
import {cityById} from '../club/cities';
import type {ParentCompanyType} from '../club/types';
import type {ExpansionSettings} from './state';
import {DIFFICULTY} from './tuning';
import {scenarioDef} from './scenarios';
/** Game assumptions until the finance system (V0.6): what each kind of owner puts in. 만 원. */
const PARENT_MONEY: Record<ParentCompanyType, { fund: number; payroll: number; developmentFund: number }> = {
  conglomerate: { fund: 3_200_000, payroll: 1_100_000, developmentFund: 1_000_000 },
  midsize: { fund: 2_300_000, payroll: 850_000, developmentFund: 400_000 },
  namingRights: { fund: 1_700_000, payroll: 700_000, developmentFund: 200_000 },
  citizen: { fund: 1_400_000, payroll: 550_000, developmentFund: 200_000 },
};
const DIFFICULTY_MONEY = DIFFICULTY.money;

export function budgetFor(settings: ExpansionSettings) {
  const policy = leagueProfile().founding;
  const m = policy?.budgetPlans?.[settings.financePlan ?? 'standard'] ?? policy?.budgets[settings.parentType] ?? PARENT_MONEY[settings.parentType];
  const city = cityById(settings.cityId)!;
  const k = DIFFICULTY_MONEY[settings.difficulty];
  const marketAdj = (city.market - 60) * (policy?.marketPayrollPerPoint ?? 400); // ±0.4억 per market point
  const stadiumAdj = settings.stadium === 'existing' ? 0 : policy?.stadiumPayrollAdjustment ?? 50_000;
  // A scenario's owner may be richer or poorer than the usual (1.6.0).
  const sc = scenarioDef(settings.scenario)?.money;
  return {
    fund: Math.round(m.fund * k * (sc?.fund ?? 1)*(settings.leagueScenario?leagueScenario(settings.leagueScenario)?.mods.money?.fund??1:1)),
    payrollBudget: Math.round((m.payroll + marketAdj + stadiumAdj) * k * (sc?.payroll ?? 1)),
    entryFee: expansionTerms().entryFee,
    developmentFund: m.developmentFund,
    deposit: expansionTerms().deposit,
  };
}

