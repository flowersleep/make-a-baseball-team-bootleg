import {useEffect,useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import type {USPlayingState} from '../state';
import type {USFAAssignmentReview} from '../live-arrival-market';
import {USMajorRosterPicker} from './MajorRosterPicker';
import {usOpeningSelectionProblem} from '../opening-selection';
function ArrivalCard({s,r,busy,onApprove,onWithdraw}:{s:USPlayingState;r:USFAAssignmentReview;busy:boolean;onApprove:(id:string,major:string[])=>void;onWithdraw:(id:string)=>void}){
 const [selected,setSelected]=useState<string[]|null>(null),locale=getLocale(),name=(id:string)=>s.personnel.identities[id]?.names[locale]??id,ids=selected??r.plan.organizations.MLB,reserve=[...s.personnel.reserve40[r.clubId]!,r.playerId];
 useEffect(()=>setSelected(null),[r.plan]);
 const jobs=Object.values(s.freeAgency!.rosterJobs).some(j=>j.reviewId===r.id&&!['complete','assignmentReady'].includes(j.stage)),locked=busy||jobs,problem=usOpeningSelectionProblem(ids,reserve,s.personnel.players,r.plan.activeSize??26);
 const labels={consent:'port.us.arrival.blocked.consent',consentRefused:'port.us.arrival.blocked.consentRefused',waivers:'port.us.arrival.blocked.waivers',recallWait:'port.us.arrival.blocked.recallWait',injured:'port.us.arrival.blocked.injured',rule5Return:'port.us.arrival.blocked.rule5Return',activeLimit:'port.us.arrival.blocked.activeLimit'} as const;
 const reasonLabel=(reason:string)=>reason in labels?labels[reason as keyof typeof labels]:'port.us.arrival.blocked.roster';
 return <section class="us-expansion"><h3>{name(r.playerId)}</h3><p>{t(r.approvedOn?'port.us.arrival.waiting':'port.us.arrival.review')}</p>
 <USMajorRosterPicker personnel={s.personnel} reserve={reserve} plan={r.plan} ids={ids} locked={locked} onChange={setSelected}/>
 {!!r.blocked.length&&<ul role="status">{r.blocked.map(b=><li key={b.id}>{name(b.id)} · {b.reasons.map(reason=>t(reasonLabel(reason))).join(' · ')}</li>)}</ul>}
 {Object.values(r.notices).filter(n=>!n.response).map(n=><p key={n.id}>{t('port.us.arrival.responseOn',{name:name(n.id),date:n.respondsOn})}</p>)}
 <div class="actions"><button type="button" disabled={locked} onClick={()=>setSelected([...r.plan.organizations.MLB])}>{t('port.us.opening.reset')}</button><button type="button" class="primary" disabled={locked||!!problem} onClick={()=>onApprove(r.id,ids)}>{t('port.us.opening.approve')}</button><button type="button" disabled={locked} onClick={()=>onWithdraw(r.id)}>{t('port.us.arrival.withdraw')}</button></div>
 </section>;
}
export function USArrivalRosterView({state:s,busy,onApprove,onWithdraw}:{state:USPlayingState;busy:boolean;onApprove:(id:string,major:string[])=>void;onWithdraw:(id:string)=>void}){
 const reviews=Object.values(s.freeAgency?.assignmentReviews??{}).filter(r=>r.clubId===s.userClub&&['review','waiting'].includes(r.status));
 if(!reviews.length)return null;
 return <section class="us-expansion"><h2>{t('port.us.arrival.title')}</h2><p>{t('port.us.arrival.help')}</p>{reviews.map(r=><ArrivalCard key={r.id} s={s} r={r} busy={busy} onApprove={onApprove} onWithdraw={onWithdraw}/>)}</section>;
}
