/* Built equipment UI and actual recorded fixtures. Never edits a user save. */
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const out=resolve(process.env.EQUIPMENT_OUTPUT);mkdirSync(out,{recursive:true});
const root=resolve('.'),fixture=resolve(process.env.EQUIPMENT_FIXTURES),league=process.env.EQUIPMENT_LEAGUE??'kbo';
const ko=JSON.parse(readFileSync('src/i18n/locales/ko.json','utf8'));
const browser=await chromium.launch({headless:true,executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)});
const errors=[],checks=[];
const report=()=>writeFileSync(join(out,'report.json'),JSON.stringify({league,checks,errors},null,2));
try{
 for(const locale of ['ko','en','ja']){
  const m=JSON.parse(readFileSync(join(root,`src/i18n/locales/${locale}.json`),'utf8'));
  const named=text=>m[Object.keys(ko).find(key=>ko[key]===text)]??text;
  const context=await browser.newContext({viewport:{width:1280,height:1000}});
  await context.addInitScript(l=>{localStorage.setItem('kbo.display.locale',l);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));},locale);
  const page=await context.newPage();page.on('pageerror',e=>{errors.push(String(e));report();});page.on('dialog',d=>d.accept());
  await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
  const idle=()=>page.waitForFunction(()=>!!document.querySelector('nav.tabs')&&!document.querySelector('fieldset.controls')?.disabled,null,{timeout:300000});
  const load=async mode=>{await page.goto(pathToFileURL(resolve(process.env.EQUIPMENT_PAGE)).href);await page.locator('input[type=file]').first().setInputFiles(join(fixture,`${mode}-${league}.json.gz`));await idle();await page.getByRole('button',{name:named('우리 구단'),exact:true}).first().click();};
  const layout=async(name,locator)=>{
   for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});await page.evaluate(()=>document.fonts.ready);await locator.scrollIntoViewIfNeeded();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.equal(overflow,0,`${name}/${locale}/${width}`);
    const horizontal=await locator.evaluate(el=>el.scrollWidth-el.clientWidth);assert.ok(horizontal<=1,`${name} card overflow ${horizontal}`);
    await page.screenshot({path:join(out,`${locale}-${name}-${width}.png`)});checks.push({locale,name,width,overflow});report();
   }
  };
  await load('measured');
  await page.locator('.club-head').getByRole('button',{name:m['ui.myClub.text.52382940'],exact:true}).click();
  await page.locator('.office-tabs').getByRole('button',{name:m['port.content.equipment.ui.title'],exact:true}).click();
  const equipment=page.locator('.analysis-equipment');await equipment.waitFor();assert.equal(await equipment.locator('[data-equipment]').count(),9);
  assert.equal(await equipment.locator('.equipment-tier.locked').count(),0);await layout('equipment',equipment);
  const select=equipment.locator('.equipment-reports select'),option=await select.locator('option').nth(1).getAttribute('value');assert.ok(option);await select.selectOption(option);
  await equipment.locator('.measured-savant .measured-value').first().waitFor();checks.push({locale,name:'amateur scouting report'});
  const savant=async(which)=>{
   await page.setViewportSize({width:1280,height:1000});await page.locator('.club-head .segmented button').nth(1).click();
   const table=page.locator('.squad-sheet').nth(which);await table.locator('.name-cell button').first().click();
   const dialog=page.getByRole('dialog');await dialog.getByRole('tab',{name:m['ui.playerPanel.pARTS.label.d84b6f4b'],exact:true}).click();
   await dialog.locator('.record-views').getByRole('button',{name:m['ui.playerPanel.text.d5ce088d'],exact:true}).click();
   await dialog.locator('.measured-savant').waitFor();return dialog;
  };
  for(const [which,name] of [[0,'pitcher'],[1,'batter']]){
   const dialog=await savant(which),measured=dialog.locator('.measured-savant');assert.ok(await measured.locator('.measured-value').count()>0);
   assert.equal(await measured.locator('.measured-card.locked').count(),0);await layout(name,measured);
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  }
  await load('locked');const dialog=await savant(0),locked=dialog.locator('.measured-savant .measured-card.locked');assert.ok(await locked.count()>0);
  assert.equal(await locked.locator('.measured-value,svg circle,table').count(),0);checks.push({locale,name:'locked readings absent from DOM'});
  await context.close();
 }
 assert.deepEqual(errors,[]);report();console.log(JSON.stringify({league,checks:checks.length,errors}));
}catch(e){errors.push(String(e));report();throw e;}finally{await browser.close();}
