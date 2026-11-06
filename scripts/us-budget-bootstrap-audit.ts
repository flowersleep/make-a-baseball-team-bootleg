import {writeFileSync,mkdirSync,readFileSync,existsSync} from 'node:fs';
import {createUSClubNames} from '../src/leagues/us/names';
import {createUSHistoryCheckpoint,advanceUSHistory,assertUSHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {createUSHistoricalRuntime,maintainUSHistoricalFixedRoster,US_HISTORY_POLICY_KEY} from '../src/leagues/us/historical-runtime';
import {usCashBalance} from '../src/leagues/us/cash-ledger';
const clubs=createUSClubNames('budget-runtime',[{id:'new-a',league:'A',division:'east',city:{ko:'신도시',en:'New City',ja:'新都市'}},{id:'new-b',league:'B',division:'west',city:{ko:'신도시',en:'New City',ja:'新都市'}}]).filter(c=>c.id!=='new-a'&&c.id!=='new-b');
let state=createUSHistoryCheckpoint({seed:'budget-runtime',foundingYear:2026,clubs,policyKey:US_HISTORY_POLICY_KEY});
const runtime=createUSHistoricalRuntime({bootstrapProfessionalSeasons:'unknown',openingRoster:maintainUSHistoricalFixedRoster}),started=Date.now();
const target=process.argv[2]??'../audits/us-budget-bootstrap';mkdirSync(target,{recursive:true});
if(process.argv.includes('--resume')&&existsSync(target+'/checkpoint.json'))state=JSON.parse(readFileSync(target+'/checkpoint.json','utf8'));
try{
 while(state.stage!=='recordedOpen'){
  await advanceUSHistory(state,runtime,{maxStages:1,maxGames:1});
  console.log(JSON.stringify({year:state.year,stage:state.stage,seconds:Math.round((Date.now()-started)/1000),signed:state.budget?.winters.at(-1)?.majorSignings}));
  if(state.stage==='bootstrapEstimate'||String(state.stage)==='recordedOpen'){
   assertUSHistoryCheckpoint(state);writeFileSync(target+'/checkpoint.json',JSON.stringify(state));
  }
 }
 const payroll=clubs.map(c=>({club:c.id,payroll:state.personnel.rights[c.id]!.reduce((n,id)=>n+(state.personnel.contracts[id]!.kind==='major'?(state.personnel.contracts[id]!.salaries.find(r=>r.year===state.year)?.majorUSD??0):0),0),cash:usCashBalance(state.budget!.cash,c.id)}));
 writeFileSync(target+'/receipt.json',JSON.stringify({ok:true,policyKey:state.policyKey,year:state.year,stage:state.stage,seconds:(Date.now()-started)/1000,forecasts:state.budget!.forecasts.length,winters:state.budget!.winters.length,payroll},null,2));
}catch(error){writeFileSync(target+'/failure.json',JSON.stringify({year:state.year,stage:state.stage,error:String(error),stack:(error as Error).stack},null,2));throw error}
