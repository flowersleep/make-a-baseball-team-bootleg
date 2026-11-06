import {useEffect,useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import type {USGameState} from '../state';
import type {USProgressAction} from '../progression';
import {usOpeningSelectionProblem} from '../opening-selection';
import {pendingUSMarketRosterJobs} from '../live-market-waivers';
import {usOpeningAssignmentsBegin} from '../opening-calendar';
import {usWinterNegotiationsCompleted} from '../live-daily-market';
import {USMajorRosterPicker} from './MajorRosterPicker';
import {usRevisableOpeningClubs} from '../opening-roster-session';
export function USOpeningRosterView({state:s,busy,onAction}:{state:Extract<USGameState,{phase:'offseason'}>;busy:boolean;onAction:(a:USProgressAction)=>void}){
 const o=s.winter?.opening,[selected,setSelected]=useState<string[]|null>(null),plan=o?.plans[s.userClub];
 useEffect(()=>setSelected(null),[plan]);
 if(!usWinterNegotiationsCompleted(s))return null;
 const locale=getLocale(),name=(id:string)=>s.personnel.identities[id]?.names[locale]??id,ids=selected??plan?.organizations.MLB??[],locked=busy||o?.stage!=='review';
 const problem=usOpeningSelectionProblem(ids,s.personnel.reserve40[s.userClub]!,s.personnel.players);
 const begins=usOpeningAssignmentsBegin(s);
 const vacancies=s.clubs.map(c=>Math.max(0,175-s.personnel.rights[c.id]!.length)).filter(n=>n>0);
 return <section class="us-expansion"><h2>{t('port.us.opening.title')}</h2><p>{t('port.us.opening.help')}</p>
  <p role="status">{begins?t('port.us.opening.begins',{date:begins}):t('port.us.opening.calendarMissing')}</p>
  {!!vacancies.length&&<p role="status">{t('port.us.opening.vacancies',{clubs:vacancies.length,count:vacancies.reduce((a,b)=>a+b,0)})}</p>}
  {!o?<button type="button" class="primary" disabled={busy||pendingUSMarketRosterJobs(s).length>0||vacancies.length>0} onClick={()=>onAction({type:'winter',command:'prepareOpening'})}>{t('port.us.opening.prepare')}</button>:<>
   <p role="status">{t(`port.us.opening.${o.stage}`)}</p>
   {o.stage==='review'&&<><USMajorRosterPicker personnel={s.personnel} reserve={s.personnel.reserve40[s.userClub]!} plan={plan!} ids={ids} locked={locked} onChange={setSelected}/>
   <div class="actions"><button type="button" disabled={locked} onClick={()=>setSelected([...plan!.organizations.MLB])}>{t('port.us.opening.reset')}</button><button type="button" class="primary" disabled={locked||!!problem||!begins} onClick={()=>onAction({type:'winter',command:'openingRoster',ids})}>{t('port.us.opening.approve')}</button></div></>}
   {!!o.blocked.length&&<><ul>{o.blocked.map(b=><li key={`${b.clubId}:${b.id}`}>{name(b.id)} · {t(`port.us.opening.blocked.${b.reason}`)}</li>)}</ul><p>{t('port.us.opening.reviseHelp')}</p><button type="button" disabled={busy||!usRevisableOpeningClubs(s).length} onClick={()=>onAction({type:'winter',command:'reviseOpening'})}>{t('port.us.opening.revise')}</button></>}
   {!!o.revisions?.length&&<p>{t('port.us.opening.revisionCount',{count:o.revisions.length})}</p>}
   {o.stage==='ready'&&<button type="button" class="primary" disabled={busy||!begins||s.date<begins} onClick={()=>onAction({type:'winter',command:'openSeason'})}>{t('port.us.winter.nextSeason')}</button>}
  </>}
 </section>;
}
