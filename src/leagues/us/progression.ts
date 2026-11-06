import {usSeasonView,usSeasonData,type USGameState} from './state';
import {advanceUSSeasonDate,nextUSSeasonDate} from './season-calendar';
import {createUSMajorPostseason} from './postseason-flow';
import {USRuleError} from './types';
import {majorUSSeasonView} from './season';
import {advanceUSLiveSeasonAdministration,createUSLiveSeasonAdministration} from './live-season-administration';
import {closeUSPlayingSeason} from './season-transition';
import {nextUSRecruitmentEvent} from './recruitment-calendar';
import {addCalendarDays} from './calendar';
import {advanceUSRegistration} from './season';
import {advanceUSRecruitment,type USRecruitmentAction} from './recruitment-actions';
import {copyUSLiveState} from './live-copy';
import {advanceUSWinterAction,type USWinterAction} from './winter-actions';
import type {USLiveMarketProgress} from './live-market-round';
import {advanceUSPlayingMarketAction,processUSPlayingMarketEvent,type USPlayingMarketAction} from './playing-market-actions';
import {nextUSPlayingMarketEvent} from './playing-market-calendar';
import {prepareUSRule5Trials} from './rule5-trial';
import {prepareUSSeptemberTransition} from './september-selection';

export type USProgressAction={type:'regular';days:number}|{type:'startPostseason'}|{type:'postseason';games:number}|{type:'closeSeason'}|USRecruitmentAction|USWinterAction|USPlayingMarketAction;
/** The caller persists the returned snapshot before presenting the next actionable screen. */
export function advanceUSProgression(source:USGameState,action:USProgressAction,onProgress?:(done:number,total:number)=>void,onMarketProgress?:(status:USLiveMarketProgress)=>void):USGameState {
 if(source.phase==='offseason'&&(action.type==='winter'||action.type==='recruitment'))return advanceUSWinterAction(source,action,onMarketProgress);
 if(action.type==='winter')throw new USRuleError('calendar');
 if(!('season' in source))throw new USRuleError('calendar');
 if(action.type==='playingMarket')return advanceUSPlayingMarketAction(source,action,onMarketProgress);
 if(action.type==='recruitment')return advanceUSRecruitment(source,action);
 if(action.type==='closeSeason')return closeUSPlayingSeason(source);
 const state=copyUSLiveState(source),season=usSeasonView(state);
 if(season.rosterTransactions&&state.records)prepareUSRule5Trials(season.rosterTransactions,(state.records.rule5History??[]).flatMap(r=>r.picks),season.registration.opening,state.date??addCalendarDays(season.registration.opening,-33));
 const pendingRecruitment=()=>{
  const event=state.recruitment?nextUSRecruitmentEvent(state.recruitment):null,gameDate=nextUSSeasonDate(season);
  if(!event||gameDate&&event.date>gameDate)return false;
  if(Number(event.date.slice(0,4))!==state.year||state.date&&event.date<state.date)throw new USRuleError('calendar');
  if(state.records){
   season.liveAdministration??=createUSLiveSeasonAdministration(state.year);
   const through=addCalendarDays(event.date,-1);
   if(season.liveAdministration.through&&through<season.liveAdministration.through)throw new USRuleError('calendar');
   advanceUSLiveSeasonAdministration(season,state.personnel,state.records.entries,season.liveAdministration,through);
   advanceUSRegistration(season,through);
  }
  state.date=event.date;return true;
 };
 const advance=()=>{
  for(let passes=0;state.freeAgency;passes++){
   if(passes>1000)throw new USRuleError('calendar');
   const event=nextUSPlayingMarketEvent(state),game=nextUSSeasonDate(season),recruitment=state.recruitment?nextUSRecruitmentEvent(state.recruitment):null;
   if(!event||game&&event.date>game||recruitment&&recruitment.date<=event.date)break;
   if(!processUSPlayingMarketEvent(state,onMarketProgress)){Object.assign(season,usSeasonView(state));return false;}
   Object.assign(season,usSeasonView(state));
  }
  if(pendingRecruitment())return false;
  const date=nextUSSeasonDate(season);if(!date)throw new USRuleError('calendar');
  if(!prepareUSSeptemberTransition(state,date)){Object.assign(season,usSeasonView(state));return false;}
  Object.assign(season,usSeasonView(state));
  if(state.records){
   season.liveAdministration??=createUSLiveSeasonAdministration(state.year);
   advanceUSLiveSeasonAdministration(season,state.personnel,state.records.entries,season.liveAdministration,date);
  }
  advanceUSSeasonDate(season);state.date=date;
  // A multi-day action processes the next FA event against the game just
  // completed, not the previous call's scalar schedule cursor.
  state.season=usSeasonData(season);return true;
 };
 if(action.type==='regular'){
  if(!Number.isSafeInteger(action.days)||action.days<1||action.days>31)throw new USRuleError('calendar');
  // Stop at the regular-season boundary. Future recruitment/minor events must
  // not move the clock beyond a major postseason which has not been opened yet.
  for(let n=0;n<action.days&&season.next<season.schedule.length;n++){if(!advance())break;onProgress?.(n+1,action.days);}
 }else if(action.type==='startPostseason'){
  if(season.postseason||!season.postseasonEligibility)throw new USRuleError('roster');
  season.postseason=createUSMajorPostseason(majorUSSeasonView(season),season.postseasonEligibility);
 }else{
  if(!season.postseason||!Number.isSafeInteger(action.games)||action.games<1||action.games>50)throw new USRuleError('calendar');
  const start=season.postseason.scores.length;
  while(season.postseason.scores.length-start<action.games&&!season.postseason.champion){
   if(!nextUSSeasonDate(season))throw new USRuleError('calendar');
   if(!advance())break;onProgress?.(season.postseason.scores.length-start,action.games);
  }
 }
 state.season=usSeasonData(season);return state;
}
