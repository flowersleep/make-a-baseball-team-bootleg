/** Sequential production-path verification, starting ONLY from a completed
 * history receipt. Each phase uses a separate folder; legacy audit pointers and
 * personal save slots are untouched. A failed or blocked phase ends the chain. */
import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const [historyArg,rootArg,taxEvidenceArg]=process.argv.slice(2);
if(!historyArg||!rootArg)throw new Error('Pass completed history directory and a new chain output directory');
const historyRoot=path.resolve(historyArg),root=path.resolve(rootArg),historyFile=path.join(historyRoot,'state.json');
const historyReceipt=JSON.parse(await fs.readFile(path.join(historyRoot,'receipt.json'),'utf8'));
assert.equal(historyReceipt.passed,true);assert.equal(historyReceipt.progress.stage,'complete');assert.equal(historyReceipt.progress.completedRecordedYears,11);
const hash=async()=>createHash('sha256').update(await fs.readFile(historyFile)).digest('hex');
assert.equal(await hash(),historyReceipt.sha256,'Completed history bytes must match the authoritative receipt');
async function runtimeRevision(){
 const paths=[];async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())await walk(p);else if(e.isFile())paths.push(p);}}
 await walk(path.resolve('src'));paths.push(...['package.json','package-lock.json','vite.config.ts'].map(p=>path.resolve(p)));paths.sort();
 const rows=await Promise.all(paths.map(async p=>({file:path.relative(process.cwd(),p),sha256:createHash('sha256').update(await fs.readFile(p)).digest('hex')})));
 return {sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex'),files:rows};
}
const revision=await runtimeRevision();
await fs.mkdir(root);
await fs.writeFile(path.join(root,'runtime-revision.json'),JSON.stringify(revision,null,2)+'\n');
const report={startedAt:new Date().toISOString(),historyRoot,historySHA256:historyReceipt.sha256,runtimeSHA256:revision.sha256,root,stage:'starting',steps:[],completed:false,fullGameComplete:false};
const persist=()=>fs.writeFile(path.join(root,'chain-receipt.json'),JSON.stringify(report,null,2)+'\n');
async function run(stage,args,env={}){
 report.stage=stage;const step={stage,startedAt:new Date().toISOString(),args};report.steps.push(step);await persist();console.log(JSON.stringify({stage,status:'started'}));
 const log=createWriteStream(path.join(root,`${stage}.log`),{flags:'wx'});
 const child=spawn(process.execPath,['--max-old-space-size=8192',...args],{env:{...process.env,...env},windowsHide:true,stdio:['ignore','pipe','pipe']});
 child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
 await new Promise(resolve=>log.end(resolve));step.endedAt=new Date().toISOString();step.exitCode=code;await persist();
 assert.equal(code,0,`${stage} failed; inspect its log`);
}
try{
 if(taxEvidenceArg){
  const proof=JSON.parse(await fs.readFile(path.resolve(taxEvidenceArg),'utf8'));assert.equal(proof.passed,true);assert.equal(proof.sourceUnchanged,true);assert.equal(proof.sourceSHA256,historyReceipt.sha256);assert.equal(proof.assessmentsReplayed,330);
  await fs.writeFile(path.join(root,'history-tax-replay.json'),JSON.stringify(proof,null,2)+'\n');report.steps.push({stage:'history-tax-replay',reusedVerifiedReceipt:path.resolve(taxEvidenceArg),sourceSHA256:proof.sourceSHA256});await persist();
 }else{await run('history-tax-replay',['--import','tsx','scripts/us-history-tax-evidence-audit.ts',historyFile,path.join(root,'history-tax-replay.json')]);}
 const founding=path.join(root,'founding');
 // Capture performance while doing the required real founding-year run.
 await run('founding',['--cpu-prof',`--cpu-prof-dir=${root}`,'--import','tsx','scripts/us-founding-progression-audit.ts',historyFile,founding]);
 const f=JSON.parse(await fs.readFile(path.join(founding,'us-founding-progression.json'),'utf8'));assert.equal(f.passed,true);assert.equal(f.historySourceUnchanged,true);
 const winter=path.join(root,'winter');
 await run('winter',['--import','tsx','scripts/us-fresh-winter-audit.ts',f.nativeFile,winter]);
 const w=JSON.parse(await fs.readFile(path.join(winter,'receipt.json'),'utf8'));
 if(w.stop!=='opened'){report.stage='winter-needs-review';report.stop=w.stop;await persist();}
 else{
  const season=path.join(root,'season');
  await run('season',['--import','tsx','scripts/us-live-full-season-audit.ts'],{US_SEASON_SOURCE_ROOT:winter,US_SEASON_SOURCE_SLOT:'winter-latest',US_SEASON_OUTPUT_ROOT:season,US_SEASON_REPORT_PATH:path.join(root,'season-receipt.json')});
  const s=JSON.parse(await fs.readFile(path.join(root,'season-receipt.json'),'utf8'));
  report.stage=s.goalReached?'first-season-closed':'season-needs-review';report.stop=s.stop;report.completed=s.goalReached===true;
 }
}catch(e){report.stage='failed';report.error=String(e instanceof Error?e.stack:e);process.exitCode=1;}
assert.equal(await hash(),historyReceipt.sha256);report.sourceUnchanged=true;report.runtimeUnchanged=(await runtimeRevision()).sha256===revision.sha256;assert.equal(report.runtimeUnchanged,true);report.endedAt=new Date().toISOString();await persist();
console.log(JSON.stringify(report));
