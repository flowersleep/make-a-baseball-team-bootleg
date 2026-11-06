/** Read-only cash/tax provenance check. Does not invent an assignment, credit,
 * cash refund or a policy for choosing the future credit application year. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import type {USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {observedUSCBTPayment} from '../src/leagues/us/cbt-overcharge';
const [sourceArg,outputArg]=process.argv.slice(2);
if(!sourceArg||!outputArg)throw new Error('Pass completed history JSON and a new receipt path');
const source=path.resolve(sourceArg),hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash();
const s=JSON.parse(await fs.readFile(source,'utf8')) as USHistoryCheckpoint,b=s.budget!;
const years=(b.actuals??[]).map(y=>({year:y.year,clubs:Object.keys(y.cbt).map(club=>{
 const p=observedUSCBTPayment(b,club,y.year);return {clubId:club,taxUSD:p.payment.usd,receiptId:p.payment.receiptId};
})}));
let forecastRejected=false;
if(b.forecasts.length){assert.throws(()=>observedUSCBTPayment(b,s.clubs[0]!.id,b.forecasts[0]!.year));forecastRejected=true;}
assert.equal(await hash(),before);
const report={checkedAt:new Date().toISOString(),passed:true,source,sourceSHA256:before,sourceUnchanged:true,assessmentsVerified:years.reduce((n,y)=>n+y.clubs.length,0),forecastRejected,years,assignmentsApplied:0,creditsApplied:0};
await fs.writeFile(path.resolve(outputArg),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({...report,years:years.map(y=>({year:y.year,clubs:y.clubs.length,taxPaidUSD:y.clubs.reduce((n,c)=>n+c.taxUSD,0)}))}));
