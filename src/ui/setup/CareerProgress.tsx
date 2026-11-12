import {t,displayText} from '../../i18n';
import {leagueScenario,scenarioText} from '../../content/scenarios/catalog';
import {medalOf,tierSpan} from '../../content/scenarios/rules';
import {medalLabel} from '../../league/scenarios';
import type {LeagueState} from '../../league/state';
import {ScenarioMedals} from './ScenarioMedals';
export function CareerProgress({league}:{league:LeagueState}) {
  const u=league.user,run=u?.leagueScenario,def=run&&leagueScenario(run.id);
  if(!u||!run||!def?.medals)return null;
  const club=displayText(league.teams.find(c=>c.id===u.teamId)?.name??'');
  const medal=medalOf(def.medals,run.seasons),span=Math.max(...Object.values(def.medals).map(tierSpan));
  return <section class="bento-panel career-progress"><header class="section-heading"><h3>{scenarioText(def.id,'title')}</h3>
    <span>{t('port.content.scenario.progress',{played:run.seasons.length,total:span})}{medal&&` · ${displayText(medalLabel(medal))}`}</span></header>
    <p>{scenarioText(def.id,'goal',club)}</p>{u.scenario?.text&&<p>{displayText(u.scenario.text)}</p>}
    <ScenarioMedals career={def}/>
  </section>;
}
