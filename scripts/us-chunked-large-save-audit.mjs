/** Isolated synthetic storage stress only. No installed user's saves are touched. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {constants} from 'node:buffer';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {encodeJSONParts,decodeJSONParts} from '../desktop/json-parts.mjs';
const root=path.resolve('../audits/us-chunked-save-'+Date.now()),store=createSaveFiles(root),chunk='x'.repeat(16*1024*1024),count=Math.ceil(constants.MAX_STRING_LENGTH/chunk.length)+1;
const source={seed:'synthetic-beyond-string-limit',savedAt:new Date().toISOString(),snapshot:{rows:Array.from({length:count},(_,i)=>({i,text:chunk}))}};
const started=Date.now(),parts=encodeJSONParts(source);assert.ok(parts.parts.reduce((n,p)=>n+p.length,0)>constants.MAX_STRING_LENGTH);
await store.writeParts('auto',parts);await store.copy('auto','backup');
const restored=decodeJSONParts(await createSaveFiles(root).readParts('auto'));assert.equal(restored.seed,source.seed);assert.equal(restored.snapshot.rows.length,count);
for(const [i,row] of restored.snapshot.rows.entries()){assert.equal(row.i,i);assert.equal(row.text,chunk)}
const bytes=await fs.readFile(path.join(root,'auto.mbtsave')),backup=await fs.readFile(path.join(root,'backup.mbtsave'));assert.deepEqual(bytes,backup);
const report={passed:true,syntheticStorageOnly:true,uncompressedCharacters:parts.parts.reduce((n,p)=>n+p.length,0),runtimeStringLimit:constants.MAX_STRING_LENGTH,parts:parts.parts.length,packedBytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),elapsedSeconds:(Date.now()-started)/1000,root};
await fs.writeFile(path.resolve('../audits/us-chunked-large-save.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
