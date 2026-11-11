import {useMemo} from 'preact/hooks';
import {clubContentEnabled} from '../content/flags';
import {deadlineCanOpen} from '../league/club-deadline';
import {today} from '../league/entry';
import {tradeRelations} from '../league/club-relations';
import {t,displayText} from '../i18n';
import type {LeagueState} from '../league/state';
import type {Action} from '../league/actions';
import './ClubOperations.css';
export function DeadlineWindow({league,act}:{league:LeagueState;act:(a:Action)=>void}){
 if(!deadlineCanOpen(league))return null;const b=league.user?.deadline?.date===today(league)?league.user.deadline:undefined;
 return <aside class="deadline-window"><strong>{t('port.content.operations.deadline',{round:b?.round??0})}</strong><button type="button" disabled={!!league.pending||(b?.round??0)>=4} onClick={()=>act({kind:'deadlineRound'})}>{t('port.content.operations.deadline.next')}</button><p class="muted">{t('port.content.operations.deadline.help')}</p></aside>;
}
export function TradeRelations({league,leaving}:{league:LeagueState;leaving:string[]}){
 const items=useMemo(()=>clubContentEnabled()?tradeRelations(league,leaving):[],[league,leaving.join(',')]);
 if(!items.length)return null;
 return <p class="trade-relations muted">{t('port.content.operations.relations.trade',{names:items.map(x=>displayText(league.players[x.id]?.name??x.id)).join(', ')})}</p>;
}
