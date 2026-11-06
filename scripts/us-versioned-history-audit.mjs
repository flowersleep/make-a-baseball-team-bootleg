/** Run the complete production initializer against a recorded source revision.
 * A process checkpoint is not completion evidence. Never resumes or replaces an
 * earlier audit automatically, and never touches the game's native save slots. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createWriteStream} from 'node:fs';
import assert from 'node:assert/strict';

const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const rootArg=process.argv[2];if(!rootArg)throw new Error('Pass a new audit output directory');
const root=path.resolve(rootArg);await fs.mkdir(root); // Existing evidence must not be replaced.
const digest=data=>createHash('sha256').update(data).digest('hex');
async function revision(){
 const files=[];
 async function walk(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const full=path.join(dir,entry.name);if(entry.isDirectory())await walk(full);else if(entry.isFile())files.push(full);}}
 await walk(path.join(source,'src'));
 files.push(path.join(source,'scripts/us-history-audit.ts'),fileURLToPath(import.meta.url),path.join(source,'package.json'),path.join(source,'package-lock.json'));
 files.sort();const entries=await Promise.all(files.map(async file=>({path:path.relative(source,file).replaceAll('\\','/'),sha256:digest(await fs.readFile(file))})));
 return {sha256:digest(JSON.stringify(entries)),files:entries};
}
const original=await revision();await fs.writeFile(path.join(root,'source-revision.json'),JSON.stringify(original,null,2)+'\n',{flag:'wx'});
const state=path.join(root,'state.json'),receipt=path.join(root,'receipt.json');
const report={startedAt:new Date().toISOString(),source,root,node:process.version,sourceSHA256:original.sha256,stage:'running',passed:false,fullGameComplete:false};
const persist=()=>fs.writeFile(path.join(root,'run-receipt.json'),JSON.stringify(report,null,2)+'\n');
const log=createWriteStream(path.join(root,'history.log'),{flags:'wx'});
const child=spawn(process.execPath,['--max-old-space-size=8192','--import','tsx','scripts/us-history-audit.ts',`--checkpoint=${state}`,`--report=${receipt}`,'--save'],{cwd:source,windowsHide:true,stdio:['ignore','pipe','pipe']});
report.pid=child.pid;await persist();console.log(JSON.stringify({stage:'history-started',pid:child.pid,root,sourceSHA256:original.sha256}));
child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});child.stdout.pipe(process.stdout);child.stderr.pipe(process.stderr);
try{
 report.exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
 await new Promise(resolve=>log.end(resolve));
 assert.equal(report.exitCode,0,'History process failed; preserve its failure checkpoint and log');
 const current=await revision();report.sourceUnchanged=current.sha256===original.sha256;assert.ok(report.sourceUnchanged,'Source changed during history generation');
 const result=JSON.parse(await fs.readFile(receipt,'utf8'));
 assert.equal(result.passed,true);assert.equal(result.progress.stage,'complete');assert.equal(result.progress.completedBootstrapYears,20);assert.equal(result.progress.completedRecordedYears,11);assert.equal(result.active,30*175);
 assert.equal(Object.keys(result.organizations).length,30);assert.equal(result.recorded.length,11);
 for(const row of result.recorded){assert.equal(row.payrollComplete,true);assert.equal(row.clubsPaid,30);}
 report.stateSHA256=digest(await fs.readFile(state));assert.equal(report.stateSHA256,result.sha256,'State does not match completed history receipt');
 report.progress=result.progress;report.passed=true;report.stage='history-complete';
}catch(e){report.stage='failed';report.error=e instanceof Error?e.stack:String(e);process.exitCode=1;}
report.endedAt=new Date().toISOString();await persist();console.log(JSON.stringify(report));
