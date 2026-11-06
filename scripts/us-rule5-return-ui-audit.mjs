import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),componentFixtureOnly:true,views:[],errors:[]};
try{
 for(const locale of ['ko','en','ja']){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  await page.goto('http://127.0.0.1:5179/tests/browser/us-rule5-return.html');await page.getByTestId('ready').waitFor();await page.locator(`[data-locale="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);
  const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8'));assert.equal((await page.locator('body').innerText()).includes('port.us.'),false);
  const accept=page.getByRole('button',{name:messages['port.us.rule5Return.accept'],exact:true}),reject=page.getByRole('button',{name:messages['port.us.rule5Return.reject'],exact:true});assert.equal(await accept.isDisabled(),true);assert.equal(await reject.isEnabled(),true);
  await page.locator('select').selectOption('AAA');assert.equal(await accept.isEnabled(),true);await accept.click();assert.deepEqual(JSON.parse(await page.getByTestId('action').innerText()),{kind:'rule5ReturnAnswer',noticeId:'notice:return-job',choice:'accept',level:'AAA'});
  await reject.click();assert.equal(JSON.parse(await page.getByTestId('action').innerText()).choice,'reject');
  const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'h3,h4,p,button,label,select'}),fonts=new Set();
  for(const nodeId of nodes.nodeIds)for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);
  assert.ok(fonts.size&&[...fonts].every(f=>f.includes('Pretendard')));
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:`../audits/us-rule5-return-${locale}-${width}.png`,fullPage:true});}
  await page.goto('http://127.0.0.1:5179/tests/browser/us-rule5-return.html?selector=1');await page.getByTestId('ready').waitFor();await page.locator(`[data-locale="${locale}"]`).click();
  const start=page.getByRole('button',{name:messages['port.us.rule5Return.start'],exact:true});assert.equal(await start.isDisabled(),true);
  await page.locator('select').nth(0).selectOption({index:1});await page.locator('select').nth(1).selectOption('AAA');assert.equal(await start.isEnabled(),true);await start.click();assert.equal(JSON.parse(await page.getByTestId('action').innerText()).kind,'rule5ReturnStart');
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:`../audits/us-rule5-return-start-${locale}-${width}.png`,fullPage:true});}
  receipt.views.push({locale,fonts:[...fonts],manualPlacement:true,acceptAndReject:true,startAction:true,overflow:false});await page.close();
 }assert.deepEqual(receipt.errors,[]);receipt.status='PASS';
}catch(e){receipt.status='FAIL';receipt.failure=String(e);throw e;}finally{await browser.close();await fs.writeFile('../audits/us-rule5-return-ui.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));}
