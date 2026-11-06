/** R-value live work queue. A DFA opens a reserve slot immediately, but the
 * accepted FA waits for the requested waiver and player-response procedure. */
import type {USMarketContext} from './market-context';
import type {MinorLevel} from './types';
import {USRuleError,MINOR_LEVELS} from './types';
import {chooseUSCPUDesignationCandidate,chooseUSAssignmentResponse,type USAssignmentValueDecision} from './assignment-decisions';
import {applyUSRosterTransaction,requestUSRosterWaivers,recordUSWaiverResponse,resolveUSRosterWaivers,recordUSAssignmentConsent,proposeUSCPUWaiverClaim,type USRosterCommand} from './roster-transactions';
import {defaultUSWaiverCalendar,createUSWaiverBulletin} from './waiver-calendar';
import {usLiveWinterRosterContext,usLiveWaiverPriority,usWinterMajorWindow} from './live-roster-context';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {recordUSCashTransfer,recordUSCashPayment,usCashBalance} from './cash-ledger';
import {recordUSPayrollPayment} from './payroll-ledger';
import {recordUSPlayerOwnershipInPlace} from './career-transactions';
import {synchronizeUSRule5Lists} from './live-rule5-changes';
import {addCalendarDays} from './calendar';
import {admitUSWinterReleasedPlayers} from './live-market-entrants';
import {remainingUSAssignmentSalary} from './assignment-salary';
import {previewUSWaiverClaimPlacement,proposeUSWaiverClaimPlacement,stageUSWaiverClaimPlacement} from './waiver-claim-placement';
import {invalidateUSOpeningForClaims} from './opening-invalidation';
import {fileUSLiveRule5Return,processUSLiveRule5Returns} from './live-rule5-return';
type Winter=USMarketContext;
export function retainedMinorAssignmentSalary(s:Winter,id:string,club:string,level:MinorLevel):number {
 return remainingUSAssignmentSalary(s.personnel.contracts[id]!,s.date,level,s.offseason.minorMarket!.calendars[club]??{},year=>usWinterMajorWindow(s,year));
}
export interface USMarketRosterJob {
 id:string;incomingId:string;outgoingId:string;clubId:string;level:MinorLevel;
 waiverId:string;stage:'waivers'|'complete'|'refused'|'assignmentConsent'|'rule5Hold'|'assignmentReady'|'claimAssignment'|'rule5Return';
 acceptedOn:string;completedOn?:string;playerDecision?:USAssignmentValueDecision;
 /** Opening outright requests retain the40-man place until actually resolved. */
 origin?:'opening'|'arrival'|'rule5Return';plannedActive?:string[];reviewId?:string;returnNoticeId?:string;
 claimPlacementReview?:{date:string;clubId:string;major:string[]};
}
export function pendingUSMarketRosterJobs(s:Winter):USMarketRosterJob[]{return Object.values(s.winter?.rosterJobs??{}).filter(j=>!['complete','assignmentReady'].includes(j.stage))}
/** An opening waiver does not suspend unrelated FA-D negotiations. A pending
 * accepted contract or player response still owns its transaction boundary. */
export function canAdvanceUSMarketWhileOpeningWaivers(s:Winter):boolean {
 return !s.winter?.marketBlocks?.length&&pendingUSMarketRosterJobs(s).every(j=>j.origin==='opening'&&j.stage==='waivers');
}
function commitClaim(s:Winter,job:USMarketRosterJob,major:readonly string[]):boolean {
 const w=s.winter!,b=s.records.budget!,q=w.transactions.waivers[job.waiverId]!,winner=q.resolved?.winner;if(!winner)throw new USRuleError('roster');
 let plan:ReturnType<typeof proposeUSWaiverClaimPlacement>;
 try{plan=proposeUSWaiverClaimPlacement(s,job.outgoingId,winner,major)}catch(e){if(!(e instanceof USRuleError)||e.code!=='roster')throw e;return false;}
 const receiptId=`claim:${job.waiverId}`,staged=stageUSWaiverClaimPlacement(s,job.waiverId,plan,receiptId);if(staged.blocked.length)return false;
 const cash=recordUSCashTransfer(b.cash,{id:receiptId,date:s.date,fromClub:winner,toClub:job.clubId,usd:50000,kind:'waiver',receiptId});
 s.personnel=staged.personnel;w.organizations=staged.organizations;w.transactions=staged.transactions;b.cash=cash;
 for(const [level,ids] of Object.entries(plan.organizations))for(const id of ids)s.placements[id]=level as keyof typeof plan.organizations;
 recordUSPlayerOwnershipInPlace(b.ownership,s.personnel,s.records.entries,job.outgoingId,s.date);synchronizeUSRule5Lists(s);invalidateUSOpeningForClaims(s);return true;
}
/** A previously submitted winning claim may need review after another real
 * roster change. The original submitted response remains immutable. */
export function resolveUSUserClaimPlacement(s:Winter,jobId:string,major:readonly string[]):void {
 const w=s.winter!,job=w?.rosterJobs?.[jobId],q=job?w.transactions.waivers[job.waiverId]:undefined;
 if(!job||job.stage!=='claimAssignment'||q?.resolved?.winner!==s.userClub||s.date>q.validThrough||!commitClaim(s,job,major))throw new USRuleError('roster');
 job.claimPlacementReview={date:s.date,clubId:s.userClub,major:[...major]};job.stage='complete';job.completedOn=s.date;refreshUSLiveMarketBudgets(s);
}
/** Statutory elective FA is distinct from a club's unconditional release. The
 * signed consent and its association confirmation remain the authority. */
export function electUSLiveAssignmentFreeAgency(s:Winter,id:string,consentId:string,receiptId:string):void {
 const w=s.winter!,b=s.records.budget!,club=s.personnel.contracts[id]!.clubId;
 b.carryover[id]={kind:'major',formerClub:{clubId:club,continuousClubSince:s.personnel.careers[id]!.continuousClubSince}};
 apply(s,{requestId:receiptId,date:s.date,kind:'electFreeAgency',id,consentId,settlementReceiptId:`CBA-XIX-XX-forfeiture:${receiptId}`,amountUSD:0});
 b.cash=recordUSCashPayment(b.cash,{id:receiptId,clubId:club,date:s.date,kind:'termination',usd:0,receiptId,mandatory:true});
 recordUSPayrollPayment(w.payroll.ledgers[Number(s.date.slice(0,4))]!,{id:receiptId,playerId:id,clubId:club,date:s.date,kind:'termination',usd:0});
}
function apply(s:Winter,command:USRosterCommand):void {
 const w=s.winter!,result=applyUSRosterTransaction(s.personnel,w.organizations,w.transactions,command,usLiveWinterRosterContext(s,command.id));
 if(result.blocked.length)throw new USRuleError('roster');
 s.personnel=result.personnel;w.organizations=result.organizations;w.transactions=result.transactions;
 if(command.kind==='designate')s.placements[command.id]='MLB';
 if(command.kind==='outright')s.placements[command.id]=command.level;
 if(command.kind==='claim')s.placements[command.id]='MLB';
 if(command.kind==='electFreeAgency'||command.kind==='release')delete s.placements[command.id];
 recordUSPlayerOwnershipInPlace(s.records.budget!.ownership,s.personnel,s.records.entries,command.id,s.date);
 synchronizeUSRule5Lists(s);
}
export function startUSCPUMarketWaivers(s:Winter):'changed'|'waiting'|'none'{
 const w=s.winter!,m=s.offseason.market!;let started=false;
 for(const block of w.marketBlocks??[]){
  if(block.reason!=='roster40'||block.clubId===s.userClub)continue;
  if(Object.values(w.rosterJobs??{}).some(j=>j.incomingId===block.id&&j.clubId===block.clubId&&j.stage!=='complete'))continue;
  const club=block.clubId,active=w.organizations[club]!.MLB;
  if(Object.values(w.transactions.waivers).filter(v=>v.clubId===club&&v.requestedAt.slice(0,10)===s.date).length>=7){m.notBefore=addCalendarDays(s.date,1);s.offseason.minorMarket!.notBefore=m.notBefore;return 'waiting';}
  const outgoing=chooseUSCPUDesignationCandidate(m.year,s.personnel.players[block.id]!,s.personnel.reserve40[club]!.filter(id=>!w.transactions.designated[id]&&!usLiveWinterRosterContext(s,id).facts.injured).map(id=>s.personnel.players[id]!),active);
  if(!outgoing){
   const t=m.talks[block.id]!;delete t.offers[club];delete t.interest[club];m.decisions.push({round:m.round,date:s.date,id:block.id,clubId:club,kind:'withdraw'});return 'changed';
  }
  const year=Number(s.date.slice(0,4)),bulletin=createUSWaiverBulletin(s.setup.waiverCalendar??defaultUSWaiverCalendar(),s.date,'outright',[usWinterMajorWindow(s,year),usWinterMajorWindow(s,year+1)]),priority=usLiveWaiverPriority(s,club,outgoing,bulletin.claimsCloseOn);
  if(priority.unresolved.length)throw new USRuleError('roster');
  const level=MINOR_LEVELS.find(l=>w.organizations[club]![l].includes(outgoing))??'AAA',id=`fa-roster:${block.id}:${club}:${s.date}`,waiverId=`${id}:waivers`;
  apply(s,{requestId:id,date:s.date,kind:'designate',id:outgoing});
  w.transactions=requestUSRosterWaivers(s.personnel,w.transactions,{id:waiverId,playerId:outgoing,clubId:club,kind:'outright',requestedAt:bulletin.requestedAt,claimsCloseAt:bulletin.claimsCloseAt,validThrough:bulletin.validThrough,noticeReceiptId:`fictional-notice:${id}`,priority:priority.order,priorityReceiptId:`MLR8:${waiverId}`});
  (w.rosterJobs??={})[id]={id,incomingId:block.id,outgoingId:outgoing,clubId:club,level,waiverId,stage:'waivers',acceptedOn:s.date};started=true;
 }
 return started||pendingUSMarketRosterJobs(s).length?'waiting':'none';
}
/** The user can claim on the closing date before advancing that event. The
 * remaining unsubmitted claim becomes a documented no-claim at the deadline. */
export function answerUSLiveWaiver(s:Winter,waiverId:string,decision:'claim'|'pass',major?:readonly string[]):void{
 const w=s.winter!,waiver=w.transactions.waivers[waiverId];
 if(!waiver||waiver.claimsCloseAt.slice(0,10)!==s.date||waiver.clubId===s.userClub||waiver.resolved||!['claim','pass'].includes(decision))throw new USRuleError('calendar');
 if(decision==='claim'&&(s.personnel.reserve40[s.userClub]!.length>=40||s.personnel.rights[s.userClub]!.length>=175||usCashBalance(s.records.budget!.cash,s.userClub)<50000))throw new USRuleError('roster');
 if(decision==='claim'){
  if(!major)throw new USRuleError('roster');
  const preview=previewUSWaiverClaimPlacement(s,waiverId,s.userClub,major);if(preview.blocked.length)throw new USRuleError('roster');
 }
 w.transactions=recordUSWaiverResponse(w.transactions,waiverId,s.userClub,{decision,at:waiver.claimsCloseAt,receiptId:`user-${decision}:${waiverId}`,...(decision==='claim'?{receivingMajor:[...major!]}:{})});
}
export function settleUSLiveMarketWaivers(s:Winter):void {
 const w=s.winter!,m=s.offseason.market!,b=s.records.budget!;refreshUSLiveMarketBudgets(s);
 if(pendingUSMarketRosterJobs(s).some(j=>!['waivers','rule5Hold','rule5Return'].includes(j.stage)))throw new USRuleError('roster');
 for(const job of pendingUSMarketRosterJobs(s)){
  let waiver=w.transactions.waivers[job.waiverId]!;
  if(job.stage==='rule5Hold'){
   if(w.rule5?.stage!=='complete')throw new USRuleError('calendar');
   if(s.personnel.contracts[job.outgoingId]?.clubId!==job.clubId){job.stage='complete';job.completedOn=s.date;delete w.transactions.designated[job.outgoingId];continue;}
  }else if(job.stage!=='waivers'||waiver.claimsCloseAt.slice(0,10)!==s.date)continue;
  for(const club of waiver.priority)if(!waiver.responses[club]){
   const available=s.personnel.reserve40[club]!.length<40&&s.personnel.rights[club]!.length<175;
   let decision=club===s.userClub||!available?'pass':proposeUSCPUWaiverClaim(s.personnel,job.outgoingId,club,m.year,{...m.budgets[club]!,claimFeeUSD:50000});
   let receivingMajor:string[]|undefined;
   if(decision==='claim'){
    try{const preview=previewUSWaiverClaimPlacement(s,job.waiverId,club);if(preview.blocked.length)decision='pass';else receivingMajor=preview.plan.organizations.MLB;}
    catch(e){if(!(e instanceof USRuleError)||e.code!=='roster')throw e;decision='pass';}
   }
   w.transactions=recordUSWaiverResponse(w.transactions,job.waiverId,club,{decision,at:waiver.claimsCloseAt,receiptId:`${club===s.userClub?'deadline-no-claim':'source-CPU-W-legal'}:${job.waiverId}:${club}`,...(receivingMajor?{receivingMajor}:{})});waiver=w.transactions.waivers[job.waiverId]!;
  }
  if(!waiver.resolved)w.transactions=resolveUSRosterWaivers(w.transactions,job.waiverId,s.date,`resolution:${job.waiverId}`);waiver=w.transactions.waivers[job.waiverId]!;
  const winner=waiver.resolved!.winner,c=s.personnel.contracts[job.outgoingId]!,context=usLiveWinterRosterContext(s,job.outgoingId);
  if(winner){
   if(c.noTrade||context.facts.majorServiceDays>=1720&&context.year-s.personnel.careers[job.outgoingId]!.continuousClubSince>=5){job.stage='assignmentConsent';continue;}
   const major=waiver.responses[winner]?.receivingMajor;
   // Legacy unreviewed winning claims remain visible for explicit review.
   if(!major){job.stage='claimAssignment';continue;}
   if(!commitClaim(s,job,major)){job.stage='claimAssignment';continue;}
  }else{
   if(context.rule5Restricted){fileUSLiveRule5Return(s,job);continue;}
   // MLR6(d)(2). The day-based coordinator commits assignments before that
   // day's games, so the third prior date remains before its17:00 ET cutoff.
   if(w.rule5&&w.rule5.stage!=='complete'&&s.date>addCalendarDays(w.rule5.date,-3)&&s.date<=w.rule5.date){job.stage='rule5Hold';continue;}
   const f=context.facts,mayRefuse=f.majorServiceDays>=860,mayElectFreeAgency=f.majorServiceDays>=516||f.previousOutrights>0||f.superTwoLastSeason;
   const retainedSalaryUSD=retainedMinorAssignmentSalary(s,job.outgoingId,job.clubId,job.level);
   const response=chooseUSAssignmentResponse(s.seed,m.year,s.personnel.players[job.outgoingId]!, (job.plannedActive??w.organizations[job.clubId]!.MLB).filter(id=>s.personnel.rights[job.clubId]!.includes(id)).map(id=>s.personnel.players[id]!),{receiptId:`retained-contract:${job.id}`,retainedSalaryUSD,electionReceivableUSD:0,mayRefuse,mayElectFreeAgency});job.playerDecision=response;
   if(response.decision==='refuse'){job.stage='refused';continue;}
   const consentId=`consent:${job.waiverId}`;
   if(mayRefuse||mayElectFreeAgency)w.transactions=recordUSAssignmentConsent(w.transactions,{id:consentId,playerId:job.outgoingId,clubId:job.clubId,level:job.level,kind:'outright',noticeAt:waiver.requestedAt,respondedAt:waiver.claimsCloseAt,decision:response.decision,forfeitsTerminationPay:response.decision==='electFreeAgency',...(response.decision==='electFreeAgency'?{associationConfirmation:`fictional-game-confirmation:${consentId}`}:{})});
   if(response.decision==='electFreeAgency'){
    const receiptId=`election:${job.id}`;
    electUSLiveAssignmentFreeAgency(s,job.outgoingId,consentId,receiptId);
   }else if(job.origin==='arrival'){
    const review=job.reviewId?s.playing?.freeAgency?.assignmentReviews[job.reviewId]:undefined;if(!review)throw new USRuleError('roster');
    review.clearances[job.outgoingId]={waiverId:job.waiverId,...(mayRefuse||mayElectFreeAgency?{consentId}:{})};job.stage='assignmentReady';continue;
   }else apply(s,{requestId:`outright:${job.id}`,date:s.date,kind:'outright',id:job.outgoingId,level:job.level,waiverId:job.waiverId,...(mayRefuse||mayElectFreeAgency?{consentId}:{})});
  }
  job.stage='complete';job.completedOn=s.date;refreshUSLiveMarketBudgets(s);
 }
 processUSLiveRule5Returns(s);
 m.notBefore=s.date;s.offseason.minorMarket!.notBefore=s.date;
 admitUSWinterReleasedPlayers(s);
}
