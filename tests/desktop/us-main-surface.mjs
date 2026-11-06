// Inspect a real main game surface in an isolated EXE. Capture APIs do not
// change simulation state; retain any failed capture alongside later evidence.
import {_electron as electron} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {captureNativePage} from './native-capture.mjs';
const [sourceArg,exeArg]=process.argv.slice(2);if(!sourceArg||!exeArg)throw new Error('Pass an existing native save and EXE');
const source=path.resolve(sourceArg),exe=path.resolve(exeArg),root=path.resolve('../audits/native-us-main-surface-'+Date.now()),profile=path.join(root,'saves');
const hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash();
await fs.mkdir(profile,{recursive:true});await fs.copyFile(source,path.join(profile,'auto.mbtsave'));
const r={startedAt:new Date().toISOString(),source,sourceSHA256:before,exe,root,errors:[],crashes:[],external:[],captures:[],passed:false};let app,page;
const save=async()=>fs.writeFile(path.join(root,'receipt.json'),JSON.stringify(r,null,2));
const attempt=async(kind,fn)=>{const item={kind,startedAt:new Date().toISOString()},started=Date.now();r.captures.push(item);await save();try{Object.assign(item,await fn(),{passed:true})}catch(e){item.error=String(e)}item.elapsedMs=Date.now()-started;await save();console.log(JSON.stringify({root,...item}));return item;};
try{
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 app=await electron.launch({executablePath:exe,args:['--port-test','--port-profile='+profile],env,timeout:60000});page=await app.firstWindow();page.setDefaultTimeout(60000);
 page.on('pageerror',e=>r.errors.push(String(e)));page.on('crash',()=>r.crashes.push(new Date().toISOString()));page.on('request',req=>{if(/^https?:/.test(req.url()))r.external.push(req.url())});
 await page.locator('.us-app header button').first().waitFor();await page.waitForFunction(()=>!document.querySelector('.us-app header button')?.disabled);
 r.layout=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,nodes:document.querySelectorAll('*').length,animations:document.getAnimations().length,visibility:document.visibilityState,fonts:document.fonts.status}));await save();
 if(!process.argv.includes('--skip-playwright'))await attempt('playwright-hidden',async()=>{const file=path.join(root,'playwright-hidden.png');await page.screenshot({path:file,timeout:10000});return {file};});
 else r.baselineSkipped=true;
 for(const locale of ['ko','en','ja']){
  const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8'));
  await page.locator('.language-picker select').selectOption(locale);
  await page.getByRole('heading',{name:messages['port.league.american'],exact:true}).waitFor();
  await page.getByRole('heading',{name:messages['port.us.winterEvents.title'],exact:true}).waitFor();
  const capture=await attempt('electron-'+locale,()=>captureNativePage(app,page,path.join(root,`main-${locale}.png`)));assert.ok(capture.passed,JSON.stringify(capture));
 }
 r.sourceUnchanged=await hash()===before;assert.ok(r.sourceUnchanged);assert.deepEqual(r.errors,[]);assert.deepEqual(r.crashes,[]);assert.deepEqual(r.external,[]);r.passed=true;
}catch(e){r.error=String(e.stack??e);throw e;}
finally{await save();if(app)await app.evaluate(({app})=>app.exit(0)).catch(()=>{});console.log(JSON.stringify({root,passed:r.passed}));}
