import {getLocale,t} from '../../../i18n';
import type {USSeasonAwards} from '../award-career';
import type {USPersonnel} from '../personnel';
import type {USPPIBook} from '../prospect-career';
export function USAwardsView({awards,personnel,names,prospects}:{awards:USSeasonAwards;personnel:USPersonnel;names:(id:string)=>string;prospects?:USPPIBook}){
 const locale=getLocale(),player=(id:string)=>personnel.identities[id]?.names[locale]??id;
 return <details class="us-expansion-decision"><summary>{t('port.us.awards.title',{year:awards.year})}</summary>
  <p class="muted">{t('port.us.awards.basis')}</p>
  {(['A','B'] as const).map(league=><section key={league}><h3>{t('port.us.awards.league',{league})}</h3><div class="table-wrap"><table><thead><tr><th>{t('port.us.awards.award')}</th><th>{t('port.us.awards.rank')}</th><th>{t('port.us.expansion.player')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.awards.score')}</th></tr></thead><tbody>
   {(['mvp','rookie','pitcher'] as const).flatMap(kind=>awards.leagues[league][kind].slice(0,3).map(row=><tr key={kind+row.id}><td>{t(`port.us.awards.${kind}`)}</td><td>{row.rank}</td><td>{player(row.id)}{kind==='rookie'&&awards.rookieEvidence.estimated.includes(row.id)&&<small> · {t('port.us.awards.estimated')}</small>}</td><td>{names(row.clubId)}</td><td>{row.score.toFixed(2)}</td></tr>))}
  </tbody></table></div>{awards.leagues[league].unresolvedRookies.length>0&&<p class="muted">{t('port.us.awards.unknown',{count:awards.leagues[league].unresolvedRookies.length})}</p>}</section>)}
  {prospects&&<section><h3>{t('port.us.awards.ppi')}</h3><p class="muted">{t('port.us.awards.ppiBasis')}</p>{prospects.awards.filter(r=>r.year===awards.year).length?<ul>{prospects.awards.filter(r=>r.year===awards.year).map(r=><li key={r.clubId}>{names(r.clubId)} · {player(r.id)} · WAR {r.war.toFixed(1)}</li>)}</ul>:<p>{t('port.us.awards.noPpi')}</p>}</section>}
 </details>;
}
