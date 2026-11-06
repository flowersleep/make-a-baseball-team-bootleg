const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function launch(options = {}) {
  const app = new EventEmitter();
  const ipcMain = new EventEmitter();
  const calls = { windows: [], errors: [], prompts: [], logs: [], exits: [], sent: [], paths: [] };
  Object.assign(app, {
    setName() {}, setPath(...args) { calls.paths.push(args); },
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    exit(code) { calls.exits.push(code); }, quit() {},
  });
  ipcMain.handle = () => {};
  class Window extends EventEmitter {
    constructor() {
      super(); calls.windows.push(this); this.destroyed = false;
      this.webContents = new EventEmitter();
      this.webContents.mainFrame = {};
      this.webContents.send = (...args) => calls.sent.push(args);
      this.webContents.setWindowOpenHandler = () => {};
    }
    loadURL() { this.webContents.emit('did-start-loading'); }
    close() { this.emit('close', { preventDefault() {} }); }
    destroy() { this.destroyed = true; }
    isDestroyed() { return this.destroyed; }
    isMinimized() { return false; }
    isFullScreen() { return false; }
    setFullScreen() {} show() {} focus() {} restore() {}
  }
  const electron = {
    app, ipcMain, BrowserWindow: Window,
    Menu: { setApplicationMenu() {} },
    protocol: { registerSchemesAsPrivileged() {}, handle() {} },
    shell: { openExternal() {} },
    dialog: {
      showErrorBox(...args) { calls.errors.push(args); },
      async showMessageBox(_win, args) { calls.prompts.push(args); return { response: options.crashChoice ?? 0 }; },
    },
  };
  const fakeFs = {
    mkdirSync() { if (options.unwritable) throw new Error('EACCES: save directory'); },
    appendFileSync(_file, value) { calls.logs.push(value); },
  };
  vm.runInNewContext(source, {
    require(name) {
      if (name === 'electron') return electron;
      if (name === 'node:fs') return fakeFs;
      if (name === './save-files.cjs') return { createSaveFiles: () => ({}) };
      if (name === './protocol.cjs') return { handler: () => () => {} };
      return require(name);
    },
    process: { argv: ['Kaspena.exe', '--port-test', '--port-profile=C:/test-profile'], execPath: 'C:/game/Kaspena.exe' },
    __dirname,
    setTimeout, clearTimeout, console,
  });
  await tick();
  const win = calls.windows[0];
  const event = () => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  return { app, ipcMain, calls, win, event };
}

test('failed save keeps the native window open; only matching successful retry may close it', async () => {
  const { ipcMain, win, calls, event } = await launch();
  ipcMain.emit('lifecycle:ready', event());
  win.close();
  const first = calls.sent.at(-1)[1];
  assert.equal(win.destroyed, false);
  ipcMain.emit('lifecycle:close-finished', event(), first, 'disk full');
  assert.equal(win.destroyed, false);
  assert.ok(calls.logs.some(line => line.includes('disk full')));
  win.close();
  const second = calls.sent.at(-1)[1];
  assert.notEqual(first, second);
  ipcMain.emit('lifecycle:close-finished', event(), first, null);
  assert.equal(win.destroyed, false, 'stale success must not approve a newer request');
  ipcMain.emit('lifecycle:close-finished', event(), second, null);
  assert.equal(win.destroyed, true);
});

test('close during renderer startup waits until its save handler is installed', async () => {
  const { ipcMain, win, calls, event } = await launch();
  win.close();
  assert.equal(win.destroyed, false);
  assert.equal(calls.sent.length, 0);
  ipcMain.emit('lifecycle:ready', event());
  assert.equal(calls.sent.length, 1);
  assert.equal(calls.sent[0][0], 'lifecycle:close-requested');
  assert.equal(win.destroyed, false);
});

test('renderer crash requires explicit exit choice and never pretends to save', async () => {
  const first = await launch({ crashChoice: 0 });
  first.win.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
  first.win.close(); await tick();
  assert.equal(first.calls.prompts.length, 1);
  assert.equal(first.win.destroyed, false);
  assert.equal(first.calls.sent.length, 0);
  const second = await launch({ crashChoice: 1 });
  second.win.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
  second.win.close(); await tick();
  assert.equal(second.win.destroyed, true);
});

test('unwritable portable profile produces actionable startup error without an alternate save location', async () => {
  const { calls } = await launch({ unwritable: true });
  assert.equal(calls.windows.length, 0);
  assert.equal(calls.errors.length, 1);
  assert.ok(calls.errors[0][1].includes('saves'));
  assert.ok(calls.errors[0][1].includes('EACCES'));
  assert.deepEqual(calls.exits, [1]);
  assert.deepEqual(calls.paths, []);
});
