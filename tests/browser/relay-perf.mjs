import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {workerMemory} from './worker-memory.mjs';
const root=resolve(import.meta.dirname,'../..'),label=process.argv[3]||'probe',out=resolve(process.argv[4]||('../audits/c7-mobile-'+label));mkdirSync(out,{recursive:true});
const rows=[],errors=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {for(let repeat=0;repeat<3;repeat++) {
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
 await context.addInitScript(()=>{
   localStorage.setItem('kbo.display.locale','ko');localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'legacy'}));
   window.__long=[];new PerformanceObserver(list=>window.__long.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true});
 });
 const page=await context.newPage(),cdp=await context.newCDPSession(page);page.on('pageerror',e=>errors.push(String(e)));
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>{const all=d.getByRole('button',{name:'모두 확인',exact:true});await(await all.count()?all:d.getByRole('button',{name:'확인',exact:true})).click();});
 await page.goto(pathToFileURL(root+'/dist/index.html').href);
 await page.locator('input[type=file]').first().setInputFiles(root+'/tests/fixtures/save-1.4.0.json.gz');
 await page.locator('nav.tabs').waitFor({timeout:180000});
 await page.getByRole('button',{name:'경기',exact:true}).click();
 await page.getByRole('button',{name:'기록지 · 중계',exact:true}).first().click();
 await cdp.send('HeapProfiler.collectGarbage');
 if(process.env.RELAY_MAIN_THREAD==='1')await page.evaluate(()=>window.KaspenaPresentation?.stadium?.setWorkerBake?.(null));
 const workersBefore=await workerMemory(browser),before=await cdp.send('Runtime.getHeapUsage');
 await page.evaluate(()=>{window.__long=[];window.__frames=[];window.__measuring=true;let last=performance.now();function frame(now){if(!window.__measuring)return;window.__frames.push(now-last);last=now;requestAnimationFrame(frame)}requestAnimationFrame(frame)});
 const start=Date.now();await page.getByRole('tab',{name:'문자중계',exact:true}).click();
 await page.locator('.match-field').scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>[...document.querySelectorAll('.match-field img')].some(img=>img.complete&&img.naturalWidth>0),null,{timeout:90000});
 const readyMs=Date.now()-start;
 await page.waitForTimeout(8000);
 const metrics=await page.evaluate(()=>{window.__measuring=false;return {longTasks:window.__long,raf:window.__frames,bakes:window.KaspenaPresentation?.stadium?.bakeStats||null}});
 await cdp.send('HeapProfiler.collectGarbage');
 const workersAfter=await workerMemory(browser),after=await cdp.send('Runtime.getHeapUsage'),dom=await cdp.send('Memory.getDOMCounters');
 await page.screenshot({path:join(out,`relay-${repeat}.png`)});
 await page.keyboard.press('Escape');await page.waitForTimeout(100);
 rows.push({repeat,readyMs,before,after,workersBefore,workersAfter,workersAfterUnmount:await workerMemory(browser),dom,...metrics,unmounted:await page.locator('.match-field').count()===0});
 writeFileSync(join(out,'report.json'),JSON.stringify({label,viewport:'390x844',dpr:3,cpuSlowdown:4,rows,errors},null,2));
 await context.close();
}if(errors.length)throw new Error(errors.join(';'));console.log(JSON.stringify({passed:true,runs:rows.length}));}
finally{await browser.close();}
