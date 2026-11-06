/** FA-D ends when the next offseason begins. Unexecuted proposals expire; actual
 * contracts, salaries and roster transactions are never undone by this boundary. */
import type {USPlayingFreeAgency} from './in-season-market';
import {USRuleError} from './types';
import {validISODate} from './calendar';
import {validateUSFAMarket} from './free-agency';
import {validateUSMinorFAMarket} from './minor-free-agency';
import {validateUSOffseasonCash} from './offseason-session';
export interface USCompletedPlayingMarket {year:number;closedOn:string;market:USPlayingFreeAgency}
export function closeUSPlayingMarket(source:USPlayingFreeAgency,date:string):USCompletedPlayingMarket {
 const m=source.session.market,n=source.session.minorMarket;
 if(!m?.continuation||!n?.continuation||m.closed||n.closed||!validISODate(date)||Number(date.slice(0,4))!==m.year||date<m.continuation.lastRoundOn||date<n.continuation.lastRoundOn||Object.values(source.rosterJobs).some(j=>!['complete','assignmentReady'].includes(j.stage))||Object.keys(m.qualifyingOfferReservations??{}).length)throw new USRuleError('contract');
 const f=structuredClone(source);
 for(const market of [f.session.market!,f.session.minorMarket!]){
  for(const t of Object.values(market.talks))if(!t.signed&&!t.unsigned){t.unsigned=true;market.decisions.push({round:market.round,date,id:t.id,clubId:'',kind:'unsigned'});}
  delete market.pendingRoster;market.closed=true;market.continuation!.closedOn=date;
 }
 delete f.session.market!.pendingCompensation;f.session.stage='complete';f.session.pendingMinorFreeAgents=[];f.marketBlocks=[];
 for(const r of Object.values(f.assignmentReviews))if(['review','waiting'].includes(r.status)){r.status='expired';r.completedOn=date;}
 for(const j of Object.values(f.rosterJobs))if(j.stage==='assignmentReady'){j.stage='complete';j.completedOn=date;}
 validateUSFAMarket(f.session.market!);validateUSMinorFAMarket(f.session.minorMarket!);validateUSOffseasonCash(f.session);
 return {year:m.year,closedOn:date,market:f};
}
export function validateUSCompletedPlayingMarkets(rows:readonly USCompletedPlayingMarket[],seed:string,through:string):void {
 if(!Array.isArray(rows)||new Set(rows.map(r=>r.year)).size!==rows.length)throw new USRuleError('contract');
 for(const [i,r] of (rows as readonly USCompletedPlayingMarket[]).entries()){
  const f=r.market,m=f.session.market,n=f.session.minorMarket;
  if(!validISODate(r.closedOn)||r.closedOn>through||Number(r.closedOn.slice(0,4))!==r.year||i>0&&rows[i-1]!.year>=r.year||f.policy!=='FA-D'||f.version!==1||f.session.stage!=='complete'||f.session.completedYear!==r.year-1||!m?.closed||!n?.closed||m.seed!==seed||n.seed!==seed||m.year!==r.year||n.year!==r.year||m.continuation?.closedOn!==r.closedOn||n.continuation?.closedOn!==r.closedOn||f.session.pendingMinorFreeAgents.length||Object.values(f.assignmentReviews).some(a=>!['signed','withdrawn','expired'].includes(a.status)||!a.completedOn||a.completedOn>r.closedOn))throw new USRuleError('contract');
  validateUSFAMarket(m);validateUSMinorFAMarket(n);validateUSOffseasonCash(f.session);
 }
}
