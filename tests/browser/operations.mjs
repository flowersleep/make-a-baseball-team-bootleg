/* Content-enabled build, real season fixture, actual UI actions and portable reload. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const require=createRequire(join(process.cwd(),'package.json')),{chromium}=require('playwright-core');
const out=resolve(process.env.OPERATIONS_OUTPUT);mkdirSync(out,{recursive:true});
const league=process.env.OPERATIONS_LEAGUE??'kbo',root=resolve('.').replaceAll('\\','/');
const virtual=process.env.OPERATIONS_PROPOSED?JSON.parse(readFileSync(process.env.OPERATIONS_PROPOSED,'utf8')):null;
const messages=l=>JSON.parse(virtual?.[root+`/src/i18n/locales/${l}.json`]??readFileSync(`src/i18n/locales/${l}.json`,'utf8'));
const {createSaveFiles}=require(join(process.cwd(),'desktop/save-files.cjs'));
const {decodeJSONParts}=await import(pathToFileURL(join(process.cwd(),'desktop/json-parts.mjs')).href);
const ko=messages('ko'),errors=[],checks=[];
const browser=await chromium.launch({headless:true,executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)});
let lastPage;const report=()=>writeFileSync(join(out,'report.json'),JSON.stringify({league,checks,errors},null,2));
try{
 for(const locale of (process.env.OPERATIONS_LOCALES??'ko,en,ja').split(',')){
  const m=messages(locale),named=text=>m[Object.keys(ko).find(k=>ko[k]===text)]??text;
  const ctx=await browser.newContext({viewport:{width:1280,height:1000}});
  await ctx.addInitScript(l=>{localStorage.setItem('kbo.display.locale',l);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));},locale);
  const page=lastPage=await ctx.newPage();page.on('pageerror',e=>{errors.push(String(e));report();});page.on('dialog',d=>d.accept());
  await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
  const idle=()=>page.waitForFunction(()=>!!document.querySelector('nav.tabs')&&!document.querySelector('fieldset.controls')?.disabled,null,{timeout:120000});
  const load=async path=>{console.log('Loading',league,locale,path);await page.goto(pathToFileURL(resolve(process.env.OPERATIONS_PAGE)).href);await page.locator('input[type=file]').first().setInputFiles(path);await idle();await page.getByRole('button',{name:named('우리 구단'),exact:true}).first().click();await page.locator('.club-head').getByRole('button',{name:m['ui.myClub.text.52382940'],exact:true}).click();await page.locator('.office-tabs').getByRole('button',{name:m['port.content.operations.title'],exact:true}).click();await page.locator('.club-operations').waitFor();};
  await load(process.env.OPERATIONS_SAVE);const section=page.locator('.club-operations');
  for(const panel of ['policies','events','museum','reel','relations']){
   await section.locator('.segmented').getByRole('button',{name:m[`port.content.operations.${panel}`],exact:true}).click();
   if(panel==='reel'){assert.equal(await section.locator('ol>li').count(),5);await section.locator('ol>li button').first().click();}
   for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});await page.evaluate(()=>document.fonts.ready);await section.scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);assert.ok(await section.evaluate(e=>e.scrollWidth-e.clientWidth)<=1);
    await page.screenshot({path:join(out,`${locale}-${panel}-${width}.png`)});checks.push({locale,panel,width});report();
   }
  }
  await section.locator('.segmented').getByRole('button',{name:m['port.content.operations.policies'],exact:true}).click();
  const selected=section.locator('input[type=checkbox]:checked');assert.equal(await selected.count(),3);await selected.last().uncheck();
  await section.getByRole('button',{name:m['port.content.operations.apply'],exact:true}).click();await idle();
  await section.locator('.segmented').getByRole('button',{name:m['port.content.operations.events'],exact:true}).click();
  await section.locator('article .actions button').last().click();await idle();assert.equal(await section.locator('article').count(),0);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:m['ui.app.app.2ba578d5'],exact:true}).first().click()]);
  const path=join(out,`${locale}-operations.mbtsave`);await download.saveAs(path);
  const bytes=readFileSync(path);
  const parts=bytes.subarray(0,9).toString()==='MBT-SAVE/'?await createSaveFiles(dirname(path)).readParts(basename(path,'.mbtsave')):null;
  const saved=(parts?(typeof parts==='string'?JSON.parse(parts):decodeJSONParts(parts)):JSON.parse((bytes[0]===31?gunzipSync(bytes):bytes).toString())).snapshot.state;
  assert.equal(saved.user.policies.length,2);assert.equal(saved.user.clubEvents.pending,undefined);assert.equal(saved.user.clubEvents.records.at(-1).answer,1);assert.equal(saved.user.reel.moments.length,5);
  await load(path);assert.equal(await section.locator('input[type=checkbox]:checked').count(),2);checks.push({locale,policySaved:true,eventSaved:true,reelSaved:true,reload:true});report();
  await ctx.close();
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({league,checks:checks.length,errors}));
}catch(e){errors.push(String(e));if(lastPage){writeFileSync(join(out,'failed-body.txt'),await lastPage.locator('body').innerText());await lastPage.screenshot({path:join(out,'failed.png')});}report();throw e;}finally{report();await browser.close();}
