import { k } from '../i18n';
import { leagueId, startYear } from './era';
import { leagueProfile, profileOf, type LeagueId } from '../rules/profile';
import { SCENARIO_SALARY_REFERENCE } from '../rules/scenarios';
import type { ScenarioDef } from './scenarios';
import type { LeagueState } from './state';

/** Preserve the original number of average salaries, never convert via an exchange rate. */
export function scenarioMoney(kboAmount: number): number {
  const id = leagueId();
  if (id === 'kbo') return kboAmount;
  const profile = leagueProfile();
  const amount = kboAmount / SCENARIO_SALARY_REFERENCE.kbo * profile.scenarioSalary;
  return profile.currency.roundStored?.(amount) ?? Math.round(amount);
}

/** Canonical money text; it must not depend on the display locale in a saved event. */
export function scenarioMoneyText(amount: number): string {
  const currency = leagueProfile().currency;
  return `${currency.code} ${Math.round(amount * currency.storageUnit)}`;
}

export const fantasyYearFor = (s?: LeagueState) => (s?.league ?? leagueId()) === 'kbo'
  ? 2027 : s?.user ? s.user.firstTeamYear - 1 : startYear() + 1;
export const fantasySeasonsFor = (s?: LeagueState) => {
  const year = fantasyYearFor(s);
  return [year + 1, year + 2, year + 3];
};

/** Only presentation is adapted; fixed choices, money multipliers and injury rules stay original. */
export function adaptProfileScenario(def: ScenarioDef, id: LeagueId = leagueId()): ScenarioDef {
  if (id === 'kbo') return def;
  const series = k(profileOf(id).terms.finalSeries);
  const commonGoal = k('port.scenario.titleWithin', { years: def.titleWithin ?? 5, series });
  const story = def.id === 'comeback' ? [k('port.scenario.comebackStory')]
    : def.id === 'fantasy' ? [k('port.scenario.fantasyStory')]
      : def.id === 'rescue' ? [k('port.scenario.rescueStory')]
        : def.story;
  return { ...def, story,
    goal: def.id === 'fantasy' ? k('port.scenario.fantasyGoal')
      : def.id === 'rescue' ? k('port.scenario.rescueGoal', { series }) : commonGoal,
  };
}

export function profileScenarioMedals(def: ScenarioDef): string[] | undefined {
  if (leagueId() === 'kbo') return undefined;
  if (def.id === 'fantasy') return undefined; // Existing S/A/B thresholds, normalized ranking points.
  const bounds = def.id === 'rescue' ? [1, 2, 3] : def.id === 'comeback' ? [2, 3, 5]
    : [Math.ceil((def.titleWithin ?? 5) * .4), Math.ceil((def.titleWithin ?? 5) * .7), def.titleWithin ?? 5];
  return bounds.map(years => k('port.scenario.titleWithin', { years, series: k(leagueProfile().terms.finalSeries) }));
}
