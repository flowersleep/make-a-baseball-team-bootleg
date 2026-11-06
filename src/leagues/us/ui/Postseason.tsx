import {t} from '../../../i18n';
import type {USSeason} from '../season';
import {nextUSPostseasonFixture} from '../postseason-flow';
import type {USProgressAction} from '../progression';
export function USPostseasonView({season,busy,names,onAction}:{season:USSeason;busy:boolean;names:(id:string)=>string;onAction:(action:USProgressAction)=>void}){
 if(!season.qualification)return null;
 const post=season.postseason,next=post?nextUSPostseasonFixture(post):null;
 if(!post)return <section class="us-expansion"><button type="button" class="primary" disabled={busy||!season.postseasonEligibility} onClick={()=>onAction({type:'startPostseason'})}>{t('port.us.progress.startPost')}</button>{!season.postseasonEligibility&&<p class="notice">{t('port.us.progress.missingEligibility')}</p>}</section>;
 return <section class="us-expansion"><h2>{t('port.us.playoffs.title')}</h2>
  {post.champion?<p class="notice">{t('port.us.progress.champion',{club:names(post.champion)})}</p>:<><p>{next?.date} · {next&&`${names(next.away)} / ${names(next.home)}`}</p><button type="button" disabled={busy} onClick={()=>onAction({type:'postseason',games:1})}>{t('port.us.progress.postNext')}</button><p class="muted">{t('port.us.progress.postRoster')}</p></>}
  <div class="table-wrap"><table><thead><tr><th>{t('port.us.progress.round')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.progress.series')}</th></tr></thead><tbody>{post.series.map(series=><tr key={series.id}><td>{t(`port.us.progress.round.${series.round}`)}</td><td>{names(series.high)} / {names(series.low)}</td><td>{series.wins[series.high]} – {series.wins[series.low]}{series.winner?` · ${names(series.winner)}`:''}</td></tr>)}</tbody></table></div>
 </section>;
}
