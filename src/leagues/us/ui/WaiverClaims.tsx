import {useMemo,useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import type {USMarketContext} from '../market-context';
import {pendingUSMarketRosterJobs} from '../live-market-waivers';
import {proposeUSWaiverClaimPlacement,previewUSWaiverClaimPlacement,reviewUSResolvedClaimPlacement} from '../waiver-claim-placement';
import {USMajorRosterPicker} from './MajorRosterPicker';
import {usOpeningSelectionProblem} from '../opening-selection';
import {usCashBalance} from '../cash-ledger';
import {USRuleError} from '../types';
type Answer=(id:string,choice:'claim'|'pass',major?:string[])=>void;
function ClaimReview({s,id,busy,onAnswer,onClose,resolved=false}:{s:USMarketContext;id:string;busy:boolean;onAnswer:Answer;onClose:()=>void;resolved?:boolean}){
 const [selected,setSelected]=useState<string[]|null>(null),q=s.winter!.transactions.waivers[id]!,club=s.userClub;
 const plan=useMemo(()=>{try{return proposeUSWaiverClaimPlacement(s,q.playerId,club)}catch(e){if(e instanceof USRuleError&&e.code==='roster')return null;throw e}},[s,id]);
 const reserve=[...s.personnel.reserve40[club]!,q.playerId],major=selected??plan?.organizations.MLB??[],problem=plan?usOpeningSelectionProblem(major,reserve,s.personnel.players,plan.activeSize??26):'count';
 const preview=useMemo(()=>{if(problem||!plan)return null;try{return resolved?reviewUSResolvedClaimPlacement(s,id,major):previewUSWaiverClaimPlacement(s,id,club,major)}catch(e){if(e instanceof USRuleError&&e.code==='roster')return null;throw e}},[s,id,selected,plan,problem,resolved]);
 const ready=!!preview&&!preview.blocked.length;
 return <section class="us-expansion-decision"><h3>{t('port.us.claim.review')}</h3><p>{t('port.us.claim.help')}</p>
 {plan?<USMajorRosterPicker personnel={s.personnel} reserve={reserve} plan={preview?.plan??plan} ids={major} locked={busy} onChange={setSelected}/>:<p role="status">{t('port.us.claim.cannotPlan')}</p>}
 {plan&&!problem&&!ready&&<p role="status">{t('port.us.claim.blocked')}</p>}
 <div class="actions"><button type="button" class="primary" disabled={busy||!ready} onClick={()=>onAnswer(id,'claim',major)}>{t(resolved?'port.us.opening.approve':'port.us.claim.confirm')}</button><button type="button" disabled={busy} onClick={onClose}>{t('port.us.claim.close')}</button></div></section>;
}
export function USWaiverClaimsView({state:s,busy,names,onAnswer,onResolve}:{state:USMarketContext;busy:boolean;names:(id:string)=>string;onAnswer:Answer;onResolve?:(jobId:string,major:string[])=>void}){
 const [selected,setSelected]=useState<string|null>(null),w=s.winter,jobs=pendingUSMarketRosterJobs(s),locale=getLocale();if(!w||!jobs.length)return null;
 const name=(id:string)=>s.personnel.identities[id]?.names[locale]??id;
 const answer:Answer=(id,choice,major)=>{onAnswer(id,choice,major);setSelected(null)};
 const current=selected?jobs.find(j=>j.waiverId===selected&&(j.stage==='waivers'&&!w.transactions.waivers[selected]!.responses[s.userClub]||j.stage==='claimAssignment'&&w.transactions.waivers[selected]!.resolved?.winner===s.userClub)):undefined;
 return <section class="us-expansion"><h3>{t('port.us.winterEvents.waivers')}</h3><p>{t('port.us.winterEvents.waiverHelp')}</p><div class="table-wrap"><table><thead><tr><th>{t('port.us.expansion.player')}</th><th>{t('port.us.expansion.club')}</th><th>{t('port.us.winterEvents.waiverDeadline')}</th><th>{t('port.us.winter.decision')}</th></tr></thead><tbody>{jobs.map(j=>{
  const q=w.transactions.waivers[j.waiverId]!,response=q.responses[s.userClub],canAnswer=j.stage==='waivers'&&q.claimsCloseAt.slice(0,10)===s.date&&q.clubId!==s.userClub&&!response;
  return <tr key={j.id}><td>{name(j.outgoingId)}</td><td>{names(j.clubId)}</td><td>{q.claimsCloseAt.slice(0,10)}</td><td>{response?t(`port.us.winterEvents.${response.decision}`):t(`port.us.winterEvents.job.${j.stage}`)}{canAnswer&&<div class="actions"><button type="button" disabled={busy||s.personnel.reserve40[s.userClub]!.length>=40||s.personnel.rights[s.userClub]!.length>=175||usCashBalance(s.records.budget!.cash,s.userClub)<50000} onClick={()=>setSelected(j.waiverId)}>{t('port.us.claim.review')}</button><button type="button" disabled={busy} onClick={()=>answer(j.waiverId,'pass')}>{t('port.us.winterEvents.pass')}</button></div>}{j.stage==='claimAssignment'&&q.resolved?.winner===s.userClub&&onResolve&&<button type="button" disabled={busy||s.date>q.validThrough} onClick={()=>setSelected(j.waiverId)}>{t('port.us.claim.review')}</button>}</td></tr>;
 })}</tbody></table></div>{current&&<ClaimReview key={`${current.id}:${s.date}`} s={s} id={current.waiverId} busy={busy} resolved={current.stage==='claimAssignment'} onAnswer={current.stage==='claimAssignment'?(_id,_choice,major)=>{onResolve!(current.id,major!);setSelected(null)}:answer} onClose={()=>setSelected(null)}/>}</section>;
}
