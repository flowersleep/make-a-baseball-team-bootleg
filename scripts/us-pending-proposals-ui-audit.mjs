import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const receipt={checkedAt:new Date().toISOString(),proposalsOnly:true,views:[],errors:[]};
const reportPath=process.env.US_PROPOSAL_REPORT??'../audits/us-pending-proposals-ui.json';
const shotsPrefix=process.env.US_PROPOSAL_SHOTS_PREFIX??'../audits/us-proposal';
try{
 const names=process.env.US_PROPOSAL_NAMES?process.env.US_PROPOSAL_NAMES.split('|'):['개막명단-처리시점','재참가-후보와-신규공급','룰5-반환수락','겨울이후-FA시장','시즌중-FA배치','계약전-FA배치','개막후보-빈자리','웨이버-청구와-배치','룰5-시험기간'];
 for(const [index,name] of names.entries()){
  const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>receipt.errors.push(String(e)));
  await page.goto(pathToFileURL(path.resolve('../../outputs/미국형-설정제안-20261028',name+'.html')).href);
  const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  for(const locale of ['ko','en','ja']){
   await page.locator(`[data-lang="${locale}"]`).click();await page.evaluate(()=>document.fonts.ready);
   assert.equal(await page.locator('article:visible').getAttribute('lang'),locale);
   const doc=await cdp.send('DOM.getDocument'),nodes=await cdp.send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'h1,p,th,td,button'}),fonts=new Set();
   for(const nodeId of nodes.nodeIds){for(const f of (await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts)if(f.glyphCount)fonts.add(f.familyName);}
   assert.ok(fonts.size>0&&[...fonts].every(f=>f.includes('Pretendard')));
   for(const width of [1280,390]){
    await page.setViewportSize({width,height:1000});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:`${shotsPrefix}-${index}-${locale}-${width}.png`,fullPage:true});
   }
   receipt.views.push({name,locale,fonts:[...fonts],overflow:false});
  }await page.close();
 }
 assert.deepEqual(receipt.errors,[]);await fs.writeFile(reportPath,JSON.stringify({...receipt,passed:true},null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close()}
