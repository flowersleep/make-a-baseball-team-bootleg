import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'../..'),fixture=resolve(process.argv[2]),out=resolve(process.argv[3]);
mkdirSync(out,{recursive:true});
const ko=JSON.parse(readFileSync(root+'/src/i18n/locales/ko.json','utf8')),checks=[],errors=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {for(const locale of (process.env.RELAY_LOCALES||'ko,en,ja').split(','))for(const width of [1440,390]){
 const fallback=locale==='es'?JSON.parse(readFileSync(root+'/src/i18n/locales/en.json','utf8')):{};
 const res={...fallback,...JSON.parse(readFileSync(root+'/src/i18n/locales/'+locale+'.json','utf8'))};
 const text=s=>res[Object.keys(ko).find(k=>ko[k]===s)]||s;
 const context=await browser.newContext({viewport:{width,height:1000}});
 await context.addInitScript(locale=>{localStorage.setItem('kbo.display.locale',locale);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'legacy'}));},locale);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>{const all=d.getByRole('button',{name:text('모두 확인'),exact:true});await(await all.count()?all:d.getByRole('button',{name:text('확인'),exact:true})).click();});
 await page.goto(pathToFileURL(root+'/dist/index.html').href);
 await page.getByRole('button',{name:res['ui.app.app.b1c35543'],exact:true}).click();
 const quality=page.getByRole('combobox',{name:res['port.content.relay.quality'],exact:true});
 const chosenQuality=width===390?'low':locale==='ko'?'medium':'high';
 await quality.selectOption(chosenQuality);
 await page.getByRole('dialog').locator('button.close').click();
 await page.locator('input[type=file]').first().setInputFiles(fixture);
 await page.locator('nav.tabs').waitFor({timeout:180000});
 await page.getByRole('button',{name:res['ui.app.tABS.label.e0cee61a'],exact:true}).click();
 await page.getByRole('button',{name:res['ui.games.gameTable.f934b6e0'],exact:true}).first().click();
 await page.getByRole('tab',{name:res['ui.boxScore.boxScore.a1298173'],exact:true}).click();
 const controls=page.locator('.match-controls'),range=controls.locator('input[type=range]');
 // A real stored game's reconstructed first plate appearance, never a fabricated trace.
 await range.fill('5');
 const cameras=[];
 for(const camera of ['lineup','centerfield','infield','lineup']) {
  await page.locator('.match-camera-controls select').selectOption(camera);
  await page.locator('.match-field').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>{const i=document.querySelector('.flBg');return i&&!i.hidden&&i.complete&&i.naturalWidth>0;},null,{timeout:90000});
  const image=await page.locator('.flBg').getAttribute('src');
  const file=`${locale}-${width}-${camera}.png`;await page.screenshot({path:join(out,file)});
  cameras.push({camera,image,file});
 }
 const stats=await page.evaluate(()=>({...window.KaspenaPresentation.stadium.bakeStats}));
 if(stats.baked!==3)throw new Error(`Expected one bake per camera: ${JSON.stringify(stats)}`);
 if(cameras[0].image!==cameras[3].image)throw new Error('Camera cache was not reused');
 const badges=await page.locator('.flNumber').count(),trace=await page.locator('.match-field').getAttribute('data-trace');
 if(trace!=='recorded'||!badges)throw new Error('Recorded identities/jersey labels are missing');
 for(let frame=6;frame<40&&await page.locator('.match-tunnel path').count()<2;frame++) {
  await range.fill(String(frame));await page.waitForTimeout(50);
 }
 await page.locator('.match-side').scrollIntoViewIfNeeded();
 const curves=await page.locator('.match-tunnel path').count();
 if(curves!==2)throw new Error('Current and previous pitch comparison not shown');
 await page.screenshot({path:join(out,`${locale}-${width}-pitch.png`)});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 if(overflow>0)throw new Error('Horizontal page overflow '+overflow);
 // Leave the live relay: no pending render survives the component.
 await page.keyboard.press('Escape');
 await page.waitForTimeout(100);
 const unmounted=await page.locator('.match-field').count()===0;
 const pending=await page.evaluate(()=>window.KaspenaPresentation.stadium.bakeStats.pending);
 if(!unmounted||pending)throw new Error('Relay did not dispose pending work');
 checks.push({locale,width,quality:chosenQuality,cameras,stats,badges,trace,curves,overflow,unmounted,pending});
 writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));
 await context.close();
}if(errors.length)throw new Error(errors.join(';'));console.log(JSON.stringify({passed:true,checks:checks.length}));}
finally{writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
