import {chromium} from 'playwright-core';
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),checks=[];
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1440,height:960}});
 await page.addInitScript(()=>{localStorage.setItem('kbo.display.locale','ko');localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new',theme:'light'}));});
 await page.goto('http://127.0.0.1:5178/');await page.locator('[data-league-select="npb"]').click();
 await page.locator('.career-setup > .bento-choices').getByRole('radio',{name:/도전 시나리오/}).click();
 await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:960});
  const result=await page.evaluate(()=>window.axe.run(document.querySelector('.career-setup'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));
  checks.push({width,violations:result.violations,incomplete:result.incomplete.map(r=>({id:r.id,nodes:r.nodes.length}))});
 }
 writeFileSync(resolve('../audits/career-ui-20261112/accessibility.json'),JSON.stringify(checks,null,2));
 assert.ok(checks.every(c=>c.violations.length===0));
}finally{await browser.close();}
