import {chromium} from '../../node_modules/playwright-core/index.mjs';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'../..'),out=resolve(process.argv[2]||'../audits/content-c2a-ui');mkdirSync(out,{recursive:true});
const ko=JSON.parse(readFileSync(root+'/src/i18n/locales/ko.json','utf8'));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const checks=[],errors=[];
try {for(const locale of ['ko','en','ja'])for(const mode of ['new','legacy']) {
 const res=JSON.parse(readFileSync(root+'/src/i18n/locales/'+locale+'.json','utf8'));
 const text=s=>res[Object.keys(ko).find(k=>ko[k]===s)]||s;
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.addInitScript(({locale,mode})=>{localStorage.setItem('kbo.display.locale',locale);localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:mode}));},{locale,mode});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>{const all=d.getByRole('button',{name:text('모두 확인'),exact:true});await(await all.count()?all:d.getByRole('button',{name:text('확인'),exact:true})).click();});
 await page.goto(pathToFileURL(root+'/dist/index.html').href);
 await page.locator('input[type=file]').first().setInputFiles(root+'/tests/fixtures/save-2.0.76.json.gz');
 await page.locator('nav.tabs').waitFor({timeout:180000});
 await page.locator('nav.tabs button').first().click();
 await page.getByRole('group',{name:res['ui.myClub.myClub.8cd1adbf']}).getByRole('button').nth(1).click();
 for(const kind of ['pitcher','batter']) {
  const tables=page.locator('.squad-table');
  await tables.nth(kind==='pitcher'?0:1).locator('button.link').first().click();
  const dialog=page.getByRole('dialog');await dialog.getByRole('tab',{name:text('기록'),exact:true}).click();
  await dialog.getByRole('button',{name:text('분석'),exact:true}).click();
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:1000});await page.evaluate(()=>document.fonts.ready);
   const body=await dialog.locator('.savant').innerText();
   if(!body.includes(res['port.content.savant.ui.countUnavailable']))throw new Error('Missing count-data disclosure');
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
   if(overflow>0)throw new Error('Horizontal overflow '+overflow);
   // The dialog is a scrolling surface: a screenshot of its entire tall child would include
   // clipped content and the page behind it. Scroll each heading into the real viewport.
   const headings=dialog.locator(mode==='new'?'.savant h3':'.savant h4'), screenshots=[];
   for(let view=0;view<await headings.count();view++) {
    await headings.nth(view).evaluate(el => el.scrollIntoView({block:'start'}));
    const file=`${locale}-${mode}-${kind}-${width}-view-${view}.png`;
    await page.screenshot({path:join(out,file)});
    screenshots.push({title:await headings.nth(view).innerText(),file});
   }
   checks.push({locale,mode,kind,width,overflow,charts:await dialog.locator('.savant svg').count(),screenshots});
  }
  await page.keyboard.press('Escape');await page.setViewportSize({width:1440,height:1000});
 }
 await context.close();
}if(errors.length)throw new Error(errors.join(';'));console.log(JSON.stringify({passed:true,checks:checks.length}));}
finally {writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
