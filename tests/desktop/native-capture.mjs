import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
/** Electron capturePage requests a compositor frame even for a hidden test
 * window. CDP page.screenshot can wait indefinitely on an idle hidden surface.
 * https://www.electronjs.org/docs/latest/api/web-contents#contentscapturepagerect-options
 * Wait for the requested UI text before calling this helper. */
export async function captureNativePage(app,page,file,timeout=15000){
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))});
 const result=await app.evaluate(async({BrowserWindow},limit)=>{
  let timer;
  try{return await Promise.race([
   BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:false,stayAwake:false}).then(image=>({empty:image.isEmpty(),size:image.getSize(),png:image.toPNG().toString('base64')})),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Native capture timeout')),limit)})
  ]);}finally{clearTimeout(timer)}
 },timeout);
 assert.equal(result.empty,false);assert.ok(result.size.width>0&&result.size.height>0);
 await fs.writeFile(file,Buffer.from(result.png,'base64'));return {file,size:result.size};
}
