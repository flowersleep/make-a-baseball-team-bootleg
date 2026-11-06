import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('../audits'),server=await createServer({server:{host:'127.0.0.1',port:5190,strictPort:true,fs:{allow:[process.cwd(),out]}}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),componentPresentationOnly:true,views:[],errors:[]};
try{
 for(const mode of ['filing','selection']){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  const fixture='/@fs/'+path.join(out,`us-rule5-ui-${mode}.json`).replaceAll('\\','/');
  await page.goto('http://127.0.0.1:5190/tests/browser/us-winter.html?rule5&fixture='+encodeURIComponent(fixture));await page.getByTestId('ready').waitFor({timeout:90000});
  for(const locale of ['ko','en','ja']){
   const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8'));
   await page.locator(`[data-locale="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const font=await page.evaluate(()=>getComputedStyle(document.body).fontFamily);assert.match(font,/Pretendard/);assert.equal((await page.locator('body').innerText()).includes('port.us.'),false);
   if(mode==='filing'){
    const check=page.getByRole('checkbox').first();await check.check();await page.locator('section button.primary').click();
    const action=JSON.parse(await page.getByTestId('action').innerText());assert.equal(action.command,'rule5File');assert.ok(action.ids.length>0);await check.uncheck();
   }else{await page.getByRole('button',{name:messages['port.us.rule5.pass'],exact:true}).click();assert.equal(JSON.parse(await page.getByTestId('action').innerText()).command,'rule5Pass');}
   for(const width of [1280,390]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(out,`us-rule5-${mode}-${locale}-${width}.png`),fullPage:true});}
   receipt.views.push({mode,locale,font,action:true,overflow:false});
  }await page.close();
 }
 assert.deepEqual(receipt.errors,[]);await fs.writeFile(path.join(out,'us-rule5-ui.json'),JSON.stringify({...receipt,passed:true},null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();await server.close()}
