/** Historical winter coordinator: original 16 FA rounds, Q-date, and mandatory
 * F1 roster decisions. It does not simulate games, invent a cash balance, or
 * consume an unreviewed live-player waiver decision. */
import {keepValue} from '../../league/players';
import {usFADate} from './free-agency';
import {advanceUSQOOffseasonMarket,answerUSMarketQualifyingOffers} from './qo-market';
import {checkUSWinterCalendar,type USWinterCalendar} from './winter-calendar';
import type {USQOSession} from './qualifying-offers';
import type {USQOContractReceipt} from './qo-contracts';
import type {USQOClassification} from './amateur-rules';
import {validatePersonnel,type USPersonnel,type USDContract} from './personnel';
import type {USAnnualContractBook} from './annual-contracts';
import type {USOffseasonSession} from './offseason-session';
import {USRuleError} from './types';
export interface USHistoricalMarketRosterDecision {
 id:string;playerId:string;clubId:string;date:string;basis:'fictional-history-F1';
 kind:'unclaimedOutrightWithConsent';retainedContract:true;
}
export interface USHistoricalWinterMarket {
 version:1;calendar:USWinterCalendar;date:string;personnel:USPersonnel;book:USAnnualContractBook;session:USOffseasonSession;qo:USQOSession;
 qoContracts:USQOContractReceipt[];rosterDecisions:USHistoricalMarketRosterDecision[];
 events:{date:string;kind:'marketRound'|'qoResponse'|'reserveList';round?:number}[];
}
/** A history-only, documented F1 decision. No player is released or stripped of
 * guaranteed pay; current fixed active incumbents are retained when possible. */
export function makeUSHistoricalFARosterRoom(personnel:USPersonnel,clubId:string,acceptedId:string,date:string,fixedActive:readonly string[]):{personnel:USPersonnel;decision:USHistoricalMarketRosterDecision} {
 validatePersonnel(personnel);const forty=personnel.reserve40[clubId];
 if(!forty||forty.length!==40||personnel.players[acceptedId]?.status!=='freeAgent')throw new USRuleError('roster');
 const candidates=forty.filter(id=>!fixedActive.includes(id)).sort((a,b)=>keepValue(personnel.players[a]!,Number(date.slice(0,4))+1)-keepValue(personnel.players[b]!,Number(date.slice(0,4))+1)||a.localeCompare(b,'en'));
 const id=candidates[0];if(!id)throw new USRuleError('roster');
 const next=structuredClone(personnel);next.reserve40[clubId]=forty.filter(p=>p!==id);validatePersonnel(next);
 return {personnel:next,decision:{id:`F1-market-outright:${date}:${clubId}:${id}:${acceptedId}`,playerId:id,clubId,date,basis:'fictional-history-F1',kind:'unclaimedOutrightWithConsent',retainedContract:true}};
}
/** Advance one event only; callers persist this checkpoint before the next step.
 * observeBefore records outgoing payroll through date-1 before any contract changes.
 * It may mutate only the caller's private transaction draft, never the input state. */
export function advanceUSHistoricalWinterMarket(source:USHistoricalWinterMarket,input:{classifications:Record<string,USQOClassification>;releasedContracts:Record<string,USDContract>;fixedOpeningRosters:Record<string,string[]>;observeBefore?:(date:string,personnel:USPersonnel,session:USOffseasonSession)=>void}):USHistoricalWinterMarket {
 if(source.version!==1||!checkUSWinterCalendar(source.calendar)||source.session.stage!=='freeAgency'||!source.session.market?.cpuOnly||source.calendar.completedYear!==source.qo.completedYear||source.session.market.openingDate!==source.calendar.marketOpens)throw new USRuleError('contract');
 let next=structuredClone(source);const marketDate=usFADate(next.session.market!),response=next.qo.responseDeadline,needsResponse=!next.events.some(e=>e.kind==='reserveList');
 const date=needsResponse&&response<=marketDate?response:marketDate;if(date<source.date)throw new USRuleError('calendar');
 input.observeBefore?.(date,source.personnel,source.session);
 if(needsResponse&&date===response){
  const answer=answerUSMarketQualifyingOffers({personnel:next.personnel,session:next.session,qo:next.qo,date,releasedContracts:input.releasedContracts,receipts:next.qoContracts});
  next={...next,personnel:answer.personnel,session:answer.session,qo:answer.qo,qoContracts:[...next.qoContracts,...answer.receipts]};
  // Every organization supplies its explicit current reserve list. Validation
  // here makes the Q-date boundary precede a same-day expansion draft.
  validatePersonnel(next.personnel);next.events.push({date,kind:'qoResponse'},{date,kind:'reserveList'});
 }else{
  const round=next.session.market!.round;let steps=0;
  while(true){
   const result=advanceUSQOOffseasonMarket({...next,classifications:input.classifications});next={...next,personnel:result.personnel,book:result.book,session:result.session,qo:result.qo};
   if(!result.blocked.length)break;
   if(++steps>Object.keys(next.personnel.players).length||result.blocked.some(r=>r.reason!=='roster40'))throw new USRuleError('contract');
   // One room transaction then retry the held acceptance. Other accepted
   // offers stay in the same round; their CPU bids are never drawn again.
   const row=result.blocked[0]!;
   // Reserved QO places also count toward40. At this boundary, the actual
   // list may be smaller; removing one incumbent still retains his UPC.
   const forty=next.personnel.reserve40[row.clubId]!;
   if(forty.length<40){
    const candidate=forty.filter(id=>!(input.fixedOpeningRosters[row.clubId]??[]).includes(id)).sort((a,b)=>keepValue(next.personnel.players[a]!,next.calendar.completedYear+1)-keepValue(next.personnel.players[b]!,next.calendar.completedYear+1)||a.localeCompare(b,'en'))[0];
    if(!candidate)throw new USRuleError('roster');
    next.personnel.reserve40[row.clubId]=forty.filter(id=>id!==candidate);
    next.rosterDecisions.push({id:`F1-market-outright:${date}:${row.clubId}:${candidate}:${row.id}`,playerId:candidate,clubId:row.clubId,date,basis:'fictional-history-F1',kind:'unclaimedOutrightWithConsent',retainedContract:true});
   }else{
    const room=makeUSHistoricalFARosterRoom(next.personnel,row.clubId,row.id,date,input.fixedOpeningRosters[row.clubId]??[]);next.personnel=room.personnel;next.rosterDecisions.push(room.decision);
   }
  }
  next.events.push({date,kind:'marketRound',round});
 }
 next.date=date;
 if(next.date>next.calendar.marketCloses)throw new USRuleError('calendar');
 return next;
}
