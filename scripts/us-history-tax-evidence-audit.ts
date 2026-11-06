/** Read-only replay of archived historical CBT from dated UPC/payroll evidence.
 * Existing assessments and cash remain authoritative and are never rewritten. */
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {historicalUSCBT} from '../src/leagues/us/historical-finance';
import {settleUSPayroll,type USPayrollLedger} from '../src/leagues/us/payroll-ledger';
import {createUSPayrollClubCalendars} from '../src/leagues/us/payroll-calendars';
import type {USHistoryCheckpoint} from '../src/leagues/us/historical-initializer';
import type {USDContract,USPersonnel} from '../src/leagues/us/personnel';
import type {USSeason} from '../src/leagues/us/season';
import type {USCBTClubReceipt} from '../src/leagues/us/cbt-accounting';
import assert from 'node:assert/strict';

const source=process.argv[2],target=process.argv[3];
if(!source||!target||source===target)throw new Error('Pass a saved history JSON and separate report path');
const input=fs.readFileSync(source),sourceSHA256=createHash('sha256').update(input).digest('hex');
const state=JSON.parse(input.toString('utf8')) as USHistoryCheckpoint;
const totals=(r:USCBTClubReceipt)=>{const {contractValues,...other}=r;return other;};
const summaries=[];
for(const a of state.archives){
 const assessed=state.budget?.actuals?.find(r=>r.year===a.year);assert(assessed);
 const ended=a.postseason.scores.at(-1)!.date,evidence=a.payroll.contractEvidence;assert(evidence,'Missing dated UPC evidence');
 const cut=<T extends {from:string;through:string}>(rows:T[])=>rows.filter(r=>r.from<=ended).map(r=>({...r,through:r.through>ended?ended:r.through}));
 const ledger:USPayrollLedger={...a.payroll,through:ended,players:Object.fromEntries(Object.entries(a.payroll.players).flatMap(([id,rows])=>{const clipped=cut(rows);return clipped.length?[[id,clipped]]:[];})),payments:a.payroll.payments.filter(p=>p.date<=ended),contractEvidence:{...evidence,through:ended,players:Object.fromEntries(Object.entries(evidence.players).flatMap(([id,rows])=>{const clipped=cut(rows);return clipped.length?[[id,clipped]]:[];}))}};
 if(a.payroll.preRosterPay)ledger.preRosterPay=Object.fromEntries(Object.entries(a.payroll.preRosterPay).filter(([,r])=>r.from<=ended).map(([id,r])=>[id,{...r,through:r.through>ended?ended:r.through}]));
 const dates=a.regular.filter(g=>g.level==='MLB').map(g=>g.date).sort();
 // Only calendar and historical-tax fields are read in this accounting replay.
 // This projection must never be passed to the gameplay/progression engine.
 const season={year:a.year,clubs:state.clubs,schedule:a.regular,registration:{opening:dates[0]!,closing:dates.at(-1)!},postseason:a.postseason} as unknown as USSeason;
 const calendars=createUSPayrollClubCalendars(season,a.minorPostseason),payroll=settleUSPayroll(ledger,calendars);
 const observedContracts:Record<string,USDContract>=Object.fromEntries(Object.entries(evidence.players).flatMap(([id,rows])=>{
  const c=rows.find(r=>r.from<=ended&&r.through>=ended)?.contract;return c?.kind==='major'?[[id,c]]:[];
 }));
 // Receipt order preserves the original floating-point accumulation order.
 // UPC content still comes only from the independent dated payroll evidence.
 const retainedOrder=state.clubs.flatMap(c=>assessed.cbt[c.id]!.contractValues?.map(v=>v.id)??[]);
 assert.equal(new Set(retainedOrder).size,retainedOrder.length);
 for(const id of retainedOrder)assert(observedContracts[id],`Missing observed UPC ${a.year} ${id}`);
 const contracts=Object.fromEntries([...new Set([...retainedOrder,...Object.keys(observedContracts)])].map(id=>[id,observedContracts[id]!]));
 const frame={...state,year:a.year,season,budget:{...state.budget!,actuals:state.budget!.actuals!.filter(r=>r.year<a.year)}};
 const replay=historicalUSCBT(frame,{contracts} as USPersonnel,payroll);
 let guaranteed=0,split=0,retained=0;
 for(const club of state.clubs){
  const actual:USCBTClubReceipt=replay[club.id]!,prior:USCBTClubReceipt=assessed.cbt[club.id]!;assert.deepEqual(totals(actual),totals(prior),`Tax total mismatch ${a.year} ${club.id}`);
  if(prior.contractValues){assert.deepEqual(actual.contractValues,prior.contractValues,`Retained evidence mismatch ${a.year} ${club.id}`);retained+=prior.contractValues.length;}
  for(const c of actual.contractValues??[]){assert(c.contract);c.valuation?guaranteed++:split++;}
 }
 summaries.push({year:a.year,clubs:state.clubs.length,guaranteed,split,alreadyRetained:retained,totalsIdentical:true});
}
assert(summaries.length>0);assert.equal(createHash('sha256').update(fs.readFileSync(source)).digest('hex'),sourceSHA256);
const report={passed:true,checkedAt:new Date().toISOString(),source,sourceSHA256,sourceUnchanged:true,observedYears:summaries,assessmentsReplayed:summaries.reduce((n,r)=>n+r.clubs,0),fullHistory:state.stage==='complete',fullLiveSeason:false,scope:'Exact historical tax totals and per-contract evidence replay; no reassessment, save migration or cash mutation'};
fs.writeFileSync(target,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
