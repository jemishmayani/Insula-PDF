const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('insulaDesktop', {
  platform: process.platform, arch: process.arch, latest: () => ipcRenderer.invoke('latest'), hasKey: () => ipcRenderer.invoke('hasKey'), setKey: k => ipcRenderer.invoke('setKey', k), ask: (id, body) => ipcRenderer.send('ask', id, body), askStop: id => ipcRenderer.send('askStop', id), onAsk: cb => ipcRenderer.on('asked', (_, id, what, v) => cb(id, what, v)), grab: u => ipcRenderer.invoke('grab', u), htmlPdf: (h, w, i) => ipcRenderer.invoke('htmlPdf', h, w, i), folder: () => ipcRenderer.invoke('folder'), saveIn: (d, n, b) => ipcRenderer.invoke('saveIn', d, n, b),
  certs: () => ipcRenderer.invoke('certs'), sign: (id, b) => ipcRenderer.invoke('sign', id, b), trust: l => ipcRenderer.invoke('trust', l), office: (n, b) => ipcRenderer.invoke('office', n, b),
  open: (accept, multiple) => ipcRenderer.invoke('open', accept, multiple), save: (name, data, path) => ipcRenderer.invoke('save', name, data, path), pathOf: f => { try { return webUtils.getPathForFile(f) || null; } catch { return null; } },
  onOpen: cb => { ipcRenderer.on('open', (_, l) => cb(l)); ipcRenderer.send('ready'); }, onMenu: cb => ipcRenderer.on('menu', (_, id) => cb(id)), dirty: v => ipcRenderer.send('dirty', v), link: u => ipcRenderer.send('link', u)
});
