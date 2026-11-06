/** Attribute observed historical salary to its recorded contract/roster evidence.
 * No counterfactual player prices or guessed budgets are applied. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import type {USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import {negotiationBase} from '../src/leagues/us/economy';
const path=process.argv[2]??'../audits/us-initializer-verified-state.json',output=process.argv[3]??'../audits/us-history-economy.json';
if(path===output)throw new Error('The output must be separate from the history checkpoint');
const bytes=fs.readFileSync(path),sourceSHA256=createHash('sha256').update(bytes).digest('hex'),s:USHistoryCheckpoint=JSON.parse(bytes.toString('utf8'));
const round=(x:number)=>Math.round(x*100)/100;
const seasons=s.archives.map(a=>{
 const groups:Record<string,{players:number;majorUSD:number;minorUSD:number}>={};
 const majorRates:Record<string,{players:number;majorUSD:number}>={};
 let withBootstrap=0,dependsOnBootstrap=0,dependentMajorUSD=0,controlledAboveC1USD=0,controlledFloorPlayers=0,unattributedControlledPlayers=0;
 for(const [id,pay] of Object.entries(a.payrollReceipt.players)){
  const rows=a.payroll.players[id]!,employed=rows.filter(row=>row.employment!=='unpaid'),guaranteed=employed.some(row=>row.majorSalaryGuaranteed);
  const majorActive=employed.some(row=>row.level==='MLB'&&row.from<=`${a.year}-09-27`&&row.through>=`${a.year}-03-26`);
  const name=guaranteed?(majorActive?'C2_FA_major_roster':'C2_FA_minor_only'):pay.majorUSD>0?'controlled_major':'minor_only';
  const group=groups[name]??={players:0,majorUSD:0,minorUSD:0};group.players++;group.majorUSD+=pay.majorUSD;group.minorUSD+=pay.minorSplitUSD+pay.minorT0USD;
  if(pay.majorUSD>0){const rate=Math.max(...employed.map(r=>r.majorUSD)),bucket=rate<5e6?'<5M':rate<10e6?'5-10M':rate<20e6?'10-20M':rate<30e6?'20-30M':'>=30M',b=majorRates[bucket]??={players:0,majorUSD:0};b.players++;b.majorUSD+=pay.majorUSD;}
  if(!guaranteed&&pay.majorUSD>0){
   const grade=s.personnel.players[id]!.gradeLog?.find(r=>r[0]===a.year)?.[1],arb=s.annualBook.arbitration[id]?.find(r=>r.year===a.year),rate=Math.max(...employed.map(r=>r.majorUSD));
   if(grade===undefined&&arb)unattributedControlledPlayers++;
   else {const raw=arb?negotiationBase(grade!,'arbitration',Math.min(arb.yearIndex,arb.superTwo?3:2),arb.superTwo):780000;if(rate>raw){controlledFloorPlayers++;controlledAboveC1USD+=pay.majorUSD*(rate-raw)/rate}}
  }
  if(guaranteed){const service=s.personnel.careers[id]!.service.filter(r=>r.year<a.year),estimated=service.filter(r=>r.basis==='bootstrapEstimate').reduce((n,r)=>n+r.days,0),recorded=service.filter(r=>r.basis==='recorded').reduce((n,r)=>n+r.days,0);
   if(estimated>0)withBootstrap++;if(estimated>0&&recorded<6*172){dependsOnBootstrap++;dependentMajorUSD+=pay.majorUSD;}
  }
 }
 return {year:a.year,totalMajorUSD:round(Object.values(a.payrollReceipt.clubs).reduce((n,c)=>n+c.majorUSD,0)),averageMajorUSD:round(Object.values(a.payrollReceipt.clubs).reduce((n,c)=>n+c.majorUSD,0)/30),groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{...v,majorUSD:round(v.majorUSD),minorUSD:round(v.minorUSD)}])),majorRates,controlledFloorPlayers,controlledAboveC1USD:round(controlledAboveC1USD),unattributedControlledPlayers,guaranteedWithBootstrap:withBootstrap,guaranteedBelowSixRecordedSeasons:dependsOnBootstrap,majorUSDForBelowSixRecordedSeasons:round(dependentMajorUSD)};
});
const finances=(s.budget?.actuals??[]).map(a=>{
 const rows=Object.values(a.clubs),cash=rows.map(c=>c.closingCashUSD);
 return {year:a.year,clubs:rows.length,averageClosingCashUSD:round(cash.reduce((n,c)=>n+c,0)/cash.length),minimumClosingCashUSD:Math.min(...cash),negativeCashClubs:rows.filter(c=>c.closingCashUSD<0).map(c=>({club:c.clubId,cashUSD:c.closingCashUSD})),taxPayingClubs:Object.values(a.cbt).filter(c=>c.tax.total>0).length,totalCBTUSD:Object.values(a.cbt).reduce((n,c)=>n+c.tax.total,0)};
});
const sourceUnchanged=createHash('sha256').update(fs.readFileSync(path)).digest('hex')===sourceSHA256;
if(!sourceUnchanged)throw new Error('Source checkpoint changed during audit');
const report={source:path,sourceSHA256,sourceUnchanged,scope:'Recorded cash and contract evidence; no causal counterfactual or policy change',seasons,finances};
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({salary:seasons.at(-1),finance:finances.at(-1),sourceUnchanged}));
