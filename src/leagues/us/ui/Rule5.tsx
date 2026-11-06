import {useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import type {USGameState} from '../state';
import type {USProgressAction} from '../progression';
import {availableUSRule5Candidates,nextUSRule5Club} from '../rule5-session';
import {usLiveRule5PickProblem} from '../live-rule5-selection';
import {usRule5ProtectionCapacity} from '../live-rule5-protection';
export function USRule5View({state:s,busy,names,onAction}:{state:Extract<USGameState,{phase:'offseason'}>;busy:boolean;names:(id:string)=>string;onAction:(a:USProgressAction)=>void}){
 const [query,setQuery]=useState(''),[page,setPage]=useState(0),[checked,setChecked]=useState<string[]>([]);
 const r=s.winter?.rule5;if(!r)return null;
 const locale=getLocale(),name=(id:string)=>s.personnel.identities[id]?.names[locale]??id,club=s.userClub,filing=r.stage==='protection'&&s.date===r.filedOn&&!r.filed.includes(club),turn=nextUSRule5Club(r),own=r.protections[club]!;
 const pool=filing?Object.values(r.candidates).filter(p=>p.clubId===club&&!own.major.includes(p.id)):availableUSRule5Candidates(r),filtered=pool.filter(p=>!query||name(p.id).toLocaleLowerCase().includes(query.toLocaleLowerCase())),pages=Math.max(1,Math.ceil(filtered.length/25)),at=Math.min(page,pages-1),selected=checked.filter(id=>!own.major.includes(id));
 return <section class="us-expansion">
  <h3>{t('port.us.rule5.title')}</h3><p>{t('port.us.rule5.calendar',{filing:r.filedOn,draft:r.date})}</p>
  <p>{t('port.us.rule5.limits',{major:own.major.length,minor:filing?selected.length:own.minor.length,owned:s.personnel.rights[club]!.length})}</p>
  {filing?<><p>{t('port.us.rule5.protectionHelp')}</p>{usRule5ProtectionCapacity(s,club)===5&&<p>{t('port.us.rule5.expansionReserve')}</p>}<label>{t('port.us.expansion.search')} <input value={query} onInput={e=>{setQuery(e.currentTarget.value);setPage(0)}}/></label>
   <div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.player')}</th><th>{t('port.us.amateur.current')}</th><th>{t('port.us.rule5.eligibility')}</th><th>{t('port.us.rule5.protection')}</th></tr></thead><tbody>{filtered.slice(at*25,(at+1)*25).map(p=><tr key={p.id}><td>{name(p.id)}</td><td>{s.personnel.players[p.id]!.scouting.current}</td><td>{t(p.eligible===true?'port.us.rule5.eligible':p.eligible===false?'port.us.rule5.exempt':'port.us.rule5.unknown')}</td><td><div class="actions"><button type="button" disabled={busy||own.major.length>=usRule5ProtectionCapacity(s,club)} onClick={()=>onAction({type:'winter',command:'rule5Major',id:p.id})}>{t('port.us.rule5.add40')}</button><label><input type="checkbox" checked={selected.includes(p.id)} disabled={busy||selected.length>=38&&!selected.includes(p.id)} onChange={e=>setChecked(e.currentTarget.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/>{t('port.us.rule5.minor38')}</label></div></td></tr>)}</tbody></table></div>
   <button type="button" class="primary" disabled={busy||selected.length>38} onClick={()=>onAction({type:'winter',command:'rule5File',ids:selected})}>{t('port.us.rule5.file',{count:selected.length})}</button>
  </>:r.stage==='protection'?<p>{t('port.us.rule5.filed')}</p>:r.stage==='complete'?<p>{t('port.us.rule5.complete',{count:r.picks.length})}</p>:<>
   <p>{t('port.us.rule5.turn',{phase:t(r.stage==='major'?'port.us.rule5.major':'port.us.rule5.minor'),round:r.round,club:names(turn!)})}</p><p>{t(r.stage==='major'?'port.us.rule5.majorHelp':'port.us.rule5.minorHelp')}</p>
   <label>{t('port.us.expansion.search')} <input value={query} onInput={e=>{setQuery(e.currentTarget.value);setPage(0)}}/></label>
   <div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.player')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.amateur.current')}</th><th>{t('port.us.winter.decision')}</th></tr></thead><tbody>{filtered.slice(at*25,(at+1)*25).map(p=>{const issue=turn===club?usLiveRule5PickProblem(s,club,p.id):null;return <tr key={p.id}><td>{name(p.id)}</td><td>{names(p.clubId)}</td><td>{s.personnel.players[p.id]!.scouting.current}</td><td><button type="button" disabled={busy||turn!==club||!!issue} onClick={()=>onAction({type:'winter',command:'rule5Pick',id:p.id})}>{t('port.us.rule5.pick')}</button>{issue&&<span class="muted"> {t(`port.us.rule5.problem.${issue}`)}</span>}</td></tr>})}</tbody></table></div>
   {turn===club&&<button type="button" disabled={busy} onClick={()=>onAction({type:'winter',command:'rule5Pass'})}>{t('port.us.rule5.pass')}</button>}
  </>}
  {(filing||r.stage==='major'||r.stage==='minor')&&<div class="actions"><button type="button" disabled={at===0} onClick={()=>setPage(at-1)}>{t('port.us.expansion.previous')}</button><span>{t('port.us.expansion.page',{page:at+1,pages})}</span><button type="button" disabled={at+1>=pages} onClick={()=>setPage(at+1)}>{t('port.us.expansion.next')}</button></div>}
  {!!r.picks.length&&<details><summary>{t('port.us.rule5.history')}</summary><ol>{r.picks.map(p=><li key={p.id}>{name(p.id)} · {names(p.fromClub)} → {names(p.toClub)} · {t(p.phase==='major'?'port.us.rule5.major':'port.us.rule5.minor')}</li>)}</ol></details>}
 </section>;
}
