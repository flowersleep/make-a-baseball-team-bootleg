/** A-fit/A-legal: preserve accepted bids, inspect a prospective legal roster,
 * then commit an executed contract and its complete assignment on one date. */
import type {USMarketContext} from './market-context';
import type {USAnnualFreeAgentSigning} from './annual-contracts';
import type {USOpeningRosterPlan} from './opening-roster-plan';
import {proposeUSArrivalContract,stageUSArrivalContract,usArrivalIncomingBlocks} from './arrival-contract';
import {stageUSRosterBatch,type USRosterBatchBlock} from './roster-batch';
import {usLiveWinterRosterContext} from './live-roster-context';
import type {USRosterCommand} from './roster-transactions';
import {USRuleError} from './types';
import {usMarketActiveSize} from './arrival-roster-plan';
import {addCalendarDays} from './calendar';

export interface USFAAssignmentReview {
 id:string;playerId:string;clubId:string;createdOn:string;proposedSigning:USAnnualFreeAgentSigning;
 plan:USOpeningRosterPlan;approvedOn?:string;status:'review'|'waiting'|'signed'|'withdrawn'|'expired';
 clearances:Record<string,{consentId?:string;waiverId?:string}>;blocked:USRosterBatchBlock[];
 completedOn?:string;withdrawal?:'A-legal'|'user';
 notices:Record<string,import('./opening-roster-session').USOpeningSession['notices'][string]>;
 noticeHistory?:import('./opening-roster-session').USOpeningSession['notices'][string][];
}
function book(s:USMarketContext){const f=s.playing?.freeAgency;if(!f||!s.winter)throw new USRuleError('contract');return f;}
function currentReview(s:USMarketContext,signing:USAnnualFreeAgentSigning):USFAAssignmentReview {
 const f=book(s),club=signing.contract.clubId,old=Object.values(f.assignmentReviews).find(r=>r.playerId===signing.id&&r.clubId===club&&['review','waiting'].includes(r.status));
 if(old)return old;
 const id=`arrival-contract:${s.playing!.year}:${++f.arrivalSerial}`,plan=proposeUSArrivalContract(s,signing);
 const row:USFAAssignmentReview={id,playerId:signing.id,clubId:club,createdOn:s.date,proposedSigning:structuredClone(signing),plan,status:club===s.userClub?'review':'waiting',...(club!==s.userClub?{approvedOn:s.date}:{}),clearances:{},notices:{},blocked:[]};
 f.assignmentReviews[id]=row;return row;
}
export function approveUSArrivalContract(s:USMarketContext,reviewId:string,major:readonly string[]):void {
 const r=book(s).assignmentReviews[reviewId];if(!r||r.clubId!==s.userClub||!['review','waiting'].includes(r.status))throw new USRuleError('roster');
 if(Object.values(s.winter!.rosterJobs??{}).some(j=>j.reviewId===r.id&&!['complete','assignmentReady'].includes(j.stage)))throw new USRuleError('roster');
 const signing={...r.proposedSigning,contract:{...r.proposedSigning.contract,signedOn:s.date}};
 const plan=proposeUSArrivalContract(s,signing,major);
 replaceUSArrivalPlan(r,plan);r.approvedOn=s.date;r.status='waiting';r.blocked=[];
}
/** Retain the legal record, but never reuse consent to a different assignment. */
function replaceUSArrivalPlan(r:USFAAssignmentReview,plan:USOpeningRosterPlan):void {
 for(const [id,n] of Object.entries(r.notices))if(!plan.organizations[n.level].includes(id)){
  (r.noticeHistory??=[]).push(n);delete r.notices[id];delete r.clearances[id];
 }
 for(const id of Object.keys(r.clearances)){
  const from=Object.keys(r.plan.organizations).find(l=>r.plan.organizations[l as keyof typeof r.plan.organizations].includes(id));
  if(!from||!plan.organizations[from as keyof typeof plan.organizations].includes(id))delete r.clearances[id];
 }
 r.plan=plan;
}
export function withdrawUSArrivalOffer(s:USMarketContext,reviewId:string):void {
 const r=book(s).assignmentReviews[reviewId],w=s.winter!,m=s.offseason.market!;
 if(!r||r.clubId!==s.userClub||!['review','waiting'].includes(r.status)||Object.values(w.rosterJobs??{}).some(j=>j.reviewId===r.id&&!['complete','assignmentReady'].includes(j.stage)))throw new USRuleError('roster');
 const t=m.talks[r.playerId];if(!t||t.signed||!t.offers[s.userClub])throw new USRuleError('contract');
 delete t.offers[s.userClub];m.decisions.push({round:m.round,date:s.date,id:r.playerId,clubId:s.userClub,kind:'withdraw'});r.status='withdrawn';r.withdrawal='user';r.completedOn=s.date;
 for(const j of Object.values(w.rosterJobs??{}))if(j.reviewId===r.id&&j.stage==='assignmentReady'){j.stage='complete';j.completedOn=s.date;}
}
export function createUSArrivalSigningGate(s:USMarketContext){
 const ready=new Map<string,{review:USFAAssignmentReview;commands:USRosterCommand[]}>(),declined=new Map<string,USFAAssignmentReview>(),clubs=new Set<string>();
 const gate=(signing:USAnnualFreeAgentSigning):boolean=>{
  if(clubs.has(signing.contract.clubId))return false;
  const r=currentReview(s,signing),owned=[...s.personnel.rights[r.clubId]!,signing.id].sort(),planned=Object.values(r.plan.organizations).flat().sort();
  const activeSize=s.playing!.season.trainingReserve?.includes(r.clubId)?26:usMarketActiveSize(s);
  if(owned.length!==planned.length||owned.some((id,i)=>planned[i]!==id)||(r.plan.activeSize??26)!==activeSize){
   replaceUSArrivalPlan(r,proposeUSArrivalContract(s,signing));r.blocked=[];
   if(r.clubId===s.userClub){r.status='review';delete r.approvedOn;}
  }
  for(const [id,clearance] of Object.entries(r.clearances)){
   const c=clearance.consentId?s.winter!.transactions.consents[clearance.consentId]:undefined;
   if(c){const context=usLiveWinterRosterContext(s,id),maximum=context.offseason||context.facts.optionYearsUsed>=(context.facts.fullProfessionalSeasons<5?4:3)?8:4;if(c.noticeAt.slice(0,10)<addCalendarDays(s.date,-maximum))delete clearance.consentId;}
   const w=clearance.waiverId?s.winter!.transactions.waivers[clearance.waiverId]:undefined;if(w&&w.validThrough<s.date)delete clearance.waiverId;
  }
  const incoming=usArrivalIncomingBlocks(s,signing,r.plan);
  if(incoming.length){r.blocked=[{id:signing.id,requestId:r.id,reasons:incoming}];if(r.clubId!==s.userClub)declined.set(signing.id,r);return false;}
  if(!r.approvedOn)return false;
  const staged=stageUSArrivalContract(s,signing,r.plan,r.id,r.clearances);r.blocked=staged.blocked;
  if(staged.blocked.length)return false;
  ready.set(signing.id,{review:r,commands:staged.commands});clubs.add(r.clubId);return true;
 };
 /** Called only after the market has returned its private updated personnel. */
 const commit=()=>{
  const w=s.winter!,m=s.offseason.market!;
  for(const [id,item] of ready){
   if(!m.talks[id]?.signed||s.personnel.contracts[id]?.signedOn!==s.date)throw new USRuleError('contract');
   const staged=stageUSRosterBatch({personnel:s.personnel,organizations:w.organizations,transactions:w.transactions},item.commands,(pid,current)=>usLiveWinterRosterContext({...s,personnel:current.personnel,winter:{...w,organizations:current.organizations,transactions:current.transactions}},pid));
   if(staged.blocked.length)throw new USRuleError('roster');
   s.personnel=staged.personnel;w.organizations=staged.organizations;w.transactions=staged.transactions;
   for(const [level,ids] of Object.entries(item.review.plan.organizations))for(const pid of ids)s.placements[pid]=level as keyof USOpeningRosterPlan['organizations'];
   item.review.status='signed';item.review.completedOn=s.date;
   for(const job of Object.values(w.rosterJobs??{}))if(job.reviewId===item.review.id&&job.stage==='assignmentReady'){job.stage='complete';job.completedOn=s.date;}
  }
  let withdrawn=false;
  for(const [id,r] of declined){
   const t=m.talks[id];if(!t||t.signed||r.clubId===s.userClub||!t.offers[r.clubId])throw new USRuleError('contract');
   delete t.offers[r.clubId];delete t.interest[r.clubId];m.decisions.push({round:m.round,date:s.date,id,clubId:r.clubId,kind:'withdraw'});
   r.status='withdrawn';r.withdrawal='A-legal';r.completedOn=s.date;withdrawn=true;
  }
  return {withdrawn,assigned:ready.size};
 };
 return {gate,commit};
}
