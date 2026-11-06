import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('../audits'),server=await createServer({server:{host:'127.0.0.1',port:5191,strictPort:true,fs:{allow:[process.cwd(),out]}}});await server.listen();
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),receipt={checkedAt:new Date().toISOString(),componentPresentationOnly:true,views:[],errors:[]};
try{
 const fixture='/@fs/'+path.join(out,'us-opening-ui-review.json').replaceAll('\\','/');
 for(const [mode,url] of [['opening-unconfigured','/tests/browser/us-winter.html?opening&fixture='+encodeURIComponent(fixture)],['opening','/tests/browser/us-winter.html?opening&testLead=33&fixture='+encodeURIComponent(fixture)],['opening-blocked','/tests/browser/us-winter.html?opening&blocked&fixture='+encodeURIComponent(fixture)],['pool-initial','/tests/browser/us-draft-pool.html?initial'],['pool-final','/tests/browser/us-draft-pool.html']]){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  await page.goto('http://127.0.0.1:5191'+url);await page.getByTestId('ready').waitFor({timeout:90000});
  for(const locale of ['ko','en','ja']){
   const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8'));
   await page.locator(`[data-locale="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const font=await page.evaluate(()=>getComputedStyle(document.body).fontFamily);assert.match(font,/Pretendard/);assert.equal((await page.locator('body').innerText()).includes('port.us.'),false);
   const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'h2,p,td,th,button,dd,dt,summary,label'}),renderedFonts=new Set();
   for(const nodeId of nodes.nodeIds){const result=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});for(const f of result.fonts)if(f.glyphCount)renderedFonts.add(f.familyName);}
   assert.ok([...renderedFonts].every(f=>f.includes('Pretendard')),JSON.stringify({mode,locale,renderedFonts:[...renderedFonts]}));
   if(mode==='opening-unconfigured'){
    assert.equal(await page.getByRole('button',{name:messages['port.us.opening.approve'],exact:true}).isDisabled(),false);
    assert.equal(await page.getByText(messages['port.us.opening.calendarMissing'],{exact:true}).count(),0);
    assert.equal(await page.getByTestId('action').innerText(),'');
   }else if(mode==='opening'){
    const approve=page.getByRole('button',{name:messages['port.us.opening.approve'],exact:true});assert.equal(await page.getByRole('checkbox').filter({visible:true}).count(),40);
    const boxes=page.getByRole('checkbox'),index=await boxes.evaluateAll(nodes=>nodes.findIndex(n=>n.checked));
    const chosen=boxes.nth(index);await chosen.uncheck();assert.equal(await approve.isDisabled(),true);await chosen.check();await approve.click();
    const action=JSON.parse(await page.getByTestId('action').innerText());assert.equal(action.command,'openingRoster');assert.equal(action.ids.length,26);
   }else if(mode==='opening-blocked'){
    const revise=page.getByRole('button',{name:messages['port.us.opening.revise'],exact:true});assert.equal(await revise.isEnabled(),true);await revise.click();
    assert.equal(JSON.parse(await page.getByTestId('action').innerText()).command,'reviseOpening');
   }else{assert.equal(await page.getByRole('heading',{name:messages['port.us.poolHistory.title'],exact:true}).count(),1);assert.equal(await page.locator('tbody tr').count(),1);}
   for(const width of [1280,390]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(out,`us-${mode}-${locale}-${width}.png`),fullPage:true});}
   receipt.views.push({mode,locale,font,renderedFonts:[...renderedFonts],overflow:false});
  }await page.close();
 }
 assert.deepEqual(receipt.errors,[]);await fs.writeFile(path.join(out,'us-opening-pool-ui.json'),JSON.stringify({...receipt,passed:true},null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();await server.close()}
