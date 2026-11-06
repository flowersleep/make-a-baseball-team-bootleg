import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1280,height:900}});
const file=path.resolve('../../outputs/미국형-설정제안-20261028/신인시장-확장규칙.html');
const report=[];
try{
 await page.goto(pathToFileURL(file).href);await page.evaluate(()=>document.fonts.ready);
 for(const lang of ['ko','en','ja']){
  await page.click(`[data-lang="${lang}"]`);
  const result=await page.evaluate(()=>({lang:document.documentElement.lang,visible:[...document.querySelectorAll('article')].filter(x=>!x.hidden).map(x=>x.lang),sections:document.querySelector('article:not([hidden])').querySelectorAll('section').length,font:document.fonts.check('16px Pretendard'),fontJP:document.fonts.check('16px PretendardJP'),overflow:document.documentElement.scrollWidth>innerWidth}));
  if(result.lang!==lang||result.visible.join()!==lang||result.sections!==10||!result.font||!result.fontJP||result.overflow)throw new Error(JSON.stringify(result));
  await page.screenshot({path:`../audits/us-amateur-proposal-${lang}.png`});report.push(result);
 }
 await page.setViewportSize({width:390,height:844});
 for(const lang of ['ko','en','ja']){
  await page.click(`[data-lang="${lang}"]`);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Mobile overflow '+lang);
 }
 fs.writeFileSync('../audits/us-amateur-proposal-ui.json',JSON.stringify({file,desktop:report,mobileWidth:390,mobileLocales:['ko','en','ja'],passed:true},null,2));
 console.log(JSON.stringify({passed:true,locales:report.length}));
}finally{await browser.close()}
