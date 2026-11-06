import {t} from '../../../i18n';
import type {USSeason} from '../season';
import {nextUSMinorPostseasonFixture} from '../minor-postseason';
export function USMinorPostseasonView({season,names}:{season:USSeason;names:(id:string)=>string}){
 const posts=Object.values(season.minorPostseasons??{});if(!posts.length)return null;
 return <section class="us-expansion"><h2>{t('port.us.progress.minorPost')}</h2><p class="muted">{t('port.us.progress.minorDates')}</p><div class="table-wrap"><table><thead><tr><th>{t('port.us.app.level')}</th><th>{t('port.us.progress.series')}</th></tr></thead><tbody>{posts.map(post=>{const next=nextUSMinorPostseasonFixture(post);return <tr key={post.level}><td>{post.level}</td><td>{post.champion?t('port.us.progress.champion',{club:names(post.champion)}):next?`${next.date} · ${names(next.away)} / ${names(next.home)}`:''}</td></tr>})}</tbody></table></div></section>;
}
