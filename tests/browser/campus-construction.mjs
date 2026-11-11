/* The approved winter actions through the built UI, including export/reload. Test fixtures stay read-only. */
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const out=resolve(process.env.CAMPUS_OUTPUT);mkdirSync(out,{recursive:true});
const m=JSON.parse(readFileSync('src/i18n/locales/ko.json','utf8'));
const initial=JSON.parse(gunzipSync(readFileSync(process.env.CAMPUS_SAVE)).toString()).snapshot.state;
const browser=await chromium.launch({headless:true,executablePath:['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)});
const errors=[],checks=[];
try {
 const context=await browser.newContext({viewport:{width:1280,height:1000}});
 await context.addInitScript(()=>{localStorage.setItem('kbo.display.locale','ko');localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new'}));});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.accept());
 await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
 const idle=()=>page.waitForFunction(()=>!!document.querySelector('nav.tabs')&&!document.querySelector('fieldset.controls')?.disabled,null,{timeout:300000});
 const office=async()=>{
  await page.getByRole('button',{name:'우리 구단',exact:true}).first().click();
  await page.locator('.club-head').getByRole('button',{name:m['ui.myClub.text.52382940'],exact:true}).click();
  await page.locator('.office-tabs').getByRole('button',{name:m['ui.office.sECTIONS.b4de61be'],exact:true}).click();
  await page.locator('.campus-construction').waitFor();
 };
 await page.goto(pathToFileURL(resolve(process.env.CAMPUS_PAGE)).href);
 await page.locator('input[type=file]').first().setInputFiles(resolve(process.env.CAMPUS_SAVE));await idle();await office();
 const form=page.locator('.campus-plot-form'),numbers=form.locator('input[type=number]');
 const position=async(x,y)=>{await numbers.nth(0).fill(String(x+1));await numbers.nth(1).fill(String(y+1));};
 const button=key=>page.locator('.campus-construction').getByRole('button',{name:m[key],exact:true});
 // Own an empty purchasable plot, lease an empty city plot, and return the latter before next season.
 const firstCell=kind=>{
  const site=initial.user.campus.sites.find(s=>s.id==='stadium');
  for(let y=0;y<site.d;y++)for(let x=0;x<site.w;x++)if(site.rows[y][x]===kind)return{x,y};
  throw Error('No test land');
 };
 const buy=firstCell('s');await position(buy.x,buy.y);
 await form.getByRole('button').filter({hasText:m['port.content.campus.buyLand'].split('{')[0]}).click();await idle();
 const lease=firstCell('c');await position(lease.x,lease.y);
 await form.getByRole('button').filter({hasText:m['port.content.campus.leaseLand'].split('{')[0]}).click();await idle();
 await button('port.content.campus.returnLand').click();await idle();
 checks.push('purchase, L5 lease and empty return');
 // Build at a legal free plot. All other works then share the existing construction lock.
 await page.locator('.campus-new-list').getByRole('button',{name:m['port.content.building.pitchLab'],exact:true}).click();
 await position(9,1);await button('port.content.campus.placeBuilding').click();await idle();
 assert.equal(await button('port.content.campus.moveBuilding').isDisabled(),true);
 checks.push('construction and shared winter lock');
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:m['ui.app.app.2ba578d5'],exact:true}).first().click()]);
 const path=join(out,download.suggestedFilename());await download.saveAs(path);
 const bytes=readFileSync(path),saved=JSON.parse((bytes[0]===31?gunzipSync(bytes):bytes).toString());
 const u=saved.snapshot.state.user,c=u.campus;
 assert.ok(c.placements.some(p=>p.building==='pitchLab'&&p.readyIn===2028));
 assert.ok(c.acquired.includes(`stadium:${buy.x},${buy.y}`));assert.ok(!c.acquired.includes(`stadium:${lease.x},${lease.y}`));
 assert.deepEqual(c.leases.find(l=>l.cell===`stadium:${lease.x},${lease.y}`),{cell:`stadium:${lease.x},${lease.y}`,from:2028,until:2027});
 assert.equal(initial.user.fund-u.fund,initial.user.campus.sites[0].cellPrice+70000);
 await page.locator('input[type=file]').first().setInputFiles(path);await idle();await office();
 await page.locator('.campus-new-list').getByRole('button',{name:m['port.content.building.pitchLab'],exact:true}).click();
 assert.equal(await button('port.content.campus.moveBuilding').isDisabled(),true);
 checks.push('UI save export and reload preserve paid construction and lease evidence');
 await page.screenshot({path:join(out,'winter.png'),fullPage:true});assert.deepEqual(errors,[]);
} catch(e){errors.push(String(e));throw e;}
finally {writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
