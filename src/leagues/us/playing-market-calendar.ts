import type {USPlayingState} from './state';
import {usPlayingMarketView} from './in-season-market';
import {usOffseasonMarketDate} from './offseason-session';
import {pendingUSMarketRosterJobs} from './live-market-waivers';
import {nextUSArrivalNoticeDate} from './arrival-notices';
import {addCalendarDays} from './calendar';
import {usLiveWinterRosterContext} from './live-roster-context';
import {nextUSLiveRule5ReturnDate} from './live-rule5-return';
export interface USPlayingMarketEvent {date:string;kind:'round'|'notices'|'waivers'|'review'|'blocked'}
export function nextUSPlayingMarketEvent(s:USPlayingState):USPlayingMarketEvent|null {
 if(!s.freeAgency)return null;const v=usPlayingMarketView(s),f=s.freeAgency,earliest=[s.date!,addCalendarDays(s.season.liveAdministration!.through!,1)].sort().at(-1)!;
 const at=(date:string)=>date<earliest?earliest:date,jobs=pendingUSMarketRosterJobs(v);
 if(jobs.some(j=>!['waivers','rule5Return'].includes(j.stage)))return {date:earliest,kind:'blocked'};
 if(jobs.length)return {date:at(jobs.map(j=>j.stage==='rule5Return'?nextUSLiveRule5ReturnDate(v,j):v.winter!.transactions.waivers[j.waiverId]!.claimsCloseAt.slice(0,10)).sort()[0]!),kind:'waivers'};
 const notice=nextUSArrivalNoticeDate(v);if(notice)return {date:at(notice),kind:'notices'};
 const reviews=Object.values(f.assignmentReviews).filter(r=>['review','waiting'].includes(r.status));
 if(reviews.some(r=>r.clubId===s.userClub&&!r.approvedOn))return {date:earliest,kind:'review'};
 let wait=earliest;
 for(const r of reviews)for(const b of r.blocked){
  if(r.clearances[b.id]?.consentId&&b.reasons.includes('consent')||r.clearances[b.id]?.waiverId&&b.reasons.includes('waivers'))continue;
  if(b.reasons.every(reason=>reason==='recallWait')){const c=usLiveWinterRosterContext(v,b.id),days=(c.facts.role==='position'?10:15)-(c.facts.daysSinceLastOption??0);if(days>0){const date=addCalendarDays(v.date,days);if(date>wait)wait=date;}continue;}
  return {date:earliest,kind:r.clubId===s.userClub?'review':'blocked'};
 }
 if(f.marketBlocks.some(b=>b.reason!=='assignment'&&(b.clubId===s.userClub||!['roster40','organization175'].includes(b.reason))))return {date:earliest,kind:'blocked'};
 return {date:at([usOffseasonMarketDate(f.session),wait].sort().at(-1)!),kind:'round'};
}
