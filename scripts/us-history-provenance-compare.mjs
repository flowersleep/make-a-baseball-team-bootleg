/** Compare complete history saves without altering either one. Only the two
 * newly recorded contract-origin/assignment fields may be ignored; differences
 * in simulation, money, contracts or old evidence remain failures for review. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [oldArg,newArg,outputArg,taxEvidenceArg]=process.argv.slice(2);
if(!oldArg||!newArg||!outputArg)throw new Error('Pass old history directory, completed current history directory and new report path');
const oldRoot=path.resolve(oldArg),newRoot=path.resolve(newArg),output=path.resolve(outputArg);
assert.notEqual(oldRoot,newRoot);
const hash=b=>createHash('sha256').update(b).digest('hex');
async function read(root){const file=path.join(root,'state.json'),bytes=await fs.readFile(file),receipt=JSON.parse(await fs.readFile(path.join(root,'receipt.json'),'utf8')),sha256=hash(bytes);assert.equal(receipt.passed,true);assert.equal(receipt.progress.stage,'complete');assert.equal(receipt.progress.completedRecordedYears,11);assert.equal(sha256,receipt.sha256);assert.notEqual(output,file);return {file,sha256,state:JSON.parse(bytes.toString('utf8'))};}
const old=await read(oldRoot),current=await read(newRoot),run=JSON.parse(await fs.readFile(path.join(newRoot,'run-receipt.json'),'utf8'));
assert.equal(run.passed,true);assert.equal(run.sourceUnchanged,true);assert.equal(run.stateSHA256,current.sha256);
// Added historical UPC details are not ignored until an independent replay
// proves every new assessment and every retained per-contract value.
const addedTaxEvidence=[],omittedPaths=new Set();
if(taxEvidenceArg){
 const proof=JSON.parse(await fs.readFile(path.resolve(taxEvidenceArg),'utf8'));
 assert.equal(proof.passed,true);assert.equal(proof.sourceUnchanged,true);assert.equal(proof.sourceSHA256,current.sha256);
 assert.equal(proof.assessmentsReplayed,330);assert.equal(proof.observedYears.length,11);
 for(const row of proof.observedYears){assert.equal(row.totalsIdentical,true);assert.equal(row.clubs,30);assert.ok(row.alreadyRetained>0);}
 for(const [i,before] of old.state.budget.actuals.entries()){
  const after=current.state.budget.actuals[i];assert.equal(after.year,before.year);
  for(const [club,receipt] of Object.entries(before.cbt))if(!Object.hasOwn(receipt,'contractValues')&&Object.hasOwn(after.cbt[club],'contractValues')){
   assert.ok(proof.observedYears.some(r=>r.year===before.year&&r.alreadyRetained>0));
   assert.ok(Array.isArray(after.cbt[club].contractValues)&&after.cbt[club].contractValues.length);
   const at=`/budget/actuals/${i}/cbt/${club}/contractValues`;omittedPaths.add(at);
   addedTaxEvidence.push({path:at,year:before.year,club,values:after.cbt[club].contractValues.length});
  }
 }
}
const isNewProof=(key,parent)=>key==='acceptedQualifyingOffer'&&parent?.kind==='major'&&Array.isArray(parent.salaries)||key==='assignedContract'&&parent?.kind==='ownershipChange'&&parent.basis==='generated-contract-transaction';
function fingerprint(value,base){const h=createHash('sha256');function visit(v,at){if(v===null||typeof v!=='object'){h.update(JSON.stringify(v)??'undefined');return;}if(Array.isArray(v)){h.update('[');for(const [i,x] of v.entries()){visit(x,`${at}/${i}`);h.update(',');}h.update(']');return;}h.update('{');for(const k of Object.keys(v).sort()){if(isNewProof(k,v)||omittedPaths.has(`${at}/${k}`))continue;h.update(JSON.stringify(k));h.update(':');visit(v[k],`${at}/${k}`);h.update(',');}h.update('}');}visit(value,base);return h.digest('hex');}
const fields=[],differences=[];
function firstDifferences(a,b,at){if(differences.length>=40)return;if(a===b)return;if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)){differences.push({path:at,oldType:a===null?'null':typeof a,newType:b===null?'null':typeof b,...(typeof a!=='object'&&typeof b!=='object'?{old:a,new:b}:{})});return;}for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if(isNewProof(k,a)||isNewProof(k,b)||omittedPaths.has(`${at}/${k}`))continue;firstDifferences(a[k],b[k],`${at}/${k}`);if(differences.length>=40)return;}}
for(const key of new Set([...Object.keys(old.state),...Object.keys(current.state)])){const a=old.state[key],b=current.state[key],before=fingerprint(a,`/${key}`),after=fingerprint(b,`/${key}`),same=before===after;fields.push({key,same,oldSHA256:before,newSHA256:after});if(!same)firstDifferences(a,b,`/${key}`);}
const sourceUnchanged=hash(await fs.readFile(old.file))===old.sha256&&hash(await fs.readFile(current.file))===current.sha256;
const report={checkedAt:new Date().toISOString(),oldRoot,newRoot,oldSHA256:old.sha256,newSHA256:current.sha256,sourceUnchanged,omittedProof:['Major UPC acceptedQualifyingOffer','ownershipChange assignedContract'],addedTaxEvidence,taxEvidenceSource:taxEvidenceArg?path.resolve(taxEvidenceArg):null,fields,differences,passed:sourceUnchanged&&fields.every(f=>f.same),fullGameComplete:false};
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({output,passed:report.passed,sourceUnchanged,changedFields:fields.filter(f=>!f.same).map(f=>f.key),differences}));if(!report.passed)process.exitCode=1;
