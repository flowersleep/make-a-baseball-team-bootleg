import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve(process.argv[2]??'../audits/us-past-scenario-ui-'+Date.now());await fs.mkdir(root);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),componentFixtureOnly:true,views:[],errors:[],passed:false};
try{
 for(const locale of ['ko','en','ja']){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  await page.goto('http://127.0.0.1:5185/tests/browser/us-financial-scenarios.html?fresh=1');await page.getByTestId('ready').waitFor();await page.locator(`[data-locale="${locale}"]`).click();
  const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8')),scenario=page.getByRole('combobox',{name:messages['port.us.setup.scenario'],exact:true}),year=page.locator('input[type=number]');
  await scenario.selectOption('past');assert.equal(await year.inputValue(),'2016');assert.equal(await page.locator('input[type=date]').first().inputValue(),'2018-03-26');
  await year.fill('2030');await scenario.selectOption('unpopular');await scenario.selectOption('past');assert.equal(await year.inputValue(),'2030');
  await page.getByRole('button',{name:messages['port.us.scenario.resetYear'].replace('{year}','2016'),exact:true}).click();assert.equal(await year.inputValue(),'2016');
  await page.locator('[data-us-city="0"]').fill('Audit A');await page.locator('[data-us-city="1"]').fill('Audit B');
  await page.getByRole('button',{name:messages['port.us.setup.save'],exact:true}).click();await page.locator('.us-scenario-status').waitFor();
  const s=JSON.parse(await page.getByTestId('committed').textContent());assert.equal(s.year,2016);assert.equal(s.setup.foundingYear,2016);assert.equal(s.setup.scenario,'past');assert.equal(s.setup.scenarioRulesVersion,undefined);assert.equal(s.setup.calendars.MLB.opening,'2018-03-26');
  const text=await page.locator('.us-scenario-status').innerText();assert.ok(text.includes('2016')&&text.includes('2026'));assert.equal(text.includes('port.us.'),false);if(locale!=='ko')assert.equal(/[가-힣]/.test(text),false);
  await page.evaluate(()=>document.fonts.ready);const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'.us-scenario-status strong,.us-scenario-status p,.us-setup p,.us-setup button'}),fonts=new Set();
  for(const nodeId of nodes.nodeIds)for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);
  assert.ok(fonts.size&&[...fonts].every(f=>f.includes('Pretendard')));
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const clipped=await page.locator('.us-setup-grid').first().locator('select').evaluateAll(nodes=>nodes.filter(n=>{const style=getComputedStyle(n),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font=style.font;return ctx.measureText(n.selectedOptions[0].text).width>n.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-24}).map(n=>n.selectedOptions[0].text));assert.deepEqual(clipped,[]);
   await page.screenshot({path:path.join(root,`${locale}-${width}.png`),fullPage:true});}
  receipt.views.push({locale,fonts:[...fonts],sourcePreset:2016,manualYearPreserved:true,calendarShifted:true,savedYear:2016,overflow:false});await page.close();
 }
 assert.deepEqual(receipt.errors,[]);receipt.passed=true;
}catch(e){receipt.error=String(e.stack??e);throw e}finally{await browser.close();await fs.writeFile(path.join(root,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({root,...receipt}));}
