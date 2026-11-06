/** Exercise S-current against an isolated read of the actual budget blocker. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {prepareUSSeptemberSelections} from '../src/leagues/us/september-selection';
import type {USPlayingState} from '../src/leagues/us/state';
const ref=JSON.parse(await fs.readFile('../audits/us-live-full-season.json','utf8')),file=path.join(ref.root,'season-latest.mbtsave');
const hashFile=async()=>createHash('sha256').update(await fs.readFile(file)).digest('hex'),sourceHash=await hashFile();
const state=parseSaveValue(decodeJSONParts(await createSaveFiles(ref.root).readParts('season-latest') as unknown as JSONParts)).snapshot!.state as USPlayingState;
const hashState=()=>createHash('sha256').update(JSON.stringify(state)).digest('hex'),before=hashState(),started=performance.now(),ready=prepareUSSeptemberSelections(state),elapsedMs=Math.round(performance.now()-started);
const report={checkedAt:new Date().toISOString(),source:ref.root,sourceHash,sourceUnchanged:sourceHash===await hashFile(),date:state.date,games:state.season.next,ready,elapsedMs,stateUnchanged:before===hashState(),pendingQuestion:'septemberMandatoryPayroll',policyChanged:false};
const output=process.argv[2]??'../audits/us-september-selection.json';
await fs.writeFile(output,JSON.stringify(report,null,2),process.argv[2]?{flag:'wx'}:{});console.log(JSON.stringify(report));if(ready||!report.stateUnchanged||!report.sourceUnchanged)process.exitCode=1;
