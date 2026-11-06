/** One saved market transaction. Salary/cash, ownership and actual placements
 * are committed together; an unresolved roster acceptance remains visible. */
import type {USMarketContext} from './market-context';
import {moveUSWinterClockBefore} from './live-winter';
import {usOffseasonMarketDate} from './offseason-session';
import {advanceUSQOOffseasonMarket,answerUSMarketQualifyingOffers} from './qo-market';
import {closingUSQOClassifications} from './live-closing-tax';
import {recordUSCashPayment} from './cash-ledger';
import {recordUSPayrollPayment} from './payroll-ledger';
import {recordUSCareerOwnership,recordUSCareerQualifyingOffers} from './career-transactions';
import {USRuleError} from './types';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {resolveUSCPUOrganizationBlocks} from './live-market-capacity';
import {startUSCPUMarketWaivers,pendingUSMarketRosterJobs,canAdvanceUSMarketWhileOpeningWaivers} from './live-market-waivers';
import {prepareUSLiveRule5} from './live-rule5-protection';
import {synchronizeUSRule5Lists} from './live-rule5-changes';
import {admitUSWinterReleasedPlayers} from './live-market-entrants';
import {createUSArrivalSigningGate} from './live-arrival-market';
import {US_LEVELS} from './player-supply';
type Winter=USMarketContext;
export interface USLiveMarketProgress {iteration:number;blocks:number;owned:number}
function commitNewSignings(s:Winter,priorContracts:Winter['personnel']['contracts']):void{
 const w=s.winter!,b=s.records.budget!;
 for(const [id,c] of Object.entries(s.personnel.contracts)){
  if(priorContracts[id])continue;
  if(c.signedOn!==s.date)throw new USRuleError('calendar');
  const level=c.kind==='major'?'MLB':s.offseason.minorMarket!.talks[id]!.signed!.offer.level;
  // Offseason Major reserve players need no invented active assignment. Their
  // future opening lineup will be explicitly reviewed before games begin.
  if(s.playing&&c.kind==='major'){
   const assigned=US_LEVELS.find(l=>w.organizations[c.clubId]![l].includes(id));if(!assigned)throw new USRuleError('roster');s.placements[id]=assigned;
  }else s.placements[id]=level;
  if(c.kind==='minor')w.organizations[c.clubId]![level].push(id);
  const episode=w.marketEntries?.filter(e=>e.id===id).length??0,receiptId=`fa-contract:${id}:${s.date}${episode?`:episode${episode}`:''}`;
  b.cash=recordUSCashPayment(b.cash,{id:receiptId,clubId:c.clubId,date:s.date,usd:c.signingBonusUSD,kind:'signingBonus',receiptId,mandatory:false});
  recordUSPayrollPayment(w.payroll.ledgers[Number(s.date.slice(0,4))]!,{id:receiptId,playerId:id,clubId:c.clubId,date:s.date,kind:'signingBonus',usd:c.signingBonusUSD});
 }
 w.budgets=structuredClone(s.offseason.market!.budgets);
 b.ownership=recordUSCareerOwnership(b.ownership,s.personnel,s.records.entries,s.date);
 b.ownership=recordUSCareerQualifyingOffers(b.ownership,w.qo);
 synchronizeUSRule5Lists(s);
}
export function advanceUSLiveMarketRound(source:Winter,onProgress?:(status:USLiveMarketProgress)=>void):Winter {
 if(!source.winter||source.offseason.stage!=='freeAgency')throw new USRuleError('contract');
 return processUSLiveMarketRound(moveUSWinterClockBefore(source,usOffseasonMarketDate(source.offseason)),onProgress);
}
/** Caller owns the private copy and observes the actual payroll/registration
 * through the preceding day. Winter and playing-season adapters share this pass. */
export function processUSLiveMarketRound(s:Winter,onProgress?:(status:USLiveMarketProgress)=>void):Winter {
 if(!s.winter||s.offseason.stage!=='freeAgency'||s.date!==usOffseasonMarketDate(s.offseason)||s.winter.payroll.through!==new Date(Date.parse(s.date)-86400000).toISOString().slice(0,10))throw new USRuleError('calendar');
 if(s.playing&&s.offseason.market?.assignmentRequired!==true)throw new USRuleError('roster');
 const w=s.winter!,round=Math.min(s.offseason.market!.round,s.offseason.minorMarket?.round??Infinity);
 s.offseason.minorMarket!.vacancyPolicy='V-depth';
 if(pendingUSMarketRosterJobs(s).length&&!canAdvanceUSMarketWhileOpeningWaivers(s))throw new USRuleError('roster');
 refreshUSLiveMarketBudgets(s);
 admitUSWinterReleasedPlayers(s);
 const classifications=s.marketClassifications??closingUSQOClassifications(s);
 let iteration=0;
 do {
  const arrival=s.playing?createUSArrivalSigningGate(s):null;
  const prior=s.personnel.contracts,result=advanceUSQOOffseasonMarket({personnel:s.personnel,book:s.records.annualBook,session:s.offseason,qo:w.qo,classifications,...(arrival?{assignmentGate:arrival.gate}:{})});
  s.personnel=result.personnel;s.records.annualBook=result.book;s.offseason=result.session;w.qo=result.qo;
  const assigned=arrival?.commit();
  w.marketBlocks=result.blocked;commitNewSignings(s,prior);
  onProgress?.({iteration:++iteration,blocks:w.marketBlocks.length,owned:Object.values(s.personnel.rights).reduce((n,ids)=>n+ids.length,0)});
  if(!w.marketBlocks.length)break;
  if(assigned?.withdrawn||assigned?.assigned)continue;
  if(resolveUSCPUOrganizationBlocks(s))continue;
  const roster=startUSCPUMarketWaivers(s);
  if(roster==='changed'&&!pendingUSMarketRosterJobs(s).length)continue;
  break;
 }while(true);
 if(!w.marketBlocks.length)w.events.push({date:s.date,kind:'marketRound',round});
 return s;
}
export function answerUSLiveQODeadline(source:Winter):Winter {
 if(!source.winter||source.offseason.stage!=='freeAgency'||source.winter.events.some(e=>e.kind==='qoResponse'))throw new USRuleError('contract');
 const s=moveUSWinterClockBefore(source,source.winter.qo.responseDeadline),w=s.winter!,prior=s.personnel.contracts;
 const answer=answerUSMarketQualifyingOffers({personnel:s.personnel,session:s.offseason,qo:w.qo,date:s.date,releasedContracts:s.closingContracts,receipts:w.qoContracts});
 s.personnel=answer.personnel;s.offseason=answer.session;w.qo=answer.qo;w.qoContracts.push(...answer.receipts);
 commitNewSignings(s,prior);w.events.push({date:s.date,kind:'qoResponse'});prepareUSLiveRule5(s);return s;
}
