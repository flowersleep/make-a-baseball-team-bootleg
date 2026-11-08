import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'../..'),out=resolve(process.argv[2]);mkdirSync(out,{recursive:true});
const ko=JSON.parse(readFileSync(root+'/src/i18n/locales/ko.json','utf8')),checks=[],errors=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{for(const locale of ['ko','en','ja']){
 const res=JSON.parse(readFileSync(root+'/src/i18n/locales/'+locale+'.json','utf8'));
 const text=s=>res[Object.keys(ko).find(k=>ko[k]===s)]||s;
 const context=await browser.newContext({viewport:{width:390,height:900}});
 await context.addInitScript(locale=>{localStorage.setItem('kbo.display.locale',locale);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'legacy'}));},locale);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>{const all=d.getByRole('button',{name:text('모두 확인'),exact:true});await(await all.count()?all:d.getByRole('button',{name:text('확인'),exact:true})).click();});
 await page.goto(pathToFileURL(root+'/dist/index.html').href);
 await page.locator('input[type=file]').first().setInputFiles(root+'/tests/fixtures/save-1.4.0.json.gz');
 await page.locator('nav.tabs').waitFor({timeout:180000});
 await page.getByRole('button',{name:res['ui.app.tABS.label.e0cee61a'],exact:true}).click();
 await page.getByRole('button',{name:res['ui.games.gameTable.f934b6e0'],exact:true}).first().click();
 await page.getByRole('tab',{name:res['ui.boxScore.boxScore.a1298173'],exact:true}).click();
 await page.locator('.match-controls input[type=range]').fill('5');
 await page.locator('.match-pitches').scrollIntoViewIfNeeded();
 const result=await page.evaluate(()=>({renderer:document.querySelector('.match-port')?.getAttribute('data-match-renderer'),vendor:!!window.KaspenaPresentation,fields:document.querySelectorAll('.match-field,.match-camera-controls').length,zone:document.querySelectorAll('.match-zone').length,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}));
 if(result.renderer!=='text'||result.vendor||result.fields||result.zone!==1||result.overflow)throw new Error(JSON.stringify(result));
 await page.screenshot({path:join(out,locale+'.png')});checks.push({locale,...result});
 await context.close();
}if(errors.length)throw new Error(errors.join(';'));console.log(JSON.stringify({passed:true,checks}));}
finally{writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
