import {t} from '../../../i18n';
import {usHistoryProgress,type USHistoryCheckpoint} from '../historical-initializer';
export function USHistoryView({history,busy,onResume,onPause}:{history:USHistoryCheckpoint;busy:boolean;onResume:()=>void;onPause:()=>void}){
 const progress=usHistoryProgress(history);
 return <section class="us-expansion"><h2>{t('port.us.history.generate')}</h2><p>{t('port.us.history.explain')}</p><p role="status">{t('port.us.history.progress',{year:progress.year,bootstrap:progress.completedBootstrapYears,recorded:progress.completedRecordedYears,games:progress.completedGames})}</p><progress aria-label={t('port.us.history.generate')} max={31} value={progress.completedBootstrapYears+progress.completedRecordedYears}/><p class="muted">{t('port.us.history.resumeHelp')}</p><button type="button" class="primary" disabled={busy||history.stage==='complete'} onClick={onResume}>{t('port.us.history.resume')}</button>{busy&&<button type="button" onClick={onPause}>{t('port.us.history.pause')}</button>}</section>;
}
