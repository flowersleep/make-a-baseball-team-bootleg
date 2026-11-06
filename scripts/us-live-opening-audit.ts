/** Approved R-camp on an isolated copy. Automated user choices are the source
 * roster proposal for this audit only; no personal or production save is edited. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import {advanceUSWinterAction,nextUSWinterEvent,type USWinterAction} from '../src/leagues/us/winter-actions';
import {pendingUSMarketRosterJobs} from '../src/leagues/us/live-market-waivers';
import type {USGameState} from '../src/leagues/us/state';
import {keepValue} from '../src/league/players';
import {submitUSOffseasonMinorOffer} from '../src/leagues/us/offseason-session';
import {usMinorFAOfferFits} from '../src/leagues/us/minor-free-agency';
import {MINOR_WEEKLY_USD_2026} from '../src/leagues/us/minor-contracts';
import {usRevisableOpeningClubs} from '../src/leagues/us/opening-roster-session';
const ref=process.env.US_OPENING_SOURCE_ROOT?{root:path.resolve(process.env.US_OPENING_SOURCE_ROOT)}:JSON.parse(await fs.readFile('../audits/us-daily-market.json','utf8')),slot=process.env.US_OPENING_SOURCE_SLOT??'daily-market',source=path.join(ref.root,slot+'.mbtsave'),hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash(),input=createSaveFiles(ref.root);
let s=parseSaveValue(decodeJSONParts(await input.readParts(slot) as unknown as JSONParts)).snapshot!.state as USGameState;
const root=path.resolve(`../audits/us-live-opening-${Date.now()}`),store=createSaveFiles(root),steps:unknown[]=[];await fs.mkdir(root,{recursive:true});let failure:unknown=null,stop='limit';
try{
 for(let i=0;i<240&&s.phase==='offseason';i++){
  const market=s.offseason.minorMarket!,personnel=s.personnel;
  if(!market.closed&&s.personnel.rights[s.userClub]!.length<175&&!Object.values(market.talks).some(t=>!t.signed&&!t.unsigned&&t.offers[s.userClub])){
   for(const id of market.order.filter(id=>!market.talks[id]!.signed&&!market.talks[id]!.unsigned).sort((a,b)=>keepValue(personnel.players[b]!,2027)-keepValue(personnel.players[a]!,2027)||a.localeCompare(b,'en'))){
    const t=market.talks[id]!,level=t.targetLevels[s.userClub]!,offer={...t.price,level,weeklyUSD:Math.min(8400,MINOR_WEEKLY_USD_2026[level]*2)};
    if(!usMinorFAOfferFits(market,id,s.userClub,offer))continue;
    s={...s,offseason:submitUSOffseasonMinorOffer(s.offseason,id,offer)};steps.push({date:s.date,auditOnlyUserMinorOffer:{id,offer}});break;
   }
  }
  const w=s.winter!,o=w.opening,jobs=pendingUSMarketRosterJobs(s);let action:USWinterAction;
  if(jobs.some(j=>!['waivers','rule5Hold'].includes(j.stage))){stop='required-roster-procedure';break;}
  if(!o&&Object.values(s.personnel.rights).every(ids=>ids.length===175)&&!jobs.length)action={type:'winter',command:'prepareOpening'};
  else if(o?.stage==='review')action={type:'winter',command:'openingRoster',ids:o.plans[s.userClub]!.organizations.MLB};
  else if(o?.stage==='ready'&&!w.marketBlocks?.length)action={type:'winter',command:'openSeason'};
  else if(usRevisableOpeningClubs(s).includes(s.userClub))action={type:'winter',command:'reviseOpening'};
  else {const event=nextUSWinterEvent(s);if(!event){stop='no-next-event';break;}action={type:'winter',command:'advance'};}
  const row={date:s.date,action,event:action.command==='advance'?nextUSWinterEvent(s):undefined};steps.push(row);console.log(JSON.stringify(row));
  const next=advanceUSWinterAction(s,action),errors:string[]=[];assert.ok(validUSGameState(next,e=>errors.push(String(e))),JSON.stringify(errors));s=next;
 }
 if(s.phase==='regular'||s.phase==='preparation')stop='opened';
}catch(e){failure={message:String(e instanceof Error?e.stack:e),details:(e as {details?:unknown}).details};stop='failed';}
await store.writeParts('opening-latest',encodeJSONParts(makeUSSave(s)));const loaded=parseSaveValue(decodeJSONParts(await store.readParts('opening-latest') as unknown as JSONParts)).snapshot!.state as USGameState;assert.equal(loaded.phase,s.phase);assert.equal(loaded.date,s.date);assert.equal(await hash(),before);
const report={checkedAt:new Date().toISOString(),root,sourceRoot:ref.root,sourceSha256:before,sourceUnchanged:true,automatedUserChoices:'Source-proposed roster and explicit logged Minor offers at twice level minimum, isolated audit only',passed:!failure,stop,phase:s.phase,date:s.date,steps,failure,...(s.phase==='offseason'?{opening:s.winter?.opening,jobs:pendingUSMarketRosterJobs(s),counts:Object.fromEntries(Object.entries(s.personnel.rights).map(([c,ids])=>[c,ids.length]))}:{}),fullSeasonClaim:false};await fs.writeFile('../audits/us-live-opening.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:!failure,stop,date:s.date,phase:s.phase,root,failure}));if(failure)process.exitCode=1;
