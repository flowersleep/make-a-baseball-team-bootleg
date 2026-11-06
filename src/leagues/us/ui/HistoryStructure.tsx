import {t} from '../../../i18n';
import summary from '../data/historical-schedule-summary.json';

/** The approved pre-expansion structure, separate from the editable 32-club calendar. */
export function USHistoryStructure(){
 return <details class="us-history-structure"><summary>{t('port.us.history.title')}</summary>
  <p>{t('port.us.history.intro')}</p>
  <div class="table-wrap"><table><thead><tr><th>{t('port.us.history.level')}</th><th>{t('port.us.history.leagueSizes')}</th><th>{t('port.us.history.games')}</th></tr></thead><tbody>
   {summary.levels.map(row=><tr key={row.level}><td>{row.level==='Rookie'?t('port.us.history.rookie'):row.level}</td><td>{row.leagueSizes.join(' / ')}</td><td>{row.perClubGames.join(' / ')}</td></tr>)}
  </tbody></table></div>
  <p>{t('port.us.history.calendar')}</p><p class="muted">{t('port.us.history.lengthLimit',{count:summary.acceptedLengthExceptions})}</p>
 </details>;
}
