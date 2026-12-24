const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('insulaDesktop', {
  open: (accept, multiple) => ipcRenderer.invoke('open', accept, multiple), save: (name, data, path) => ipcRenderer.invoke('save', name, data, path), pathOf: f => { try { return webUtils.getPathForFile(f) || null; } catch { return null; } },
  onOpen: cb => { ipcRenderer.on('open', (_, l) => cb(l)); ipcRenderer.send('ready'); }, onMenu: cb => ipcRenderer.on('menu', (_, id) => cb(id)), dirty: v => ipcRenderer.send('dirty', v), link: u => ipcRenderer.send('link', u)
});
