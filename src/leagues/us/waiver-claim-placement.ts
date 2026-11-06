/** Read-only receiving-club proposals and atomic execution of actual resolved
 * claims. No CPU selection policy is enabled by this module. A hypothetical
 * winner is used only inside preview and never returned as a transaction book. */
import type {USMarketContext} from './market-context';
import {proposeUSOpeningRoster,type USOpeningRosterPlan} from './opening-roster-plan';
import {usMarketActiveSize,usReceivingRosterSizes} from './arrival-roster-plan';
import {US_LEVELS,type USOrganization} from './player-supply';
import {USRuleError,type MinorLevel} from './types';
import {usOpeningSelectionProblem} from './opening-selection';
import {usLiveWinterRosterContext} from './live-roster-context';
import {stageUSRosterBatch} from './roster-batch';
import type {USRosterCommand,USRosterTransactionBook} from './roster-transactions';
import {addCalendarDays} from './calendar';

function projectedOwnership(s:USMarketContext,id:string,club:string):USMarketContext {
 const p=s.personnel,c=p.contracts[id],career=p.careers[id];
 if(!s.winter||!c||!career||c.clubId===club||!p.rights[club]||p.rights[club]!.length>=175||p.reserve40[club]!.length>=40)throw new USRuleError('roster');
 const old=c.clubId;
 return {...s,personnel:{...p,players:{...p.players,[id]:{...p.players[id]!,teamId:club}},contracts:{...p.contracts,[id]:{...c,clubId:club}},careers:{...p.careers,[id]:{...career,continuousClubSince:Number(s.date.slice(0,4))}},rights:{...p.rights,[old]:p.rights[old]!.filter(i=>i!==id),[club]:[...p.rights[club]!,id]},reserve40:{...p.reserve40,[old]:p.reserve40[old]!.filter(i=>i!==id),[club]:[...p.reserve40[club]!,id]}}};
}
export function proposeUSWaiverClaimPlacement(s:USMarketContext,id:string,club:string,major?:readonly string[]):USOpeningRosterPlan {
 const v=projectedOwnership(s,id,club),activeSize=v.playing?.season.trainingReserve?.includes(club)?26:usMarketActiveSize(v);
 return proposeUSOpeningRoster(v,club,major,usReceivingRosterSizes(v,club,activeSize));
}
function consentFor(s:USMarketContext,id:string,club:string,level:MinorLevel,kind:'option'|'outright'):string|undefined {
 const ctx=usLiveWinterRosterContext(s,id),max=ctx.offseason||ctx.facts.optionYearsUsed>=(ctx.facts.fullProfessionalSeasons<5?4:3)?8:4;
 return Object.values(s.winter!.transactions.consents).filter(c=>c.playerId===id&&c.clubId===club&&c.level===level&&c.kind===kind&&c.decision==='accept'&&c.respondedAt.slice(0,10)<=s.date&&c.noticeAt.slice(0,10)>=addCalendarDays(s.date,-max)).sort((a,b)=>b.respondedAt.localeCompare(a.respondedAt))[0]?.id;
}
/** The caller must supply the real winning resolution. A blocked batch retains
 * ownership, all current rosters and its original transaction ledger. */
export function stageUSWaiverClaimPlacement(s:USMarketContext,waiverId:string,plan:USOpeningRosterPlan,requestId:string,assignmentConsentReceiptId?:string){
 const w=s.winter!,waiver=w?.transactions.waivers[waiverId],club=plan.clubId,id=waiver?.playerId;
 if(!w||!waiver||!id||!requestId||waiver.resolved?.winner!==club||waiver.resolved.date>s.date)throw new USRuleError('roster');
 const v=projectedOwnership(s,id,club),owned=v.personnel.rights[club]!,ids=US_LEVELS.flatMap(l=>plan.organizations[l]);
 if(plan.year!==Number(s.date.slice(0,4))||ids.length!==owned.length||new Set(ids).size!==ids.length||ids.some(pid=>!owned.includes(pid))||usOpeningSelectionProblem(plan.organizations.MLB,v.personnel.reserve40[club]!,v.personnel.players,plan.activeSize??26))throw new USRuleError('roster');
 const minor:USRosterCommand[]=[],active:USRosterCommand[]=[],incoming:USRosterCommand[]=[];
 for(const level of US_LEVELS)for(const pid of plan.organizations[level]){
  const from=US_LEVELS.find(l=>w.organizations[club]![l].includes(pid))??null;
  if(pid===id){
   if(level!=='MLB'){
    const consentId=consentFor(v,id,club,level,'option');
    incoming.push({requestId:`${requestId}:assign:${id}`,date:s.date,kind:'option',id,level,...(consentId?{consentId}:{})});
   }continue;
  }
  if(from===level)continue;
  const base={requestId:`${requestId}:assign:${pid}`,date:s.date,id:pid};
  if(level==='MLB'){active.push({...base,kind:'recall',exception:'none'});continue;}
  if(!s.personnel.reserve40[club]!.includes(pid)){minor.push({...base,kind:'minorAssignment',level});continue;}
  const cleared=Object.values(w.transactions.waivers).find(q=>q.playerId===pid&&q.clubId===club&&q.kind==='outright'&&q.resolved?.winner===null&&q.resolved.date<=s.date&&q.validThrough>=s.date);
  const kind=from&&from!=='MLB'?'minorTransfer':cleared?'outright':'option',consentId=consentFor(s,pid,club,level,kind==='outright'?'outright':'option');
  if(kind==='outright')minor.push({...base,kind,level,waiverId:cleared!.id,...(consentId?{consentId}:{})});
  else minor.push({...base,kind,level,...(consentId?{consentId}:{})});
 }
 const claim:USRosterCommand={requestId,date:s.date,kind:'claim',id,clubId:club,waiverId,activate:plan.organizations.MLB.includes(id),financialReceiptId:requestId,claimFeeUSD:50000,...(assignmentConsentReceiptId?{assignmentConsentReceiptId}:{})};
 const commands=[...minor,claim,...incoming,...active],source={personnel:s.personnel,organizations:w.organizations,transactions:w.transactions};
 const result=stageUSRosterBatch(source,commands,(pid,current)=>usLiveWinterRosterContext({...s,personnel:current.personnel,winter:{...w,organizations:current.organizations,transactions:current.transactions}},pid));
 return {...result,commands};
}
/** Feasibility only: this projection assumes the specified club won. It must
 * never be saved, paid, or used in place of the actual priority/responses. */
export function previewUSWaiverClaimPlacement(s:USMarketContext,waiverId:string,club:string,major?:readonly string[]){
 const w=s.winter!,q=w?.transactions.waivers[waiverId];if(!q||!q.priority.includes(club)||q.claimsCloseAt.slice(0,10)!==s.date)throw new USRuleError('calendar');
 const plan=proposeUSWaiverClaimPlacement(s,q.playerId,club,major);
 const projected:USRosterTransactionBook={...w.transactions,waivers:{...w.transactions.waivers,[waiverId]:{...q,responses:Object.fromEntries(q.priority.map(c=>[c,{decision:c===club?'claim' as const:'pass' as const,at:q.claimsCloseAt,receiptId:'preview-only'}])),resolved:{date:s.date,winner:club,receiptId:'preview-only'}}}};
 const result=stageUSWaiverClaimPlacement({...s,winter:{...w,transactions:projected}},waiverId,plan,`claim:${waiverId}`);
 return {plan,blocked:result.blocked};
}
export function reviewUSResolvedClaimPlacement(s:USMarketContext,waiverId:string,major?:readonly string[]){
 const q=s.winter?.transactions.waivers[waiverId],club=q?.resolved?.winner;if(!q||!club)throw new USRuleError('roster');
 const plan=proposeUSWaiverClaimPlacement(s,q.playerId,club,major),result=stageUSWaiverClaimPlacement(s,waiverId,plan,`claim:${waiverId}`);
 return {plan,blocked:result.blocked};
}
