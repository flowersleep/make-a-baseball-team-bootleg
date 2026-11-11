/* Real UI actions on generated test saves; source flags stay off until C8. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve,join,dirname,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(join(process.cwd(),'package.json')),{chromium}=require('playwright-core');
const out=resolve(process.env.INVESTMENT_OUTPUT);mkdirSync(out,{recursive:true});
const league=process.env.INVESTMENT_LEAGUE??'kbo',fixture=resolve(process.env.INVESTMENT_SAVE),root=resolve('.').replaceAll('\\','/');
const virtual=process.env.INVESTMENT_PROPOSED?JSON.parse(readFileSync(process.env.INVESTMENT_PROPOSED,'utf8')):null;
const messages=locale=>JSON.parse(virtual?.[root+`/src/i18n/locales/${locale}.json`]??readFileSync(`src/i18n/locales/${locale}.json`,'utf8'));
const {createSaveFiles}=require(join(process.cwd(),'desktop/save-files.cjs'));
const {decodeJSONParts}=await import(pathToFileURL(join(process.cwd(),'desktop/json-parts.mjs')).href);
const parse=async path=>{const b=readFileSync(path);if(b.subarray(0,9).toString()==='MBT-SAVE/') { const parts=await createSaveFiles(dirname(path)).readParts(basename(path,'.mbtsave'));return (typeof parts==='string'?JSON.parse(parts):decodeJSONParts(parts)).snapshot.state; }return JSON.parse((b[0]===31?gunzipSync(b):b).toString()).snapshot.state;};
const original=await parse(fixture),ko=messages('ko'),errors=[],checks=[];
const browser=await chromium.launch({headless:true,executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)});
let lastPage;
const report=()=>writeFileSync(join(out,'report.json'),JSON.stringify({league,checks,errors},null,2));
try{
 for(const locale of (process.env.INVESTMENT_LOCALES??'ko,en,ja').split(',')){
  const m=messages(locale),named=text=>m[Object.keys(ko).find(k=>ko[k]===text)]??text;
  const ctx=await browser.newContext({viewport:{width:1280,height:1000}});
  await ctx.addInitScript(l=>{localStorage.setItem('kbo.display.locale',l);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));},locale);
  const page=lastPage=await ctx.newPage();page.on('console',m=>{if(m.type()==='error')console.error(m.text());});page.on('pageerror',e=>{errors.push(String(e));report();});page.on('dialog',d=>d.accept());
  await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
  const idle=()=>page.waitForFunction(()=>!!document.querySelector('nav.tabs')&&!document.querySelector('fieldset.controls')?.disabled,null,{timeout:60000});
  const load=async path=>{console.log('Loading',locale,path);await page.goto(pathToFileURL(resolve(process.env.INVESTMENT_PAGE)).href);await page.locator('input[type=file]').first().setInputFiles(path);await idle();await page.getByRole('button',{name:named('우리 구단'),exact:true}).first().click();await page.locator('.club-head').getByRole('button',{name:m['ui.myClub.text.52382940'],exact:true}).click();await page.locator('.office-tabs').getByRole('button',{name:m['ui.office.sECTIONS.9cc23f63'],exact:true}).click();await page.locator('.club-investments').waitFor();};
  await load(fixture);const section=page.locator('.club-investments'),card=id=>section.locator(`[data-investment="${id}"]`);
  assert.equal(await section.locator('[data-investment]').count(),23);assert.equal(await card('rainCover').count(),0);
  for(const width of [1280,390]){
   await page.setViewportSize({width,height:1000});await page.evaluate(()=>document.fonts.ready);await section.scrollIntoViewIfNeeded();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);assert.ok(await section.evaluate(e=>e.scrollWidth-e.clientWidth)<=1);
   await page.screenshot({path:join(out,`${locale}-${width}.png`)});checks.push({locale,width,cards:23});report();
  }
  await card('solarRoof').locator('input[type=checkbox]').check();await card('medicalPartner').locator('input[type=checkbox]').check();assert.ok((await section.locator('.investment-plan').innerText()).includes('2'));
  await section.locator('select').selectOption('insurance');assert.equal(await section.locator('[data-investment]').count(),2);await section.locator('select').selectOption('all');
  await page.setViewportSize({width:1280,height:1000});
  for(const id of ['solarRoof','medicalPartner','concert']){
   await card(id).getByRole('button',{name:m['port.content.invest.ui.buy'],exact:true}).click();await idle();await card(id).getByRole('button',{name:m['port.content.invest.ui.owned'],exact:true}).waitFor();assert.equal(await card(id).getByRole('button').first().isDisabled(),true);
  }
  await card('medicalPartner').getByRole('button',{name:m['port.content.invest.ui.cancel'],exact:true}).click();await idle();await card('medicalPartner').getByRole('button',{name:m['port.content.invest.ui.cancelled'],exact:true}).waitFor();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:m['ui.app.app.2ba578d5'],exact:true}).first().click()]);
  const savedPath=join(out,`${locale}-purchase.mbtsave`);await download.saveAs(savedPath);const saved=await parse(savedPath),u=saved.user;
  assert.equal(u.investments.length,3);assert.equal(u.investments.find(r=>r.id==='medicalPartner').until,saved.year);
  const spent=u.ledger.slice(original.user.ledger.length).filter(r=>r.capital&&r.amount<0).reduce((n,r)=>n-r.amount,0);assert.ok(spent>0);assert.ok(Math.abs(original.user.fund-u.fund-spent)<.00001);
  await load(savedPath);assert.equal(await card('solarRoof').getByRole('button').first().isDisabled(),true);assert.equal(await card('medicalPartner').getByRole('button',{name:m['port.content.invest.ui.cancelled'],exact:true}).isDisabled(),true);
  checks.push({locale,purchase:true,cancel:true,saveReload:true,spent});report();await ctx.close();
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({league,checks:checks.length,errors}));
}catch(e){errors.push(String(e));if(lastPage){writeFileSync(join(out,'failed-body.txt'),await lastPage.locator('body').innerText());await lastPage.screenshot({path:join(out,'failed.png')});}report();throw e;}finally{report();await browser.close();}
