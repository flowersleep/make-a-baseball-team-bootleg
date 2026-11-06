/** Persist the daily market independently from the completed winter. The
 * transaction adapter below shares actual season records and is never saved. */
import type {USGameState,USPlayingState} from './state';
import type {USMarketContext} from './market-context';
import type {USOffseasonSession} from './offseason-session';
import type {USLiveWinter} from './live-winter';
import type {USQOClassification} from './amateur-rules';
import type {USOpeningSession} from './opening-roster-session';
import type {USLevel} from './player-supply';
import {US_LEVELS} from './player-supply';
import {closingUSQOClassifications} from './live-closing-tax';
import {USRuleError} from './types';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export interface USPlayingFreeAgency {
 version:1;policy:'FA-D';session:USOffseasonSession;
 calendar:USLiveWinter['calendar'];qo:USLiveWinter['qo'];classifications:Record<string,USQOClassification>;
 placements:Record<string,USLevel|'Reserve'>;marketBlocks:NonNullable<USLiveWinter['marketBlocks']>;
 rosterJobs:NonNullable<USLiveWinter['rosterJobs']>;marketEntries:NonNullable<USLiveWinter['marketEntries']>;
 events:USLiveWinter['events'];arrivalSerial:number;arrival?:USOpeningSession;arrivalHistory:USOpeningSession[];
 assignmentReviews:Record<string,import('./live-arrival-market').USFAAssignmentReview>;
}
export function carryUSPlayingFreeAgency(s:Winter):USPlayingFreeAgency {
 const w=s.winter;
 if(!w?.completedMarket||s.offseason.market?.continuation?.policy!=='FA-D'||s.offseason.minorMarket?.continuation?.policy!=='FA-D')throw new USRuleError('contract');
 const session=structuredClone(s.offseason);session.market!.assignmentRequired=true;
 return {version:1,policy:'FA-D',session,calendar:w.calendar,qo:w.qo,classifications:closingUSQOClassifications(s),placements:s.placements,marketBlocks:w.marketBlocks??[],rosterJobs:w.rosterJobs??{},marketEntries:w.marketEntries??[],events:w.events,arrivalSerial:0,arrivalHistory:[],assignmentReviews:{}};
}
/** References to the caller's private snapshot, not a second live simulation. */
export function currentUSPlayingPlacements(s:USPlayingState):Record<string,USLevel|'Reserve'> {
 const placements:Record<string,USLevel|'Reserve'>={};
 for(const [club,org] of Object.entries(s.season.organizations))for(const level of US_LEVELS)for(const id of org[level])placements[id]=level==='MLB'&&s.season.trainingReserve?.includes(club)?'Reserve':level;
 for(const ids of Object.values(s.season.foundingTraining?.rosters??{}))for(const id of ids)placements[id]='Reserve';
 // DFA players still have an owned Major UPC during the pending procedure.
 for(const id of Object.keys(s.season.rosterTransactions?.designated??{}))if(s.personnel.contracts[id])placements[id]='MLB';
 return placements;
}
export function usPlayingMarketView(s:USPlayingState):USMarketContext {
 const f=s.freeAgency,a=s.season.liveAdministration,date=s.date;
 if(!f||!date||!s.records?.budget||!a?.through||!s.season.rosterTransactions)throw new USRuleError('calendar');
 const winter:USLiveWinter={version:1,calendar:f.calendar,qo:f.qo,qoContracts:[],budgets:f.session.market!.budgets,organizations:s.season.organizations,transactions:s.season.rosterTransactions,payroll:{version:1,through:a.through,ledgers:{[s.year]:a.payroll}},marketBlocks:f.marketBlocks,rosterJobs:f.rosterJobs,marketEntries:f.marketEntries,events:f.events,...(f.arrival?{opening:f.arrival}:{})};
 // Season organizations are authoritative after recruiting and roster actions.
 // Rebuild the market projection also for saves from before that synchronization.
 return {...s,phase:'offseason',year:s.year-1,date,records:s.records,offseason:f.session,previousPhase:s.phase,closingSeason:s.season,closingContracts:{},placements:currentUSPlayingPlacements(s),winter,playing:s,marketClassifications:f.classifications};
}
export function commitUSPlayingMarketView(s:USPlayingState,v:USMarketContext):void {
 const f=s.freeAgency,w=v.winter;if(!f||!w||v.playing!==s)throw new USRuleError('contract');
 s.personnel=v.personnel;s.records=v.records;s.date=v.date;s.season.organizations=w.organizations;s.season.rosterTransactions=w.transactions;
 s.season.liveAdministration!.payroll=w.payroll.ledgers[s.year]!;s.season.liveAdministration!.through=w.payroll.through;
 f.session=v.offseason;f.qo=w.qo;f.placements=v.placements;f.marketBlocks=w.marketBlocks??[];f.rosterJobs=w.rosterJobs??{};f.marketEntries=w.marketEntries??[];f.events=w.events;
 if(w.opening)f.arrival=w.opening;else delete f.arrival;
}
