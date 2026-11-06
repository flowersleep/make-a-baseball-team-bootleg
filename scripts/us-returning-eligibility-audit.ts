/** Read-only future eligibility projection, not simulated academic/pro activity. */
import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {assessUSReturningDraftCandidates} from '../src/leagues/us/returning-draft-candidates';
const reference=JSON.parse(await fs.readFile('../audits/us-market-complete.json','utf8')),store=createSaveFiles(reference.root);
const s=parseSaveValue(decodeJSONParts(await store.readParts('winter-complete') as unknown as JSONParts)).snapshot!.state as Extract<USGameState,{phase:'offseason'}>;
const date=`${s.date.slice(0,4)}-07-11`,rows=assessUSReturningDraftCandidates(s.recruitment!,date,new Set(Object.keys(s.records.entries)));
const counts=Object.fromEntries([...new Set(rows.map(r=>r.status))].map(status=>[status,rows.filter(r=>r.status===status).length]));
const receipt={checkedAt:new Date().toISOString(),readOnly:true,notACompletedDraft:true,sourceSlot:'winter-complete',sourceDate:s.date,assessmentDate:date,counts,rows};
await fs.writeFile('../audits/us-returning-eligibility.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify({...receipt,rows:undefined}));
