/** Read the completed production winter; write only an isolated FA-D audit save. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
import {pendingUSMarketRosterJobs} from '../src/leagues/us/live-market-waivers';
import type {USGameState} from '../src/leagues/us/state';
const resume=process.argv[2]==='resume',until=process.argv[3]??'2027-02-10';
const ref=JSON.parse(await fs.readFile(resume?'../audits/us-daily-market.json':'../audits/us-market-complete.json','utf8'));if(process.argv[4])ref.root=path.resolve(process.argv[4]);
const slot=resume?'daily-market':'winter-complete',source=path.join(ref.root,`${slot}.mbtsave`);
const hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash();
const original=createSaveFiles(ref.root),root=path.resolve(`../audits/us-daily-market-${Date.now()}`),store=createSaveFiles(root);await fs.mkdir(root,{recursive:true});
let s=parseSaveValue(decodeJSONParts(await original.readParts(slot) as unknown as JSONParts)).snapshot!.state as USGameState;
assert.equal(s.phase,'offseason');const initialPlayers=Object.keys((s as Extract<USGameState,{phase:'offseason'}>).personnel.players).length;
const events:unknown[]=[];let failure:unknown=null;
try{
 for(let i=0;i<100&&s.phase==='offseason';i++){
  const jobs=pendingUSMarketRosterJobs(s);if(jobs.some(j=>!['waivers','rule5Hold'].includes(j.stage)))break;
  const event=nextUSWinterEvent(s);assert.ok(event);if(event.date>until)break;
  const playerCount:number=Object.keys(s.personnel.players).length,row={date:s.date,event};events.push(row);console.log(JSON.stringify(row));
  s=advanceUSWinterAction(s,{type:'winter',command:'advance'});
  const diagnostics:string[]=[];assert.ok(validUSGameState(s,e=>diagnostics.push(String(e))),JSON.stringify(diagnostics));
  assert.ok('personnel' in s);if(event.kind==='marketRound'||event.kind==='dailyMarketOpening')assert.equal(Object.keys(s.personnel.players).length,playerCount,'FA negotiation generated a new player');
 }
 assert.equal(s.phase,'offseason');assert.ok(s.winter?.completedMarket);
 await store.writeParts('daily-market',encodeJSONParts(makeUSSave(s)));
 const restored=parseSaveValue(decodeJSONParts(await store.readParts('daily-market') as unknown as JSONParts)).snapshot!.state as typeof s;
 assert.equal(restored.date,s.date);assert.deepEqual(restored.offseason,s.offseason);
}catch(e){failure={message:String(e instanceof Error?e.stack:e),details:(e as {details?:unknown}).details};}
assert.equal(await hash(),before);
const report={checkedAt:new Date().toISOString(),root,sourceRoot:ref.root,sourceSlot:slot,sourceSha256:before,sourceUnchanged:true,passed:!failure,date:s.date,events,failure,initialPlayers,...(s.phase==='offseason'?{stage:s.offseason.stage,major:s.offseason.market?.continuation,minor:s.offseason.minorMarket?.continuation,round:s.offseason.market?.round,signings:[...Object.values(s.offseason.market?.talks??{}),...Object.values(s.offseason.minorMarket?.talks??{})].filter(t=>t.signed&&t.signed.date>'2027-02-02').map(t=>({id:t.id,...t.signed})),blocks:s.winter?.marketBlocks,jobs:pendingUSMarketRosterJobs(s).map(j=>({id:j.id,stage:j.stage}))}:{}),completedSeasonClaim:false};
await fs.writeFile('../audits/us-daily-market.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:!failure,date:s.date,root,failure}));if(failure)process.exitCode=1;
