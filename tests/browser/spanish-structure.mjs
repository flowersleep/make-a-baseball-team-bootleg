import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'../..'),out=resolve(process.argv[2]||'../audits/es0-ui');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'}),checks=[],errors=[],network=[];
try{for(const initial of ['ko','en','ja','es']){
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.addInitScript(locale=>{
  localStorage.setItem('kbo.display.locale',locale);
  window.__decoded=0;const Native=DecompressionStream;
  window.DecompressionStream=class extends Native{constructor(format){super(format);window.__decoded++}};
 },initial);
 await context.route(/^https?:\/\//,route=>{network.push(route.request().url());return route.abort();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(pathToFileURL(join(root,'dist/index.html')).href);
 await page.locator('.language-picker select').first().waitFor({timeout:60000});
 await page.waitForFunction(locale=>document.documentElement.lang===locale,initial);
 const options=await page.locator('.language-picker select').first().locator('option').evaluateAll(options=>options.map(o=>o.value));
 if(options.join(',')!=='ko,en,ja')throw new Error('Pending Spanish leaked into choices '+options);
 const selected=await page.locator('.language-picker select').first().inputValue();
 if(selected!==(initial==='es'?'en':initial))throw new Error('Blank or incorrect visible language '+selected);
 const loaded=await page.evaluate(()=>window.__decoded);
 if(loaded!==(initial==='ko'?0:initial==='es'?2:1))throw new Error('Unexpected eager catalog decoding '+loaded);
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});await page.evaluate(()=>document.fonts.ready);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  if(overflow)throw new Error('Initial screen overflow '+overflow);
  await page.screenshot({path:join(out,`${initial}-${width}.png`)});
  checks.push({initial,width,options,selected,decoded:loaded,overflow,title:await page.locator('h1').first().innerText()});
 }
 if(initial==='ko'){
  for(const locale of ['en','ja','en','ko']){
   await page.locator('.language-picker select').first().selectOption(locale);
   await page.waitForFunction(locale=>document.documentElement.lang===locale,locale);
  }
  if(await page.evaluate(()=>window.__decoded)!==2)throw new Error('Catalog was decoded more than once');
 }
 await context.close();
}if(errors.length||network.length)throw new Error(JSON.stringify({errors,network}));console.log(JSON.stringify({passed:true,checks}));}
finally{writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors,network},null,2));await browser.close();}
