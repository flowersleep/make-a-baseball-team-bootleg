/** Complete generated ownership/QO evidence. Legacy saves without this book stay
 * unknown; continuousClubSince (a year) is never promoted into an exact date. */
import {validatePersonnel,validateUSDContract,type USPersonnel,type USDContract} from './personnel';
import type {USFirstEntryRecord} from './entry-record';
import {validISODate} from './calendar';
import {USRuleError} from './types';
import type {USQOSession,USQOEligibilityFacts} from './qualifying-offers';
import {validateUSQOSession} from './qualifying-offers';
export interface USCareerOwnershipEvent {id:string;date:string;fromClub:string|null;toClub:string|null;kind:'firstContract'|'ownershipChange';basis:'generated-contract-transaction';assignedContract?:USDContract}
export interface USCareerTransactions {
 version:1;
 players:Record<string,{firstSignedOn:string;through:string;events:USCareerOwnershipEvent[];qualifyingOffers:{year:number;clubId:string;date:string}[]}>;
}
export const emptyUSCareerTransactions=():USCareerTransactions=>({version:1,players:{}});
/** A single live transaction on the coordinator's private draft. Untouched players
 * keep their earlier observation date until the next complete ownership census.
 * This avoids recopying decades of every player's history for each draft signing. */
export function recordUSPlayerOwnershipInPlace(book:USCareerTransactions,personnel:USPersonnel,entries:Record<string,USFirstEntryRecord>,id:string,date:string,firstContract=false):void {
 if(book.version!==1||!book.players||!validISODate(date))throw new USRuleError('calendar');
 const p=personnel.players[id],entry=entries[id],old=book.players[id],c=personnel.contracts[id];
 if(!p||!entry||p.status==='active'&&(!p.teamId||!c||c.clubId!==p.teamId||!personnel.rights[p.teamId]?.includes(id)))throw new USRuleError('contract');
 if(firstContract){
  if(old||!p.teamId||p.status!=='active'||entry.firstSignedOn>date)throw new USRuleError('contract');
  const row={firstSignedOn:entry.firstSignedOn,through:date,events:[{id:`ownership:first:${id}`,date:entry.firstSignedOn,fromClub:null,toClub:p.teamId,kind:'firstContract' as const,basis:'generated-contract-transaction' as const}],qualifyingOffers:[]};
  validateUSCareerTransactions({version:1,players:{[id]:row}});book.players[id]=row;return;
 }
 if(!old||date<old.through)throw new USRuleError('calendar');
 const row=structuredClone(old),club=p.status==='active'?p.teamId:null,prior=row.events.at(-1)!.toClub;
 if(club!==prior)row.events.push({id:`ownership:${id}:${row.events.length}`,date,fromClub:prior,toClub:club,kind:'ownershipChange',basis:'generated-contract-transaction',...(prior&&club?{assignedContract:structuredClone(c!)}:{})});
 row.through=date;validateUSCareerTransactions({version:1,players:{[id]:row}});book.players[id]=row;
}
/** Absence of a compensation row is not proof. This requires complete coverage
 * and no owned interval in the entire year, including a one-day late signing. */
export function usKnownUnattachedYears(book:USCareerTransactions,id:string,years:readonly number[]):number[] {
 return usKnownUnattachedYearMap(book,[id],years)[id]!;
}
export function usKnownUnattachedYearMap(book:USCareerTransactions,ids:readonly string[],years:readonly number[]):Record<string,number[]> {
 validateUSCareerTransactions(book);return Object.fromEntries(ids.map(id=>[id,unattachedYears(book.players[id],years)]));
}
/** A next-season Major UPC signed in November has no salary for the preceding
 * playing year. Prove both the uncovered earlier interval and that exact signing;
 * a future Minor UPC is excluded because it can earn present-year T0 salary. */
export function usKnownNoSalaryYearMap(book:USCareerTransactions,contracts:Record<string,USDContract>,years:readonly number[]):Record<string,number[]> {
 validateUSCareerTransactions(book);
 return Object.fromEntries(Object.entries(contracts).map(([id,c])=>{
  validateUSDContract(c);const r=book.players[id],known=new Set(unattachedYears(r,years));
  if(r&&c.kind==='major'&&c.signedOn&&c.signingBonusUSD===0)for(const year of years){
   const from=`${year}-01-01`,through=`${year}-12-31`;
   if(r.firstSignedOn>from||r.through<through||c.signedYear<=year||c.salaries.some(row=>row.year===year)||c.signedOn<from||c.signedOn>through)continue;
   const owned=r.events.filter((e,i)=>e.toClub!==null&&e.date<=through&&(r.events[i+1]?.date??r.through)>from);
   if(owned.length===1&&owned[0]!.date===c.signedOn&&owned[0]!.toClub===c.clubId)known.add(year);
  }
  return [id,[...known]];
 }));
}
function unattachedYears(r:USCareerTransactions['players'][string]|undefined,years:readonly number[]):number[] {
 if(!r)return [];
 return years.filter(year=>{
  const from=`${year}-01-01`,through=`${year}-12-31`;
  if(r.firstSignedOn>from||r.through<through)return false;
  return !r.events.some((e,i)=>e.toClub!==null&&e.date<=through&&(r.events[i+1]?.date??r.through)>from);
 });
}
export function validateUSCareerTransactions(b:USCareerTransactions):void {
 if(!b||b.version!==1||!b.players)throw new USRuleError('contract');
 const ids=new Set<string>();
 for(const [id,r] of Object.entries(b.players)){
  if(!id||!validISODate(r.firstSignedOn)||!validISODate(r.through)||r.through<r.firstSignedOn||!r.events.length||!Array.isArray(r.qualifyingOffers)||r.qualifyingOffers.length>1)throw new USRuleError('contract');
  let club:string|null=null,prior=r.firstSignedOn;
  for(const [i,e] of r.events.entries()){
   if(!e.id||ids.has(e.id)||!validISODate(e.date)||e.date<prior||e.date>r.through||e.basis!=='generated-contract-transaction'||e.fromClub!==club||e.toClub!==null&&!e.toClub||e.fromClub===e.toClub||e.kind!==(i===0?'firstContract':'ownershipChange')||i===0&&(e.date!==r.firstSignedOn||e.fromClub!==null||e.toClub===null))throw new USRuleError('contract');
   if(e.assignedContract){validateUSDContract(e.assignedContract);if(!e.fromClub||!e.toClub||e.kind!=='ownershipChange'||e.assignedContract.clubId!==e.toClub||e.assignedContract.signedOn&&e.assignedContract.signedOn>e.date||e.assignedContract.acceptedQualifyingOffer&&e.assignedContract.acceptedQualifyingOffer.playerId!==id)throw new USRuleError('contract');}
   ids.add(e.id);club=e.toClub;prior=e.date;
  }
  for(const q of r.qualifyingOffers)if(!Number.isSafeInteger(q.year)||!q.clubId||!validISODate(q.date)||Number(q.date.slice(0,4))!==q.year||q.date<r.firstSignedOn||q.date>r.through)throw new USRuleError('contract');
 }
}
/** Only newly generated first contracts may initialize complete evidence. A caller
 * must explicitly identify these IDs; existing players cannot be silently enrolled. */
export function recordUSCareerOwnership(book:USCareerTransactions,personnel:USPersonnel,entries:Record<string,USFirstEntryRecord>,date:string,firstContractIds:readonly string[]=[]):USCareerTransactions {
 validateUSCareerTransactions(book);validatePersonnel(personnel);if(!validISODate(date)||new Set(firstContractIds).size!==firstContractIds.length)throw new USRuleError('calendar');
 const next=structuredClone(book),first=new Set(firstContractIds);
 for(const id of first){
  const entry=entries[id],p=personnel.players[id];if(next.players[id]||!entry||!p?.teamId||p.status!=='active'||entry.firstSignedOn>date||!personnel.contracts[id])throw new USRuleError('contract');
  next.players[id]={firstSignedOn:entry.firstSignedOn,through:date,events:[{id:`ownership:first:${id}`,date:entry.firstSignedOn,fromClub:null,toClub:p.teamId,kind:'firstContract',basis:'generated-contract-transaction'}],qualifyingOffers:[]};
 }
 for(const [id,r] of Object.entries(next.players)){
  if(date<r.through)throw new USRuleError('calendar');const p=personnel.players[id];if(!p)throw new USRuleError('contract');
  const club=p.status==='active'?p.teamId:null,old=r.events.at(-1)!.toClub;
  if(old!==club)r.events.push({id:`ownership:${id}:${r.events.length}`,date,fromClub:old,toClub:club,kind:'ownershipChange',basis:'generated-contract-transaction',...(old&&club?{assignedContract:structuredClone(personnel.contracts[id]!)}:{})});
  r.through=date;
 }
 validateUSCareerTransactions(next);return next;
}
export function recordUSCareerQualifyingOffers(book:USCareerTransactions,session:USQOSession):USCareerTransactions {
 validateUSCareerTransactions(book);validateUSQOSession(session);const next=structuredClone(book);
 for(const p of Object.values(session.players))if(p.decision?.kind==='offer'){
  const r=next.players[p.id];if(!r||r.through<p.decision.date)throw new USRuleError('contract');
  const offer={year:session.completedYear,clubId:p.clubId,date:p.decision.date},prior=r.qualifyingOffers[0];
  if(prior&&JSON.stringify(prior)!==JSON.stringify(offer))throw new USRuleError('contract');
  if(!prior)r.qualifyingOffers.push(offer);
 }
 validateUSCareerTransactions(next);return next;
}
export function usQOFactsFromCareer(book:USCareerTransactions|undefined,id:string,input:{clubId:string;sixYearFreeAgent:boolean;seasonOpening:string;seasonClosing:string;through:string}):USQOEligibilityFacts {
 if(book)validateUSCareerTransactions(book);
 return qoFacts(book,id,input);
}
export function usQOFactsFromCareerBatch(book:USCareerTransactions,inputs:Record<string,Parameters<typeof usQOFactsFromCareer>[2]>):Record<string,USQOEligibilityFacts> {
 validateUSCareerTransactions(book);return Object.fromEntries(Object.entries(inputs).map(([id,input])=>[id,qoFacts(book,id,input)]));
}
function qoFacts(book:USCareerTransactions|undefined,id:string,input:Parameters<typeof usQOFactsFromCareer>[2]):USQOEligibilityFacts {
 const r=book?.players[id],base={sixYearFreeAgent:input.sixYearFreeAgent,seasonOpening:input.seasonOpening,seasonClosing:input.seasonClosing,receiptId:`career-ownership:${id}:${input.through}`};
 if(!r||r.through<input.through)return {...base,priorOffer:'unknown',ownedFrom:null,ownershipThrough:null};
 const priorOffer=r.qualifyingOffers.some(q=>q.date<=input.through)?'received' as const:'never' as const;
 const events=r.events.filter(e=>e.date<=input.through),last=events.at(-1);
 const owned=last?.toClub===input.clubId;
 return {...base,priorOffer,ownedFrom:owned?last!.date:null,ownershipThrough:owned?input.through:null,...(!owned||last!.date>input.seasonOpening?{ownershipInterrupted:true as const}:{})};
}
