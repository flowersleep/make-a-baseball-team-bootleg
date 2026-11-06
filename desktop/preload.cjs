'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('baseballDesktop', {
  setLocale: locale => ipcRenderer.send('display:locale', locale),
  save: {
    read: slot => ipcRenderer.invoke('save:read', slot),
    write: (slot, text) => ipcRenderer.invoke('save:write', slot, text),
    readParts: slot => ipcRenderer.invoke('save:readParts', slot),
    writeParts: (slot, parts) => ipcRenderer.invoke('save:writeParts', slot, parts),
    remove: slot => ipcRenderer.invoke('save:remove', slot),
    copy: (from, to) => ipcRenderer.invoke('save:copy', from, to),
    list: () => ipcRenderer.invoke('save:list'),
  },
  lifecycle: {
    onCloseRequested: listener => {
      const fn = (_event, id) => listener(id);
      ipcRenderer.on('lifecycle:close-requested', fn);
      return () => ipcRenderer.removeListener('lifecycle:close-requested', fn);
    },
    finishClose: (id, error) => ipcRenderer.send('lifecycle:close-finished', id, error),
    ready: () => ipcRenderer.send('lifecycle:ready'),
  },
});
