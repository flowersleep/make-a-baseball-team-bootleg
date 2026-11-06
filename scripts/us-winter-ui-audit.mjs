import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('../audits'),server=await createServer({server:{host:'127.0.0.1',port:5189,strictPort:true,fs:{allow:[process.cwd(),out]}}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),componentPresentationOnly:true,locales:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
 const fixture='/@fs/'+path.join(out,'us-winter-ui-state.json').replaceAll('\\','/');
 await page.goto('http://127.0.0.1:5189/tests/browser/us-winter.html?fixture='+encodeURIComponent(fixture));await page.locator('tbody tr:visible').first().waitFor({timeout:60000});
 for(const locale of ['ko','en','ja']){
  await page.locator(`[data-locale="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const font=await page.evaluate(()=>getComputedStyle(document.body).fontFamily);assert.match(font,/Pretendard/);assert.equal((await page.locator('body').innerText()).includes('port.us.'),false);
  const pass={ko:'청구하지 않음',en:'No claim',ja:'見送り'}[locale];
  await page.getByRole('button',{name:pass,exact:true}).first().click();assert.equal(JSON.parse(await page.locator('[data-testid="action"]').innerText()).command,'waiverResponse');
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const overflow=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,elements:[...document.querySelectorAll('main,section,output,nav,input,select,.actions,.table-wrap')].filter(e=>e.getBoundingClientRect().right>innerWidth).map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right}))}));assert.equal(overflow.scroll>width,false,JSON.stringify(overflow));await page.screenshot({path:path.join(out,`us-winter-${locale}-${width}.png`),fullPage:true});}
  receipt.locales.push({locale,font,waiverAction:true,overflow:false});
 }
 assert.deepEqual(receipt.errors,[]);await fs.writeFile(path.join(out,'us-winter-ui.json'),JSON.stringify({...receipt,passed:true},null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();await server.close()}
