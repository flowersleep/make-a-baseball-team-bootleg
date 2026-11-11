import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const out=resolve('../audits/career-ui-20261112');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const errors=[],checks=[];
try{
 for(const locale of ['ko','en','ja','es']){
  const m=JSON.parse(readFileSync(`src/i18n/locales/${locale}.json`,'utf8'));
  const ctx=await browser.newContext({viewport:{width:1440,height:960}});
  await ctx.addInitScript(locale=>{localStorage.setItem('kbo.display.locale',locale);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));},locale);
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
  for(const league of ['kbo','npb','mlb']){
   await page.goto('http://127.0.0.1:5178/');await page.locator(`[data-league-select="${league==='kbo'?'korean':league}"]`).click();
   const modes=page.locator('.career-setup > .bento-choices');await modes.waitFor();
   const watch=modes.getByRole('radio',{name:new RegExp(m['port.content.start.spectate'])});
   await watch.click();assert.equal(await page.locator('.spectator-choice').count(),1);assert.equal(ctx.pages().length,1);
   await watch.press('Home');assert.equal(await modes.locator('[aria-checked=true]').innerText().then(x=>x.includes(m['port.content.start.found'])),true);
   await modes.getByRole('radio',{name:new RegExp(m['port.content.start.scenario'])}).click();
   const cards=page.locator('.scenario-library [role=radio]');checks.push({locale,league,cards:await cards.count(),selectDoesNotStart:true,keyboardHome:true});
   const scenario=league==='npb'?'npbRealignment':league==='mlb'?'mlbMontreal':'kboBusan';
   await cards.filter({hasText:m[`port.content.scenario.${scenario}.title`]}).click();
   if(league==='npb')assert.ok((await page.locator('.receipt-facts').innerText()).includes('2004'));
   for(const width of [1440,390]){
    await page.setViewportSize({width,height:960});await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,`${locale}/${league}/${width}`);
    if(league==='mlb')await page.screenshot({path:resolve(out,`${locale}-${league}-${width}.png`),fullPage:true});
   }
   await page.setViewportSize({width:1440,height:960});
  }
  await ctx.close();
 }
 assert.deepEqual(errors,[]);
}finally{writeFileSync(resolve(out,'locale-ui.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
