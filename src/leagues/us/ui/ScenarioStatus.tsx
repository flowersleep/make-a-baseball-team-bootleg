import {t,displayText} from '../../../i18n';
import {SCENARIOS} from '../../../league/scenarios';
import {isFinancialScenario} from '../../../league/financial-scenario-rules';
import {usScenarioProgress} from '../scenario-goals';
import {defaultUSScenarioYear} from '../scenario-setup';
import type {USGameState,USScenario} from '../state';

export function USScenarioDetails({scenario}:{scenario:USScenario}){
 if(scenario==='sandbox')return null;
 if(scenario==='past')return <p class="notice">{t('port.us.scenario.past',{year:defaultUSScenarioYear(scenario)})}</p>;
 if(!isFinancialScenario(scenario))return <p class="notice">{t('port.us.scenario.pending')}</p>;
 return <p class="notice">{t(scenario==='recession'?'port.us.scenario.recession':'port.us.scenario.unpopular')} {t('port.us.scenario.goal')}</p>;
}
export function USScenarioStatus({game}:{game:USGameState}){
 if(game.setup.scenario==='sandbox')return null;
 if(game.setup.scenario==='past')return <section class="notice us-scenario-status"><strong>{displayText(SCENARIOS.find(s=>s.id==='past')!.title)}</strong><p>{t('port.us.scenario.pastActive',{year:game.setup.foundingYear})}</p></section>;
 if(!game.setup.scenarioRulesVersion)return <p class="notice" role="status">{t('port.us.scenario.legacy')}</p>;
 const progress=usScenarioProgress(game);if(!progress)return null;
 const medal=progress.medal?t(progress.medal==='gold'?'port.us.scenario.gold':progress.medal==='silver'?'port.us.scenario.silver':'port.us.scenario.bronze'):'';
 return <section class="notice us-scenario-status" aria-label={t('port.us.setup.scenario')}>
  <strong>{displayText(SCENARIOS.find(s=>s.id===progress.scenario)!.title)}</strong>
  <USScenarioDetails scenario={progress.scenario}/>
  <p>{t('port.us.scenario.period',{first:progress.firstMajorYear,last:progress.deadlineYear,completed:progress.completedSeasons})}</p>
  <p role="status">{progress.status==='won'?t('port.us.scenario.won',{year:progress.wonYear!,medal}):t(progress.status==='lost'?'port.us.scenario.lost':'port.us.scenario.active')}</p>
 </section>;
}
