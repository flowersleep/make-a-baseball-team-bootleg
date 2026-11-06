// Resume an isolated real native checkpoint, retaining per-action heap/process
// evidence and native stderr. This never changes the original checkpoint.
import {_electron as electron} from 'playwright-core';
import fs from 'node:fs/promises';
import {appendFileSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const [sourceArg,exeArg,planArg,skipArg]=process.argv.slice(2);
if(!sourceArg||!exeArg||!planArg||!skipArg)throw new Error('Pass source, EXE, existing winter plan and completed step count');
const source=path.resolve(sourceArg),exe=path.resolve(exeArg),root=path.resolve('../audits/native-us-winter-memory-'+Date.now()),profile=path.join(root,'saves');
const plan=JSON.parse(await fs.readFile(planArg,'utf8')),messages=JSON.parse(await fs.readFile('src/i18n/locales/ko.json','utf8'));
const hash=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex'),before=await hash(source);
await fs.mkdir(profile,{recursive:true});await fs.copyFile(source,path.join(profile,'auto.mbtsave'));
const receipt={source,sourceSHA256:before,exe,root,startedAt:new Date().toISOString(),steps:[],errors:[],crashes:[],external:[],passed:false};
let app,page,cdp;
const report=async()=>fs.writeFile(path.join(root,'receipt.json'),JSON.stringify(receipt,null,2));
try{
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 app=await electron.launch({executablePath:exe,args:['--port-test','--port-profile='+profile,'--enable-logging=stderr'],env,timeout:60000});
 app.process().stderr?.on('data',chunk=>appendFileSync(path.join(root,'stderr.log'),chunk));
 page=await app.firstWindow();page.setDefaultTimeout(180000);
 page.on('pageerror',e=>receipt.errors.push(String(e)));page.on('crash',()=>{receipt.crashes.push(new Date().toISOString());void report()});
 page.on('request',r=>{if(/^https?:/.test(r.url()))receipt.external.push(r.url())});
 await page.locator('.us-app header button').first().waitFor();await page.waitForFunction(()=>!document.querySelector('.us-app header button')?.disabled);
 cdp=await page.context().newCDPSession(page);
 receipt.initialHeap=await cdp.send('Runtime.getHeapUsage');await report();
 for(const [offset,row] of plan.steps.slice(Number(skipArg)).entries()){
  const index=Number(skipArg)+offset,last=index===plan.steps.length-1;
  const label=row.action.command==='rule5File'?messages['port.us.rule5.file'].replace('{count}','0'):messages['port.us.winterEvents.advance'];
  const started=Date.now(),entry={index,event:row.event,startedAt:new Date().toISOString(),before:await cdp.send('Runtime.getHeapUsage')};receipt.steps.push(entry);await report();
  await page.getByRole('button',{name:label,exact:true}).first().click();
  await page.waitForFunction(()=>!document.querySelector('.us-app header button')?.disabled);
  if(last)await page.locator('.us-app > p.notice').filter({hasText:messages['port.us.app.invalid']}).waitFor();
  else assert.equal(await page.locator('.us-app > p.notice').count(),0);
  entry.elapsedMs=Date.now()-started;entry.after=await cdp.send('Runtime.getHeapUsage');entry.metrics=await app.evaluate(({app})=>app.getAppMetrics());entry.complete=true;
  await report();console.log(JSON.stringify({root,index,event:row.event,elapsedMs:entry.elapsedMs,heap:entry.after}));
 }
 receipt.sourceUnchanged=await hash(source)===before;assert.ok(receipt.sourceUnchanged);assert.deepEqual(receipt.crashes,[]);assert.deepEqual(receipt.errors,[]);assert.deepEqual(receipt.external,[]);receipt.passed=true;
}catch(e){receipt.error=String(e.stack??e);throw e;}
finally{await report();if(app)await app.evaluate(({app})=>app.exit(0)).catch(()=>{});console.log(JSON.stringify({root,passed:receipt.passed}));}
