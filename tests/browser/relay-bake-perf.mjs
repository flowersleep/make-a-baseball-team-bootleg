import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'../..'),out=resolve(process.argv[2]);mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'}),rows=[];
try{for(const mode of ['worker','main']){
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3});
 const page=await context.newPage(),cdp=await context.newCDPSession(page);
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 await page.goto(pathToFileURL(root+'/dist/index.html').href);
 await page.waitForFunction(()=>!!window.KaspenaPresentation?.stadium);
 await page.waitForTimeout(1000);
 for(const camera of ['lineup','centerfield','infield']){
  rows.push(await page.evaluate(async({mode,camera})=>{
   const s=window.KaspenaPresentation.stadium;
   if(mode==='main')s.setWorkerBake(null);
   const raf=[],long=[];let measuring=true,last=performance.now();
   const observer=new PerformanceObserver(list=>long.push(...list.getEntries().map(e=>e.duration)));observer.observe({type:'longtask'});
   const tick=now=>{if(measuring){raf.push(now-last);last=now;requestAnimationFrame(tick)}};requestAnimationFrame(tick);
   const start=performance.now();
   const url=await s.requestPark({park:{capacity:30000},parkId:0,timeOfDay:'day',cam:camera,w:480,h:299,quality:'low',crowd:2});
   const ready=performance.now()-start;
   await new Promise(resolve=>setTimeout(resolve,200));
   measuring=false;observer.disconnect();
   if(!url)throw new Error('Bake failed');
   return {mode,camera,ready,raf,long,stats:{...s.bakeStats}};
  },{mode,camera}));
 }
 await context.close();
}console.log(JSON.stringify(rows));}
finally{writeFileSync(join(out,'report.json'),JSON.stringify(rows,null,2));await browser.close();}
