/** Read-only compatibility audit of dedicated production test checkpoints. */
import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {validUSGameState} from '../src/leagues/us/save-check';
const reference=JSON.parse(await fs.readFile('../audits/us-market-complete.json','utf8')),store=createSaveFiles(reference.root),rows=[];
for(const slot of ['auto','winter-settled','winter-complete']){
 const value=decodeJSONParts(await store.readParts(slot) as unknown as JSONParts),s=parseSaveValue(value).snapshot!.state;
 const diagnostics:string[]=[];if(!validUSGameState(s,e=>diagnostics.push(String(e))))throw Object.assign(Error('Checkpoint validation failed: '+slot),{diagnostics});
 const row={slot,phase:s.phase,date:s.date,year:s.year,players:'personnel'in s?Object.keys(s.personnel.players).length:0,valid:true};rows.push(row);console.log(JSON.stringify(row));
}
await fs.writeFile('../audits/us-resume-validation.json',JSON.stringify({checkedAt:new Date().toISOString(),readOnly:true,root:reference.root,rows,passed:true},null,2));
