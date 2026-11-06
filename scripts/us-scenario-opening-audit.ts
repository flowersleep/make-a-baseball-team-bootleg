/** Read-only completed production history -> actual founding initialization.
 * No full-season result is claimed by this focused starting-finance audit. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createUSClubNames,type ExpansionLocation} from '../src/leagues/us/names';
import {US_LEVELS} from '../src/leagues/us/player-supply';
import {defaultUSCalendar} from '../src/leagues/us/calendar';
import {openUSFoundingSeason} from '../src/leagues/us/founding-session';
import {usClubFinance} from '../src/leagues/us/scenario-finance';
import {usScenarioProgress} from '../src/leagues/us/scenario-goals';
import {validUSGameState} from '../src/leagues/us/save-check';
import {assertUSHistoryCheckpoint,type USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import type {USGameState,USScenario} from '../src/leagues/us/state';
const [sourceArg,reportArg]=process.argv.slice(2);if(!sourceArg||!reportArg)throw Error('Pass completed history state and new report path');
const source=path.resolve(sourceArg),report=path.resolve(reportArg);assert.ok(!fs.existsSync(report));
const hash=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex');
const bytes=fs.readFileSync(source),sourceSHA256=hash(bytes),history:USHistoryCheckpoint=JSON.parse(bytes.toString('utf8'));
assertUSHistoryCheckpoint(history);assert.equal(history.stage,'complete');
const expansion:[ExpansionLocation,ExpansionLocation]=[{id:'new-a',league:'A',division:'east',city:{ko:'검증',en:'Audit',ja:'検証'}},{id:'new-b',league:'B',division:'west',city:{ko:'검증',en:'Audit',ja:'検証'}}];
const rows=[];let personnelHash:string|undefined;
for(const variant of [{scenario:'sandbox',version:undefined,cash:70000000},{scenario:'recession',version:1,cash:49000000},{scenario:'unpopular',version:1,cash:70000000},{scenario:'recession',version:undefined,cash:70000000}] as const){
 const state:Extract<USGameState,{phase:'history'}>={mode:'us',schema:1,seed:history.seed,year:history.foundingYear,phase:'history',userClub:'new-a',clubs:createUSClubNames(history.seed,expansion),setup:{foundingYear:history.foundingYear,scenario:variant.scenario as USScenario,profile:'standard',entry:'immediate',expansion,calendars:Object.fromEntries(US_LEVELS.map(l=>[l,defaultUSCalendar(history.foundingYear+1,l)])) as never,...(variant.version?{scenarioRulesVersion:variant.version}:{})},history};
 const out=openUSFoundingSeason(state);assert.equal(validUSGameState(out),true);
 const opening=out.records!.budget!.cash.opening,actualHash=hash(JSON.stringify(out.personnel));
 if(personnelHash)assert.equal(actualHash,personnelHash,'Scenario must not change generated abilities or contracts');else personnelHash=actualHash;
 assert.equal(opening['new-a']!.usd,variant.cash);assert.equal(opening['new-b']!.usd,70000000);
 for(const club of history.clubs)assert.deepEqual(opening[club.id],history.budget!.cash.opening[club.id]);
 const goal=usScenarioProgress(out);if(variant.version)assert.equal(goal!.completedSeasons,0);else assert.equal(goal,null);
 rows.push({scenario:variant.scenario,version:variant.version??'legacy',date:opening['new-a']!.date,userCash:opening['new-a']!.usd,cpuCash:opening['new-b']!.usd,profile:usClubFinance(out,'new-a'),goal,personnelSHA256:actualHash,validSave:true});
 console.log(JSON.stringify(rows.at(-1)));
}
assert.equal(hash(fs.readFileSync(source)),sourceSHA256);
fs.writeFileSync(report,JSON.stringify({checkedAt:new Date().toISOString(),source,sourceSHA256,sourceUnchanged:true,productionOpeningOnly:true,fullSeason:false,rows,passed:true},null,2)+'\n');
