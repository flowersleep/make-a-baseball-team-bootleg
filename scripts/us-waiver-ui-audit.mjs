import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),presentationFixtureOnly:true,views:[],errors:[]};
try{
 for(const locale of ['ko','en','ja']){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  await page.goto('http://127.0.0.1:5179/tests/browser/us-waiver.html');await page.getByTestId('ready').waitFor();await page.locator(`[data-locale="${locale}"]`).click();await page.locator('tbody button').first().click();await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('input[type="checkbox"]:checked').count(),26);
  const trial=page.getByTestId('trial');assert.equal(await trial.locator('tbody tr').count(),2);assert.match(await trial.textContent(),/15 \/ 15/);assert.match(await trial.textContent(),/0 \/ 15/);await trial.locator('summary').first().click();assert.equal(await trial.locator('li').count(),15);
  const submit=page.locator('button.primary');assert.equal(await submit.isDisabled(),false);const first=page.locator('input[type="checkbox"]:checked').first();await first.uncheck();assert.equal(await submit.isDisabled(),true);await page.locator('input[type="checkbox"]').first().check();assert.equal(await submit.isDisabled(),false);
  const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'h3,p,td,th,button'}),fonts=new Set();
  for(const nodeId of nodes.nodeIds)for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);
  assert.ok(fonts.size&&[...fonts].every(f=>f.includes('Pretendard')));assert.equal((await page.locator('body').textContent()).includes('port.us.'),false);
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:`../audits/us-waiver-${locale}-${width}.png`,fullPage:true});}
  await submit.click();const action=JSON.parse(await page.getByTestId('action').textContent());assert.equal(action.choice,'claim');assert.equal(new Set(action.major).size,26);
  receipt.views.push({locale,fonts:[...fonts],explicitRoster:true,overflow:false});await page.close();
 }assert.deepEqual(receipt.errors,[]);receipt.status='PASS';
}catch(e){receipt.status='FAIL';receipt.failure=String(e);throw e;}finally{await browser.close();await fs.writeFile('../audits/us-waiver-ui.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));}
