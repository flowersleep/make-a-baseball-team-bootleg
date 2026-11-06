import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-flow.json','utf8')),store=createSaveFiles(receipt.root);
let s=parseSaveValue(decodeJSONParts(await store.readParts('winter-flow') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
for(let n=0;n<10;n++){
 const e=nextUSWinterEvent(s);if(e?.kind==='waivers'&&e.date===s.date)break;
 s=advanceUSWinterAction(s,{type:'winter',command:'advance'}) as typeof s;
}
if(nextUSWinterEvent(s)?.kind!=='waivers')throw Error('No actual waiver notice view');
const ui={...s,records:{...s.records,archives:[],completedSeasons:[],budget:{...s.records.budget!,forecasts:[],winters:[],actuals:[]}}};
await fs.writeFile('../audits/us-winter-ui-state.json',JSON.stringify(ui));console.log(JSON.stringify({date:s.date,componentViewOnly:true}));
