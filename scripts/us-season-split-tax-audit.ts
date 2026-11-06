/** Read-only actual checkpoint audit; a September valuation is not a closed year. */
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USPlayingState} from '../src/leagues/us/state';
import {createUSPayrollClubCalendars} from '../src/leagues/us/payroll-calendars';
import {settleUSPayroll} from '../src/leagues/us/payroll-ledger';
import {valueUSObservedSplitCBT} from '../src/leagues/us/closing-split-tax';
import {closingUSLiveCBT} from '../src/leagues/us/live-closing-tax';
import type {USGameState} from '../src/leagues/us/state';
const ref=JSON.parse(await fs.readFile('../audits/us-live-full-season.json','utf8')),file=path.join(ref.root,'season-latest.mbtsave');
const hash=async()=>createHash('sha256').update(await fs.readFile(file)).digest('hex'),before=await hash();
const s=parseSaveValue(decodeJSONParts(await createSaveFiles(ref.root).readParts('season-latest') as unknown as JSONParts)).snapshot!.state as USPlayingState;
const ledger=s.season.liveAdministration!.payroll,clubs=s.clubs.filter(c=>!s.season.participatingClubs||s.season.participatingClubs.includes(c.id)),calendars={...createUSPayrollClubCalendars({...s.season,year:s.year,clubs},s.season.historicalMinorPostseason),...s.season.foundingTraining?.calendars},receipt=settleUSPayroll(ledger,calendars);
const playerIds=Object.keys(ledger.players).filter(id=>s.personnel.contracts[id]?.majorSalaryGuaranteed!==true&&ledger.players[id]!.some(r=>r.contractKind==='major'));
const input={ledger,calendars,receipt,playerIds,releasedObligations:s.season.rosterTransactions?.releasedObligations??[]};
let result:ReturnType<typeof valueUSObservedSplitCBT>|null=null;const failed:{id:string;message:string}[]=[];
try{result=valueUSObservedSplitCBT(input)}catch{
 for(const id of playerIds)try{valueUSObservedSplitCBT({...input,playerIds:[id]})}catch(e){failed.push({id,message:String(e)})}
}
// Exercise the same tax path using a read-only provisional view. This neither
// closes the season nor writes a game snapshot or a financial settlement.
const projection={...s,phase:'offseason',closingSeason:s.season,closingContracts:s.personnel.contracts,records:{...s.records,completedSeasons:[...(s.records!.completedSeasons??[]),{year:s.year,administration:s.season.liveAdministration,payrollReceipt:receipt}]}} as unknown as Extract<USGameState,{phase:'offseason'}>;
let closingProjection:{clubs:number;readOnly:true;provisional:true}|null=null;
try{closingProjection={clubs:Object.keys(closingUSLiveCBT(projection,input)).length,readOnly:true,provisional:true}}catch(e){failed.push({id:'closing-projection',message:e instanceof Error?e.stack??e.message:String(e)})}
const report={checkedAt:new Date().toISOString(),source:ref.root,sourceSha256:before,sourceUnchanged:before===await hash(),date:s.date,through:ledger.through,players:playerIds.length,clubs:result?Object.keys(result).length:0,allocations:result?Object.values(result).flat().length:0,actualSplitMajorSalaryUSD:Math.round(playerIds.reduce((n,id)=>n+(receipt.players[id]?.majorUSD??0)+(receipt.players[id]?.minorSplitUSD??0),0)*100)/100,allocatedSplitCBTUSD:result?Math.round(Object.values(result).flat().reduce((n,v)=>n+v.valueUSD,0)*100)/100:null,closingProjection,failed,fullYearComplete:receipt.complete,releaseComplete:false};
await fs.writeFile(process.argv[2]??'../audits/us-season-split-tax.json',JSON.stringify(report,null,2),process.argv[2]?{flag:'wx'}:undefined);console.log(JSON.stringify({...report,failed:failed.slice(0,10)}));if(failed.length)process.exitCode=1;
