/** End-to-end production-career audit under the adopted budget-A/F1 history policy.
 * Generated administrative decisions do not establish an interactive transaction UI. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createUSClubNames} from '../src/leagues/us/names';
import {createUSHistoryCheckpoint,advanceUSHistory,assertUSHistoryCheckpoint,usHistoryProgress,type USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {createUSHistoricalRuntime,maintainUSHistoricalFixedRoster,US_HISTORY_POLICY_KEY} from '../src/leagues/us/historical-runtime';
const seed='us-production-history-20261028',foundingYear=2026;
const clubs=createUSClubNames(seed,[{id:'new-a',league:'A',division:'east',city:{ko:'검증',en:'Audit',ja:'検証'}},{id:'new-b',league:'B',division:'west',city:{ko:'검증',en:'Audit',ja:'検証'}}]).filter(c=>!['new-a','new-b'].includes(c.id));
const checkpointPath=process.argv.find(arg=>arg.startsWith('--checkpoint='))?.slice(13)??'../audits/us-initializer-state.json';
const reportPath=process.argv.find(arg=>arg.startsWith('--report='))?.slice(9)??'../audits/us-initializer-history.json';
let state:USHistoryCheckpoint=process.argv.includes('--resume')?JSON.parse(fs.readFileSync(checkpointPath,'utf8')):createUSHistoryCheckpoint({seed,foundingYear,clubs,policyKey:US_HISTORY_POLICY_KEY});
assertUSHistoryCheckpoint(state);
const runtime=createUSHistoricalRuntime({bootstrapProfessionalSeasons:'unknown',openingRoster:maintainUSHistoricalFixedRoster,onDiagnostic:row=>console.log(JSON.stringify({diagnostic:row}))});
const bootstrapOnly=process.argv.includes('--bootstrap');let last='';const start=Date.now();
const through=process.argv.find(arg=>arg.startsWith('--years='));
const yearsLimit=through?Number(through.slice(8)):11;if(!Number.isSafeInteger(yearsLimit)||yearsLimit<1||yearsLimit>11)throw new Error('Invalid --years');
while(state.stage!=='complete'){
 try{await advanceUSHistory(state,runtime,{maxGames:256,maxStages:1})}catch(error){fs.writeFileSync(checkpointPath+'.failure.json',JSON.stringify(state));throw error}
 const key=`${state.stage}:${state.year}:${Math.floor((state.season?.next??0)/1000)}`;
 if(key!==last){console.log(JSON.stringify(usHistoryProgress(state)));last=key}
 if(['recordedOpen','recordedClose'].includes(state.stage)&&process.argv.includes('--save'))fs.writeFileSync(checkpointPath,JSON.stringify(state));
 if(state.stage==='recordedOpen'&&bootstrapOnly)break;
 if(state.archives.length>=yearsLimit)break;
}
assertUSHistoryCheckpoint(state);
const serialized=JSON.stringify(state),hash=createHash('sha256').update(serialized).digest('hex');
state=JSON.parse(serialized);assertUSHistoryCheckpoint(state);
const report={passed:true,scope:bootstrapOnly?'H1/G1/C2/C4/A2 twenty-year production bootstrap; unrecorded professional years remain unknown':`H1/G1/C2/C4/A2/F1 twenty-year bootstrap and ${state.archives.length} recorded source-engine seasons`,progress:usHistoryProgress(state),players:Object.keys(state.personnel.players).length,active:Object.values(state.personnel.rights).flat().length,retired:Object.values(state.personnel.players).filter(p=>p.status==='retired').length,estimatedProfessionals:Object.keys(state.bootstrapProfessionalEstimates).length,organizations:Object.fromEntries(Object.entries(state.organizations).map(([club,org])=>[club,Object.fromEntries(Object.entries(org).map(([level,ids])=>[level,ids.length]))])),recorded:state.archives.map(a=>({year:a.year,regular:a.regular.length,majorPostseason:a.postseason.scores.length,minorPostseason:a.minorPostseason.scores.length,minorChampions:Object.values(a.minorPostseason.leagues).filter(l=>l.champion).length,nationalChampion:a.minorPostseason.national?.winner,payrollComplete:a.payrollReceipt.complete,clubsPaid:Object.keys(a.payrollReceipt.clubs).length,majorPayrollUSD:Object.values(a.payrollReceipt.clubs).reduce((n,c)=>n+c.economyMajorPayrollUSD,0),minorPayrollUSD:Object.values(a.payrollReceipt.clubs).reduce((n,c)=>n+c.minorPayrollUSD,0),m2ExcessUSD:Object.values(a.payrollReceipt.clubs).reduce((n,c)=>n+c.m2ExcessUSD,0)})),sha256:hash,elapsedSeconds:(Date.now()-start)/1000};
Object.assign(report,{scope:`${state.policyKey}: twenty-year forecast bootstrap and ${state.archives.length} observed source-engine seasons`,financialYears:state.budget?.actuals?.map(a=>({year:a.year,attendanceGames:Object.keys(a.attendance.regular).length,clubs:Object.keys(a.clubs).length})),prospectRankings:state.prospects?.rankings.length,ppiAwards:state.prospects?.awards.length,awardServiceCredits:Object.values(state.personnel.careers).flatMap(c=>c.service).filter(r=>r.awardCredit).length});
fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
if(process.argv.includes('--save'))fs.writeFileSync(checkpointPath,serialized);
console.log(JSON.stringify(report));
