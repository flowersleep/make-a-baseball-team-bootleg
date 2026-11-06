import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {advanceUSHistory,assertUSHistoryCheckpoint,type USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {createUSHistoricalRuntime,maintainUSHistoricalFixedRoster} from '../src/leagues/us/historical-runtime';
const path=process.argv[2]??'../audits/us-initializer-resume-input.json';
let state=JSON.parse(fs.readFileSync(path,'utf8')) as USHistoryCheckpoint;
assertUSHistoryCheckpoint(state);
const runtime=createUSHistoricalRuntime({bootstrapProfessionalSeasons:'unknown',openingRoster:maintainUSHistoricalFixedRoster});
while(state.stage!=='regular'||!(state.minorPostseason?.scores.length)){
 await advanceUSHistory(state,runtime,{maxGames:128,maxStages:1});
 if(state.stage==='complete')throw new Error('No live historical season available for resume audit');
}
const source=JSON.stringify(state);assertUSHistoryCheckpoint(state);
const restored=JSON.parse(source) as USHistoryCheckpoint;assertUSHistoryCheckpoint(restored);
const paused=await advanceUSHistory(restored,runtime,{signal:AbortSignal.abort()});
if(paused.status!=='cancelled'||JSON.stringify(restored)!==source)throw new Error('Cancellation modified the checkpoint');
await advanceUSHistory(state,runtime,{maxGames:1,maxStages:1});
await advanceUSHistory(restored,runtime,{maxGames:1,maxStages:1});
const hash=(s:USHistoryCheckpoint)=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
const direct=hash(state),resumed=hash(restored);if(direct!==resumed)throw new Error('Restored history diverged');
assertUSHistoryCheckpoint(restored);
const report={passed:true,year:state.year,regularGames:state.season!.next,minorPostseasonGames:state.minorPostseason!.scores.length,payrollThrough:state.payroll!.through,cancelPreservedState:true,directSHA256:direct,restoredSHA256:resumed};
fs.writeFileSync('../audits/us-initializer-resume.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
