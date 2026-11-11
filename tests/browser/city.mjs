/* Isolated real UI fixtures; enable the content flag only in the test build. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve,join,dirname,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(join(process.cwd(),'package.json')),{chromium}=require('playwright-core');
const out=resolve(process.env.CITY_OUTPUT);mkdirSync(out,{recursive:true});
const league=process.env.CITY_LEAGUE??'kbo',fixture=resolve(process.env.CITY_SAVE),root=resolve('.').replaceAll('\\','/');
const virtual=process.env.CITY_PROPOSED?JSON.parse(readFileSync(process.env.CITY_PROPOSED,'utf8')):null;
const messages=locale=>JSON.parse(virtual?.[root+`/src/i18n/locales/${locale}.json`]??readFileSync(`src/i18n/locales/${locale}.json`,'utf8'));
const {createSaveFiles}=require(join(process.cwd(),'desktop/save-files.cjs'));
const {decodeJSONParts}=await import(pathToFileURL(join(process.cwd(),'desktop/json-parts.mjs')).href);
const parse=async path=>{const b=readFileSync(path);if(b.subarray(0,9).toString()==='MBT-SAVE/') {const parts=await createSaveFiles(dirname(path)).readParts(basename(path,'.mbtsave'));return (typeof parts==='string'?JSON.parse(parts):decodeJSONParts(parts)).snapshot.state;}return JSON.parse((b[0]===31?gunzipSync(b):b).toString()).snapshot.state;};
const original=await parse(fixture),ko=messages('ko'),errors=[],checks=[];
const browser=await chromium.launch({headless:true,executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)});
let lastPage;
const report=()=>writeFileSync(join(out,'report.json'),JSON.stringify({league,checks,errors},null,2));
try{
 for(const locale of (process.env.CITY_LOCALES??'ko,en,ja').split(',')){
  const m=messages(locale),named=text=>m[Object.keys(ko).find(k=>ko[k]===text)]??text;
  const ctx=await browser.newContext({viewport:{width:1280,height:1000}});
  await ctx.addInitScript(l=>{localStorage.setItem('kbo.display.locale',l);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));},locale);
  const page=lastPage=await ctx.newPage();page.on('pageerror',e=>{errors.push(String(e));report();});page.on('dialog',d=>d.accept());
  await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
  const idle=()=>page.waitForFunction(()=>!!document.querySelector('nav.tabs')&&!document.querySelector('fieldset.controls')?.disabled,null,{timeout:90000});
  const load=async path=>{console.log('Loading',locale,path);await page.goto(pathToFileURL(resolve(process.env.CITY_PAGE)).href);await page.locator('input[type=file]').first().setInputFiles(path);await idle();await page.getByRole('button',{name:named('우리 구단'),exact:true}).first().click();await page.locator('.club-head').getByRole('button',{name:m['ui.myClub.text.52382940'],exact:true}).click();await page.locator('.office-tabs').getByRole('button',{name:m['port.content.city.ui.title'],exact:true}).click();await page.locator('.club-city').waitFor();};
  await load(fixture);const section=page.locator('.club-city'),card=id=>section.locator(`[data-city-project="${id}"]`),scene=section.locator('canvas');
  assert.equal(await section.locator('[data-city-project]').count(),10);assert.equal(await section.locator('.city-locked').count(),0);
  for(const width of [1280,390]){
   await page.setViewportSize({width,height:1000});await page.evaluate(()=>document.fonts.ready);await section.scrollIntoViewIfNeeded();
   await section.getByRole('button',{name:m['port.content.campus.rotate'],exact:true}).click();
   await section.locator('.campus-toolbar select').selectOption('night');await section.locator('.campus-toolbar select').selectOption('day');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);assert.ok(await section.evaluate(e=>e.scrollWidth-e.clientWidth)<=1);
   await page.screenshot({path:join(out,`${locale}-${width}.png`)});checks.push({locale,width,projects:10,paintMs:Number(await scene.getAttribute('data-paint-ms'))});report();
  }
  await page.setViewportSize({width:1280,height:1000});await card('plaza').getByRole('button',{name:m['port.content.city.ui.start'],exact:true}).click();await idle();
  assert.equal(await card('plaza').getByRole('button',{name:m['port.content.city.ui.built'],exact:true}).isDisabled(),true);
  assert.equal(await card('shuttle').getByRole('button',{name:m['port.content.city.ui.start'],exact:true}).isDisabled(),true);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:m['ui.app.app.2ba578d5'],exact:true}).first().click()]);
  const path=join(out,`${locale}-purchase.mbtsave`);await download.saveAs(path);const saved=await parse(path),u=saved.user;
  assert.deepEqual(u.city.projects,[{id:'plaza',readyIn:saved.year+1}]);assert.equal(u.spending.cityCount,5);assert.equal(u.spending.cityYear,saved.year);assert.equal(u.city.goodwill,50);
  const expense=u.ledger.slice(original.user.ledger.length).filter(r=>r.capital&&r.amount<0).reduce((n,r)=>n-r.amount,0);assert.ok(expense>0);assert.ok(Math.abs(original.user.fund-u.fund-expense)<.00001);
  await load(path);assert.equal(await card('plaza').getByRole('button',{name:m['port.content.city.ui.built'],exact:true}).isDisabled(),true);
  checks.push({locale,purchase:true,sharedWinter:true,saveReload:true,expense});report();
  if(process.env.CITY_CLOSED_SAVE){
   await load(resolve(process.env.CITY_CLOSED_SAVE));assert.equal(await section.locator('.city-locked').count(),1);
   for(const button of await section.locator('.city-project > button').all())assert.equal(await button.isDisabled(),true);
   assert.ok(await scene.evaluate(e=>getComputedStyle(e).filter.includes('blur')));
   await page.screenshot({path:join(out,`${locale}-closed.png`)});checks.push({locale,locked:true});report();
  }
  await ctx.close();
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({league,checks:checks.length,errors}));
}catch(e){errors.push(String(e));if(lastPage){writeFileSync(join(out,'failed-body.txt'),await lastPage.locator('body').innerText());await lastPage.screenshot({path:join(out,'failed.png')});}report();throw e;}finally{report();await browser.close();}
