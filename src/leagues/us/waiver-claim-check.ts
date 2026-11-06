/** Saved reviews reference historical identities and the actual claim receipt,
 * never current club ownership, which can legitimately change again later. */
import type {USMarketRosterJob} from './live-market-waivers';
import type {USRosterTransactionBook} from './roster-transactions';
import {validISODate} from './calendar';
import {USRuleError} from './types';
export function validateUSClaimReviews(book:USRosterTransactionBook,jobs:Record<string,USMarketRosterJob>,players:ReadonlySet<string>,through:string):void {
 const validMajor=(ids:readonly string[])=>Array.isArray(ids)&&[26,28].includes(ids.length)&&new Set(ids).size===ids.length&&ids.every(id=>players.has(id));
 for(const q of Object.values(book.waivers))for(const r of Object.values(q.responses))if(r.receivingMajor!==undefined&&!validMajor(r.receivingMajor))throw new USRuleError('roster');
 for(const j of Object.values(jobs)){
  const r=j.claimPlacementReview;if(!r)continue;
  const q=book.waivers[j.waiverId];
  if(!q?.resolved?.winner||r.clubId!==q.resolved.winner||!validISODate(r.date)||r.date<q.resolved.date||r.date>through||r.date>q.validThrough||j.stage!=='complete'||j.completedOn!==r.date||!validMajor(r.major)||!book.events.some(e=>e.requestId===`claim:${j.waiverId}`&&e.kind==='claim'&&e.id===j.outgoingId&&e.toClub===r.clubId&&e.date===r.date))throw new USRuleError('roster');
 }
}
