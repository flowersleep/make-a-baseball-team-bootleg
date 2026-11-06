/** Compare complete native saves; only the wall-clock savedAt is excluded.
 * Chunked canonical output avoids V8's maximum single-string size. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts} from '../desktop/json-parts.mjs';
const [beforeArg,afterArg,outputArg]=process.argv.slice(2);
if(!beforeArg||!afterArg||!outputArg)throw new Error('Pass two native saves and a new receipt path');
const fileHash=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex');
async function inspect(arg){
 const file=path.resolve(arg),sourceSHA256=await fileHash(file);
 const save=decodeJSONParts(await createSaveFiles(path.dirname(file)).readParts(path.basename(file,'.mbtsave')));
 const savedAt=save.savedAt;save.savedAt='2000-01-01T00:00:00.000Z';
 const parts=encodeJSONParts(save),hash=createHash('sha256');
 for(const part of parts.parts??parts){hash.update(String(Buffer.byteLength(part)));hash.update(':');hash.update(part);}
 assert.equal(await fileHash(file),sourceSHA256);
 return {file,sourceSHA256,savedAt,normalizedSHA256:hash.digest('hex'),date:save.snapshot?.state?.date,phase:save.snapshot?.state?.phase,sourceUnchanged:true};
}
const before=await inspect(beforeArg),after=await inspect(afterArg);
const report={checkedAt:new Date().toISOString(),passed:before.normalizedSHA256===after.normalizedSHA256,excludedFields:['savedAt'],before,after};
await fs.writeFile(path.resolve(outputArg),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));assert.equal(report.passed,true,'Entire saved state must remain identical');
