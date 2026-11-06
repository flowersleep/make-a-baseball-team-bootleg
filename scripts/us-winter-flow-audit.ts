import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
import {chooseExpansionOrder,automaticProtection,nextExpansionClub,availableExpansionPlayers} from '../src/leagues/us/expansion-session';
import {pickUSLiveExpansion,completeUSLiveExpansion} from '../src/leagues/us/live-expansion';
import {keepValue} from '../src/league/players';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-recruitment.json','utf8')),store=createSaveFiles(receipt.root);
let s=parseSaveValue(decodeJSONParts(await store.readParts('winter-market') as unknown as JSONParts)).snapshot!.state as USGameState;
const events:unknown[]=[];
for(let n=0;n<140;n++){
 if(s.phase==='offseason'){
  const e=nextUSWinterEvent(s);events.push({date:s.date,event:e});console.log(JSON.stringify(events.at(-1)));
  if(!e||e.kind==='yearSettlement'||s.winter?.marketBlocks?.length)break;
  s=advanceUSWinterAction(s,{type:'winter',command:'advance'});
 }else if(s.phase==='expansion'){
  if(!s.expansion.orderChoice)s={...s,expansion:chooseExpansionOrder(s.expansion,s.expansion.coinWinner,'first')};
  if(s.expansion.draft.phase==='protection')s={...s,expansion:automaticProtection(s.expansion,s.personnel)};
  if(s.expansion.draft.phase==='picking'){
   const personnel=s.personnel,year=s.expansion.year,p=availableExpansionPlayers(s.expansion).sort((a,b)=>keepValue(personnel.players[b.id]!,year)-keepValue(personnel.players[a.id]!,year)||a.id.localeCompare(b.id,'en'))[0]!;
   s=pickUSLiveExpansion(s,nextExpansionClub(s.expansion)!,p.id);
  }
  if(s.expansion.draft.phase==='complete')s=completeUSLiveExpansion(s);
 }else throw Error('Unexpected phase');
 // Native validation after every transition, including individual expansion picks.
 makeUSSave(s);
}
await store.writeParts('winter-flow',encodeJSONParts(makeUSSave(s)));
const report={date:s.date,phase:s.phase,blocks:s.winter?.marketBlocks??[],expansionCompleted:!!s.records?.expansionCompleted,events,root:receipt.root};
await fs.writeFile('../audits/us-winter-flow.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
