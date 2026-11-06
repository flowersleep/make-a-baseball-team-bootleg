import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
import {pendingUSMarketRosterJobs} from '../src/leagues/us/live-market-waivers';
import {advanceUSLiveMarketRound} from '../src/leagues/us/live-market-round';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-flow.json','utf8')),store=createSaveFiles(receipt.root);
let s=parseSaveValue(decodeJSONParts(await store.readParts('winter-flow') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
const events:unknown[]=[];
for(let n=0;n<30;n++){
 const event=nextUSWinterEvent(s),jobs=pendingUSMarketRosterJobs(s);events.push({date:s.date,event,jobs:jobs.map(j=>({id:j.id,stage:j.stage})),blocks:s.winter!.marketBlocks});console.log(JSON.stringify(events.at(-1)));
 if(!event||s.date>'2026-11-21'&&!jobs.length||jobs.some(j=>!['waivers','complete'].includes(j.stage)))break;
 if(s.date==='2026-11-20'&&event.kind==='waivers'){
  // Component presentation only: omit immutable historical archives, never
  // store this reduced view as a playable game or a native save slot.
  const ui={...s,records:{...s.records,archives:[],completedSeasons:[],budget:{...s.records.budget!,forecasts:[],winters:[],actuals:[]}}};
  await fs.writeFile('../audits/us-winter-ui-state.json',JSON.stringify(ui));
 }
 if(event.kind==='marketRound'&&s.date===event.date&&s.date==='2026-11-20'){
  await store.writeParts('winter-waivers-before-market',encodeJSONParts(makeUSSave(s)));
  s=advanceUSLiveMarketRound(s,status=>console.log(JSON.stringify({market:status})));
 }else s=advanceUSWinterAction(s,{type:'winter',command:'advance'}) as typeof s;
 makeUSSave(s);
}
await store.writeParts('winter-waivers',encodeJSONParts(makeUSSave(s)));
const report={date:s.date,events,jobs:s.winter!.rosterJobs,transfers:s.records.budget!.cash.transfers??[],root:receipt.root};await fs.writeFile('../audits/us-waiver-flow.json',JSON.stringify(report,null,2));console.log(JSON.stringify({date:s.date,jobs:Object.values(s.winter!.rosterJobs??{}).map(j=>({id:j.id,stage:j.stage,decision:j.playerDecision?.decision}))}));
