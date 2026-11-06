import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
import {pendingUSMarketRosterJobs} from '../src/leagues/us/live-market-waivers';
const receipt=JSON.parse(await fs.readFile('../audits/us-market-complete.json','utf8')),store=createSaveFiles(receipt.root);
let s=parseSaveValue(decodeJSONParts(await store.readParts(process.argv[2]??'winter-complete') as unknown as JSONParts)).snapshot!.state as USGameState,lastValid=s,error:string|undefined;
const events:unknown[]=[];
try{
 for(let i=0;i<100&&s.phase==='offseason';i++){
  const o=s.winter?.opening,action=!o?{type:'winter' as const,command:'prepareOpening' as const}:o.stage==='review'?{type:'winter' as const,command:'openingRoster' as const,ids:o.plans[s.userClub]!.organizations.MLB}:o.stage==='ready'?{type:'winter' as const,command:'openSeason' as const}:{type:'winter' as const,command:'advance' as const};
  if(o?.blocked.length||pendingUSMarketRosterJobs(s).some(j=>['refused','assignmentConsent'].includes(j.stage)))throw Object.assign(Error('Opening requires a saved roster decision'),{details:{blocked:o?.blocked,jobs:pendingUSMarketRosterJobs(s).filter(j=>j.stage!=='waivers')}});
  const event={date:s.date,action:action.command,event:nextUSWinterEvent(s),stage:o?.stage};events.push(event);console.log(JSON.stringify(event));
  const before=s;s=advanceUSWinterAction(s,action);const diagnostics:string[]=[];
  if(!validUSGameState(s as unknown,e=>diagnostics.push(String(e instanceof Error?e.stack:e))))throw Object.assign(Error('Invalid opening save'),{details:diagnostics});
  if(JSON.stringify({phase:before.phase,date:before.date,opening:before.winter?.opening,transactions:before.winter?.transactions.events.length})===JSON.stringify({phase:s.phase,date:s.date,opening:s.winter?.opening,transactions:s.winter?.transactions.events.length}))throw Error('Opening did not progress');
  lastValid=s;
 }
 if(!('season' in s))throw Error('Opening did not reach the season');
}catch(e){error=String(e instanceof Error?e.stack:e);console.error(error,(e as {details?:unknown}).details);await fs.writeFile('../audits/us-opening-failure.json',JSON.stringify({error,details:(e as {details?:unknown}).details},null,2));}
await store.writeParts(error?'opening-last-valid':'season-opened',encodeJSONParts(makeUSSave(lastValid)));
const report={root:receipt.root,error,date:s.date,phase:s.phase,events,rosters:Object.fromEntries(s.clubs.map(c=>[c.id,'personnel'in s?s.personnel.rights[c.id]!.length:0])),ready:'season'in s,reviewAction:'audit only: accepted source proposal; production user must review'};
await fs.writeFile('../audits/us-opening-flow.json',JSON.stringify(report,null,2));console.log(JSON.stringify({error,date:s.date,phase:s.phase,events:events.length}));if(error)process.exitCode=1;
