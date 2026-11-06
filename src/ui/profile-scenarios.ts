import resource from '../i18n/profiles/npb-selection-scenarios.json';
import { getLocale, t } from '../i18n';
import { SCENARIOS, medalConditions, type ScenarioDef } from '../league/scenarios';
import { leagueId } from '../league/era';
import { profileOf, type LeagueId } from '../rules/profile';
import { isFinancialScenario } from '../league/financial-scenario-rules';

const text=(key:keyof typeof resource,values:Record<string,string|number>={})=>resource[key][getLocale()].replace(/\{(\w+)\}/g,(token,name:string)=>String(values[name]??token));
/** Stage 6 exposes only existing generic financial scenarios; all other adaptations remain in stage 9. */
export function foundingScenarioChoices(id: LeagueId): ScenarioDef[] {
  if(id==='kbo')return SCENARIOS;
  return SCENARIOS.filter((def)=>isFinancialScenario(def.id)).map((def)=>({...def,
    title:text(def.id==='recession'?'recessionTitle':'unpopularTitle'),
    tagline:text(def.id==='recession'?'recessionTag':'unpopularTag'),
    story:[text(def.id==='recession'?'recessionBody':'unpopularBody',{fund:Math.round((def.money?.fund??1)*100),payroll:Math.round((def.money?.payroll??1)*100),support:Math.round((def.money?.support??1)*100),crowd:Math.round((def.crowd??1)*100)})],
    goal:text('goal',{years:def.titleWithin!,series:t(profileOf(id).terms.finalSeries)}),
  }));
}
export function profileMedalConditions(def: ScenarioDef): string[] {
  if(leagueId()==='kbo'||!isFinancialScenario(def.id))return medalConditions(def);
  const years=def.titleWithin!;
  return [Math.ceil(years*0.4),Math.ceil(years*0.7),years].map((n)=>text('goal',{years:n,series:t(profileOf(leagueId()).terms.finalSeries)}));
}
