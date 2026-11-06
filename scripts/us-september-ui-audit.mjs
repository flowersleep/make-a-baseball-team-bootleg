import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),componentFixtureOnly:true,views:[],errors:[]};
try{
 for(const locale of ['ko','en','ja']){
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  await page.goto('http://127.0.0.1:5179/tests/browser/us-september.html');await page.getByTestId('ready').waitFor();await page.locator(`[data-locale="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);
  const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8'));
  assert.equal((await page.locator('body').innerText()).includes('port.us.'),false);
  const submit=page.getByRole('button',{name:messages['port.us.september.submit'],exact:true});assert.equal(await submit.isDisabled(),true);assert.equal(await page.locator('select').inputValue(),'');
  const ids=await page.locator('select option').evaluateAll(nodes=>nodes.map(n=>n.value).filter(Boolean));let selected;
  for(const id of ids){await page.locator('select').selectOption(id);if(await submit.isEnabled()){selected=id;break;}}
  assert.ok(selected);await submit.click();assert.deepEqual(JSON.parse(await page.getByTestId('action').innerText()),{type:'playingMarket',command:{kind:'septemberSelect',id:selected}});
  const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'h3,p,button,label,select'}),fonts=new Set();
  for(const nodeId of nodes.nodeIds)for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);
  assert.ok(fonts.size&&[...fonts].every(f=>f.includes('Pretendard')));
  for(const width of [1280,390]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:`../audits/us-september-${locale}-${width}.png`,fullPage:true});}
  receipt.views.push({locale,fonts:[...fonts],manualSelection:true,selectionAction:true,overflow:false});await page.close();
 }assert.deepEqual(receipt.errors,[]);receipt.status='PASS';
}catch(e){receipt.status='FAIL';receipt.failure=String(e);throw e;}finally{await browser.close();await fs.writeFile('../audits/us-september-ui.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));}
