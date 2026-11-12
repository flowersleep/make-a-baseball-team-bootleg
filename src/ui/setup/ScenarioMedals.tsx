import {displayText,t} from '../../i18n';
import {Icon} from '../../presentation/Icon';
import type {LeagueScenario} from '../../content/scenarios/catalog';
import {medalLabel,type ScenarioDef} from '../../league/scenarios';
import {profileMedalConditions} from '../profile-scenarios';
import type {Clear} from '../clears';
import {scenarioGoalText} from './scenario-goal-text';

const tiers=['gold','silver','bronze'] as const;
export function ScenarioClearBadge({medal}:{medal:Clear|undefined}) {
 if(!medal)return null;
 const label=medal==='clear'?t('port.content.medals.cleared'):t('port.content.medals.earned',{medal:displayText(medalLabel(medal))});
 return <span class="scenario-clear-badge"><Icon name={medal}/><span>{label}</span></span>;
}

/** Shared by the scenario picker and the in-game career panel. Free play has no medal rows. */
export function ScenarioMedals({career,original}:{career?:LeagueScenario|null;original?:ScenarioDef|null}) {
 const legacy=original?profileMedalConditions(original):[];
 const conditions=career?.medals?tiers.map(tier=>career.medals![tier].map(scenarioGoalText)):legacy.map(line=>[displayText(line)]);
 if(!conditions.length)return null;
 return <section class="scenario-medals" aria-label={t('port.content.medals.heading')}>
  <h4>{t('port.content.medals.heading')}</h4>
  <dl>{tiers.map((tier,index)=><div class="scenario-medal" data-medal={tier} key={tier}>
   <dt><Icon name={tier}/><strong>{displayText(medalLabel(tier))}</strong></dt>
   <dd>{conditions[index]?.map((line,i)=><p key={i}>{line}</p>)}</dd>
  </div>)}</dl>
  {career&&<p class="medal-note">{t(career.scoreFrom==='afterPosting'?'port.content.medals.afterPosting':career.start.kind==='found'?'port.content.medals.fromDebut':'port.content.medals.fromAppointment')} {t('port.content.medals.allConditions')}</p>}
 </section>;
}
