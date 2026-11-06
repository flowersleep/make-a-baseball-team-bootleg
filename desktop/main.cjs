'use strict';
const { app, BrowserWindow, Menu, protocol, ipcMain, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createSaveFiles } = require('./save-files.cjs');
const { handler } = require('./protocol.cjs');
const messages = require('./messages.json');
const testing = process.argv.includes('--port-test');
const profileArg = process.argv.find(a => a.startsWith('--port-profile='));
const saveRoot = testing && profileArg ? path.resolve(profileArg.slice(15)) : path.join(path.dirname(process.execPath), 'saves');
const localeFile = path.join(saveRoot, '.runtime', 'display-locale.json');
let locale = 'ko';
try { const saved = JSON.parse(fs.readFileSync(localeFile, 'utf8')); if (Object.hasOwn(messages, saved)) locale = saved; } catch {}
const text = key => messages[locale][key];
app.setName('Baseball Team');
let startupError = null;
try {
  fs.mkdirSync(path.join(saveRoot,'.runtime'), {recursive:true});
  app.setPath('userData', path.join(saveRoot, '.runtime'));
} catch (error) { startupError = error; }
const single = !startupError && app.requestSingleInstanceLock();
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
const saves = createSaveFiles(saveRoot);
let win, ready = false, closing = 0, nextId = 0, closeWhenReady = false, rendererFailed = false, failurePrompt = false;
function own(event) { return win && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame; }
function log(kind, error) {
  const line = JSON.stringify({at:new Date().toISOString(),kind,message:String(error?.message || error)}) + '\n';
  try { fs.appendFileSync(path.join(saveRoot,'desktop-diagnostics.jsonl'), line); } catch {}
}
app.whenReady().then(() => {
  if (startupError) throw startupError;
  if (!single) { app.exit(0); return; }
  protocol.handle('app', handler(path.join(__dirname, '..', 'renderer')));
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({width:1440,height:960,minWidth:900,minHeight:640,show:!testing,title:text('title'),icon:path.join(__dirname,'../renderer/assets/app/baseball.ico'),backgroundColor:'#f5f6f8',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:false,backgroundThrottling:false}});
  ipcMain.on('display:locale', (event, value) => {
    if (!own(event) || typeof value !== 'string' || !Object.hasOwn(messages, value)) return;
    locale = value; win.setTitle(text('title'));
    try { fs.writeFileSync(localeFile, JSON.stringify(value)); } catch (error) { log('display-locale', error); }
  });
  for (const method of ['read','write','readParts','writeParts','remove','copy','list']) ipcMain.handle('save:'+method, (event, ...args) => {
    if (!own(event)) throw new Error(text('unauthorized'));
    return saves[method](...args);
  });
  ipcMain.on('lifecycle:ready', event => {
    if (!own(event)) return;
    ready = true; rendererFailed = false;
    if (closeWhenReady) { closeWhenReady=false; win.close(); }
  });
  ipcMain.on('lifecycle:close-finished', (event,id,error) => {
    if (!own(event) || !closing || id !== closing) return;
    closing = 0;
    if (error !== null) { log('close-save',error); return; }
    win.destroy();
  });
  win.on('close', async event => {
    event.preventDefault();
    if (closing) return;
    if (rendererFailed) {
      if (failurePrompt) return;
      failurePrompt=true;
      const choice=await dialog.showMessageBox(win,{type:'error',title:text('failureTitle'),message:text('failureMessage'),detail:text('failureDetail'),buttons:[text('return'),text('exit')],defaultId:0,cancelId:0});
      failurePrompt=false;
      if (choice.response===1) win.destroy();
      return;
    }
    if (!ready) { closeWhenReady=true; return; }
    closing = ++nextId;
    win.webContents.send('lifecycle:close-requested', closing);
    // The renderer waits for active workers and writes. Keep this request alive even
    // when a slow founding simulation takes over a minute; never discard its receipt.
  });
  win.webContents.on('did-start-loading', () => { ready = false; });
  win.webContents.on('render-process-gone', (_e,details) => { ready=false; closing=0; rendererFailed=true; log('renderer',JSON.stringify(details)); });
  win.webContents.on('did-fail-load', (_e,code,description,_url,isMainFrame) => { if(isMainFrame){ready=false; closing=0; rendererFailed=true; log('renderer-load',code+': '+description);} });
  win.webContents.on('before-input-event', (event,input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) { event.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
  });
  win.webContents.setWindowOpenHandler(({url}) => { if (/^https?:/.test(url)) shell.openExternal(url); return {action:'deny'}; });
  win.webContents.on('will-navigate', (event,url) => { if (!url.startsWith('app://baseball/')) { event.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadURL('app://baseball/index.html');
}).catch(error => {
  log('startup',error);
  dialog.showErrorBox(text('startupTitle'), text('startupMessage')+'\n\n'+String(error.message||error));
  app.exit(1);
});
app.on('second-instance',()=>{if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.show();win.focus();}});
app.on('window-all-closed', () => app.quit());
