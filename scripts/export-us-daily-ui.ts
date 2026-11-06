/** A presentation fixture only; the full native checkpoint remains untouched. */
import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
const ref=JSON.parse(await fs.readFile('../audits/us-daily-market.json','utf8')),store=createSaveFiles(ref.root);
const s=parseSaveValue(decodeJSONParts(await store.readParts('daily-market') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
const ids=new Set([...s.offseason.market!.order,...s.offseason.minorMarket!.order,...Object.values(s.personnel.rights).flat()]);
const ui={...s,personnel:{...s.personnel,players:Object.fromEntries([...ids].map(id=>[id,s.personnel.players[id]]))},records:{...s.records,archives:[],completedSeasons:[],budget:{...s.records.budget!,forecasts:[],winters:[],actuals:[]}}};
await fs.writeFile('../audits/us-daily-ui-state.json',JSON.stringify(ui));console.log(JSON.stringify({date:s.date,scope:'component-only',players:ids.size}));
