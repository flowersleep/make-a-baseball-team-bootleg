import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const out=resolve(process.env.EQUIPMENT_OUTPUT);mkdirSync(out,{recursive:true});
const messages=JSON.parse(readFileSync('src/i18n/locales/ko.json','utf8'));
const original=JSON.parse(gunzipSync(readFileSync(process.env.EQUIPMENT_SAVE))).snapshot.state;
const browser=await chromium.launch({headless:true,executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)});
const errors=[],checks=[];
try{
 const context=await browser.newContext({viewport:{width:1280,height:1000}});
 await context.addInitScript(()=>{localStorage.setItem('kbo.display.locale','ko');localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.accept());
 await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
 const idle=()=>page.waitForFunction(()=>!!document.querySelector('nav.tabs')&&!document.querySelector('fieldset.controls')?.disabled,null,{timeout:300000});
 const load=async path=>{
  await page.goto(pathToFileURL(resolve(process.env.EQUIPMENT_PAGE)).href);await page.locator('input[type=file]').first().setInputFiles(resolve(path));await idle();
  await page.getByRole('button',{name:'우리 구단',exact:true}).first().click();
  await page.locator('.club-head').getByRole('button',{name:messages['ui.myClub.text.52382940'],exact:true}).click();
  await page.locator('.office-tabs').getByRole('button',{name:messages['port.content.equipment.ui.title'],exact:true}).click();
 };
 await load(process.env.EQUIPMENT_SAVE);
 const card=id=>page.locator(`[data-equipment="${id}"]`);
 assert.equal(await card('parkRadar').getByRole('button').isDisabled(),true);
 const owned=['portableTracker','batSensor','parkRadar','highSpeedCam','showcaseKit'];
 for(const id of owned){await card(id).getByRole('button').click();await idle();await card(id).getByRole('button',{name:messages['port.content.equipment.ui.installed'],exact:true}).waitFor();}
 assert.equal(await page.locator('.equipment-tier').nth(2).evaluate(e=>e.classList.contains('locked')),false);
 checks.push('winter purchase, prerequisites, common tier unlock and duplicate prevention');
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:messages['ui.app.app.2ba578d5'],exact:true}).first().click()]);
 const path=join(out,download.suggestedFilename());await download.saveAs(path);
 const bytes=readFileSync(path),saved=JSON.parse((bytes[0]===31?gunzipSync(bytes):bytes).toString()),user=saved.snapshot.state.user;
 assert.deepEqual(user.equipment,owned);assert.equal(original.user.fund-user.fund,280000);
 assert.equal(user.ledger.slice(original.user.ledger.length).filter(row=>row.capital&&row.amount<0).length,5);
 await load(path);for(const id of owned)assert.equal(await card(id).getByRole('button').isDisabled(),true);
 checks.push('paid equipment, cash and ledger survive UI export and reload');assert.deepEqual(errors,[]);
 await page.screenshot({path:join(out,'purchase-reloaded.png')});
}catch(e){errors.push(String(e));throw e;}finally{writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
