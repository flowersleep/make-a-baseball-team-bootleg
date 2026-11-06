/** Actual S-value notices for employed players. No assignment is made while
 * consent is pending; the incoming FA's A-legal check remains separate. */
import type {USMarketContext} from './market-context';
import {USRuleError,type MinorLevel} from './types';
import {addCalendarDays} from './calendar';
import {usLiveWinterRosterContext} from './live-roster-context';
import {chooseUSAssignmentResponse} from './assignment-decisions';
import {retainedMinorAssignmentSalary,electUSLiveAssignmentFreeAgency} from './live-market-waivers';
import {recordUSAssignmentConsent} from './roster-transactions';

export function advanceUSArrivalNotices(s:USMarketContext):boolean {
 const f=s.playing?.freeAgency,w=s.winter;if(!f||!w)throw new USRuleError('contract');let changed=false;
 for(const r of Object.values(f.assignmentReviews)){
  if(r.status!=='waiting'||!r.approvedOn)continue;
  for(const block of r.blocked){
   const id=block.id;if(id===r.playerId||!block.reasons.includes('consent')||s.personnel.contracts[id]?.clubId!==r.clubId)continue;
   const level=(Object.keys(r.plan.organizations) as (keyof typeof r.plan.organizations)[]).find(l=>r.plan.organizations[l].includes(id));if(!level||level==='MLB')throw new USRuleError('roster');
   const context=usLiveWinterRosterContext(s,id),maximum=context.offseason||context.facts.optionYearsUsed>=(context.facts.fullProfessionalSeasons<5?4:3)?8:4;
   let n:typeof r.notices[string]|undefined=r.notices[id];
   if(n&&(n.level!==level||n.noticeAt.slice(0,10)<addCalendarDays(s.date,-maximum))){(r.noticeHistory??=[]).push(n);delete r.notices[id];delete r.clearances[id];n=undefined;}
   if(!n){r.notices[id]={id,clubId:r.clubId,level:level as MinorLevel,noticeAt:`${s.date}T12:00:00Z`,respondsOn:addCalendarDays(s.date,1)};changed=true;continue;}
   if(s.date<n.respondsOn||n.response)continue;
   n.response=chooseUSAssignmentResponse(s.seed,s.playing!.year,s.personnel.players[id]!,r.plan.organizations.MLB.map(pid=>s.personnel.players[pid]!),{receiptId:`${r.id}:retained:${id}:${s.date}`,retainedSalaryUSD:retainedMinorAssignmentSalary(s,id,r.clubId,n.level),electionReceivableUSD:0,mayRefuse:true,mayElectFreeAgency:true});
   const consentId=`${r.id}:consent:${id}:${s.date}`,decision=n.response.decision;
   w.transactions=recordUSAssignmentConsent(w.transactions,{id:consentId,playerId:id,clubId:r.clubId,level:n.level,kind:'option',noticeAt:n.noticeAt,respondedAt:`${s.date}T12:00:00Z`,decision,forfeitsTerminationPay:decision==='electFreeAgency',...(decision==='electFreeAgency'?{associationConfirmation:`fictional-game-confirmation:${consentId}`}:{})});
   if(decision==='accept')r.clearances[id]={...r.clearances[id],consentId};
   else if(decision==='electFreeAgency')electUSLiveAssignmentFreeAgency(s,id,consentId,`${r.id}:election:${id}:${s.date}`);
   else r.blocked=[{id,requestId:r.id,reasons:['consentRefused']}];
   changed=true;
  }
 }
 return changed;
}
export function nextUSArrivalNoticeDate(s:USMarketContext):string|null {
 const dates=Object.values(s.playing?.freeAgency?.assignmentReviews??{}).filter(r=>r.status==='waiting').flatMap(r=>Object.values(r.notices).filter(n=>!n.response).map(n=>n.respondsOn));
 return dates.sort()[0]??null;
}
