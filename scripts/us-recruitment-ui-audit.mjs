import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('../audits'),server=await createServer({server:{host:'127.0.0.1',port:5188,strictPort:true}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),syntheticPresentationOnly:true,locales:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
 await page.goto('http://127.0.0.1:5188/tests/browser/us-recruitment.html');await page.locator('tbody tr').first().waitFor();
 for(const locale of ['ko','en','ja']){
  await page.locator(`[data-locale="${locale}"]`).click();await page.locator('tbody tr button').first().click();await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const font=await page.evaluate(()=>getComputedStyle(document.body).fontFamily);assert.match(font,/Pretendard/);
  assert.equal(await page.locator('tbody').first().locator('tr').count(),25);
  assert.equal(await page.locator('input[type=number]').isEnabled(),true);
  assert.equal((await page.locator('body').innerText()).includes('port.us.'),false);
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,locale+' overflow');await page.screenshot({path:path.join(out,`us-recruitment-${locale}-${width}.png`),fullPage:true});}
  receipt.locales.push({locale,font,prospectsVisible:25,overflow:false});
 }
 assert.deepEqual(receipt.errors,[]);await fs.writeFile(path.join(out,'us-recruitment-ui.json'),JSON.stringify({...receipt,passed:true},null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();await server.close()}
