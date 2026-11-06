import {t} from '../../../i18n';
import {serviceTotal,creditedUSServiceDays,type USServiceSeason} from '../service-history';
/** The display says exactly which years are estimates; raw registration evidence remains in the save. */
export function ServiceTime({history}:{history:readonly USServiceSeason[]}) {
 const result=serviceTotal(history),years=Math.floor(result.total/172),days=String(result.total%172).padStart(3,'0');
 return <details class="us-service-time"><summary>{t('port.us.service.total',{years,days})}{result.estimated&&<> · {t('port.us.service.estimated')}</>}</summary>
  <p>{t('port.us.service.explanation')}</p><p>{t('port.us.service.awardExplanation')}</p><div class="table-wrap"><table><thead><tr><th>{t('port.us.service.year')}</th><th>{t('port.us.service.days')}</th><th>{t('port.us.service.awardCredit')}</th><th>{t('port.us.service.creditedDays')}</th><th>{t('port.us.service.basis')}</th></tr></thead><tbody>{[...history].sort((a,b)=>b.year-a.year).map(row=><tr key={row.year}><td>{row.year}</td><td>{Math.min(172,row.days)}</td><td>{row.awardCredit?.days??0}</td><td>{creditedUSServiceDays(row)}</td><td>{t(row.basis==='recorded'?'port.us.service.recorded':'port.us.service.estimated')}</td></tr>)}</tbody></table></div>
 </details>;
}
