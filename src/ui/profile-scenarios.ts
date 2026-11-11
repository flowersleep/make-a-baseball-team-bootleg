import resource from '../i18n/profiles/npb-selection-scenarios.json';
import { getDisplayLocale as getLocale, t } from '../i18n';
import { SCENARIOS, medalConditions, type ScenarioDef } from '../league/scenarios';
import { leagueId } from '../league/era';
import { profileOf, type LeagueId } from '../rules/profile';
import { adaptProfileScenario } from '../league/profile-scenarios';
import { isFinancialScenario } from '../league/financial-scenario-rules';

const text=(key:keyof typeof resource,values:Record<string,string|number>={})=>resource[key][getLocale()].replace(/\{(\w+)\}/g,(token,name:string)=>String(values[name]??token));
/** Common scenarios use the same founding flow, filtered by the selected league. */
export function foundingScenarioChoices(id: LeagueId): ScenarioDef[] {
  if(id==='kbo')return SCENARIOS;
  return SCENARIOS.filter(def=>profileOf(id).scenarios.includes(def.id)).map(def=>isFinancialScenario(def.id)?({...def,
    title:text(def.id==='recession'?'recessionTitle':'unpopularTitle'),
    tagline:text(def.id==='recession'?'recessionTag':'unpopularTag'),
    story:[text(def.id==='recession'?'recessionBody':'unpopularBody',{fund:Math.round((def.money?.fund??1)*100),payroll:Math.round((def.money?.payroll??1)*100),support:Math.round((def.money?.support??1)*100),crowd:Math.round((def.crowd??1)*100)})],
    goal:text('goal',{years:def.titleWithin!,series:t(profileOf(id).terms.finalSeries)}),
  }):adaptProfileScenario(def,id));
}
export function profileMedalConditions(def: ScenarioDef): string[] {
  if(leagueId()==='kbo'||!isFinancialScenario(def.id))return medalConditions(def);
  const years=def.titleWithin!;
  return [Math.ceil(years*0.4),Math.ceil(years*0.7),years].map((n)=>text('goal',{years:n,series:t(profileOf(leagueId()).terms.finalSeries)}));
}
