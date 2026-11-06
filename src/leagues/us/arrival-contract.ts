/** A-fit's pre-contract projection. The free agent remains unsigned in the
 * real state until the complete proposed exchange passes the transaction core. */
import type {USMarketContext} from './market-context';
import type {USAnnualFreeAgentSigning} from './annual-contracts';
import {validateUSDContract} from './personnel';
import {proposeUSOpeningRoster,type USOpeningRosterPlan} from './opening-roster-plan';
import {US_LEVELS} from './player-supply';
import {USRuleError,type MinorLevel} from './types';
import {usLiveWinterRosterContext} from './live-roster-context';
import {stageUSRosterBatch} from './roster-batch';
import {applyUSRosterTransaction,type USRosterCommand} from './roster-transactions';
import {usOpeningSelectionProblem} from './opening-selection';

export function previewUSArrivalContract(s:USMarketContext,signing:USAnnualFreeAgentSigning):USMarketContext {
 const {id,contract}=signing,p=s.personnel,club=contract.clubId,player=p.players[id],career=p.careers[id];
 validateUSDContract(contract);
 if(!s.playing||!s.winter||contract.kind!=='major'||contract.signedOn!==s.date||contract.signedYear!==s.playing.year||!player||!career||player.status!=='freeAgent'||player.teamId!==null||p.contracts[id]||!p.rights[club]||p.rights[club]!.length>=175||p.reserve40[club]!.length>=40)throw new USRuleError('contract');
 // This is a read-only projection: only the arriving player's displayed
 // ownership and the contemplated contract differ. No service or pay is added.
 return {...s,personnel:{...p,players:{...p.players,[id]:{...player,teamId:club,status:'active',contract:null}},careers:{...p.careers,[id]:{...career,continuousClubSince:signing.continuousClubSince??contract.signedYear}},contracts:{...p.contracts,[id]:structuredClone(contract)},rights:{...p.rights,[club]:[...p.rights[club]!,id]},reserve40:{...p.reserve40,[club]:[...p.reserve40[club]!,id]}}};
}
export function proposeUSArrivalContract(s:USMarketContext,signing:USAnnualFreeAgentSigning,major?:readonly string[]):USOpeningRosterPlan {
 return proposeUSOpeningRoster(previewUSArrivalContract(s,signing),signing.contract.clubId,major);
}
/** A-legal tests the incoming player separately from current-player procedures.
 * An active-limit result is resolved by the proposed same-day exchange. */
export function usArrivalIncomingBlocks(s:USMarketContext,signing:USAnnualFreeAgentSigning,plan:USOpeningRosterPlan){
 const v=previewUSArrivalContract(s,signing),w=v.winter!,id=signing.id,level=US_LEVELS.find(l=>plan.organizations[l].includes(id));if(!level)throw new USRuleError('roster');
 const base={requestId:`arrival-incoming-check:${s.date}:${id}`,date:s.date,id},command:USRosterCommand=level==='MLB'?{...base,kind:'activateNewContract'}:{...base,kind:'option',level};
 return applyUSRosterTransaction(v.personnel,w.organizations,w.transactions,command,usLiveWinterRosterContext(v,id)).blocked.filter(b=>b!=='activeLimit');
}
/** Consent and waiver identifiers must point to actual dated records. Pending
 * consent is a block, never a fabricated successful transaction. */
export function stageUSArrivalContract(s:USMarketContext,signing:USAnnualFreeAgentSigning,plan:USOpeningRosterPlan,reviewId:string,clearances:Record<string,{consentId?:string;waiverId?:string}>={}) {
 const v=previewUSArrivalContract(s,signing),w=v.winter!,club=signing.contract.clubId,ids=Object.values(plan.organizations).flat(),owned=v.personnel.rights[club]!;
 if(!reviewId||plan.year!==v.playing!.year||plan.clubId!==club||ids.length!==owned.length||new Set(ids).size!==ids.length||ids.some(id=>!owned.includes(id))||usOpeningSelectionProblem(plan.organizations.MLB,v.personnel.reserve40[club]!,v.personnel.players,plan.activeSize??26))throw new USRuleError('roster');
 const minor:USRosterCommand[]=[],active:USRosterCommand[]=[];
 for(const level of US_LEVELS)for(const id of plan.organizations[level]){
  const from=US_LEVELS.find(l=>w.organizations[club]![l].includes(id))??null;if(from===level)continue;
  const requestId=`${reviewId}:${s.date}:${id}`,base={requestId,date:s.date,id},clearance=clearances[id]??{};
  if(level==='MLB')active.push(id===signing.id?{...base,kind:'activateNewContract'}:{...base,kind:'recall',exception:'none'});
  else if(!v.personnel.reserve40[club]!.includes(id))minor.push({...base,kind:'minorAssignment',level});
  else if(from&&from!=='MLB')minor.push({...base,kind:'minorTransfer',level,...(clearance.consentId?{consentId:clearance.consentId}:{})});
  else if(clearance.waiverId)minor.push({...base,kind:'outright',level,waiverId:clearance.waiverId,...(clearance.consentId?{consentId:clearance.consentId}:{})});
  else minor.push({...base,kind:'option',level:level as MinorLevel,...(clearance.consentId?{consentId:clearance.consentId}:{})});
 }
 const commands=[...minor,...active],source={personnel:v.personnel,organizations:w.organizations,transactions:w.transactions};
 const staged=stageUSRosterBatch(source,commands,(id,current)=>usLiveWinterRosterContext({...v,personnel:current.personnel,winter:{...w,organizations:current.organizations,transactions:current.transactions}},id));
 return {...staged,commands};
}
