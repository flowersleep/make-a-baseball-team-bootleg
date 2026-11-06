/** Opening proposals are not roster transactions. User approval, actual notices,
 * waiver responses and dated assignments must finish before the season can open. */
import type {USMarketContext} from './market-context';
import {usWinterNegotiationsCompleted} from './live-daily-market';
import {proposeUSOpeningRoster,type USOpeningRosterPlan} from './opening-roster-plan';
import {US_LEVELS} from './player-supply';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';
import {addCalendarDays,validISODate} from './calendar';
import {applyUSRosterTransaction,recordUSAssignmentConsent,requestUSRosterWaivers,type USRosterCommand} from './roster-transactions';
import {usLiveWinterRosterContext,usWinterMajorWindow,usLiveWaiverPriority} from './live-roster-context';
import {pendingUSMarketRosterJobs,retainedMinorAssignmentSalary} from './live-market-waivers';
import {chooseUSAssignmentResponse,type USAssignmentValueDecision} from './assignment-decisions';
import {optionEligibility,checkMajorRoster} from './roster';
import {defaultUSWaiverCalendar,createUSWaiverBulletin} from './waiver-calendar';
import {recordUSPlayerOwnershipInPlace} from './career-transactions';
import {isPitcher} from '../../league/players';
import {synchronizeUSRule5Lists} from './live-rule5-changes';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {usOpeningAssignmentsBegin,requireUSOpeningAssignmentDate} from './opening-calendar';
import {invalidateUSOpeningForClaims} from './opening-invalidation';
import {startUSLiveRule5Return,usRule5ReturnStartProblem,nextUSRule5TrialReview} from './live-rule5-return';

type Winter=USMarketContext;
export interface USOpeningSession {
 version:1;year:number;createdOn:string;stage:'review'|'resolving'|'ready';
 purpose?:'arrival';serial?:number;affectedClubs?:string[];
 plans:Record<string,USOpeningRosterPlan>;approved:string[];
 notices:Record<string,{id:string;clubId:string;level:MinorLevel;noticeAt:string;respondsOn:string;response?:USAssignmentValueDecision}>;
 blocked:{id:string;clubId:string;reason:'injury'|'refused'|'rule5'|'roster'}[];
 observedClaims?:string[];invalidatedClubs?:string[];completedClubs?:string[];
 supersededNotices?:{date:string;claimRequestId:string;notice:USOpeningSession['notices'][string]}[];
 /** A revised proposal never erases an earlier notice, response or approved plan. */
 revisions?:{revisedOn:string;prior:Omit<USOpeningSession,'revisions'>}[];
}
/** Archived proposals are checked against their saved identities, not future
 * ownership: a player may legitimately leave the club in a later season. */
export function validateUSOpeningRecord(o:USOpeningSession,clubIds:readonly string[],playerIds:ReadonlySet<string>,through:string):void {
 if(o?.purpose!==undefined&&o.purpose!=='arrival')throw new USRuleError('roster');
 if(o?.purpose==='arrival'){
  if(!Number.isSafeInteger(o.serial)||o.serial!<1||!o.affectedClubs?.length||new Set(o.affectedClubs).size!==o.affectedClubs.length||o.affectedClubs.some(c=>!clubIds.includes(c)))throw new USRuleError('roster');
  clubIds=o.affectedClubs;
 }else if(o?.serial!==undefined||o?.affectedClubs!==undefined)throw new USRuleError('roster');
 if(!o||o.version!==1||!Number.isSafeInteger(o.year)||!validISODate(o.createdOn)||o.createdOn>through||Number(o.createdOn.slice(0,4))!==o.year||!['review','resolving','ready'].includes(o.stage)||!o.plans||!o.notices||!Array.isArray(o.approved)||!Array.isArray(o.blocked)||new Set(o.approved).size!==o.approved.length||o.approved.some(c=>!o.plans[c])||Object.keys(o.plans).length!==clubIds.length)throw new USRuleError('roster');
 for(const club of clubIds){
  const p=o.plans[club];if(!p||p.year!==o.year||p.clubId!==club||!p.organizations||!Array.isArray(p.actions)||US_LEVELS.some(l=>!Array.isArray(p.organizations[l])||p.organizations[l].length<18))throw new USRuleError('roster');
  const ids=US_LEVELS.flatMap(l=>p.organizations[l]);
  const active=p.activeSize??26;
  if(![26,28].includes(active)||o.purpose!=='arrival'&&active!==26||p.organizations.MLB.length!==active||ids.length>175||o.purpose!=='arrival'&&ids.length!==175||new Set(ids).size!==ids.length||p.actions.length!==ids.length||new Set(p.actions.map(a=>a.id)).size!==ids.length||p.actions.some(a=>!p.organizations[a.level]?.includes(a.id)||!playerIds.has(a.id)||!['active','minor','option'].includes(a.kind)||!['none','consent','waivers','injury'].includes(a.requires)))throw new USRuleError('roster');
 }
 for(const [id,n] of Object.entries(o.notices))if(n.id!==id||!playerIds.has(id)||!o.plans[n.clubId]||!MINOR_LEVELS.includes(n.level)||!validISODate(n.respondsOn)||n.respondsOn!==addCalendarDays(n.noticeAt.slice(0,10),1)||n.response&&n.response.playerId!==id)throw new USRuleError('contract');
 if(o.blocked.some(b=>!playerIds.has(b.id)||!o.plans[b.clubId]||!['injury','refused','rule5','roster'].includes(b.reason))||o.stage==='ready'&&(o.blocked.length||o.approved.length!==clubIds.length||Object.values(o.notices).some(n=>!n.response)))throw new USRuleError('roster');
 if(o.observedClaims&&(!Array.isArray(o.observedClaims)||new Set(o.observedClaims).size!==o.observedClaims.length||o.observedClaims.some(id=>typeof id!=='string'||!id))||o.invalidatedClubs&&(!Array.isArray(o.invalidatedClubs)||new Set(o.invalidatedClubs).size!==o.invalidatedClubs.length||o.invalidatedClubs.some(c=>!clubIds.includes(c))||o.stage==='ready'&&o.invalidatedClubs.length))throw new USRuleError('roster');
 if(o.supersededNotices)for(const r of o.supersededNotices)if(!validISODate(r.date)||r.date>through||!o.observedClaims?.includes(r.claimRequestId)||!playerIds.has(r.notice.id)||!o.plans[r.notice.clubId]||r.notice.respondsOn!==addCalendarDays(r.notice.noticeAt.slice(0,10),1))throw new USRuleError('roster');
 if(o.completedClubs&&(!Array.isArray(o.completedClubs)||new Set(o.completedClubs).size!==o.completedClubs.length||o.completedClubs.some(c=>!clubIds.includes(c)||o.invalidatedClubs?.includes(c)||o.blocked.some(b=>b.clubId===c))))throw new USRuleError('roster');
 if(o.revisions!==undefined){
  if(!Array.isArray(o.revisions))throw new USRuleError('roster');
  for(const [i,r] of o.revisions.entries()){
   if(!validISODate(r.revisedOn)||r.revisedOn>through||r.revisedOn<o.createdOn||i>0&&r.revisedOn<o.revisions[i-1]!.revisedOn||!r.prior||'revisions'in r.prior||r.prior.year!==o.year||r.prior.createdOn!==o.createdOn||r.prior.stage!=='resolving'||!r.prior.blocked.length)throw new USRuleError('roster');
   validateUSOpeningRecord(r.prior,clubIds,playerIds,r.revisedOn);
  }
 }
}
export function validateUSOpeningSession(s:Winter):void {
 const o=s.winter?.opening;if(!o)return;
 validateUSOpeningRecord(o,s.clubs.map(c=>c.id),new Set(Object.keys(s.personnel.players)),s.date);
 if(o.year!==s.year+1)throw new USRuleError('roster');
 if(o.stage==='ready'&&(!usOpeningRostersReady(s)||o.approved.length!==Object.keys(o.plans).length))throw new USRuleError('roster');
}
export function prepareUSOpeningSession(s:Winter):void {
 const w=s.winter;
 if(!w||w.opening||!usWinterNegotiationsCompleted(s)||!w.events.some(e=>e.kind==='yearSettlement')||pendingUSMarketRosterJobs(s).length||w.rule5?.stage!=='complete')throw new USRuleError('calendar');
 w.opening={version:1,year:s.year+1,createdOn:s.date,stage:'review',plans:Object.fromEntries(s.clubs.map(c=>[c.id,proposeUSOpeningRoster(s,c.id)])),approved:s.clubs.filter(c=>c.id!==s.userClub).map(c=>c.id),notices:{},blocked:[]};
}
export function approveUSOpeningRoster(s:Winter,major?:readonly string[]):void {
 if(!usOpeningAssignmentsBegin(s))throw new USRuleError('calendar');
 const o=s.winter?.opening;if(!o||o.stage!=='review'||!o.plans[s.userClub]||o.approved.includes(s.userClub))throw new USRuleError('roster');
 if(major)o.plans[s.userClub]=proposeUSOpeningRoster(s,s.userClub,major);
 o.approved.push(s.userClub);o.stage='resolving';
}
/** Review only after outstanding legal procedures finish. Existing roster moves
 * remain in force; a new approval starts any newly required notices separately. */
export function reviseUSOpeningRoster(s:Winter,clubs?:readonly string[]):void {
 const w=s.winter,o=w?.opening;
 const eligible=usRevisableOpeningClubs(s);
 if(!o||!eligible.length)throw new USRuleError('roster');
 if(clubs&&(!clubs.length||new Set(clubs).size!==clubs.length||clubs.some(c=>!eligible.includes(c))))throw new USRuleError('roster');
 const affected=new Set(clubs??eligible),plans={...o.plans};
 // Construct all proposals first: an unresolved roster shortage cannot partially
 // replace the previously approved plans or consume any recorded consent.
 for(const club of affected)plans[club]=proposeUSOpeningRoster(s,club);
 const {revisions,...prior}=o;
 w!.opening={...o,stage:affected.has(s.userClub)?'review':'resolving',plans,approved:o.approved.filter(c=>c!==s.userClub||!affected.has(c)),notices:Object.fromEntries(Object.entries(o.notices).filter(([,n])=>!affected.has(n.clubId))),blocked:o.blocked.filter(b=>!affected.has(b.clubId)),invalidatedClubs:o.invalidatedClubs?.filter(c=>!affected.has(c))??[],completedClubs:o.completedClubs?.filter(c=>!affected.has(c))??[],revisions:[...(revisions??[]),{revisedOn:s.date,prior:structuredClone(prior)}]};
}
/** Clubs with a valid full roster can proceed while another club negotiates.
 * Unfinished notices/jobs still prevent revision of their own affected club. */
export function usRevisableOpeningClubs(s:Winter):string[]{
 const o=s.winter?.opening;if(!o||o.stage!=='resolving')return [];
 const jobs=pendingUSMarketRosterJobs(s);
 return [...new Set(o.blocked.map(b=>b.clubId))].filter(c=>s.personnel.rights[c]?.length===175&&!jobs.some(j=>j.clubId===c||s.winter!.transactions.waivers[j.waiverId]?.resolved?.winner===c)&&!Object.values(o.notices).some(n=>n.clubId===c&&!n.response)&&!(c!==s.userClub&&o.blocked.filter(b=>b.clubId===c).every(b=>b.reason==='rule5'&&nextUSRule5TrialReview(s,b.id))));
}
const revisionSuffix=(s:USOpeningSession)=>(s.purpose==='arrival'?`:arrival-${s.serial}`:'')+((s.revisions?.length??0)>0?`:revision-${s.revisions!.length}`:'');
function completedClubChanged(s:Winter,club:string):boolean {
 const o=s.winter!.opening!,p=o.plans[club]!,owned=s.personnel.rights[club]!,planned=US_LEVELS.flatMap(l=>p.organizations[l]);
 return owned.length!==planned.length||planned.some(id=>!owned.includes(id))||US_LEVELS.some(l=>p.organizations[l].length!==s.winter!.organizations[club]![l].length||p.organizations[l].some(id=>!s.winter!.organizations[club]![l].includes(id)));
}
function apply(s:Winter,command:USRosterCommand):void {
 const w=s.winter!,out=applyUSRosterTransaction(s.personnel,w.organizations,w.transactions,command,usLiveWinterRosterContext(s,command.id));
 if(out.blocked.length)throw Object.assign(new USRuleError('roster'),{details:{command,blocked:out.blocked}});
 s.personnel=out.personnel;w.organizations=out.organizations;w.transactions=out.transactions;
 s.placements[command.id]=command.kind==='recall'?'MLB':'level'in command?command.level:s.placements[command.id]!;
 recordUSPlayerOwnershipInPlace(s.records.budget!.ownership,s.personnel,s.records.entries,command.id,s.date);
}
function startWaivers(s:Winter,club:string,id:string,level:MinorLevel,active:string[]):void {
 const w=s.winter!,year=Number(s.date.slice(0,4));
 if(Object.values(w.transactions.waivers).filter(v=>v.clubId===club&&v.requestedAt.slice(0,10)===s.date).length>=7)return;
 const bulletin=createUSWaiverBulletin(s.setup.waiverCalendar??defaultUSWaiverCalendar(),s.date,'outright',[usWinterMajorWindow(s,year),usWinterMajorWindow(s,year+1)]),priority=usLiveWaiverPriority(s,club,id,bulletin.claimsCloseOn);
 if(priority.unresolved.length)throw new USRuleError('roster');
 const jobId=`opening:${year}:${club}:${id}${revisionSuffix(w.opening!)}`,waiverId=`${jobId}:waivers`;
 w.transactions=requestUSRosterWaivers(s.personnel,w.transactions,{id:waiverId,playerId:id,clubId:club,kind:'outright',requestedAt:bulletin.requestedAt,claimsCloseAt:bulletin.claimsCloseAt,validThrough:bulletin.validThrough,noticeReceiptId:`notice:${jobId}`,priority:priority.order,priorityReceiptId:`MLR8:${waiverId}`});
 (w.rosterJobs??={})[jobId]={id:jobId,incomingId:id,outgoingId:id,clubId:club,level,waiverId,stage:'waivers',acceptedOn:s.date,origin:'opening',plannedActive:[...active]};
}
export function nextUSOpeningActionDate(s:Winter):string|null {
 const o=s.winter?.opening;if(!o||o.stage!=='resolving')return null;
 const begins=usOpeningAssignmentsBegin(s);if(!begins)return null;
 if(s.date<begins)return begins;
 const waiting=Object.values(o.notices).filter(n=>!n.response).map(n=>n.respondsOn).sort();
 if(waiting.length)return waiting[0]!<s.date?s.date:waiting[0]!;
 const jobs=pendingUSMarketRosterJobs(s);
 if(Object.keys(o.plans).some(c=>(!o.completedClubs?.includes(c)||completedClubChanged(s,c))&&!o.blocked.some(b=>b.clubId===c)&&!jobs.some(j=>j.clubId===c||s.winter!.transactions.waivers[j.waiverId]?.resolved?.winner===c)))return s.date;
 return o.blocked.filter(b=>b.reason==='rule5'&&!jobs.some(j=>j.outgoingId===b.id)).map(b=>nextUSRule5TrialReview(s,b.id)).filter((d):d is string=>!!d).sort()[0]??null;
}
export function advanceUSOpeningAssignments(s:Winter):void {
 requireUSOpeningAssignmentDate(s);
 const w=s.winter!,o=w.opening;if(!o||o.stage!=='resolving'||o.approved.length!==Object.keys(o.plans).length)throw new USRuleError('roster');
 invalidateUSOpeningForClaims(s);
 for(const club of [...(o.completedClubs??[])])if(completedClubChanged(s,club)){
  o.completedClubs=o.completedClubs!.filter(c=>c!==club);if(!o.invalidatedClubs?.includes(club))(o.invalidatedClubs??=[]).push(club);
  o.blocked.push({id:o.plans[club]!.organizations.MLB[0]!,clubId:club,reason:'roster'});
 }
 o.blocked=o.blocked.filter(b=>o.invalidatedClubs?.includes(b.clubId));
 for(const club of s.clubs.filter(c=>!!o.plans[c.id]&&!o.invalidatedClubs?.includes(c.id)&&!o.completedClubs?.includes(c.id))){
  const plan=o.plans[club.id]!,active=plan.organizations.MLB;
  for(const action of plan.actions.filter(a=>a.level!=='MLB')){
   const {id}=action,level=action.level as MinorLevel;if(!s.personnel.rights[club.id]!.includes(id))continue;
   const assigned=US_LEVELS.find(l=>w.organizations[club.id]![l].includes(id)),context=usLiveWinterRosterContext(s,id),forty=s.personnel.reserve40[club.id]!.includes(id);
   if(!forty){
    if(assigned!==level){
     // No Major reserve rights change in this approved affiliate assignment.
     // Commit the batch on the coordinator's private copy, retaining each date.
     const requestId=`opening-minor:${o.year}:${id}${revisionSuffix(o)}`;
     if(w.transactions.designated[id]||w.payroll.through!==addCalendarDays(s.date,-1)||w.transactions.events.some(e=>e.requestId===requestId))throw new USRuleError('roster');
     for(const l of US_LEVELS)w.organizations[club.id]![l]=w.organizations[club.id]![l].filter(pid=>pid!==id);
     w.organizations[club.id]![level].push(id);s.placements[id]=level;
     w.transactions.events.push({requestId,date:s.date,id,kind:'minorAssignment',fromClub:club.id,toClub:club.id,fromLevel:assigned??null,toLevel:level});
    }
    continue;
   }
   if(assigned===level&&w.transactions.events.some(e=>e.id===id&&e.kind==='option'&&Number(e.date.slice(0,4))===o.year&&e.toLevel===level))continue;
   if(context.rule5Restricted){if(usRule5ReturnStartProblem(s,id)===null)startUSLiveRule5Return(s,id,level);else o.blocked.push({id,clubId:club.id,reason:'rule5'});continue;}
   if(context.facts.injured){o.blocked.push({id,clubId:club.id,reason:'injury'});continue;}
   const exemption=context.trainingReserveClubIds.includes(club.id),n=o.notices[id];let consentId:string|undefined;
   if(!exemption&&context.facts.majorServiceDays>=860){
    if(!n){o.notices[id]={id,clubId:club.id,level,noticeAt:`${s.date}T12:00:00Z`,respondsOn:addCalendarDays(s.date,1)};continue;}
    if(s.date<n.respondsOn)continue;
    if(!n.response)n.response=chooseUSAssignmentResponse(s.seed,o.year,s.personnel.players[id]!,active.filter(pid=>s.personnel.rights[club.id]!.includes(pid)).map(pid=>s.personnel.players[pid]!),{receiptId:`opening-retained:${o.year}:${id}`,retainedSalaryUSD:retainedMinorAssignmentSalary(s,id,club.id,level),electionReceivableUSD:0,mayRefuse:true,mayElectFreeAgency:false});
    if(n.response.decision!=='accept'){o.blocked.push({id,clubId:club.id,reason:'refused'});continue;}
    consentId=`opening-consent:${o.year}:${id}${revisionSuffix(o)}`;
    if(!w.transactions.consents[consentId])w.transactions=recordUSAssignmentConsent(w.transactions,{id:consentId,playerId:id,clubId:club.id,level,kind:'option',noticeAt:n.noticeAt,respondedAt:`${s.date}T12:00:00Z`,decision:'accept',forfeitsTerminationPay:false});
   }
   const eligible=exemption?'allowed':optionEligibility({...context.facts,on40:true,active:true,consents:!!consentId});
   if(eligible==='waivers'){
    if(!w.rosterJobs?.[`opening:${o.year}:${club.id}:${id}${revisionSuffix(o)}`])startWaivers(s,club.id,id,level,active);
   }else if(eligible==='allowed')apply(s,{requestId:`opening-option:${o.year}:${id}${revisionSuffix(o)}`,date:s.date,kind:'option',id,level,...(consentId?{consentId}:{})});
   else throw new USRuleError('roster');
  }
 }
 const jobs=pendingUSMarketRosterJobs(s),readyClubs=s.clubs.filter(c=>!!o.plans[c.id]&&!o.completedClubs?.includes(c.id)&&!o.blocked.some(b=>b.clubId===c.id)&&!Object.values(o.notices).some(n=>n.clubId===c.id&&!n.response)&&!jobs.some(j=>j.clubId===c.id||w.transactions.waivers[j.waiverId]?.resolved?.winner===c.id));
 for(const club of readyClubs)for(const id of o.plans[club.id]!.organizations.MLB){
  if(!s.personnel.rights[club.id]!.includes(id)){o.blocked.push({id,clubId:club.id,reason:'roster'});continue;}
  if(!w.organizations[club.id]!.MLB.includes(id))apply(s,{requestId:`opening-recall:${o.year}:${id}${revisionSuffix(o)}`,date:s.date,kind:'recall',id,exception:'none'});
 }
 // A newly claimed player outside the proposal needs an explicit assignment;
 // otherwise the coordinator would repeatedly advance this same date forever.
 for(const club of readyClubs){
  for(const id of s.personnel.rights[club.id]!)if(!US_LEVELS.some(l=>w.organizations[club.id]![l].includes(id)))o.blocked.push({id,clubId:club.id,reason:'roster'});
  const planned=US_LEVELS.flatMap(l=>o.plans[club.id]!.organizations[l]),owned=s.personnel.rights[club.id]!;
  if(o.purpose!=='arrival'&&owned.length!==175||planned.length!==owned.length||planned.some(id=>!owned.includes(id)))o.blocked.push({id:planned.find(id=>!owned.includes(id))??owned[0]!,clubId:club.id,reason:'roster'});
  if(!o.blocked.some(b=>b.clubId===club.id))(o.completedClubs??=[]).push(club.id);
 }
 synchronizeUSRule5Lists(s);refreshUSLiveMarketBudgets(s);
 if(!o.blocked.length&&usOpeningRostersReady(s))o.stage='ready';
}
export function usOpeningRostersReady(s:Winter):boolean {
 const w=s.winter;if(!w?.opening||pendingUSMarketRosterJobs(s).length||Object.keys(w.transactions.designated).length)return false;
 for(const c of s.clubs.filter(c=>!!w.opening!.plans[c.id])){
  const org=w.organizations[c.id]!,ids=Object.values(org).flat(),owned=s.personnel.rights[c.id]!;
  if(w.opening!.purpose!=='arrival'&&owned.length!==175)return false;
  if(ids.length!==owned.length||new Set(ids).size!==ids.length||ids.some(id=>!owned.includes(id))||MINOR_LEVELS.some(l=>org[l].length<18))return false;
  if(!checkMajorRoster([...new Set([...s.personnel.reserve40[c.id]!,...org.MLB])].map(id=>({id,on40:s.personnel.reserve40[c.id]!.includes(id),active:org.MLB.includes(id),majorIL:null,role:s.closingSeason.twoWayQualified.includes(id)?'twoWay':isPitcher(s.personnel.players[id]!)?'pitcher':'position'})),w.opening!.plans[c.id]!.activeSize===28,false))return false;
 }
 return true;
}
