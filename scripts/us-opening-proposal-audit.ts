/** Hypothetical calendar comparison. Does not adopt a policy or write any game save. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {validUSGameState} from '../src/leagues/us/save-check';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
import {usOpeningAssignmentsBegin} from '../src/leagues/us/opening-calendar';
import {pendingUSMarketRosterJobs} from '../src/leagues/us/live-market-waivers';
import {proposeUSOpeningRoster} from '../src/leagues/us/opening-roster-plan';
import type {USGameState} from '../src/leagues/us/state';
const lead=Number(process.argv[2]);assert.ok(lead===15||lead===33,'Pass an explicit hypothetical15 or33; there is no default policy.');
const ref=JSON.parse(await fs.readFile('../audits/us-market-complete.json','utf8')),source=path.join(ref.root,'winter-complete.mbtsave'),hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash();
const store=createSaveFiles(ref.root);let s=parseSaveValue(decodeJSONParts(await store.readParts('winter-complete') as unknown as JSONParts)).snapshot!.state as USGameState;
assert.equal(s.phase,'offseason');s.setup.openingRosterLeadDays=lead;
const events:unknown[]=[];let status='limit',failure:unknown=null;
try{
 for(let i=0;i<70&&s.phase==='offseason';i++){
  const o=s.winter?.opening,jobs=pendingUSMarketRosterJobs(s),waiting=Object.values(o?.notices??{}).some(n=>!n.response);
  if(o?.blocked.length&&!waiting&&!jobs.length||jobs.some(j=>['refused','assignmentConsent'].includes(j.stage))){status='rosterDecisionNeeded';break;}
  const action=!o?{type:'winter' as const,command:'prepareOpening' as const}:o.stage==='review'?{type:'winter' as const,command:'openingRoster' as const,ids:o.plans[s.userClub]!.organizations.MLB}:o.stage==='ready'?{type:'winter' as const,command:'openSeason' as const}:{type:'winter' as const,command:'advance' as const};
  if(action.command==='advance'&&!nextUSWinterEvent(s)){status='waiting';break;}
  const oldEvents:number=s.winter!.transactions.events.filter(e=>e.requestId.startsWith('opening')).length,begin:string=usOpeningAssignmentsBegin(s)!;
  const row={date:s.date,action:action.command,next:nextUSWinterEvent(s)};events.push(row);console.log(JSON.stringify(row));
  s=advanceUSWinterAction(s,action);const diagnostics:string[]=[];
  assert.ok(validUSGameState(s,e=>diagnostics.push(String(e))),JSON.stringify(diagnostics));
  if(s.phase==='offseason'&&s.date<begin)assert.equal(s.winter!.transactions.events.filter(e=>e.requestId.startsWith('opening')).length,oldEvents,'An opening assignment ran before the test calendar start.');
 }
 if(s.phase!=='offseason')status='openedInHypotheticalBranch';
}catch(e){status='error';failure={message:String(e instanceof Error?e.stack:e),details:(e as {details?:unknown}).details};}
assert.equal(await hash(),before,'Source native save changed');
const reviewProposals=s.phase==='offseason'?s.clubs.map(club=>{try{const plan=proposeUSOpeningRoster(s as Extract<USGameState,{phase:'offseason'}>,club.id);return {clubId:club.id,ready:true,levels:Object.fromEntries(Object.entries(plan.organizations).map(([level,ids])=>[level,ids.length]))};}catch(e){return {clubId:club.id,ready:false,message:String(e),details:(e as {details?:unknown}).details};}}):[];
const report={checkedAt:new Date().toISOString(),hypotheticalCalendarOnly:true,policyAdopted:false,nativeSaveUnchanged:true,sourceSha256:before,testLeadDays:lead,status,date:s.date,phase:s.phase,events,failure,reviewProposals,...(s.phase==='offseason'?{blocked:s.winter?.opening?.blocked,jobs:pendingUSMarketRosterJobs(s).map(j=>({id:j.id,stage:j.stage,clubId:j.clubId})),notices:Object.keys(s.winter?.opening?.notices??{}).length,transactionCount:s.winter!.transactions.events.length,rosters:Object.fromEntries(s.clubs.map(c=>[c.id,{owned:s.personnel.rights[c.id]!.length,assigned:Object.values(s.winter!.organizations[c.id]!).flat().length}]))}:{}),completedSeasonClaim:false};
await fs.writeFile(`../audits/us-opening-proposal-${lead}.json`,JSON.stringify(report,null,2));console.log(JSON.stringify({status,lead,date:s.date,events:events.length,failure}));
if(failure)process.exitCode=1;
