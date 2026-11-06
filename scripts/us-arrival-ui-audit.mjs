import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),presentationFixtureOnly:true,views:[],errors:[]};
try{
 for(const size of [26,28])for(const locale of ['ko','en','ja']){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  await page.goto(`http://127.0.0.1:5179/tests/browser/us-arrival.html${size===28?'?september':''}`);await page.getByTestId('ready').waitFor();await page.locator(`[data-locale="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('input[type="checkbox"]:checked').count(),size);
  const approve=page.locator('button.primary');await approve.click();const result=JSON.parse(await page.getByTestId('action').textContent());assert.equal(result.type,'approve');assert.equal(new Set(result.major).size,size);
  await page.locator('input[type="checkbox"]:checked').first().uncheck();assert.equal(await approve.isDisabled(),true);await page.locator('section .actions button').first().click();assert.equal(await approve.isDisabled(),false);
  const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'h2,h3,p,td,th,button'}),fonts=new Set();
  for(const nodeId of nodes.nodeIds)for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);
  assert.ok(fonts.size&&[...fonts].every(f=>f.includes('Pretendard')));
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:`../audits/us-arrival-${size}-${locale}-${width}.png`,fullPage:true});}
  await page.locator('section .actions button').last().click();assert.equal(JSON.parse(await page.getByTestId('action').textContent()).type,'withdraw');receipt.views.push({size,locale,fonts:[...fonts],approval:true,withdrawal:true,overflow:false});await page.close();
 }
 assert.deepEqual(receipt.errors,[]);receipt.status='PASS';
}catch(e){receipt.status='FAIL';receipt.failure=String(e);throw e;}finally{await browser.close();await fs.writeFile('../audits/us-arrival-ui.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));}
