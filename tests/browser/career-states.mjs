import {chromium} from 'playwright-core';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const out=resolve('../audits/career-ui-20261112');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:960}});
try{
 await page.goto('http://127.0.0.1:5178/tests/browser/career-states.html');
 await page.locator('.career-setup > .bento-choices').getByRole('radio',{name:/기존 구단 맡기/}).click();
 await page.getByRole('button',{name:'구단 살펴보기',exact:true}).click();
 await page.getByRole('status').filter({hasText:'QA loading'}).waitFor();
 assert.equal(await page.locator('.career-setup > .bento-choices button:not(:disabled)').count(),0);
 await page.getByRole('alert').filter({hasText:'QA recoverable failure'}).waitFor();
 await page.screenshot({path:resolve(out,'state-error.png')});
 await page.getByRole('button',{name:'구단 살펴보기',exact:true}).click();
 await page.getByRole('status').filter({hasText:/조건에 맞는/}).waitFor();
 assert.equal(await page.getByRole('alert').count(),0);
 assert.equal(await page.getByRole('button',{name:'단장으로 부임',exact:true}).isDisabled(),true);
 await page.screenshot({path:resolve(out,'state-empty.png')});
 writeFileSync(resolve(out,'state-ui.json'),JSON.stringify({loadingDisablesActions:true,recoverableError:true,retry:true,emptyDisablesAppointment:true}));
}finally{await browser.close();}
