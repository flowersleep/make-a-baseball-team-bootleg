/* Real built UI: old-save facility projection, keyboard controls, locale layout and cached draw budget.
   CAMPUS_PAGE, CAMPUS_SAVE, CAMPUS_OUTPUT point only to a build and read-only test fixtures. */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = resolve(process.env.CAMPUS_OUTPUT); mkdirSync(out,{recursive:true});
const ko = JSON.parse(readFileSync(join(root,'src/i18n/locales/ko.json'),'utf8'));
const executablePath = process.env.CHROMIUM_BIN ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser = await chromium.launch({headless:true,executablePath});
const checks=[],errors=[];
const report=()=>writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));
try {
  for(const locale of ['ko','en','ja']) {
    const messages=JSON.parse(readFileSync(join(root,`src/i18n/locales/${locale}.json`),'utf8'));
    const named=text=>messages[Object.keys(ko).find(key=>ko[key]===text)] ?? text;
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    await context.addInitScript(locale=>{localStorage.setItem('kbo.display.locale',locale);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));},locale);
    const page=await context.newPage();page.on('pageerror',e=>{errors.push(String(e));report();});page.on('dialog',d=>d.accept());
    await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
    await page.goto(pathToFileURL(resolve(process.env.CAMPUS_PAGE)).href);
    await page.locator('input[type=file]').first().setInputFiles(resolve(process.env.CAMPUS_SAVE));
    await page.locator('nav.tabs').waitFor({timeout:300_000});
    await page.waitForFunction(()=>!document.querySelector('fieldset.controls')?.disabled,null,{timeout:300_000});
    await page.getByRole('button',{name:named('우리 구단'),exact:true}).first().click();
    await page.locator('.club-head').getByRole('button',{name:messages['ui.myClub.text.52382940'],exact:true}).click();
    await page.locator('.office-tabs').getByRole('button',{name:messages['ui.office.sECTIONS.b4de61be'],exact:true}).click();
    const canvas=page.locator('.campus-scene');await canvas.waitFor();await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator('.campus-facility-list button').count(),11);
    // Select even an unbuilt farm facility: its site must come forward and its original information remain available.
    await page.locator('.campus-facility-list button').nth(9).click();
    await page.waitForFunction(()=>document.querySelectorAll('.campus-sites button')[1]?.getAttribute('aria-pressed')==='true');
    await page.locator('.campus-sites button').first().click();
    await page.getByRole('button',{name:messages['port.content.campus.rotate'],exact:true}).focus();
    await page.keyboard.press('Enter');
    await page.locator('.campus-map .campus-toolbar select').selectOption('night');
    await page.locator('.campus-map .campus-toolbar select').selectOption('day');
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:1000});
      await page.getByRole('button',{name:messages['port.content.campus.fit'],exact:true}).click();
      const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
      await settle();
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.equal(overflow,0,`${locale}/${width}`);
      const draws=[];
      if(locale==='ko') for(let i=0;i<24;i++) {
        await page.getByRole('button',{name:messages['port.content.campus.rotate'],exact:true}).click();await settle();
        if(i>=4) draws.push(Number(await canvas.getAttribute('data-paint-ms')));
      }
      await page.screenshot({path:join(out,`${locale}-${width}.png`),fullPage:true});
      checks.push({locale,width,overflow,draws,max:draws.length?Math.max(...draws):null});report();
    }
    // Destroy the canvas when leaving the office subsection; returning creates a new canvas without a stale loop.
    await page.setViewportSize({width:1440,height:1000});
    await page.locator('.office-tabs button').first().click();assert.equal(await canvas.count(),0);
    await page.locator('.office-tabs').getByRole('button',{name:messages['ui.office.sECTIONS.b4de61be'],exact:true}).click();await canvas.waitFor();
    await context.close();
  }
  assert.deepEqual(errors,[]);
  for(const row of checks) if(row.max!==null) assert.ok(row.max<=(row.width===390?16:8),`draw budget ${row.width}: ${row.max}ms`);
  report();console.log(JSON.stringify({passed:true,checks:checks.length,draws:checks.filter(x=>x.max!==null).map(x=>({width:x.width,max:x.max}))}));
} catch(e) {errors.push(String(e));report();throw e;}
finally {await browser.close();}
