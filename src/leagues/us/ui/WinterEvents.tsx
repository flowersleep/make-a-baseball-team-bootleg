import {USRule5ReturnsView} from './Rule5Returns';
import {getLocale,t} from '../../../i18n';
import type {USGameState} from '../state';
import type {USProgressAction} from '../progression';
import {nextUSWinterEvent} from '../winter-actions';
import {usWinterRecruitmentView} from '../winter-recruitment';
import {USRecruitmentView} from './Recruitment';
import {USRule5View} from './Rule5';
import {nextUSRule5Club} from '../rule5-session';
import {USOpeningRosterView} from './OpeningRoster';
import {USWaiverClaimsView} from './WaiverClaims';
import {USRule5TrialsView} from './Rule5Trials';
export function USWinterEvents({state:s,busy,names,onAction}:{state:Extract<USGameState,{phase:'offseason'}>;busy:boolean;names:(id:string)=>string;onAction:(a:USProgressAction)=>void}){
 const w=s.winter;if(!w)return null;
 const locale=getLocale(),event=nextUSWinterEvent(s),money=(n:number)=>new Intl.NumberFormat({ko:'ko-KR',en:'en-US',ja:'ja-JP'}[locale],{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
 const player=(id:string)=>s.personnel.identities[id]?.names[locale]??id;
 const needsRule5Action=w.rule5&&(!w.rule5.filed.includes(s.userClub)&&s.date===w.rule5.filedOn||nextUSRule5Club(w.rule5)===s.userClub);
 return <section class="us-expansion">
  <h2>{t('port.us.winterEvents.title')}</h2>
  <div class="actions"><span>{t('port.us.winter.date',{date:s.date})}</span>{event&&<span>{t('port.us.winterEvents.next',{date:event.date,event:t(`port.us.winterEvents.${event.kind}`)})}</span>}<button type="button" class="primary" disabled={busy||!event||!!needsRule5Action} onClick={()=>onAction({type:'winter',command:'advance'})}>{t('port.us.winterEvents.advance')}</button></div>
  <details open={s.offseason.stage==='contracts'}><summary>{t('port.us.winterEvents.qo')}</summary><p>{t('port.us.winterEvents.qoTerms',{amount:money(w.qo.amountUSD),offer:w.qo.offerDeadline,response:w.qo.responseDeadline})}</p>
   <div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.player')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.winter.status')}</th><th>{t('port.us.winter.decision')}</th></tr></thead><tbody>{Object.values(w.qo.players).map(p=><tr key={p.id}><td>{player(p.id)}</td><td>{names(p.clubId)}</td><td>{t(`port.us.winterEvents.eligibility.${p.eligibility}`)}</td><td>{p.response?t(`port.us.winterEvents.${p.response.kind}`):p.decision?t(`port.us.winterEvents.${p.decision.kind}`):t('port.us.winter.unreviewed')}{p.clubId===s.userClub&&s.date<=w.qo.offerDeadline&&p.decision?.kind!=='offer'&&<div class="actions"><button type="button" disabled={busy||p.eligibility!=='eligible'} onClick={()=>onAction({type:'winter',command:'qo',id:p.id,choice:'offer'})}>{t('port.us.winterEvents.offer')}</button><button type="button" disabled={busy||p.eligibility==='unknown'} onClick={()=>onAction({type:'winter',command:'qo',id:p.id,choice:'noOffer'})}>{t('port.us.winterEvents.noOffer')}</button></div>}</td></tr>)}</tbody></table></div>
  </details>
  {!!w.marketBlocks?.length&&<div class="notice" role="status"><p>{t('port.us.winterEvents.rosterPending')}</p><ul>{w.marketBlocks.map(p=><li key={p.id}>{player(p.id)} · {names(p.clubId)}</li>)}</ul></div>}
  <USWaiverClaimsView state={s} busy={busy} names={names} onAnswer={(waiverId,choice,major)=>onAction({type:'winter',command:'waiverResponse',waiverId,choice,...(major?{major}:{})})} onResolve={(jobId,major)=>onAction({type:'winter',command:'claimPlacement',jobId,major})}/>
  <USRule5View state={s} busy={busy} names={names} onAction={onAction}/>
  <USRule5ReturnsView state={s} busy={busy} names={names} onStart={(id,level)=>onAction({type:'winter',command:'rule5ReturnStart',id,level})} onAnswer={(noticeId,choice,level)=>onAction({type:'winter',command:'rule5ReturnAnswer',noticeId,choice,level})}/>
  <USRule5TrialsView state={s} names={names}/>
  <USOpeningRosterView key={`${s.year}:${w.opening?.revisions?.length??0}`} state={s} busy={busy} onAction={onAction}/>
  <USRecruitmentView state={usWinterRecruitmentView(s)} busy={busy} names={names} onAction={a=>onAction(a.type==='regular'?{type:'winter',command:'advance'}:a)}/>
 </section>;
}
