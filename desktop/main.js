// Insula PDF for Windows, macOS and Linux. The window shows the shared app; this file handles the disk, menus and printing.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, shell, session } = require('electron');
const fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url');
const SRC = path.join(__dirname, '..', 'src'), isPdf = p => /\.pdf$/i.test(p);
// Stop the browser engine's own update checks: this app makes no connections at all.
for (const s of ['disable-component-update', 'disable-background-networking', 'disable-domain-reliability', 'no-pings', 'disable-sync']) app.commandLine.appendSwitch(s);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);
if (process.env.INSULA_DATA) app.setPath('userData', process.env.INSULA_DATA);
let win = null, ready = false, dirty = false, queue = process.argv.slice(1).filter(a => isPdf(a) && fs.existsSync(a));
// Only files the person opened or saved here may be overwritten without asking again.
const listFile = () => path.join(app.getPath('userData'), 'files.json'); let known = new Set();
const remember = p => { known.delete(p); known.add(p); if (known.size > 200) known = new Set([...known].slice(-200)); fs.promises.writeFile(listFile(), JSON.stringify([...known])).catch(() => { }); app.addRecentDocument(p); };
const load = async p => { p = path.resolve(p); const data = await fs.promises.readFile(p); remember(p); return { name: path.basename(p), path: p, data: new Uint8Array(data) }; };
const send = async paths => { const l = []; for (const p of paths) try { l.push(await load(p)); } catch (e) { dialog.showErrorBox('Insula could not open this file', `${p}\n${e.message}`); } if (l.length) win?.webContents.send('open', l); };
const give = paths => { if (ready) send(paths); else queue.push(...paths); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } };
async function atomic(p, data) { const t = `${p}.${process.pid}.tmp`; try { await fs.promises.writeFile(t, data); await fs.promises.rename(t, p); } catch (e) { await fs.promises.rm(t, { force: true }).catch(() => { }); if (['EPERM', 'EACCES', 'EBUSY', 'EXDEV'].includes(e.code)) await fs.promises.writeFile(p, data); else throw e; } }

if (!app.requestSingleInstanceLock()) app.quit(); else {
  app.on('second-instance', (_, argv, cwd) => give(argv.slice(1).filter(isPdf).map(a => path.resolve(cwd, a)).filter(p => fs.existsSync(p))));
  app.on('open-file', (e, p) => { e.preventDefault(); give([p]); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    try { known = new Set(JSON.parse(fs.readFileSync(listFile(), 'utf8'))); } catch { }
    protocol.handle('app', req => { const f = path.normalize(path.join(SRC, decodeURIComponent(new URL(req.url).pathname))); if (!f.startsWith(SRC + path.sep)) return new Response('', { status: 403 }); return net.fetch(pathToFileURL(f).href).then(async r => { const h = new Headers(r.headers), e = path.extname(f); if (e === '.js') h.set('content-type', 'text/javascript'); if (e === '.bin') h.set('content-type', 'application/octet-stream'); return new Response(r.body, { status: r.status, headers: h }); }); });
    session.defaultSession.setPermissionRequestHandler((_, p, cb) => cb(['clipboard-sanitized-write', 'clipboard-read', 'fullscreen'].includes(p)));
    if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerEnabled(false); // elsewhere it would download word lists
    // The app never needs the internet: refuse every outside request.
    session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(app|blob|data|devtools|file):/.test(d.url) }));
    create();
  });
}
function create() {
  win = new BrowserWindow({ width: 1320, height: 880, minWidth: 420, minHeight: 480, show: false, backgroundColor: '#0d1114', title: 'Insula PDF', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, spellcheck: process.platform === 'darwin' } });
  win.once('ready-to-show', () => win.show()); win.loadURL('app://insula/index.html'); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => { if (!dirty) return; const r = dialog.showMessageBoxSync(win, { type: 'question', message: 'You have unsaved changes.', detail: 'Insula keeps a recovery copy of files that have no password, but it is safer to save first.', buttons: ['Go back and save', 'Close anyway'], defaultId: 0, cancelId: 0 }); if (r === 0) e.preventDefault(); });
  const mac = process.platform === 'darwin', c = (label, id, accelerator) => ({ label, accelerator, registerAccelerator: false, click: () => win?.webContents.send('menu', id) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [c('Open…', 'open', 'CmdOrCtrl+O'), c('New blank PDF', 'blank'), { type: 'separator' }, c('Save', 'save', 'CmdOrCtrl+S'), c('Save as…', 'saveas', 'CmdOrCtrl+Shift+S'), { type: 'separator' }, c('Print…', 'print', 'CmdOrCtrl+P'), c('File details', 'info'), { type: 'separator' }, c('Close file', 'close', 'CmdOrCtrl+W'), mac ? { type: 'separator' } : { role: 'quit' }] },
    { label: 'Edit', submenu: [c('Undo', 'undo', 'CmdOrCtrl+Z'), c('Redo', 'redo', 'CmdOrCtrl+Y'), { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, c('Find', 'find', 'CmdOrCtrl+F'), c('Find and replace', 'replace')] },
    { label: 'View', submenu: [c('Present', 'show', 'F5'), c('Two pages', 'two'), c('Page tint', 'night'), c('Reading view', 'reader'), c('Light or dark', 'theme'), { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Tools', submenu: [c('All commands', 'cmd', 'CmdOrCtrl+K'), { type: 'separator' }, c('Merge PDFs', 'merge'), c('Compare', 'compare'), c('Recognise text', 'ocr'), c('Compress', 'compress'), c('Set password', 'pass'), { type: 'separator' }, c('Settings', 'settings')] },
    { label: 'Help', submenu: [c('Open the guide', 'guide'), c('Keyboard shortcuts', 'keys')] }]));
  if (!mac) { win.setAutoHideMenuBar(true); win.setMenuBarVisibility(false); }
}
const mine = e => { if (!e.senderFrame?.url.startsWith('app://insula/')) throw new Error('refused'); };
ipcMain.handle('open', async (e, accept, multiple) => { mine(e); const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(multiple ? ['multiSelections'] : [])], filters: /image/.test(accept) ? [{ name: 'PDF and pictures', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] : [{ name: 'PDF', extensions: ['pdf'] }] }); return r.canceled ? [] : Promise.all(r.filePaths.map(load)); });
ipcMain.handle('save', async (e, name, data, where) => {
  mine(e); let p = where && known.has(where) ? where : null;
  if (!p) { const x = path.extname(name).slice(1) || 'pdf', r = await dialog.showSaveDialog(win, { defaultPath: where || path.join(app.getPath('documents'), name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')), filters: [{ name: x.toUpperCase(), extensions: [x] }] }); if (r.canceled || !r.filePath) return null; p = r.filePath; }
  try { await atomic(p, Buffer.from(data)); } catch (err) { dialog.showErrorBox('Insula could not save this file', `${p}\n${err.code === 'EBUSY' || err.code === 'EPERM' ? 'It may be open in another program, or the folder may be read-only.' : err.message}`); return null; }
  if (isPdf(p)) remember(p); return { path: p, name: path.basename(p) };
});
ipcMain.on('ready', e => { mine(e); ready = true; const q = queue; queue = []; if (q.length) send(q); }); ipcMain.on('dirty', (e, v) => { dirty = !!v; win?.setDocumentEdited(dirty); }); ipcMain.on('link', (e, u) => { if (/^(https?|mailto|tel):/i.test(u)) shell.openExternal(u); });
