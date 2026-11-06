/** File actual outright notices while the existing roster remains assigned.
 * The unclaimed assignment is committed with the FA's accepted contract. */
import type {USMarketContext} from './market-context';
import {USRuleError,type MinorLevel} from './types';
import {createUSWaiverBulletin,defaultUSWaiverCalendar} from './waiver-calendar';
import {usLiveWaiverPriority,usWinterMajorWindow} from './live-roster-context';
import {requestUSRosterWaivers} from './roster-transactions';
export function startUSArrivalWaivers(s:USMarketContext):boolean {
 const f=s.playing?.freeAgency,w=s.winter;if(!f||!w)throw new USRuleError('roster');let changed=false;
 for(const r of Object.values(f.assignmentReviews)){
  if(r.status!=='waiting'||!r.approvedOn)continue;
  for(const block of r.blocked){
   const id=block.id;if(id===r.playerId||!block.reasons.includes('waivers')||s.personnel.contracts[id]?.clubId!==r.clubId)continue;
   if(Object.values(w.rosterJobs??{}).some(j=>j.reviewId===r.id&&j.outgoingId===id&&j.stage!=='complete'&&w.transactions.waivers[j.waiverId]!.validThrough>=s.date))continue;
   if(Object.values(w.transactions.waivers).filter(v=>v.clubId===r.clubId&&v.requestedAt.slice(0,10)===s.date).length>=7)continue;
   const level=(Object.keys(r.plan.organizations) as (keyof typeof r.plan.organizations)[]).find(l=>r.plan.organizations[l].includes(id));if(!level||level==='MLB')throw new USRuleError('roster');
   const year=s.playing!.year,bulletin=createUSWaiverBulletin(s.setup.waiverCalendar??defaultUSWaiverCalendar(),s.date,'outright',[usWinterMajorWindow(s,year),usWinterMajorWindow(s,year+1)]),priority=usLiveWaiverPriority(s,r.clubId,id,bulletin.claimsCloseOn);
   if(priority.unresolved.length)throw new USRuleError('roster');
   const jobId=`${r.id}:waivers:${id}:${s.date}`,waiverId=`${jobId}:notice`;
   w.transactions=requestUSRosterWaivers(s.personnel,w.transactions,{id:waiverId,playerId:id,clubId:r.clubId,kind:'outright',requestedAt:bulletin.requestedAt,claimsCloseAt:bulletin.claimsCloseAt,validThrough:bulletin.validThrough,noticeReceiptId:`notice:${jobId}`,priority:priority.order,priorityReceiptId:`MLR8:${jobId}`});
   (w.rosterJobs??={})[jobId]={id:jobId,incomingId:r.playerId,outgoingId:id,clubId:r.clubId,level:level as MinorLevel,waiverId,stage:'waivers',acceptedOn:s.date,origin:'arrival',plannedActive:[...r.plan.organizations.MLB],reviewId:r.id};changed=true;
  }
 }
 return changed;
}
