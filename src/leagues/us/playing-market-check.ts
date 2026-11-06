/** Saved daily negotiations and unsigned roster proposals are distinct from
 * executed ownership/registration. A load must never promote one into another. */
import type {USPlayingState} from './state';
import {USRuleError} from './types';
import {validISODate,addCalendarDays} from './calendar';
import {validateUSFAMarket} from './free-agency';
import {validateUSMinorFAMarket} from './minor-free-agency';
import {validateUSOffseasonCash} from './offseason-session';
import {validateUSQOSession} from './qualifying-offers';
import {validateUSDContract} from './personnel';
import {validateUSOpeningRecord} from './opening-roster-session';
import {US_LEVELS} from './player-supply';
import {validateUSClaimReviews} from './waiver-claim-check';

export function validateUSPlayingMarket(s:USPlayingState):void {
 const f=s.freeAgency;if(!f)return;const m=f.session?.market,n=f.session?.minorMarket,date=s.date,t=s.season.rosterTransactions;
 if(f.version!==1||f.policy!=='FA-D'||!date||!t||!m||!n||f.session.stage!=='freeAgency'||f.session.completedYear!==s.year-1||m.assignmentRequired!==true||m.closed||n.closed||m.seed!==s.seed||n.seed!==s.seed||m.year!==s.year||n.year!==s.year||m.userClubId!==s.userClub||n.userClubId!==s.userClub||!m.continuation||!n.continuation||m.continuation.lastRoundOn>date||n.continuation.lastRoundOn>date||f.calendar.completedYear!==s.year-1||f.qo.completedYear!==s.year-1||f.qo.seed!==s.seed||!Number.isSafeInteger(f.arrivalSerial)||f.arrivalSerial<0||!f.assignmentReviews||!f.rosterJobs||!Array.isArray(f.arrivalHistory)||!Array.isArray(f.events)||!Array.isArray(f.marketBlocks)||!Array.isArray(f.marketEntries))throw new USRuleError('contract');
 validateUSFAMarket(m);validateUSMinorFAMarket(n);validateUSOffseasonCash(f.session);validateUSQOSession(f.qo);
 const clubs=s.clubs.map(c=>c.id),players=new Set(Object.keys(s.personnel.players));
 if(Object.keys(m.budgets).length!==clubs.length||clubs.some(c=>!m.budgets[c]||!n.budgets[c]||!f.classifications[c]))throw new USRuleError('clubs');
 for(const r of [...f.arrivalHistory,...(f.arrival?[f.arrival]:[])])validateUSOpeningRecord(r,clubs,players,date);
 for(const [key,r] of Object.entries(f.assignmentReviews)){
  if(key!==r.id||!players.has(r.playerId)||!clubs.includes(r.clubId)||!validISODate(r.createdOn)||r.createdOn>date||!['review','waiting','signed','withdrawn'].includes(r.status)||r.approvedOn!==undefined&&(!validISODate(r.approvedOn)||r.approvedOn<r.createdOn||r.approvedOn>date)||r.proposedSigning.id!==r.playerId||r.proposedSigning.contract.clubId!==r.clubId||r.proposedSigning.contract.signedOn!==r.createdOn||r.plan.clubId!==r.clubId||r.plan.year!==s.year||!r.clearances||!r.notices||!Array.isArray(r.blocked))throw new USRuleError('roster');
  validateUSDContract(r.proposedSigning.contract);
  const ids=US_LEVELS.flatMap(l=>r.plan.organizations[l]);if(ids.length>175||new Set(ids).size!==ids.length||!ids.includes(r.playerId)||ids.some(id=>!players.has(id))||![26,28].includes(r.plan.activeSize??26)||r.plan.organizations.MLB.length!==(r.plan.activeSize??26)||US_LEVELS.some(l=>!Array.isArray(r.plan.organizations[l])))throw new USRuleError('roster');
  if(['signed','withdrawn'].includes(r.status)&&(!r.completedOn||!validISODate(r.completedOn)||r.completedOn<r.createdOn||r.completedOn>date)||r.status==='signed'&&!t.events.some(e=>e.id===r.playerId&&e.date===r.completedOn&&['activateNewContract','option'].includes(e.kind)))throw new USRuleError('roster');
  for(const notice of [...Object.values(r.notices),...(r.noticeHistory??[])])if(!players.has(notice.id)||notice.id===r.playerId||notice.clubId!==r.clubId||notice.respondsOn!==addCalendarDays(notice.noticeAt.slice(0,10),1)||notice.noticeAt.slice(0,10)>date||notice.response&&notice.respondsOn>date)throw new USRuleError('calendar');
  for(const [id,c] of Object.entries(r.clearances))if(c.consentId&&t.consents[c.consentId]?.playerId!==id||c.waiverId&&t.waivers[c.waiverId]?.playerId!==id)throw new USRuleError('contract');
 }
 for(const [id,j] of Object.entries(f.rosterJobs)){
  const w=t.waivers[j.waiverId];
  const rn=t.rule5Returns?.[j.returnNoticeId??''];if(j.stage==='rule5Return'&&!rn||j.returnNoticeId&&(!rn||rn.playerId!==j.outgoingId||rn.waiverId!==j.waiverId))throw new USRuleError('roster');if(id!==j.id||!w||w.playerId!==j.outgoingId||w.clubId!==j.clubId||!players.has(j.incomingId)||!['waivers','complete','refused','assignmentConsent','rule5Hold','assignmentReady','claimAssignment','rule5Return'].includes(j.stage)||!validISODate(j.acceptedOn)||j.acceptedOn>date||j.completedOn!==undefined&&(!validISODate(j.completedOn)||j.completedOn<j.acceptedOn||j.completedOn>date))throw new USRuleError('roster');
  if(j.origin==='arrival'&&(!j.reviewId||!f.assignmentReviews[j.reviewId]||f.assignmentReviews[j.reviewId]!.playerId!==j.incomingId))throw new USRuleError('roster');
  if(j.stage==='assignmentReady'&&(!w.resolved||w.resolved.winner!==null)||j.stage==='claimAssignment'&&!w.resolved?.winner)throw new USRuleError('roster');
 }
 validateUSClaimReviews(t,f.rosterJobs,players,date);
 for(const b of f.marketBlocks)if(!players.has(b.id)||!clubs.includes(b.clubId)||!b.reason)throw new USRuleError('roster');
 for(const e of f.events)if(!validISODate(e.date)||e.date>date)throw new USRuleError('calendar');
}
