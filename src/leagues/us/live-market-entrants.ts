/** A release during the open winter market is available from the next normal
 * negotiation pass. Prior bids/signatures remain an immutable saved episode. */
import type {USMarketContext} from './market-context';
import {openUSFreeAgency,type USFATalk} from './free-agency';
import {openUSMinorFreeAgency,type USMinorFATalk} from './minor-free-agency';
import {MINOR_LEVELS,type MinorLevel,USRuleError} from './types';
import {INITIAL_ROSTER_TARGETS} from './economy';
export interface USLiveMarketEntry {releaseId:string;id:string;date:string;kind:'major'|'minor';round:number;previousTalk?:USFATalk|USMinorFATalk}
type Winter=USMarketContext;
export function admitUSWinterReleasedPlayers(s:Winter):void {
 if(!s.winter||!s.offseason.market||!s.offseason.minorMarket)return;
 const w=s.winter!,m=s.offseason.market!,n=s.offseason.minorMarket!,done=new Set(w.marketEntries?.map(r=>r.releaseId));
 const processed=new Map<string,number>();w.transactions.releasedObligations.forEach((r,i)=>{if(done.has(r.id))processed.set(r.playerId,i)});
 const latest=new Map<string,(typeof w.transactions.releasedObligations)[number]>();
 w.transactions.releasedObligations.forEach((r,i)=>{if(r.date>=m.openingDate&&r.date<=s.date&&i>(processed.get(r.playerId)??-1)&&s.personnel.players[r.playerId]?.status==='freeAgent')latest.set(r.playerId,r)});
 if(!latest.size)return;
 const free={major:{} as Record<string,{clubId:string;continuousClubSince:number}>,minor:{} as Record<string,{clubId:string;continuousClubSince:number}>},targets:Record<string,Record<string,MinorLevel>>={};
 for(const [id,r] of latest){
  const f=s.records.budget!.carryover[id];if(!f||f.formerClub.clubId!==r.clubId)throw new USRuleError('contract');
  const market=f.kind==='major'?m:n;if(market.closed)continue;
  const old=market.talks[id];if(old&&!old.signed&&!old.unsigned){(w.marketEntries??=[]).push({releaseId:r.id,id,date:s.date,kind:f.kind,round:market.round});continue;}
  free[f.kind][id]=f.formerClub;
  if(f.kind==='minor'){
   const formerLevel=w.transactions.events.find(e=>e.requestId===r.id)?.fromLevel;if(!MINOR_LEVELS.includes(formerLevel as MinorLevel))throw new USRuleError('roster');
   targets[id]=Object.fromEntries(s.clubs.map(c=>{const org=w.organizations[c.id]!,room=[...MINOR_LEVELS].sort((a,b)=>(INITIAL_ROSTER_TARGETS[b]-org[b].length)-(INITIAL_ROSTER_TARGETS[a]-org[a].length))[0]!;return [c.id,s.personnel.rights[c.id]!.length<175?room:formerLevel as MinorLevel]}));
  }
 }
 if(Object.keys(free.major).length){
  const fresh=openUSFreeAgency(s.personnel,s.records.annualBook,{seed:s.seed,year:m.year,userClubId:s.userClub,openingDate:m.openingDate,budgets:m.budgets,formerClubs:free.major,freeAgentContractKinds:Object.fromEntries(Object.keys(free.major).map(id=>[id,'major'])),compensation:Object.fromEntries(Object.keys(free.major).map(id=>[id,Object.fromEntries(s.clubs.map(c=>[c.id,{status:'clear'}]))]))});
  for(const id of fresh.order){const talk=fresh.talks[id]!,r=latest.get(id)!;talk.postContractRelease=r.id;for(const interest of Object.values(talk.interest))interest.enter+=m.round;
   (w.marketEntries??=[]).push({releaseId:r.id,id,date:s.date,kind:'major',round:m.round,...(m.talks[id]?{previousTalk:structuredClone(m.talks[id])}:{})});m.talks[id]=talk;if(!m.order.includes(id))m.order.push(id);s.offseason.formerClubs[id]??=free.major[id]!;
  }
 }
 if(Object.keys(free.minor).length){
  const fresh=openUSMinorFreeAgency(s.personnel,s.records.annualBook,{seed:s.seed,year:n.year,userClubId:s.userClub,openingDate:n.openingDate,budgets:n.budgets,calendars:n.calendars,targetLevels:targets,formerClubs:free.minor,freeAgentContractKinds:Object.fromEntries(Object.keys(free.minor).map(id=>[id,'minor']))});
  for(const id of fresh.order){const talk=fresh.talks[id]!,r=latest.get(id)!;for(const interest of Object.values(talk.interest))interest.enter+=n.round;
   (w.marketEntries??=[]).push({releaseId:r.id,id,date:s.date,kind:'minor',round:n.round,...(n.talks[id]?{previousTalk:structuredClone(n.talks[id])}:{})});n.talks[id]=talk;if(!n.order.includes(id))n.order.push(id);s.offseason.formerClubs[id]??=free.minor[id]!;
  }
 }
}
