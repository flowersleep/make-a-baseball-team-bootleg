import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSWinterAction,nextUSWinterEvent} from '../src/leagues/us/winter-actions';
const receipt=JSON.parse(await fs.readFile('../audits/us-winter-flow.json','utf8')),store=createSaveFiles(receipt.root);
let s=parseSaveValue(decodeJSONParts(await store.readParts(process.argv[2]??'winter-flow') as unknown as JSONParts)).snapshot!.state as USGameState;
if(s.phase!=='offseason'||nextUSWinterEvent(s)?.kind!=='yearSettlement')throw Error('Expected year settlement');
while(!s.winter!.events.some(e=>e.kind==='yearSettlement')){
 s=advanceUSWinterAction(s,{type:'winter',command:'advance'}) as typeof s;
 makeUSSave(s);console.log(JSON.stringify({date:s.date,settled:s.winter!.events.some(e=>e.kind==='yearSettlement')}));
}
await store.writeParts('winter-settled',encodeJSONParts(makeUSSave(s)));
const report={date:s.date,phase:s.phase,payroll:s.records.completedSeasons!.find(r=>r.year===s.year)!.payrollReceipt,clubs:s.records.budget!.actuals!.find(r=>r.year===s.year)!.clubs,root:receipt.root};
await fs.writeFile('../audits/us-year-settlement.json',JSON.stringify(report,null,2));console.log(JSON.stringify({date:s.date,clubs:Object.keys(report.clubs).length,complete:report.payroll?.complete}));
