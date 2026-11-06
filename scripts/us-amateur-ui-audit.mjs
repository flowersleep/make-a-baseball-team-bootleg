import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('../audits');await fs.mkdir(out,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:5187,strictPort:true}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const receipt={checkedAt:new Date().toISOString(),locales:[],actions:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',error=>receipt.errors.push(String(error)));
 await page.goto('http://127.0.0.1:5187/tests/browser/us-amateur.html');await page.waitForFunction(()=>window.amateurTest);await page.evaluate(()=>document.fonts.ready);
 const initial=await page.evaluate(()=>window.amateurTest.snapshot());
 for(const locale of ['ko','en','ja']){
  await page.locator(`[data-locale="${locale}"]`).click();const labels=await page.evaluate(()=>window.amateurTest.labels());await page.getByRole('heading',{name:labels.title,exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.amateurTest.snapshot()),initial,'Language must not alter draft data');
  const font=await page.evaluate(()=>getComputedStyle(document.body).fontFamily);assert.match(font,/Pretendard/);
  await page.setViewportSize({width:1280,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(out,`us-amateur-ui-${locale}.png`),fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${locale}: mobile overflow`);
  receipt.locales.push({locale,font,desktopOverflow:false,mobileOverflow:false,stateUnchanged:true});
 }
 await page.setViewportSize({width:1280,height:1000});await page.locator('[data-locale="en"]').click();
 const labels=await page.evaluate(()=>window.amateurTest.labels()),name=await page.evaluate(()=>window.amateurTest.name());
 await page.getByLabel(labels.search,{exact:true}).fill(name);await page.getByRole('button',{name:labels.details,exact:true}).first().click();await page.getByRole('button',{name:labels.pick,exact:true}).click();
 assert.equal(await page.evaluate(()=>window.amateurTest.count()),1);receipt.actions.push('Search, review and select player');
 await page.getByRole('button',{name:labels.submit,exact:true}).click();const sign=page.getByRole('button',{name:labels.sign,exact:true});await sign.waitFor();assert.equal(await sign.isEnabled(),true);receipt.actions.push('Original seeded negotiation accepted');
 await page.evaluate(()=>window.amateurTest.setOwned(175));await page.getByText(labels.noRoom,{exact:true}).waitFor();assert.equal(await sign.isDisabled(),true);receipt.actions.push('175-player capacity blocks signing');
 await page.evaluate(()=>{window.amateurTest.setOwned(174);window.amateurTest.setCash(1)});await page.getByText(labels.noCash,{exact:true}).waitFor();assert.equal(await sign.isDisabled(),true);receipt.actions.push('Cash shortage blocks signing');
 await page.evaluate(()=>window.amateurTest.setCash(50_000_000));await sign.click();assert.equal(await page.evaluate(()=>window.amateurTest.owned()),175);assert.equal(await page.evaluate(()=>JSON.parse(window.amateurTest.snapshot()).talks[window.amateurTest.acceptedId].status),'signed');
 const signed=await page.evaluate(()=>JSON.parse(window.amateurTest.snapshot()).talks[window.amateurTest.acceptedId]);assert.equal(signed.signedOn,'2026-07-11');assert.equal(await page.evaluate(()=>window.amateurTest.cash()),50_000_000-signed.acceptedUSD);receipt.actions.push('Signing commits actual date and bonus exactly once');
 assert.deepEqual(receipt.errors,[]);assert.equal(await page.getByRole('alert').count(),0);receipt.success=true;await fs.writeFile(path.join(out,'us-amateur-ui.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt,null,2));
}finally{await browser.close();await server.close()}
