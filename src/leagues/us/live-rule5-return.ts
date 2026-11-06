/** Actual Rule5 return workflow. The approved opening plan or a user request
 * starts waivers; S-value and R-return-value supply only the specified decisions. */
import type {USMarketContext} from './market-context';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';
import {addCalendarDays} from './calendar';
import {usRule5TrialCompletion} from './rule5-trial';
import {usLiveWinterRosterContext,usLiveWaiverPriority,usWinterMajorWindow} from './live-roster-context';
import {createUSWaiverBulletin,defaultUSWaiverCalendar} from './waiver-calendar';
import {requestUSRosterWaivers,recordUSAssignmentConsent,applyUSRosterTransaction} from './roster-transactions';
import {fileUSRule5ReturnNotice,recordUSRule5ReturnPlayerResponse,recordUSRule5ReturnClubResponse} from './rule5-return-book';
import {usRule5ReturnClearance,usRule5ReturnDeadline} from './rule5-return-notice';
import {chooseUSAssignmentResponse} from './assignment-decisions';
import {retainedMinorAssignmentSalary,electUSLiveAssignmentFreeAgency,type USMarketRosterJob} from './live-market-waivers';
import {quoteUSRule5SalaryShare} from './rule5-salary-evidence';
import {projectUSRule5ReturnSalary} from './rule5-return-budget';
import {completeUSLiveRule5Return} from './live-rule5-return-transfer';
import {usWinterRecruitmentView} from './winter-recruitment';
import {chooseUSRecruitmentPlacement,releaseUSMinorInPlace} from './recruitment-transactions';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {usCashBalance} from './cash-ledger';
import {recordUSPlayerOwnershipInPlace} from './career-transactions';
import {synchronizeUSRule5Lists} from './live-rule5-changes';
import {admitUSWinterReleasedPlayers} from './live-market-entrants';
import {salaryT0MinorPlayer} from './minor-payroll-calendar';
const budgetError=()=>Object.assign(new USRuleError('contract'),{rule5ReturnBudget:true});
function pickFor(s:USMarketContext,id:string){
 return [...(s.records.rule5History??[]),...(s.winter?.rule5?[s.winter.rule5]:[])].flatMap(r=>r.picks).filter(p=>p.id===id&&p.phase==='major'&&p.date<=s.date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
}
export function usRule5ReturnStartProblem(s:USMarketContext,id:string):'trial'|'roster'|null {
 const w=s.winter,p=pickFor(s,id),c=s.personnel.contracts[id];
 if(!w||!p||!c||c.kind!=='major'||!usLiveWinterRosterContext(s,id).rule5Restricted||usLiveWinterRosterContext(s,id).facts.injured||Object.values(w.rosterJobs??{}).some(j=>j.outgoingId===id&&!['complete','assignmentReady'].includes(j.stage)))return 'roster';
 if(!usRule5TrialCompletion(w.transactions,id,p.date,addCalendarDays(s.date,-1)))return 'trial';
 return null;
}
/** This is the next review date, not credited attendance. The ordinary clock
 * still observes each actual healthy active day before the review can succeed. */
export function nextUSRule5TrialReview(s:USMarketContext,id:string):string|null {
 const p=pickFor(s,id),w=s.winter,c=s.personnel.contracts[id];if(!p||!w||!c||!w.organizations[c.clubId]?.MLB.includes(id)||usLiveWinterRosterContext(s,id).facts.injured)return null;
 const r=w.transactions.rule5Trials?.[`${p.date}:${id}`];if(!r)return null;
 return addCalendarDays(s.date,Math.max(0,15-r.days.length));
}
/** No DFA: the player stays on the actual active roster during this procedure. */
export function startUSLiveRule5Return(s:USMarketContext,id:string,level:MinorLevel):void {
 if(!MINOR_LEVELS.includes(level)||usRule5ReturnStartProblem(s,id))throw new USRuleError('roster');
 const w=s.winter!,club=s.personnel.contracts[id]!.clubId,year=Number(s.date.slice(0,4));
 if(Object.values(w.transactions.waivers).filter(v=>v.clubId===club&&v.requestedAt.slice(0,10)===s.date).length>=7)throw new USRuleError('roster');
 const bulletin=createUSWaiverBulletin(s.setup.waiverCalendar??defaultUSWaiverCalendar(),s.date,'outright',[usWinterMajorWindow(s,year),usWinterMajorWindow(s,year+1)]),priority=usLiveWaiverPriority(s,club,id,bulletin.claimsCloseOn);
 if(priority.unresolved.length)throw new USRuleError('roster');
 const jobId=`rule5-return:${s.date}:${id}`,waiverId=`${jobId}:waivers`;
 w.transactions=requestUSRosterWaivers(s.personnel,w.transactions,{id:waiverId,playerId:id,clubId:club,kind:'outright',requestedAt:bulletin.requestedAt,claimsCloseAt:bulletin.claimsCloseAt,validThrough:bulletin.validThrough,noticeReceiptId:`notice:${jobId}`,priority:priority.order,priorityReceiptId:`MLR8:${waiverId}`});
 (w.rosterJobs??={})[jobId]={id:jobId,incomingId:id,outgoingId:id,clubId:club,level,waiverId,stage:'waivers',acceptedOn:s.date,origin:'rule5Return'};
}
export function fileUSLiveRule5Return(s:USMarketContext,job:USMarketRosterJob):void {
 const w=s.winter!,pick=pickFor(s,job.outgoingId),waiver=w.transactions.waivers[job.waiverId];
 if(!pick||!waiver?.resolved||waiver.resolved.winner!==null)throw new USRuleError('contract');
 const trial=usRule5TrialCompletion(w.transactions,pick.id,pick.date,addCalendarDays(s.date,-1));if(!trial)throw new USRuleError('contract');
 const f=usLiveWinterRosterContext(s,pick.id).facts,mayRefuse=f.majorServiceDays>=860,mayElectFreeAgency=f.majorServiceDays>=516||f.previousOutrights>0||f.superTwoLastSeason,noticeId=`notice:${job.id}`,at=waiver.claimsCloseAt;
 w.transactions=fileUSRule5ReturnNotice(w.transactions,{id:noticeId,pick,currentClub:job.clubId,waiverId:job.waiverId,trial,openedAt:at,noticeReceiptId:`dispatch:${noticeId}`,playerRightsRequireResponse:mayRefuse||mayElectFreeAgency});
 job.stage='rule5Return';job.returnNoticeId=noticeId;
}
export function nextUSLiveRule5ReturnDate(s:USMarketContext,job:USMarketRosterJob):string {
 const n=s.winter?.transactions.rule5Returns?.[job.returnNoticeId!];if(!n)throw new USRuleError('contract');
 return (usRule5ReturnDeadline(n)??new Date(Date.parse(n.openedAt)+86400000).toISOString()).slice(0,10);
}
function answerPlayer(s:USMarketContext,job:USMarketRosterJob):void {
 const w=s.winter!,n=w.transactions.rule5Returns![job.returnNoticeId!]!,id=n.playerId,at=new Date(Date.parse(n.openedAt)+86400000).toISOString();
 if(s.date<at.slice(0,10))return;if(s.date!==at.slice(0,10))throw new USRuleError('calendar');
 const f=usLiveWinterRosterContext(s,id).facts,mayRefuse=f.majorServiceDays>=860,mayElectFreeAgency=f.majorServiceDays>=516||f.previousOutrights>0||f.superTwoLastSeason;
 const response=chooseUSAssignmentResponse(s.seed,Number(s.date.slice(0,4)),s.personnel.players[id]!,w.organizations[job.clubId]!.MLB.map(pid=>s.personnel.players[pid]!),{receiptId:`retained-contract:${job.id}`,retainedSalaryUSD:retainedMinorAssignmentSalary(s,id,job.clubId,job.level),electionReceivableUSD:0,mayRefuse,mayElectFreeAgency});
 job.playerDecision=response;const consentId=`consent:${n.id}`;
 w.transactions=recordUSAssignmentConsent(w.transactions,{id:consentId,playerId:id,clubId:job.clubId,kind:'outright',level:job.level,noticeAt:n.openedAt,respondedAt:at,decision:response.decision,forfeitsTerminationPay:response.decision==='electFreeAgency',...(response.decision==='electFreeAgency'?{associationConfirmation:`fictional-game-confirmation:${consentId}`}:{})});
 w.transactions=recordUSRule5ReturnPlayerResponse(w.transactions,n.id,consentId,at,`player-notified:${n.id}`);
}

/** Read-only quote. The user creates any required vacancy explicitly elsewhere. */
export function previewUSLiveRule5Return(s:USMarketContext,noticeId:string,level:MinorLevel,cpu=false){
 const n=s.winter?.transactions.rule5Returns?.[noticeId],pick=n?pickFor(s,n.playerId):undefined;
 if(!n||!pick||!MINOR_LEVELS.includes(level)||usRule5ReturnClearance(n)!=='waitingClub')throw new USRuleError('contract');
 const view=usWinterRecruitmentView(s),placement=cpu?chooseUSRecruitmentPlacement(view,n.originalClub,s.personnel.players[n.playerId]!):s.personnel.rights[n.originalClub]!.length<175?{level,releaseUSD:0}:null;
 if(!placement)throw new USRuleError('roster');
 const actualLevel=cpu?placement.level:level,share=quoteUSRule5SalaryShare(s,pick,noticeId,actualLevel),c=s.personnel.contracts[n.playerId]!;
 const v={...s,offseason:structuredClone(s.offseason),winter:{...s.winter!}};refreshUSLiveMarketBudgets(v);
 const major=v.offseason.market!.budgets[n.originalClub]!,minor=v.offseason.minorMarket!.budgets[n.originalClub]!;
 const forecast=c.salaries.filter(r=>r.year>=Number(s.date.slice(0,4))).map(row=>({year:row.year,...projectUSRule5ReturnSalary(s,c,share,actualLevel,row.year)}));
 for(const row of forecast){
  // Release savings are priced from the actual outgoing Minor UPC calendar.
  let saved=0;if(placement.releaseId){const old=s.personnel.contracts[placement.releaseId]!,rate=old.salaries.find(r=>r.year===row.year);if(rate){const cal=s.offseason.minorMarket!.calendars[n.originalClub]?.[row.year];if(!cal)throw new USRuleError('calendar');saved=salaryT0MinorPlayer(cal,`${row.year}-01-01`,placement.level,'minor',rate.minorWeeklyUSD).usd;}}
  if((row.original?.majorUSD??0)>0&&(major.committedPayroll[row.year]??0)+(row.original?.majorUSD??0)>major.payrollLimitUSD||(minor.committedPayroll[row.year]??0)-saved+(row.original?.minorSplitUSD??0)>minor.annualLimitUSD)throw budgetError();
 }
 if(usCashBalance(s.records.budget!.cash,n.originalClub)<50000+placement.releaseUSD)throw budgetError();
 return {level:actualLevel,releaseId:placement.releaseId,releaseUSD:placement.releaseUSD,share,forecast};
}
export function answerUSLiveRule5Return(s:USMarketContext,noticeId:string,choice:'accept'|'reject',level:MinorLevel='AAA',basis:'user'|'cpu'|'deadline'='user'):void {
 const w=s.winter!,n=w.transactions.rule5Returns?.[noticeId],job=Object.values(w.rosterJobs??{}).find(j=>j.returnNoticeId===noticeId);
 if(!n||!job||job.stage!=='rule5Return'||basis==='user'&&n.originalClub!==s.userClub||!['accept','reject'].includes(choice))throw new USRuleError('contract');
 const deadline=usRule5ReturnDeadline(n);if(!deadline)throw new USRuleError('contract');
 const begins=n.playerResponse?.clubNotifiedAt??n.openedAt;
 const at=s.date===begins.slice(0,10)?begins:s.date===deadline.slice(0,10)?deadline:`${s.date}T12:00:00Z`;
 const plan=choice==='accept'?previewUSLiveRule5Return(s,noticeId,level,basis==='cpu'):null;
 w.transactions=recordUSRule5ReturnClubResponse(w.transactions,noticeId,{decision:choice,at,basis,receiptId:`${basis}-${choice}:${noticeId}`});
 if(plan){
  if(plan.releaseId){const v=usWinterRecruitmentView(s);releaseUSMinorInPlace(v,plan.releaseId,true);delete s.placements[plan.releaseId];}
  completeUSLiveRule5Return(s,noticeId,plan.level);
 }else{
  const result=applyUSRosterTransaction(s.personnel,w.organizations,w.transactions,{kind:'outright',requestId:`outright:${noticeId}`,date:s.date,id:n.playerId,level:job.level,waiverId:n.waiverId,...(n.playerResponse?{consentId:n.playerResponse.consentId}:{})},{...usLiveWinterRosterContext(s,n.playerId),rule5Restricted:false});
  if(result.blocked.length)throw new USRuleError('roster');s.personnel=result.personnel;w.organizations=result.organizations;w.transactions=result.transactions;s.placements[n.playerId]=job.level;
  recordUSPlayerOwnershipInPlace(s.records.budget!.ownership,s.personnel,s.records.entries,n.playerId,s.date);synchronizeUSRule5Lists(s);
 }
 job.stage='complete';job.completedOn=s.date;refreshUSLiveMarketBudgets(s);admitUSWinterReleasedPlayers(s);
}
export function processUSLiveRule5Returns(s:USMarketContext):void {
 const w=s.winter!;
 const jobs=Object.values(w.rosterJobs??{}).filter(j=>j.stage==='rule5Return');if(!jobs.length)return;
 for(const job of jobs){
  let n=w.transactions.rule5Returns?.[job.returnNoticeId!];if(!n)throw new USRuleError('contract');
  if(usRule5ReturnClearance(n)==='waitingPlayer'){answerPlayer(s,job);n=w.transactions.rule5Returns![n.id]!;if(usRule5ReturnClearance(n)==='waitingPlayer')continue;}
  const clearance=usRule5ReturnClearance(n);
  if(clearance==='playerRefused'){
   // The proposed return ends; the player keeps his current roster place.
   // A fresh opening proposal must respect this explicit refusal.
   job.stage='complete';job.completedOn=s.date;
   const o=w.opening;if(o&&!o.blocked.some(b=>b.id===n.playerId)){o.blocked.push({id:n.playerId,clubId:job.clubId,reason:'refused'});o.completedClubs=o.completedClubs?.filter(c=>c!==job.clubId);if(o.stage==='ready')o.stage='resolving';}
   continue;
  }
  if(clearance==='playerElectedFreeAgency'){electUSLiveAssignmentFreeAgency(s,n.playerId,n.playerResponse!.consentId,`election:${job.id}`);job.stage='complete';job.completedOn=s.date;continue;}
  if(clearance!=='waitingClub')throw new USRuleError('contract');
  if(n.originalClub!==s.userClub){
   let accept=true;try{previewUSLiveRule5Return(s,n.id,job.level,true)}catch(e){if(!(e instanceof USRuleError)||(e.code!=='roster'&&!('rule5ReturnBudget'in e)))throw e;accept=false;}
   answerUSLiveRule5Return(s,n.id,accept?'accept':'reject',job.level,'cpu');
  }else if(s.date>=usRule5ReturnDeadline(n)!.slice(0,10))answerUSLiveRule5Return(s,n.id,'reject',job.level,'deadline');
 }
 refreshUSLiveMarketBudgets(s);admitUSWinterReleasedPlayers(s);
}
