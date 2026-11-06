/** Saveable offseason coordination. The UI owns choices; this module applies only complete
 * validated batches and keeps native player history/contract/book changes in one result. */
import {planUSAnnualContracts,applyUSAnnualContractDecisions,signUSAnnualFreeAgent,type USMinorContractTerm,type USAnnualContractBook,type USAnnualContractDecision,type USAnnualContractPlan} from './annual-contracts';
import {openUSFreeAgency,advanceUSFARound,submitUSFAOffer,usFAQORosterReservations,type USFAOffer,type USFAMarket,type OpenUSFreeAgencyInput,type USFAFormerClub} from './free-agency';
import {openUSMinorFreeAgency,advanceUSMinorFARound,submitUSMinorFAOffer,usMinorFADate,type OpenUSMinorFreeAgencyInput,type USMinorFAOffer,type USMinorFAMarket} from './minor-free-agency';
import {usFADate,type USFASigningGate} from './free-agency';
import type {USPersonnel,USDContract} from './personnel';
import {USRuleError} from './types';

export interface USOffseasonSession {
  version:1;completedYear:number;stage:'contracts'|'freeAgency'|'complete';
  plans:USAnnualContractPlan[];decisions:Record<string,USAnnualContractDecision>;
  formerClubs:Record<string,USFAFormerClub>;
  pendingMinorFreeAgents:string[];
  /** CBA XX(B): six-year Major FA status begins at WS+1, before outside bids. */
  earlyReleased?:Record<string,USDContract>;
  market?:USFAMarket;
  minorMarket?:USMinorFAMarket;
}
export function beginUSOffseason(personnel:USPersonnel,book:USAnnualContractBook,completedYear:number):USOffseasonSession {
  const plans=planUSAnnualContracts(personnel,book,completedYear);
  return {version:1,completedYear,stage:'contracts',plans,pendingMinorFreeAgents:[],decisions:Object.fromEntries(plans.filter(p=>p.status==='signed').map(p=>[p.id,{id:p.id,action:'keep' as const}])),formerClubs:Object.fromEntries(plans.map(p=>[p.id,{clubId:p.clubId,continuousClubSince:personnel.careers[p.id]!.continuousClubSince}]))};
}
export function chooseUSOffseasonContract(session:USOffseasonSession,decision:USAnnualContractDecision):USOffseasonSession {
  if(session.stage!=='contracts'||!session.plans.some(p=>p.id===decision.id)||!['keep','freeAgency','nonTender','renew','continueMinor'].includes(decision.action))throw new USRuleError('contract');
  return {...structuredClone(session),decisions:{...structuredClone(session.decisions),[decision.id]:structuredClone(decision)}};
}
export function pendingUSOffseasonDecisions(session:USOffseasonSession):string[] {return session.plans.filter(p=>!session.decisions[p.id]).map(p=>p.id);}
export interface USCarryoverFreeAgent {formerClub:USFAFormerClub;kind:'major'|'minor'}
/** A deferred Minor acceptance resumes its own round; Major bids from that
 * round have already been processed and must never be rolled a second time. */
export function usOffseasonMarketDate(s:USOffseasonSession):string {
  if(!s.market)throw new USRuleError('contract');
  return s.minorMarket&&s.minorMarket.round<s.market.round?usMinorFADate(s.minorMarket):usFADate(s.market);
}
export function openUSOffseasonMarket(personnel:USPersonnel,book:USAnnualContractBook,session:USOffseasonSession,input:Omit<OpenUSFreeAgencyInput,'year'|'formerClubs'|'freeAgentContractKinds'>&{carryoverFreeAgents?:Record<string,USCarryoverFreeAgent>}):{personnel:USPersonnel;book:USAnnualContractBook;session:USOffseasonSession} {
  if(session.stage!=='contracts'||pendingUSOffseasonDecisions(session).length)throw new USRuleError('contract');
  const result=applyUSAnnualContractDecisions(personnel,book,session.completedYear,Object.values(session.decisions),session.earlyReleased);
  const allFormer={...structuredClone(session.formerClubs)},kinds:Record<string,'major'|'minor'>=Object.fromEntries(result.freeAgents.map(id=>[id,(personnel.contracts[id]??session.earlyReleased?.[id])!.kind]));
  for(const [id,row] of Object.entries(input.carryoverFreeAgents??{})){
    if(result.freeAgents.includes(id)||result.personnel.players[id]?.status!=='freeAgent'||result.personnel.players[id]?.teamId!==null||!['major','minor'].includes(row.kind))throw new USRuleError('contract');
    allFormer[id]=structuredClone(row.formerClub);kinds[id]=row.kind;
  }
  const all=Object.keys(kinds),pendingMinorFreeAgents=all.filter(id=>kinds[id]==='minor');
  const major=all.filter(id=>kinds[id]==='major'),formerClubs=Object.fromEntries(major.map(id=>[id,allFormer[id]!]));
  const market=openUSFreeAgency(result.personnel,result.book,{...input,year:session.completedYear+1,formerClubs,freeAgentContractKinds:Object.fromEntries(major.map(id=>[id,'major' as const]))});
  return {personnel:result.personnel,book:result.book,session:{...structuredClone(session),formerClubs:allFormer,stage:'freeAgency',pendingMinorFreeAgents,market}};
}
export function advanceUSOffseasonMarket(personnel:USPersonnel,book:USAnnualContractBook,session:USOffseasonSession,assignmentGate?:USFASigningGate):{personnel:USPersonnel;book:USAnnualContractBook;session:USOffseasonSession;blocked:{id:string;clubId:string;reason:string}[]} {
  if(session.stage!=='freeAgency'||!session.market)throw new USRuleError('contract');
  if(!session.minorMarket){
    if(session.pendingMinorFreeAgents.length)throw new USRuleError('contract');
    const result=advanceUSFARound(personnel,book,session.market,assignmentGate);
    return {personnel:result.personnel,book:result.book,blocked:result.blocked,session:{...structuredClone(session),stage:result.market.closed?'complete':'freeAgency',market:result.market}};
  }
  const next=structuredClone(session),major=next.market!,minor=next.minorMarket!;
  const resumingMinor=major.round===minor.round+1&&!!minor.pendingRoster?.length;
  if(major.round!==minor.round&&!resumingMinor||major.openingDate!==minor.openingDate||Object.keys(major.budgets).some(c=>minor.budgets[c]?.cashUSD!==major.budgets[c]!.cashUSD))throw new USRuleError('contract');
  validateUSOffseasonCash(next);
  const minorReserved=Object.fromEntries(Object.keys(major.budgets).map(c=>[c,minorCashReservations(minor,c)]));
  if(!resumingMinor)for(const club of Object.keys(major.budgets))major.budgets[club]!.cashUSD-=minorReserved[club]!;
  const first=resumingMinor?{personnel,book,market:major,blocked:[]}:advanceUSFARound(personnel,book,major,assignmentGate);
  if(!resumingMinor)for(const club of Object.keys(first.market.budgets))first.market.budgets[club]!.cashUSD+=minorReserved[club]!;
  next.market=first.market;
  if(first.blocked.length){for(const club of Object.keys(minor.budgets))minor.budgets[club]!.cashUSD=first.market.budgets[club]!.cashUSD;return {personnel:first.personnel,book:first.book,session:next,blocked:first.blocked};}
  const majorReserved=Object.fromEntries(Object.keys(first.market.budgets).map(c=>[c,majorCashReservations(first.market,c)]));
  minor.reservedOrganizationSlots=Object.fromEntries(Object.keys(minor.budgets).map(c=>[c,usFAQORosterReservations(first.market,c)]));
  for(const club of Object.keys(minor.budgets))minor.budgets[club]!.cashUSD=first.market.budgets[club]!.cashUSD-majorReserved[club]!;
  const second=advanceUSMinorFARound(first.personnel,first.book,minor);
  for(const club of Object.keys(second.market.budgets)){
    second.market.budgets[club]!.cashUSD+=majorReserved[club]!;
    first.market.budgets[club]!.cashUSD=second.market.budgets[club]!.cashUSD;
  }
  next.minorMarket=second.market;next.pendingMinorFreeAgents=second.market.order.filter(id=>!second.market.talks[id]!.signed&&!second.market.talks[id]!.unsigned);
  next.stage=first.market.closed&&second.market.closed?'complete':'freeAgency';validateUSOffseasonCash(next);
  return {personnel:second.personnel,book:second.book,session:next,blocked:second.blocked};
}
const majorCashReservations=(m:USFAMarket,club:string)=>Object.values(m.talks).filter(t=>!t.signed&&!t.unsigned).reduce((sum,t)=>sum+(t.offers[club]?.bonusUSD??0),0);
const minorCashReservations=(m:USMinorFAMarket,club:string)=>(m.budgets[club]?.reservedTerminationUSD??0)+Object.values(m.talks).filter(t=>!t.signed&&!t.unsigned).reduce((sum,t)=>sum+(t.offers[club]?.bonusUSD??0)+(t.offers[club]?.terminationGuaranteeUSD??0),0);
/** Both markets reserve the same cash balance; a second offer cannot spend it again. */
export function validateUSOffseasonCash(session:USOffseasonSession):void {
  if(!session.market)return;
  for(const [club,budget] of Object.entries(session.market.budgets))if(majorCashReservations(session.market,club)+(session.minorMarket?minorCashReservations(session.minorMarket,club):0)>budget.cashUSD)throw new USRuleError('contract');
}
export function openUSOffseasonMinorMarket(personnel:USPersonnel,book:USAnnualContractBook,session:USOffseasonSession,input:Pick<OpenUSMinorFreeAgencyInput,'targetLevels'|'budgets'|'calendars'>):USOffseasonSession {
  if(session.stage!=='freeAgency'||!session.market||session.market.round!==0||session.minorMarket)throw new USRuleError('contract');
  const major=session.market,budgets=structuredClone(input.budgets);
  if(Object.keys(budgets).length!==Object.keys(major.budgets).length)throw new USRuleError('clubs');
  for(const [club,budget] of Object.entries(budgets)){if(!major.budgets[club])throw new USRuleError('clubs');budget.cashUSD=major.budgets[club]!.cashUSD;}
  const formerClubs=Object.fromEntries(session.pendingMinorFreeAgents.map(id=>[id,session.formerClubs[id]!]));
  const minorMarket=openUSMinorFreeAgency(personnel,book,{...input,budgets,seed:major.seed,year:major.year,userClubId:major.userClubId,openingDate:major.openingDate,...(major.cpuOnly?{cpuOnly:true}:{}),...(major.organizationLimit===undefined?{}:{organizationLimit:major.organizationLimit}),formerClubs,freeAgentContractKinds:Object.fromEntries(session.pendingMinorFreeAgents.map(id=>[id,'minor' as const]))});
  if(major.historicalRosterBalance)minorMarket.historicalRosterBalance=true;
  if(major.deferRosterTransactions)minorMarket.deferRosterTransactions=true;
  const result={...structuredClone(session),minorMarket};validateUSOffseasonCash(result);return result;
}
export function submitUSOffseasonMajorOffer(session:USOffseasonSession,id:string,offer:USFAOffer):USOffseasonSession {
  if(session.stage!=='freeAgency'||!session.market)throw new USRuleError('contract');
  const result={...structuredClone(session),market:submitUSFAOffer(session.market,id,session.market.userClubId,offer)};validateUSOffseasonCash(result);return result;
}
export function submitUSOffseasonMinorOffer(session:USOffseasonSession,id:string,offer:USMinorFAOffer):USOffseasonSession {
  if(session.stage!=='freeAgency'||!session.minorMarket)throw new USRuleError('contract');
  const result={...structuredClone(session),minorMarket:submitUSMinorFAOffer(session.minorMarket,id,session.minorMarket.userClubId,offer)};validateUSOffseasonCash(result);return result;
}
export function signUSOffseasonMinorFreeAgent(personnel:USPersonnel,book:USAnnualContractBook,session:USOffseasonSession,id:string,contract:USDContract,term:USMinorContractTerm):{personnel:USPersonnel;book:USAnnualContractBook;session:USOffseasonSession} {
  if(session.stage!=='freeAgency'||session.minorMarket||!session.pendingMinorFreeAgents.includes(id)||contract.kind!=='minor'||term.first)throw new USRuleError('contract');
  const result=signUSAnnualFreeAgent(personnel,book,id,contract,term),pendingMinorFreeAgents=session.pendingMinorFreeAgents.filter(p=>p!==id);
  if(contract.clubId===session.formerClubs[id]!.clubId)result.personnel.careers[id]!.continuousClubSince=session.formerClubs[id]!.continuousClubSince;
  return {...result,session:{...structuredClone(session),pendingMinorFreeAgents,stage:session.market?.closed&&!pendingMinorFreeAgents.length?'complete':'freeAgency'}};
}
