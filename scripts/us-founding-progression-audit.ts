/** Production setup/history boundary -> real founding season -> live annual close.
 * No fabricated box scores or caller-provided career facts are used. */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {encodeJSONParts} from '../desktop/json-parts.mjs';
import {writeAuditParts} from './audit-json-parts';
import {createUSClubNames,type ExpansionLocation} from '../src/leagues/us/names';
import {defaultUSCalendar} from '../src/leagues/us/calendar';
import {US_LEVELS} from '../src/leagues/us/player-supply';
import {openUSFoundingSeason} from '../src/leagues/us/founding-session';
import {advanceUSProgression} from '../src/leagues/us/progression';
import {captureUSQualification} from '../src/leagues/us/qualification';
import {usSeasonData,usSeasonView,type USGameState} from '../src/leagues/us/state';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import {assertUSHistoryCheckpoint,type USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {nextUSRecruitmentEvent} from '../src/leagues/us/recruitment-calendar';
import {chooseUSSourceDraftProspect} from '../src/leagues/us/recruitment-actions';
const historyPath=process.argv[2]??'../audits/us-initializer-bpay-state.json';
const historyBytes=fs.readFileSync(historyPath),historySHA256=createHash('sha256').update(historyBytes).digest('hex');
const outputRoot=path.resolve(process.argv[3]??'../audits');fs.mkdirSync(outputRoot,{recursive:true});
const history:USHistoryCheckpoint=JSON.parse(historyBytes.toString('utf8'));
assertUSHistoryCheckpoint(history);if(history.stage!=='complete')throw new Error('A completed current-policy production history is required');
const expansion:[ExpansionLocation,ExpansionLocation]=[{id:'new-a',league:'A',division:'east',city:{ko:'검증',en:'Audit',ja:'検証'}},{id:'new-b',league:'B',division:'west',city:{ko:'검증',en:'Audit',ja:'検証'}}];
let state:USGameState={mode:'us',schema:1,seed:history.seed,year:history.foundingYear,phase:'history',userClub:'new-a',clubs:createUSClubNames(history.seed,expansion),setup:{foundingYear:history.foundingYear,scenario:'sandbox',profile:'standard',entry:'immediate',expansion,calendars:Object.fromEntries(US_LEVELS.map(l=>[l,defaultUSCalendar(history.foundingYear+1,l)])) as never},history};
const start=Date.now();
let iterations=0;const recruit=()=>{
 if(!('season'in state)||!state.recruitment)return false;
 const due=nextUSRecruitmentEvent(state.recruitment);if(!due||due.date!==state.date)return false;
 const sourceYear=due.events[0]!.sourceYear,draft=state.recruitment.years[sourceYear]!.draft,slot=draft?.slots[draft.next];
 if(slot?.date===state.date&&slot.clubId===state.userClub){
  const id=chooseUSSourceDraftProspect(state,draft!,state.userClub);
  state=advanceUSProgression(state,{type:'recruitment',sourceYear,command:{kind:'pick',id}});
  if(id&&'season'in state){
   let t=state.recruitment!.years[sourceYear]!.draft!.talks[id]!;
   state=advanceUSProgression(state,{type:'recruitment',sourceYear,command:{kind:'draftOffer',id,bonusUSD:t.askUSD}});
   t=state.recruitment!.years[sourceYear]!.draft!.talks[id]!;
   if(t.status==='counter')state=advanceUSProgression(state,{type:'recruitment',sourceYear,command:{kind:'draftOffer',id,bonusUSD:t.askUSD}});
   if(state.recruitment!.years[sourceYear]!.draft!.talks[id]!.status==='accepted')state=advanceUSProgression(state,{type:'recruitment',sourceYear,command:{kind:'draftSign',id}});
  }
 }else state=advanceUSProgression(state,{type:'recruitment',sourceYear,command:{kind:'advance'}});
 if(++iterations>5000)throw new Error('Recruitment event did not advance');return true;
};
try{
 state=openUSFoundingSeason(state);if(!validUSGameState(state))throw new Error('Founding opening invalid');
 while('season'in state&&state.season.next<state.season.schedule.length){if(recruit())continue;state=advanceUSProgression(state,{type:'regular',days:31});console.log(JSON.stringify({phase:state.phase,date:state.date,games:'season'in state?state.season.next:0}));}
 if(!('season'in state))throw new Error('Unexpected phase');
 const season=usSeasonView(state);captureUSQualification(season,`${state.year}-07-17`);state.season=usSeasonData(season);
 state=advanceUSProgression(state,{type:'startPostseason'});
 while('season'in state&&!state.season.postseason?.champion){if(recruit())continue;state=advanceUSProgression(state,{type:'postseason',games:50});}
 state=advanceUSProgression(state,{type:'closeSeason'});if(state.phase!=='offseason')throw new Error('Annual close did not open live offseason');
 const save=makeUSSave(state),saved=writeAuditParts(path.join(outputRoot,'us-founding-offseason-save.parts.json'),save),sha256=saved.sha256,restored=saved.restored as typeof save;
 if(!validUSGameState(restored.snapshot!.state))throw new Error('Chunked save round trip invalid');
 const nativeRoot=path.join(outputRoot,'native');
 await createSaveFiles(nativeRoot).writeParts('founding',encodeJSONParts(save));
 const closed=state.records.completedSeasons!.at(-1)!,report={passed:true,year:state.year,phase:state.phase,date:state.date,regularGames:closed.scores.length,majorPostseasonGames:closed.postseason.scores.length,minorPostseasonGames:closed.historicalMinorPostseason!.scores.length,retired:closed.retired.length,contractPlans:state.offseason.plans.length,postseasonChampion:closed.postseason.champion,historyYears:state.records.archives.length,historyGames:history.processedGames,financialPending:closed.financialPending,payrollComplete:closed.payrollReceipt?.complete,saveBytes:saved.bytes,saveParts:saved.parts,sha256,elapsedSeconds:(Date.now()-start)/1000};
 if(createHash('sha256').update(fs.readFileSync(historyPath)).digest('hex')!==historySHA256)throw new Error('History source changed during audit');
 Object.assign(report,{historySource:path.resolve(historyPath),historySHA256,historySourceUnchanged:true,outputRoot,nativeFile:path.join(nativeRoot,'founding.mbtsave')});
 fs.writeFileSync(path.join(outputRoot,'us-founding-progression.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}catch(error){writeAuditParts(path.join(outputRoot,'us-founding-failure-state.parts.json'),state);throw error}
