// Real supplied Electron executable, isolated portable test saves. No game-engine test hooks.
import { _electron as electron } from 'playwright-core';
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { createSaveFiles } = require('../../desktop/save-files.cjs');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const executablePath = resolve(process.env.PORT_EXE || join(root,'../localized-steam-build/BaseballTeam.exe'));
// Fail before launching: an Electron main-process require error can leave a
// native error dialog open without creating the renderer Playwright awaits.
for(const name of ['main.cjs','preload.cjs','protocol.cjs','save-files.cjs','json-parts.mjs','messages.json']) {
  if(!existsSync(join(dirname(executablePath),'resources','app','desktop',name)))throw new Error('Packaged desktop dependency missing: '+name);
}
const evidence = resolve(process.env.PORT_EVIDENCE || join(root,'../audits/native-e2e'));
const profile = join(evidence, 'saves');
mkdirSync(evidence,{recursive:true});
const store = createSaveFiles(profile);
await store.write('auto',gunzipSync(readFileSync(join(root,'tests/fixtures/save-2.0.41.json.gz'))).toString('utf8'));
const checks=[], errors=[], external=[];
const check=(ok,label) => { checks.push({label,passed:!!ok}); if(!ok) throw new Error(label); };
let app, page;
async function launch() {
  const env={...process.env}; delete env.ELECTRON_RUN_AS_NODE;
  app=await electron.launch({executablePath,args:['--port-test','--port-profile='+profile],env,timeout:60000});
  page=await app.firstWindow();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].showInactive());
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('request',r=>{if(/^https?:/.test(r.url())) external.push(r.url());});
  await page.waitForFunction(()=>document.querySelector('nav.tabs') && !document.querySelector('fieldset.controls')?.disabled,null,{timeout:90000});
  page.on('dialog',d=>d.accept());
  await page.addLocatorHandler(page.getByRole('alertdialog'),async dialog=>{
    const all=dialog.getByRole('button',{name:'모두 확인',exact:true});
    const button=dialog.getByRole('button',{name:'확인',exact:true});
    if(await all.count()) await all.click();
    else if(await button.count()) await button.click();
  },{noWaitAfter:true});
}
try {
  await launch();
  const versions=await app.evaluate(()=>process.versions);
  check(versions.electron===(process.env.PORT_ELECTRON_VERSION || '44.9.3'),'expected Electron executable actually launched');
  check(await page.evaluate(()=>!!window.baseballDesktop?.save),'isolated native save bridge available');
  check((await page.locator('h1').textContent()).includes('고래'),'real source JSON fixture migrated into portable native save');
  await page.evaluate(()=>document.fonts.ready);
  const fonts=await page.evaluate(()=>({body:getComputedStyle(document.body).fontFamily,loaded:document.fonts.check('16px "IBM Plex Sans KR"')&&document.fonts.check('16px "Do Hyeon"')}));
  check(fonts.loaded && fonts.body.includes('IBM Plex Sans KR'),'game fonts (IBM Plex Sans KR, Do Hyeon) loaded in packaged native renderer');
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const doc=await cdp.send('DOM.getDocument');
  const node=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'h1'});
  const platformFonts=await cdp.send('CSS.getPlatformFontsForNode',{nodeId:node.nodeId});
  check(platformFonts.fonts.length>0 && platformFonts.fonts.every(f=>/IBM Plex|Do Hyeon|Noto Sans JP|Pretendard/.test(f.familyName)),'actual rendered heading uses only bundled game font files');
  await page.screenshot({path:join(evidence,'native-club.png')});
  for(const tab of ['선수단','순위','기록','구단','역대','드래프트 후보','설정','도움말']) {
    const nav=page.locator('nav.tabs').getByRole('button',{name:tab,exact:true});
    if(await nav.count()) await nav.click();
  }
  await page.locator('nav.tabs').getByRole('button',{name:'경기',exact:true}).click();
  const game=page.locator('.split .panel').first().getByRole('button',{name:'기록지 · 중계'});
  check((await game.count())>0,'fixture contains playable recorded source games');
  await game.first().click();
  await page.getByRole('tab',{name:'문자중계'}).click();
  const pitchMode=page.getByRole('button',{name:'1구씩',exact:true});
  if(await pitchMode.count()) await pitchMode.click();
  // Selectors below are the port's module contract, independent of cosmetic labels.
  await page.locator('.match-port').waitFor({timeout:30000});
  check((await page.locator('.match-port').textContent()).includes('재구성'),'match clearly identifies source presentation reconstruction');
  await page.screenshot({path:join(evidence,'native-match.png')});
  const controls=await page.locator('.match-port button').allTextContents();
  writeFileSync(join(evidence,'match-controls.json'),JSON.stringify(controls,null,2));
  await page.keyboard.press('Escape');
  const before=await page.locator('.status').textContent();
  await page.getByRole('button',{name:'1주',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('fieldset.controls')?.disabled,null,{timeout:90000});
  const after=await page.locator('.status').textContent();
  check(before!==after,'native source game advances through real controls');
  const closed=app.waitForEvent('close',{timeout:90000});
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
  await closed; app=null;
  const saved=JSON.parse(await store.read('auto'));
  check(!!saved.snapshot?.state,'close flush produced a valid portable save');
  check(existsSync(join(profile,'auto.mbtsave')),'native .mbtsave exists in selected saves folder');
  await launch();
  check((await page.locator('.status').textContent())===after,'process restart restores the latest progressed state');
  await page.screenshot({path:join(evidence,'native-reopened.png')});
  check(errors.length===0,'no renderer exceptions');
  check(external.length===0,'core play made no internet requests');
  writeFileSync(join(evidence,'receipt.json'),JSON.stringify({passed:true,versions,checks,fonts,platformFonts,errors,external,saveYear:saved.snapshot.state.year},null,2));
  console.log(JSON.stringify({passed:true,checks:checks.length,evidence}));
} catch(error) {
  if(page && !page.isClosed()) await page.screenshot({path:join(evidence,'failure.png')}).catch(()=>{});
  writeFileSync(join(evidence,'receipt.json'),JSON.stringify({passed:false,checks,errors,external,error:String(error.stack||error)},null,2));
  throw error;
} finally { if(app) await app.evaluate(({app})=>app.exit(0)).catch(()=>{}); }
