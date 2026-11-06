import {useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import {keepValue,isPitcher} from '../../../league/players';
import type {USPersonnel} from '../personnel';
import type {NamedUSClub} from '../names';
import {availableExpansionPlayers,nextExpansionClub,type USExpansionSession,type ExpansionOrderChoice} from '../expansion-session';
import {ServiceTime} from './ServiceTime';
import './expansion.css';

interface Props {
 session:USExpansionSession;personnel:USPersonnel;clubs:NamedUSClub[];userClub:string;busy:boolean;
 onOrder:(choice:ExpansionOrderChoice)=>void;onProtection:()=>void;onComputer:()=>void;
 onPick:(id:string)=>void;onComplete:()=>void;
}
/** Presentation only: every action is checked and committed by the session module. */
export function USExpansionDraft({session,personnel,clubs,userClub,busy,onOrder,onProtection,onComputer,onPick,onComplete}:Props) {
 const [team,setTeam]=useState(''),[role,setRole]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[selected,setSelected]=useState<string|null>(null);
 const locale=getLocale(),clubName=(id:string)=>clubs.find(c=>c.id===id)?.names[locale]??id;
 const playerName=(id:string)=>personnel.identities[id]?.names[locale]??id;
 const currency=(n:number)=>new Intl.NumberFormat({ko:'ko-KR',en:'en-US',ja:'ja-JP'}[locale],{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
 const {draft}=session,turn=nextExpansionClub(session),myTurn=turn===userClub;
 const available=session.orderChoice?availableExpansionPlayers(session):[];
 const filtered=available.filter(p=>(!team||p.clubId===team)&&(!role||isPitcher(personnel.players[p.id]!)===(role==='pitcher'))&&(!query||playerName(p.id).toLocaleLowerCase().includes(query.toLocaleLowerCase()))).sort((a,b)=>keepValue(personnel.players[b.id]!,session.year)-keepValue(personnel.players[a.id]!,session.year)||a.id.localeCompare(b.id,'en'));
 const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/40)-1)),visible=filtered.slice(currentPage*40,currentPage*40+40);
 const chosen=selected&&available.find(p=>p.id===selected);
 return <section class="us-expansion" aria-busy={busy}>
  <h2>{t('port.us.expansion.title')}</h2>
  <p class="muted">{t('port.us.expansion.rules')}</p>
  <div class="us-expansion-summary">{draft.expansion.map(id=><p key={id}><strong>{clubName(id)}</strong> <span>{t('port.us.expansion.count',{count:draft.picks.filter(p=>p.clubId===id).length})}</span></p>)}</div>
  {!session.orderChoice?<section class="us-expansion-decision"><h3>{t('port.us.expansion.coin',{club:clubName(session.coinWinner)})}</h3><p>{t('port.us.expansion.orderHelp')}</p><div class="actions">
   {session.coinWinner===userClub?<><button type="button" disabled={busy} onClick={()=>onOrder('first')}>{t('port.us.expansion.first')}</button><button type="button" disabled={busy} onClick={()=>onOrder('secondAndThird')}>{t('port.us.expansion.second')}</button></>:<button type="button" disabled={busy} onClick={onComputer}>{t('port.us.expansion.computer')}</button>}
  </div></section>:draft.phase==='protection'?<section class="us-expansion-decision"><h3>{t('port.us.expansion.protection',{round:draft.round+1,limit:15+3*draft.round})}</h3><button type="button" class="primary" disabled={busy} onClick={onProtection}>{t('port.us.expansion.prepare')}</button></section>:draft.phase==='complete'?<section class="us-expansion-decision"><h3>{t('port.us.expansion.complete')}</h3><p>{t('port.us.expansion.reserve')}</p><button type="button" class="primary" disabled={busy} onClick={onComplete}>{t('port.us.expansion.finish')}</button></section>:<>
   <h3>{t('port.us.expansion.turn',{round:draft.round+1,club:clubName(turn!)})}</h3>
   {!myTurn&&<button type="button" disabled={busy} onClick={onComputer}>{t('port.us.expansion.computer')}</button>}
   <div class="row-actions us-expansion-filters">
    <label>{t('port.us.expansion.search')}<input value={query} onInput={e=>{setQuery(e.currentTarget.value);setPage(0)}} /></label>
    <label>{t('port.us.expansion.club')}<select value={team} onChange={e=>{setTeam(e.currentTarget.value);setPage(0)}}><option value="">{t('port.us.expansion.all')}</option>{clubs.filter(c=>draft.existing.includes(c.id)).map(c=><option key={c.id} value={c.id}>{c.names[locale]}</option>)}</select></label>
    <label>{t('port.us.expansion.role')}<select value={role} onChange={e=>{setRole(e.currentTarget.value);setPage(0)}}><option value="">{t('port.us.expansion.all')}</option><option value="pitcher">{t('port.us.expansion.pitcher')}</option><option value="hitter">{t('port.us.expansion.hitter')}</option></select></label>
   </div>
   <div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.player')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.expansion.current')}</th><th>{t('port.us.expansion.future')}</th><th>{t('port.us.expansion.salary')}</th><th>{t('port.us.expansion.details')}</th></tr></thead><tbody>{visible.map(candidate=>{const p=personnel.players[candidate.id]!,salary=personnel.contracts[p.id]!.salaries.find(row=>row.year===session.year)!.majorUSD;return <tr key={p.id} data-player={p.id}><td>{playerName(p.id)} <span class="muted">{p.position??p.role}</span></td><td>{clubName(candidate.clubId)}</td><td>{p.scouting.current}</td><td>{p.scouting.futureValue}</td><td>{currency(salary)}</td><td><button type="button" disabled={busy} aria-pressed={selected===p.id} onClick={()=>setSelected(p.id)}>{t('port.us.expansion.details')}</button></td></tr>})}</tbody></table></div>
   {!filtered.length&&<p>{t('port.us.expansion.empty')}</p>}
   <div class="actions"><button type="button" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>{t('port.us.expansion.previous')}</button><span>{t('port.us.expansion.page',{page:currentPage+1,pages:Math.max(1,Math.ceil(filtered.length/40))})}</span><button type="button" disabled={(currentPage+1)*40>=filtered.length} onClick={()=>setPage(currentPage+1)}>{t('port.us.expansion.next')}</button></div>
   {chosen&&<section class="us-expansion-decision" aria-live="polite"><h3>{playerName(chosen.id)}</h3><ServiceTime history={personnel.careers[chosen.id]!.service}/><p>{t('port.us.expansion.pickEffect')}</p><button type="button" class="primary" disabled={busy||!myTurn} onClick={()=>onPick(chosen.id)}>{t('port.us.expansion.pick')}</button></section>}
  </>}
  {draft.picks.length>0&&<details class="us-expansion-history"><summary>{t('port.us.expansion.history')}</summary><ol>{draft.picks.map(p=><li key={p.playerId}>{clubName(p.clubId)} · {playerName(p.playerId)} · {clubName(p.from)}</li>)}</ol></details>}
 </section>;
}
