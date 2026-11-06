/** Real founding-year checkpoint through portable disk storage, isolated from user saves. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {encodeJSONParts,decodeJSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {reviewAllUSContracts} from '../src/leagues/us/contract-review';
import type {USGameState} from '../src/leagues/us/state';
const started=Date.now(),source=parseSaveValue(decodeJSONParts(JSON.parse(await fs.readFile('../audits/us-founding-offseason-save.parts.json','utf8'))));
const root=path.resolve('../audits/us-native-production-'+Date.now()),store=createSaveFiles(root),parts=encodeJSONParts(source);
console.log(JSON.stringify({stage:'encoded',parts:parts.parts.length}));
await store.writeParts('auto',parts);await store.copy('auto','backup');
const restored=parseSaveValue(decodeJSONParts(await createSaveFiles(root).readParts('auto') as unknown as import('../desktop/json-parts.mjs').JSONParts));assert.deepEqual(restored,source);
const s=restored.snapshot!.state as USGameState;if(s.phase!=='offseason')throw Error('Wrong phase');
const reviewed=reviewAllUSContracts(s);assert.equal(Object.keys(reviewed.offseason.decisions).length,reviewed.offseason.plans.length);
const bytes=await fs.readFile(path.join(root,'auto.mbtsave')),report={passed:true,productionData:true,nativeFilesystemOnly:true,year:s.year,phase:s.phase,parts:parts.parts.length,packedBytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),contractDecisions:Object.keys(reviewed.offseason.decisions).length,cpuNonTenders:reviewed.offseason.plans.filter(p=>p.clubId!==s.userClub&&reviewed.offseason.decisions[p.id]?.action==='nonTender').length,elapsedSeconds:(Date.now()-started)/1000,root};
await fs.writeFile('../audits/us-native-production-save.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
