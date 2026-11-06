/** D18 runs inside the winter, preserving November/December recruitment, pay,
 * QO and pending FA bids instead of jumping directly into next spring. */
import type {USGameState} from './state';
import {copyUSLiveState} from './live-copy';
import {startExpansionSession,commitExpansionPick} from './expansion-session';
import {finishUSExpansionOrganizations} from './expansion-transition';
import {recordUSCareerOwnership} from './career-transactions';
import {US_LEVELS} from './player-supply';
import {USRuleError} from './types';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {synchronizeUSRule5Lists} from './live-rule5-changes';
type Winter=Extract<USGameState,{phase:'offseason'}>;
type Expansion=Extract<USGameState,{phase:'expansion'}>;
export function openUSLiveExpansion(source:Winter):Expansion {
 if(source.previousPhase!=='foundingSeason'||source.records.expansionCompleted||source.date!==`${source.year}-11-18`||!source.winter?.events.some(e=>e.kind==='reserveList'))throw new USRuleError('draftState');
 const s=copyUSLiveState(source),ids=s.setup.expansion.map(c=>c.id) as [string,string];
 const expansion=startExpansionSession(s.seed,s.year+1,s.personnel,s.clubs.filter(c=>!ids.includes(c.id)).map(c=>c.id),ids);
 const {offseason,previousPhase,closingSeason,closingContracts,placements,...base}=s;
 return {...base,phase:'expansion',expansion,winterContext:{offseason,previousPhase,closingSeason,closingContracts,placements}};
}
export function pickUSLiveExpansion(source:Expansion,club:string,id:string):Expansion {
 if(!source.winterContext||!source.winter||!source.records||!source.date)throw new USRuleError('draftState');
 const s=copyUSLiveState(source),result=commitExpansionPick(s.expansion,s.personnel,club,id);
 s.expansion=result.session;s.personnel=result.personnel;
 // Selection is for next year's Major UPC, signed on today's D18 transaction.
 const c=s.personnel.contracts[id]!;if(source.personnel.contracts[id]!.kind==='minor'&&c.signedYear===s.year+1)c.signedOn=s.date;
 s.personnel.careers[id]!.continuousClubSince=s.year;
 for(const org of Object.values(s.winter!.organizations))for(const level of US_LEVELS)org[level]=org[level].filter(p=>p!==id);
 if(s.winter!.foundingTraining)for(const [team,ids] of Object.entries(s.winter!.foundingTraining.rosters))s.winter!.foundingTraining.rosters[team]=ids.filter(p=>p!==id);
 s.winterContext!.placements[id]='MLB';
 s.records!.budget!.ownership=recordUSCareerOwnership(s.records!.budget!.ownership,s.personnel,s.records!.entries,s.date!);
 return s;
}
export function completeUSLiveExpansion(source:Expansion):Winter {
 if(!source.winterContext||!source.winter||!source.records||source.date!==`${source.year}-11-18`)throw new USRuleError('draftState');
 const s=copyUSLiveState(source),done=finishUSExpansionOrganizations({...s,year:s.expansion.year},s.date!),w=s.winter!;
 const before=s.personnel.contracts,first=Object.values(done.records.expansionCompleted!.additions).flat();
 for(const [id,c] of Object.entries(done.personnel.contracts))if(c.kind==='major'&&before[id]?.kind!=='major'&&c.signedYear===s.year+1)c.signedOn=s.date;
 const {expansion:_closed,winterContext,...base}=s;
 const out:Winter={...base,...winterContext!,phase:'offseason',date:s.date!,personnel:done.personnel,records:done.records,winter:w};
 w.organizations=done.organizations;delete w.foundingTraining;
 for(const [club,org] of Object.entries(w.organizations))for(const level of US_LEVELS)for(const id of org[level])out.placements[id]=level;
 out.records.budget!.ownership=recordUSCareerOwnership(out.records.budget!.ownership,out.personnel,out.records.entries,out.date,first);
 synchronizeUSRule5Lists(out,'expansion');
 refreshUSLiveMarketBudgets(out);
 return out;
}
