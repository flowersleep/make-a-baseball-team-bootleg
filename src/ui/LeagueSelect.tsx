import {t,getDisplayLocale as getLocale} from '../i18n';
import {FICTIONAL_CATALOG,fictionalLabel} from '../presentation/fictional-labels';
import {mlbSelectionText} from './mlb-selection';
import {selectableProfiles,selectionText,type LeagueSelection} from './profile-selection';
const name=(code:'kbo'|'npb'|'mlb')=>{const row=FICTIONAL_CATALOG.find(r=>r.id===`league:${code}`);return row?fictionalLabel(row,getLocale()):code==='npb'?selectionText('japanese'):t(code==='kbo'?'port.league.korean':'port.league.american');};
export function LeagueSelect({onSelect,busy=false}:{onSelect:(mode:LeagueSelection)=>void;busy?:boolean}) {
 const shared = selectableProfiles(), hasSharedMlb = shared.includes('mlb');
 return <section class="league-select" aria-labelledby="league-select-title"><header class="career-heading"><h2 id="league-select-title">{t('port.league.select')}</h2><p class="muted">{t('port.league.beforeScenario')}</p></header><div class="league-select-grid">
  {([...shared,'american'] as LeagueSelection[]).map(mode=><section class="bento-panel league-select-card" key={mode} aria-labelledby={`league-title-${mode}`}><header><p class="eyebrow">{mode==='mlb'?mlbSelectionText('americanSimple'):mode==='american'&&hasSharedMlb?mlbSelectionText('legacy'):mode==='npb'?selectionText('japanese'):t(mode==='kbo'?'port.league.korean':'port.league.american')}</p><h3 id={`league-title-${mode}`}>{name(mode==='american'?'mlb':mode)}</h3></header><p class="league-select-description">{mode==='mlb'?mlbSelectionText('americanSimpleDescription'):mode==='npb'?selectionText('japaneseDescription'):t(mode==='kbo'?'port.league.koreanDescription':'port.league.americanDescription')}</p><button type="button" class="primary" disabled={busy} data-league-select={mode==='kbo'?'korean':mode} onClick={()=>onSelect(mode)}>{t('port.league.choose')}</button></section>)}
 </div></section>;
}
