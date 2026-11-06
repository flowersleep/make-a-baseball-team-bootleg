/** Real saved states, reduced only for a presentation/action-routing audit. */
import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction} from '../src/leagues/us/winter-actions';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-recruitment.json','utf8')),store=createSaveFiles(receipt.root);
for(const [mode,slot] of [['selection','rule5-user-turn'],['filing','rule5-before-filing']] as const){
 let s=parseSaveValue(decodeJSONParts(await store.readParts(slot) as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
 if(mode==='filing')s=advanceUSWinterAction(s,{type:'winter',command:'advance'}) as typeof s;
 if(!s.winter?.rule5)throw Error('Missing Rule5 view');
 const ui={...s,records:{...s.records,archives:[],completedSeasons:[],budget:{...s.records.budget!,forecasts:[],winters:[],actuals:[]}}};
 await fs.writeFile(`../audits/us-rule5-ui-${mode}.json`,JSON.stringify(ui));console.log(JSON.stringify({mode,date:s.date,stage:s.winter.rule5.stage}));
}
