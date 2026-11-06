import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const target=path.resolve('../../outputs/미국형-설정제안-20261028/',process.argv[2]??'국제계약-진행방식.html'),prefix=process.argv[3]??'us-international-proposal';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const result={proposalOnly:true,locales:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1100,height:1000}});page.on('pageerror',e=>result.errors.push(String(e)));
 await page.goto(pathToFileURL(target).href);
 for(const locale of ['ko','en','ja']){
  await page.locator(`[data-lang="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const fontStatus=await page.evaluate(()=>[...document.fonts].map(f=>({family:f.family,status:f.status})));
  assert.ok(fontStatus.some(f=>f.status==='loaded'&&f.family.includes('Pretendard')));
  for(const width of [1100,390]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.resolve(`../audits/${prefix}-${locale}-${width}.png`),fullPage:true});}
  result.locales.push({locale,fontStatus,overflow:false});
 }
 assert.deepEqual(result.errors,[]);await fs.writeFile(path.resolve(`../audits/${prefix}-ui.json`),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close()}
