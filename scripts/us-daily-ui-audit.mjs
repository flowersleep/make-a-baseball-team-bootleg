import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('../audits'),server=await createServer({server:{host:'127.0.0.1',port:5192,strictPort:true,fs:{allow:[process.cwd(),out]}}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),report={checkedAt:new Date().toISOString(),componentPresentationOnly:true,views:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>report.errors.push(String(e)));
 const fixture='/@fs/'+path.join(out,'us-daily-ui-state.json').replaceAll('\\','/');
 await page.goto('http://127.0.0.1:5192/tests/browser/us-winter.html?daily&fixture='+encodeURIComponent(fixture));await page.getByTestId('ready').waitFor({timeout:90000});
 const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
 for(const locale of ['ko','en','ja']){
  const text=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8'));
  await page.locator(`[data-locale="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.getByText(text['port.us.winter.dailyHelp'],{exact:true}).count(),1);
  assert.equal((await page.locator('body').innerText()).includes('port.us.'),false);
  const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'h2,p,td,th,button,label'}),fonts=new Set();
  for(const nodeId of nodes.nodeIds){for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);}
  assert.ok(fonts.size>0&&[...fonts].every(f=>f.includes('Pretendard')),JSON.stringify([...fonts]));
  for(const width of [1280,390]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(out,`us-daily-${locale}-${width}.png`),fullPage:true});}
  await page.getByRole('button',{name:text['port.us.winter.nextRound'],exact:true}).click();assert.equal(await page.getByTestId('action').innerText(),'advance');
  report.views.push({locale,fonts:[...fonts],widths:[1280,390],translated:true,advanceAction:true});
 }
 assert.deepEqual(report.errors,[]);await fs.writeFile(path.join(out,'us-daily-ui.json'),JSON.stringify({...report,passed:true},null,2));console.log(JSON.stringify(report));
}finally{await browser.close();await server.close();}
