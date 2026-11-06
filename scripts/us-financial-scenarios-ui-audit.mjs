import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve(process.argv[2]??'../audits/us-financial-scenarios-ui-'+Date.now());await fs.mkdir(root);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const receipt={checkedAt:new Date().toISOString(),componentFixtureOnly:true,views:[],errors:[],passed:false};
try{
 for(const locale of ['ko','en','ja']){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  await page.goto(process.env.US_SCENARIO_URL??'http://127.0.0.1:5184/tests/browser/us-financial-scenarios.html');await page.getByTestId('ready').waitFor();await page.locator(`[data-locale="${locale}"]`).click();
  const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8')),select=page.getByRole('combobox',{name:messages['port.us.setup.scenario'],exact:true});
  for(const id of ['ward','rescue','fantasy'])assert.equal(await select.locator(`option[value="${id}"]`).evaluate(n=>n.disabled),true);
  for(const scenario of ['recession','unpopular']){
   await select.selectOption(scenario);await page.getByRole('button',{name:messages['port.us.setup.save'],exact:true}).click();
   await page.waitForFunction(expected=>JSON.parse(document.querySelector('[data-testid="committed"]').textContent||'null')?.setup.scenario===expected,scenario);
   const saved=JSON.parse(await page.getByTestId('committed').textContent());assert.equal(saved.setup.scenarioRulesVersion,1);assert.equal(saved.setup.scenario,scenario);
   await page.locator('.us-scenario-status').waitFor();await page.evaluate(()=>document.fonts.ready);
   const body=await page.locator('body').innerText();assert.equal(body.includes('port.us.'),false);assert.ok(body.includes(messages['port.us.scenario.'+scenario]));
   if(locale!=='ko')assert.equal(/[가-힣]/.test(await page.locator('.us-scenario-status').innerText()),false);
   const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
   const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'.us-scenario-status strong,.us-scenario-status p,.us-setup label,.us-setup p'}),fonts=new Set();
   for(const nodeId of nodes.nodeIds)for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);
   assert.ok(fonts.size&&[...fonts].every(f=>f.includes('Pretendard')));await cdp.detach();
   for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:path.join(root,`${scenario}-${locale}-${width}.png`),fullPage:true});
   }
   receipt.views.push({locale,scenario,fonts:[...fonts],newGameOptIn:true,unimplementedChoicesDisabled:true,overflow:false});
  }
  await page.close();
 }
 assert.deepEqual(receipt.errors,[]);receipt.passed=true;
}catch(e){receipt.error=String(e.stack??e);throw e}finally{await browser.close();await fs.writeFile(path.join(root,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({root,...receipt}));}
