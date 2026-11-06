/** Actual claim ownership/assignments supersede both clubs' earlier opening
 * proposals. Preserve notices as superseded evidence, not pending consent. */
import type {USMarketContext} from './market-context';
export function invalidateUSOpeningForClaims(s:USMarketContext):void {
 const w=s.winter,o=w?.opening;if(!w||!o||o.purpose==='arrival')return;
 for(const e of w.transactions.events.filter(e=>['claim','rule5Return'].includes(e.kind)&&e.date>=o.createdOn)){
  if(o.observedClaims?.includes(e.requestId))continue;
  (o.observedClaims??=[]).push(e.requestId);
  for(const club of [e.fromClub,e.toClub])if(club&&o.plans[club]){
   if(!o.invalidatedClubs?.includes(club))(o.invalidatedClubs??=[]).push(club);
   o.completedClubs=o.completedClubs?.filter(c=>c!==club)??[];
   for(const [id,notice] of Object.entries(o.notices))if(notice.clubId===club){(o.supersededNotices??=[]).push({date:s.date,claimRequestId:e.requestId,notice:structuredClone(notice)});delete o.notices[id];}
   if(!o.blocked.some(b=>b.clubId===club))o.blocked.push({id:e.id,clubId:club,reason:'roster'});
  }
  if(o.stage==='ready')o.stage='resolving';
 }
}
