import {getLocale,t} from '../../../i18n';
import type {USMarketContext} from '../market-context';
export function USRule5TrialsView({state:s,names}:{state:USMarketContext;names:(id:string)=>string}){
 const rows=Object.values(s.winter?.transactions.rule5Trials??{}).filter(r=>r.majorOpening.slice(0,4)===s.date.slice(0,4)),locale=getLocale();
 if(!rows.length)return null;
 return <section class="us-expansion"><h3>{t('port.us.rule5Trial.title')}</h3><p>{t('port.us.rule5Trial.help')}</p><div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.player')}</th><th>{t('port.us.rule5Trial.start')}</th><th>{t('port.us.rule5Trial.progress')}</th><th>{t('port.us.rule5Trial.record')}</th></tr></thead><tbody>{rows.map(r=><tr key={`${r.selectedOn}:${r.playerId}`}><td>{s.personnel.identities[r.playerId]?.names[locale]??r.playerId}</td><td>{r.observedFrom}</td><td>{t('port.us.rule5Trial.days',{count:r.days.length})}{r.days.length===15&&<p>{t('port.us.rule5Trial.complete',{date:r.days[14]!.date})}</p>}</td><td><details><summary>{t('port.us.rule5Trial.record')}</summary>{r.days.length?<ul>{r.days.map(d=><li key={d.date}>{d.date} · {names(d.clubId)} · {t(d.kind==='spring'?'port.us.rule5Trial.spring':'port.us.rule5Trial.regular')}</li>)}</ul>:<p>{t('port.us.rule5Trial.empty')}</p>}</details></td></tr>)}</tbody></table></div></section>;
}
