/** Run both observed daily ledgers against the same production engine year. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {advanceUSHistory,assertUSHistoryCheckpoint,type USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {createUSHistoricalRuntime,maintainUSHistoricalFixedRoster} from '../src/leagues/us/historical-runtime';
import {createUSLiveSeasonAdministration,advanceUSLiveSeasonAdministration,finalizeUSLiveAdministration,advanceUSLivePayrollThrough,type USLiveSeasonAdministration} from '../src/leagues/us/live-season-administration';
import {settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {createUSPayrollClubCalendars} from '../src/leagues/us/payroll-calendars';
const path=process.argv[2]??'../audits/us-live-administration-input.json';
const s:USHistoryCheckpoint=JSON.parse(fs.readFileSync(path,'utf8'));assertUSHistoryCheckpoint(s);
if(s.stage!=='recordedOpen')throw new Error('Requires a recordedOpen checkpoint');
const year=s.year,start=Date.now(),runtime=createUSHistoricalRuntime({bootstrapProfessionalSeasons:'unknown',openingRoster:maintainUSHistoricalFixedRoster});
const originalBefore=runtime.beforeDate,originalClose=runtime.closeRecorded;let admin:USLiveSeasonAdministration|undefined;
runtime.beforeDate=(state,date)=>{admin??=createUSLiveSeasonAdministration(state.year);advanceUSLiveSeasonAdministration(state.season!,state.personnel,state.entries,admin,date,state.minorPostseason);originalBefore(state,date)};
runtime.closeRecorded=state=>{
 const closed=finalizeUSLiveAdministration(state.season!,state.personnel,state.entries,admin!,state.minorPostseason),through=admin!.through;
 if(closed.payrollReceipt.complete||through===`${year}-12-31`)throw new Error('Live close advanced future payroll');
 for(const [id,row] of Object.entries(state.activity)){const observed=closed.careerFacts[id];if(!observed||observed.professionalActiveDays!==row.professionalActiveDays||observed.minorActiveDays!==row.minorActiveDays)throw new Error('Daily activity disagreement '+id)}
 const before=JSON.stringify(admin!.activity),registration=JSON.stringify(state.season!.registration);
 advanceUSLivePayrollThrough(state.season!,state.personnel,state.entries,admin!,`${year}-12-31`);
 if(JSON.stringify(admin!.activity)!==before||JSON.stringify(state.season!.registration)!==registration)throw new Error('Payroll changed activity or service');
 const salary=settleUSPayroll(admin!.payroll,createUSPayrollClubCalendars(state.season!,state.minorPostseason));if(!salary.complete)throw new Error('December payroll incomplete');
 const report={passed:true,year,throughBeforeOffseason:through,regularGames:state.season!.scores.length,minorPostseasonGames:state.minorPostseason!.scores.length,majorPostseasonGames:state.season!.postseason!.scores.length,observedPlayers:Object.keys(admin!.activity).length,calendarWindows:Object.keys(admin!.calendarDays).length,provisionalBeforeOffseason:!closed.payrollReceipt.complete,decemberComplete:salary.complete,sha256:createHash('sha256').update(JSON.stringify(admin)).digest('hex'),elapsedSeconds:(Date.now()-start)/1000};
 fs.writeFileSync('../audits/us-live-administration.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
 return originalClose(state);
};
while(s.year===year)await advanceUSHistory(s,runtime,{maxGames:512,maxStages:1});
assertUSHistoryCheckpoint(s);
