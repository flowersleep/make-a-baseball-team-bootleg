/** Read-only real-checkpoint transport comparison; no synthetic history or
 * alternate simulation rules. The worker still computes with complete records. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import type {USGameState} from '../src/leagues/us/state';
import {advanceUSProgression} from '../src/leagues/us/progression';
import {packUSWorkerState,unpackUSWorkerState} from '../src/leagues/us/worker-state-transfer';
import {validUSGameState} from '../src/leagues/us/save-check';
const [sourceArg,outArg]=process.argv.slice(2);if(!sourceArg||!outArg)throw new Error('Pass source native checkpoint and a new output JSON');
const source=path.resolve(sourceArg),out=path.resolve(outArg),fileHash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await fileHash();
const value=parseSaveValue(decodeJSONParts(await createSaveFiles(path.dirname(source)).readParts(path.basename(source,'.mbtsave')) as unknown as JSONParts));
const state=value.snapshot!.state as USGameState;assert.equal(state.phase,'offseason');
function digest(v:unknown){const parts=encodeJSONParts(v).parts,h=createHash('sha256');let bytes=0;for(const p of parts){const n=Buffer.byteLength(p);bytes+=n;h.update(String(n));h.update(':');h.update(p);}return {bytes,sha256:h.digest('hex')};}
const inputDigest=digest(state),workerSource=structuredClone(state);
const next=advanceUSProgression(workerSource,{type:'winter',command:'advance'}),packet=packUSWorkerState(workerSource,next),full=digest(next),wire=digest(packet);
const restored=unpackUSWorkerState(state,structuredClone(packet)),restoredDigest=digest(restored);
assert.equal(restoredDigest.sha256,full.sha256);assert.equal(digest(state).sha256,inputDigest.sha256);assert.equal(digest(workerSource).sha256,inputDigest.sha256);assert(validUSGameState(restored));assert.equal(await fileHash(),before);
const receipt={checkedAt:new Date().toISOString(),passed:true,source,sourceSHA256:before,sourceUnchanged:true,from:state.date,to:restored.date,fullState:full,wirePacket:wire,restoredState:restoredDigest,wireReduction:1-wire.bytes/full.bytes,sharedArchiveReceipts:Object.values(packet.archiveRefs??{}).reduce((n,refs)=>n+Object.keys(refs).length,0),fullSubsequentSeasonComplete:false};
await fs.writeFile(out,JSON.stringify(receipt,null,2),{flag:'wx'});console.log(JSON.stringify(receipt));
