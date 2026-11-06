import {t,getLocale} from '../i18n';
import {FICTIONAL_CATALOG,fictionalLabel} from '../presentation/fictional-labels';
const name=(code:'kbo'|'mlb')=>{const row=FICTIONAL_CATALOG.find(r=>r.id===`league:${code}`);return row?fictionalLabel(row,getLocale()):t(code==='kbo'?'port.league.korean':'port.league.american');};
export function LeagueSelect({onSelect,busy=false}:{onSelect:(mode:'korean'|'american')=>void;busy?:boolean}) {
 return <section class="us-expansion"><h2>{t('port.league.select')}</h2><p class="muted">{t('port.league.beforeScenario')}</p><div class="cards">
  {(['korean','american'] as const).map(mode=><section class="card" key={mode}><h3>{name(mode==='korean'?'kbo':'mlb')} · {t(mode==='korean'?'port.league.korean':'port.league.american')}</h3><p>{t(mode==='korean'?'port.league.koreanDescription':'port.league.americanDescription')}</p><button type="button" class="primary" disabled={busy} data-league-select={mode} onClick={()=>onSelect(mode)}>{t('port.league.choose')}</button></section>)}
 </div></section>;
}
