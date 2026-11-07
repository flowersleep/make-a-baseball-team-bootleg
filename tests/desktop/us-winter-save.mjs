// Full generated US checkpoint in the real packaged EXE. Isolated test saves only.
import {_electron as electron} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createSaveFiles} from '../../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts} from '../../desktop/json-parts.mjs';
import {captureNativePage} from './native-capture.mjs';
const winterFlow=process.argv.includes('--winter-flow'),snapshot=winterFlow||process.argv.includes('--snapshot'),daily=process.argv.includes('--daily'),opening=process.argv.includes('--opening'),season=process.argv.includes('--season');
const verifyCapacity=process.argv.includes('--verify-capacity');
if(verifyCapacity&&!snapshot)throw new Error('Capacity verification requires snapshot mode');
if(snapshot&&!process.env.US_NATIVE_SOURCE)throw new Error('Snapshot validation requires US_NATIVE_SOURCE');
if(winterFlow&&(!process.env.US_NATIVE_EXPECTED||!process.env.US_NATIVE_STEPS))throw new Error('Winter UI flow requires an existing expected save and recorded audit steps');
const sourceSlot=snapshot?path.basename(process.env.US_NATIVE_SOURCE,'.mbtsave'):season?'season-latest':opening?'opening-latest':daily?'daily-market':'winter-complete';
const reference=snapshot?{root:path.dirname(path.resolve(process.env.US_NATIVE_SOURCE))}:JSON.parse(await fs.readFile(season?'../audits/us-live-full-season.json':opening?'../audits/us-live-opening.json':daily?'../audits/us-daily-market.json':'../audits/us-market-complete.json','utf8'));
if(opening)assert.equal(reference.stop,'opened','Use an actually opened production-derived save.');
const evidence=path.resolve('../audits/native-us-winter-'+Date.now()),profile=path.join(evidence,'saves');await fs.mkdir(profile,{recursive:true});
const source=path.join(reference.root,`${sourceSlot}.mbtsave`),sourceHash=createHash('sha256').update(await fs.readFile(source)).digest('hex');
const expectedFile=process.env.US_NATIVE_EXPECTED?path.resolve(process.env.US_NATIVE_EXPECTED):null,expectedFileHash=expectedFile?createHash('sha256').update(await fs.readFile(expectedFile)).digest('hex'):null;
await fs.copyFile(source,path.join(profile,'auto.mbtsave'));
const store=createSaveFiles(profile),exe=path.resolve(process.env.US_NATIVE_EXE??'../integration-build-20261029/BaseballTeam.exe'),receipt={startedAt:new Date().toISOString(),evidence,exe,sourceSlot,sourceHash,errors:[],crashes:[],external:[],views:[],fileChoosers:0,stage:'created'};
async function readNativeSave(store,slot){const parts=await store.readParts(slot);return typeof parts==='string'?JSON.parse(parts):decodeJSONParts(parts);}
let app,page;
const stage=async value=>{receipt.stage=value;await fs.writeFile(path.join(evidence,'progress.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({stage:value,evidence}));};
async function launch(){
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 app=await electron.launch({executablePath:exe,args:['--port-test','--port-profile='+profile],env,timeout:60000});page=await app.firstWindow();page.setDefaultTimeout(120000);
 page.on('pageerror',e=>receipt.errors.push(String(e)));page.on('request',r=>{if(/^https?:/.test(r.url()))receipt.external.push(r.url())});page.on('filechooser',()=>receipt.fileChoosers++);
 page.on('crash',()=>receipt.crashes.push(new Date().toISOString()));
 await page.locator('.us-app').waitFor();await page.locator('.us-app header button').first().waitFor();await page.waitForFunction(()=>!document.querySelector('.us-app header button')?.disabled);
}
async function close(){const closing=app.waitForEvent('close',{timeout:120000});await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());await closing;app=null;}
try{
 await launch();await stage('loaded-native-checkpoint');
 const cdp=await page.context().newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
 for(const locale of ['ko','en','ja']){
  const messages=JSON.parse(await fs.readFile(`src/i18n/locales/${locale}.json`,'utf8'));
  await page.locator('.language-picker select').selectOption(locale);await page.evaluate(()=>document.fonts.ready);
  await page.locator('.us-app header').getByRole('button',{name:messages['port.us.app.save'],exact:true}).click();await page.locator('#save-slot-name').waitFor();
  await page.locator('.save-slot-footer button').first().waitFor();await page.waitForFunction(()=>!document.querySelector('.save-slot-footer button')?.disabled);
  assert.equal(await page.locator('#save-slots-title').innerText(),messages['port.save.title']);
  const doc=await cdp.send('DOM.getDocument'),node=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#save-slots-title'}),fonts=(await cdp.send('CSS.getPlatformFontsForNode',{nodeId:node.nodeId})).fonts;
  assert.ok(fonts.length>0&&fonts.every(f=>/IBM Plex|Do Hyeon|Noto Sans JP|Pretendard/.test(f.familyName)));assert.equal(await page.locator('input[type=file]').count(),0);
  await captureNativePage(app,page,path.join(evidence,`save-${locale}.png`));receipt.views.push({locale,fonts:fonts.map(f=>f.familyName)});await page.keyboard.press('Escape');await page.locator('.save-slots-dialog').waitFor({state:'hidden'});
 }
 await stage('three-language-native-slot-dialogs');
 await page.locator('.language-picker select').selectOption('ko');
 if(winterFlow){
  const messages=JSON.parse(await fs.readFile('src/i18n/locales/ko.json','utf8'));
  const plan=JSON.parse(await fs.readFile(process.env.US_NATIVE_STEPS,'utf8'));
  assert.equal(plan.stop,'failed');assert.equal(plan.date,'2026-11-18');
  assert.equal(plan.steps.at(-1).event.kind,'expansion');
  receipt.uiActions=[];receipt.auditChoices='Source annual proposal review and empty eligible user Minor protection, isolated profile only.';
  const clickAction=async(label,entry,expectedError=false)=>{
   const started=Date.now(),heapBefore=await cdp.send('Runtime.getHeapUsage');
   const before=(await fs.stat(path.join(profile,'auto.mbtsave'))).mtimeMs;
   await page.getByRole('button',{name:label,exact:true}).first().click();
   // A worker action is committed to the native autosave before the UI unlocks.
   await page.waitForFunction(()=>!document.querySelector('.us-app header button')?.disabled);
   if(expectedError)await page.locator('.us-app > p.notice').filter({hasText:messages['port.us.app.invalid']}).waitFor();
   else{
    assert.equal(await page.locator('.us-app > p.notice').count(),0,'Unexpected UI error');
    assert.ok((await fs.stat(path.join(profile,'auto.mbtsave'))).mtimeMs>before,'Action did not persist its native save');
   }
   receipt.uiActions.push({...entry,expectedError,elapsedMs:Date.now()-started,heapBefore,heapAfter:await cdp.send('Runtime.getHeapUsage')});await stage('winter-ui-action-'+receipt.uiActions.length);
  };
  await clickAction(messages['port.us.winter.reviewAll'],{action:'reviewSourceProposals'});
  await clickAction(messages['port.us.winterEvents.prepare'],{action:'prepareWinter'});
  for(const [index,row] of plan.steps.entries()){
   assert.equal(row.action.type,'winter');assert.ok(['advance','rule5File'].includes(row.action.command));
   if(row.action.command==='rule5File')assert.deepEqual(row.action.ids,[],'This audit does not choose nonempty user protection lists');
   const label=row.action.command==='rule5File'?messages['port.us.rule5.file'].replace('{count}','0'):messages['port.us.winterEvents.advance'];
   await clickAction(label,row,index===plan.steps.length-1);
  }
  receipt.capacityBlockShown=true;
 }
 if(verifyCapacity){
  const messages=JSON.parse(await fs.readFile('src/i18n/locales/ko.json','utf8'));
  await page.getByRole('button',{name:messages['port.us.winterEvents.advance'],exact:true}).first().click();
  await page.waitForFunction(()=>!document.querySelector('.us-app header button')?.disabled);
  await page.locator('.us-app > p.notice').filter({hasText:messages['port.us.app.invalid']}).waitFor();receipt.capacityBlockShown=true;
  await stage('capacity-boundary-preserved-after-restart');
 }
 if(winterFlow||verifyCapacity){
  // Request an actual compositor frame without showing the hidden test window.
  await page.evaluate(()=>window.scrollTo(0,0));
  await captureNativePage(app,page,path.join(evidence,'winter-capacity-boundary.png'));receipt.capacityScreenshot=true;
 }
 if(daily){const text=JSON.parse(await fs.readFile('src/i18n/locales/ko.json','utf8'));await page.getByText(text['port.us.winter.dailyHelp'],{exact:true}).waitFor();await stage('daily-market-visible');}
 else if(!opening&&!season&&!snapshot){
 await page.getByRole('button',{name:'명단 제안 보기',exact:true}).click();await page.getByRole('button',{name:'이 명단으로 등록 절차 시작',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'이 명단으로 등록 절차 시작',exact:true}).isDisabled(),true);receipt.unconfiguredAssignmentsBlocked=true;
 await page.waitForFunction(()=>!document.querySelector('.us-app header button')?.disabled);await stage('proposal-created-and-autosaved');
 }
 await page.locator('.us-app header').getByRole('button',{name:'저장',exact:true}).click();await page.locator('#save-slot-name').fill('US native review');await page.locator('.save-slot-new button[type=submit]').click();await page.locator('.save-slots-dialog').waitFor({state:'hidden'});
 const slots=await store.list(),manual=slots.find(s=>s.slot.startsWith('manual-'));assert.ok(manual);receipt.manualSlot=manual.slot;await stage('manual-save-created');
 await page.locator('.us-app header').getByRole('button',{name:'불러오기',exact:true}).click();await page.locator(`[data-save-slot="${manual.slot}"] button`).click();await page.locator('[data-confirm-save]').click();await page.locator('.save-slots-dialog').waitFor({state:'hidden'});await stage('manual-save-loaded-in-ui');
 await close();await stage('closed-with-flush');await launch();if(daily){const text=JSON.parse(await fs.readFile('src/i18n/locales/ko.json','utf8'));await page.getByText(text['port.us.winter.dailyHelp'],{exact:true}).waitFor();}else if(!opening&&!season&&!snapshot)await page.getByRole('button',{name:'이 명단으로 등록 절차 시작',exact:true}).waitFor();await close();
 const saved=await readNativeSave(store,'auto'),state=saved.snapshot.state;
 if(snapshot){
  const expectedPath=expectedFile??source;
  const expectedHash=createHash('sha256').update(await fs.readFile(expectedPath)).digest('hex');
  const original=(await readNativeSave(createSaveFiles(path.dirname(expectedPath)),path.basename(expectedPath,'.mbtsave'))).snapshot.state;
  const hashState=value=>{const h=createHash('sha256');for(const part of encodeJSONParts(value).parts){h.update(String(Buffer.byteLength(part)));h.update(':');h.update(part);}return h.digest('hex');};
  receipt.originalStateSHA256=hashState(original);receipt.restoredStateSHA256=hashState(state);assert.equal(receipt.restoredStateSHA256,receipt.originalStateSHA256);
  receipt.snapshotPreserved=true;receipt.phase=state.phase;receipt.date=state.date;
  if(expectedFile){receipt.expectedSource=expectedPath;receipt.expectedSourceSHA256=expectedHash;receipt.expectedStateMatched=true;assert.equal(expectedHash,expectedFileHash);}
  if(winterFlow)receipt.winterFlowMatched=true;
 }
 else if(season){assert.equal(state.date,reference.date);assert.equal(state.phase,reference.phase);assert.equal(state.season.next,reference.games);assert.equal(state.freeAgency.policy,'FA-D');receipt.seasonCursorPreserved=true;}
 else if(opening){assert.equal(state.date,reference.date);assert.equal(state.phase,reference.phase);assert.equal(state.freeAgency.policy,'FA-D');assert.equal(Object.values(state.personnel.rights).filter(ids=>ids.length===175).length,32);receipt.openingPreserved=true;}
 else if(daily){assert.equal(state.date,reference.date);assert.equal(state.offseason.market.continuation.policy,'FA-D');assert.equal(state.offseason.market.round,reference.round);assert.deepEqual(state.offseason.market.continuation,reference.major);assert.equal(state.winter.completedMarket.session.stage,'complete');receipt.dailyContinuationPreserved=true;}
 else {assert.equal(state.date,'2027-02-02');assert.equal(state.winter.opening.stage,'review');assert.equal(state.winter.opening.approved.includes(state.userClub),false);}
 assert.equal(createHash('sha256').update(await fs.readFile(source)).digest('hex'),sourceHash);assert.deepEqual(receipt.errors,[]);assert.deepEqual(receipt.crashes,[]);assert.deepEqual(receipt.external,[]);assert.equal(receipt.fileChoosers,0);
 await stage('restarted-and-native-save-verified');receipt.passed=true;receipt.players=Object.keys(state.personnel?.players??{}).length;receipt.completedSeasonClaim=false;await fs.writeFile(path.join(evidence,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({passed:true,evidence,players:receipt.players}));
}catch(e){receipt.passed=false;receipt.error=String(e.stack??e);await fs.writeFile(path.join(evidence,'receipt.json'),JSON.stringify(receipt,null,2));if(page&&!page.isClosed())await captureNativePage(app,page,path.join(evidence,'failure.png'),10000).catch(()=>{});throw e;}
finally{if(app)await app.evaluate(({app})=>app.exit(0)).catch(()=>{})}
