import {_electron as electron} from 'playwright-core';
import {captureNativePage} from '../desktop/native-capture.mjs';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {decodeJSONParts} from '../../desktop/json-parts.mjs';
const {createSaveFiles}=createRequire(import.meta.url)('../../desktop/save-files.cjs');
const out=resolve('../audits/career-ui-20261112/native'),profile=join(out,'saves');mkdirSync(profile,{recursive:true});
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const disk=createSaveFiles(profile),errors=[],checks=[];let app,page;
if(process.env.CAREER_NATIVE_RESUME)checks.push(...JSON.parse(readFileSync(join(out,'report.json'),'utf8')).checks.filter(c=>c.observerChoice));
const report=()=>writeFileSync(join(out,'report.json'),JSON.stringify({checks,errors},null,2));
const read=async slot=>{const v=await disk.readParts(slot);return typeof v==='string'?JSON.parse(v):decodeJSONParts(v);};
const idle=()=>page.waitForFunction(()=>!!document.querySelector('nav.tabs')&&!document.querySelector('fieldset.controls')?.disabled&&!document.querySelector('[aria-busy=true]'),null,{timeout:300000});
async function launch(){
 app=await electron.launch({executablePath:resolve('../Baseball-Team-2.0.84-club.1-Career/BaseballTeam.exe'),args:['--port-test','--port-profile='+profile],env,timeout:60000});
 page=await app.firstWindow();page.on('pageerror',e=>{errors.push(String(e));report();});page.on('dialog',d=>d.accept());
 await page.addLocatorHandler(page.getByRole('alertdialog'),async d=>d.getByRole('button').last().click());
}
async function close(){const closed=app.waitForEvent('close',{timeout:180000});await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());await closed;app=null;}
try{
 await launch();
 if(!process.env.CAREER_NATIVE_RESUME){
  await page.evaluate(()=>{localStorage.setItem('kbo.display.locale','ko');localStorage.setItem('kbo-expansion-display',JSON.stringify({ui:'new',theme:'light'}));});await page.reload();
  await page.locator('[data-league-select="korean"]').click();
  const modes=page.locator('.career-setup > .bento-choices');await modes.getByRole('radio',{name:/리그 관전/}).click();
  assert.equal(await page.locator('.spectator-choice').count(),1);assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
  await modes.getByRole('radio',{name:/새 구단 창단/}).click();assert.equal(await page.locator('.ng-form').isVisible(),true);
  await modes.getByRole('radio',{name:/리그 관전/}).click();await page.locator('.spectator-choice .primary').click();
  await idle();await page.locator('.observer-appointment').waitFor();
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
  checks.push({observerChoice:true,otherChoicesClickable:true,observerStarted:true,windows:1});report();
  await page.locator('.observer-appointment').getByRole('button',{name:'기존 구단 맡기',exact:true}).click();
  await page.locator('.observer-appointment [role=radio]').first().click();
  await page.locator('.observer-appointment').getByRole('button',{name:'단장으로 부임',exact:true}).click();await idle();
  await page.locator('.sidebar-foot').getByRole('button',{name:'저장',exact:true}).click();
  const modal=page.locator('.save-slots-dialog');await modal.getByLabel('저장 이름',{exact:true}).fill('Career native QA');
  await modal.getByRole('button',{name:'새로 저장',exact:true}).click();await modal.waitFor({state:'hidden',timeout:180000});
 }
 await idle();const entries=await disk.list();let slot,state;
 for(const row of entries)if(row.slot.startsWith('manual-')){const save=await read(row.slot);if(save.slotMeta?.name==='Career native QA'){slot=row.slot;state=save.snapshot.state;break;}}
 assert.ok(state?.user);assert.equal(state.user.leagueScenario.id,'takeoverFree');assert.equal(state.teams.length,10);
 const team=state.user.teamId;checks.push({appointment:team,clubs:10,namedSave:slot});report();
 await captureNativePage(app,page,join(out,'gm-dashboard.png'));await close();await launch();await idle();
 await page.locator('.sidebar-foot').getByRole('button',{name:'불러오기',exact:true}).click();
 await page.locator(`[data-save-slot="${slot}"]`).getByRole('button',{name:'불러오기',exact:true}).click();
 await page.locator('.save-slots-dialog').getByRole('button',{name:'불러오기 확인',exact:true}).click();
 await page.locator('.save-slots-dialog').waitFor({state:'hidden',timeout:180000});await idle();
 assert.equal((await read('auto')).snapshot.state.user.teamId,team);
 assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
 await captureNativePage(app,page,join(out,'reloaded.png'));
 checks.push({relaunch:true,loadThroughUI:true,sameClub:true,windows:1});assert.deepEqual(errors,[]);report();await close();
 console.log(JSON.stringify({checks,errors}));
}catch(e){errors.push(String(e));report();if(page){writeFileSync(join(out,'failure.txt'),await page.locator('body').innerText().catch(()=>''));await captureNativePage(app,page,join(out,'failure.png')).catch(()=>{});}throw e;}finally{if(app)await app.close();}
