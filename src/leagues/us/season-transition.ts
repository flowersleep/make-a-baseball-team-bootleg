/** One atomic boundary between observed games and user-controlled winter actions. */
import {usSeasonView,usSeasonData,type USGameState,type USPlayingState} from './state';
import {finalizeUSLiveAdministration} from './live-season-administration';
import {closeUSLiveSeason} from './live-season-close';
import {US_LEVELS} from './player-supply';
import {MINOR_LEVELS,USRuleError} from './types';
import {recordUSLiveCompensation} from './live-compensation';
import {recordUSCareerOwnership} from './career-transactions';
import {copyUSLiveState} from './live-copy';
import {closeUSPlayingMarket} from './completed-playing-market';
import {usScenarioProgress} from './scenario-goals';

export function canCloseUSPlayingSeason(s:USPlayingState):boolean {
 const season=usSeasonView(s);
 return !!s.records&&!!season.liveAdministration&&season.next===season.schedule.length&&!!season.postseason?.champion&&
  (season.clubs.length===30?!!season.historicalMinorPostseason?.completed:MINOR_LEVELS.every(l=>!!season.minorPostseasons?.[l]?.champion));
}
export function closeUSPlayingSeason(source:USPlayingState):Extract<USGameState,{phase:'offseason'}> {
 if(!canCloseUSPlayingSeason(source))throw new USRuleError('calendar');
 const state=copyUSLiveState(source),records=state.records!,season=usSeasonView(state),administration=season.liveAdministration!;
 if(!administration.through||!season.qualification||!season.postseason)throw new USRuleError('calendar');
 const observed=finalizeUSLiveAdministration(season,state.personnel,records.entries,administration);
 const compensation=recordUSLiveCompensation(state.personnel,records.annualBook,state.year,Object.fromEntries(Object.entries(state.personnel.contracts).map(([id,c])=>{
  const paid=observed.payrollReceipt.players[id];if(!paid)throw new USRuleError('contract');
  return [id,{actualBaseballEarningsUSD:paid.majorUSD+paid.minorSplitUSD+paid.minorT0USD,salaryDeductionsRestoredUSD:0,provisional:c.kind==='minor'&&!observed.payrollReceipt.complete}];
 })));
 if(records.budget)records.budget.ownership=recordUSCareerOwnership(records.budget.ownership,state.personnel,records.entries,administration.through);
 const result=closeUSLiveSeason({season,personnel:state.personnel,book:compensation,careerFacts:observed.careerFacts,winterFacts:observed.winterFacts,payroll:observed.payrollReceipt,priorAdministration:records.administration,prospects:records.prospects,ownership:records.budget?.ownership});
 if(result.prospects)records.prospects=result.prospects;
 records.annualBook=result.book;records.administration[state.year]=result.careerRecords;
 (records.completedSeasons??=[]).push({year:state.year,phase:state.phase,endedOn:administration.through,clubIds:season.clubs.map(c=>c.id),results:result.annualResults,scores:season.scores,qualification:season.qualification,postseason:season.postseason,minorPostseasons:season.minorPostseasons,historicalMinorPostseason:season.historicalMinorPostseason,administration:structuredClone(administration),payrollReceipt:observed.payrollReceipt,retired:result.retired,financialPending:result.financialPending,...(result.awards?{awards:result.awards}:{})});
 const placements:Record<string,import('./player-supply').USLevel|'Reserve'>={};
 // The saved observed championship is the scenario's only source of truth.
 usScenarioProgress(state);
 for(const club of season.clubs)for(const level of US_LEVELS)for(const id of season.organizations[club.id]![level])placements[id]=level==='MLB'&&season.trainingReserve?.includes(club.id)?'Reserve':level;
 for(const ids of Object.values(season.foundingTraining?.rosters??{}))for(const id of ids)placements[id]='Rookie';
 if(state.freeAgency)records.playingMarkets=[...(records.playingMarkets??[]),closeUSPlayingMarket(state.freeAgency,administration.through)];
 const {season:_season,freeAgency:_freeAgency,...base}=state;
 // No January payroll is invented here. Dated winter transactions continue from
 // the final observed game, retaining original contracts for compensation evidence.
 return {...base,phase:'offseason',personnel:result.personnel,records,offseason:result.offseasonSession,previousPhase:state.phase,date:administration.through,closingSeason:usSeasonData(season),closingContracts:state.personnel.contracts,placements};
}
