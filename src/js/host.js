// The one place that knows which device we run on: desktop shell, Android, iOS or a plain browser (tests).
const D = window.insulaDesktop, A = window.InsulaAndroid, I = window.webkit?.messageHandlers?.insula;
const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
const waits = {}; let seq = 0;
window.insulaReply = (id, v) => { waits[id]?.(v); delete waits[id]; };
const ask = (msg, extra = {}) => new Promise(r => { const id = String(++seq); waits[id] = r; I.postMessage({ id, msg, ...extra }); });
const bytesOf = async d => d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : typeof d === 'string' ? new TextEncoder().encode(d) : d;
// Android: after a text box is left, and at a touch now and then, make sure that the page has the whole screen again.
if (A?.fit) { let last = 0; const fit = () => { last = Date.now(); A.fit(); }; addEventListener('focusout', () => setTimeout(fit, 250)); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { if (Date.now() - last > 2000) fit(); }, true); }
// The Android app says how tall the keyboard is. The page keeps its size and only moves its contents up, and only while something is being typed.
{ let H = 0; const typing = () => { const a = document.activeElement; return !!a && !a.readOnly && (a.isContentEditable || a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' && !/^(checkbox|radio|button|range|color|file|submit)$/.test(a.type)); };
  // Something typed on a page is lifted clear of the options panel, anything else just into sight.
  const show = a => { const v = a?.closest('#view'); if (!v) { a?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return; } const R = v.getBoundingClientRect(), r = a.getBoundingClientRect(), low = Math.min(R.bottom, ...['props', 'strip'].map(i => document.getElementById(i)).filter(e => e?.offsetHeight).map(e => e.getBoundingClientRect().top).filter(t => t > R.top + R.height * .35)) - 12; if (r.bottom > low) v.scrollTop += Math.min(r.bottom - low, Math.max(0, r.top - R.top - 12)); else if (r.top < R.top + 12) v.scrollTop -= R.top + 12 - r.top; };
  // The print screen on phones does not get shorter: its lower part slides up over the preview, together with the keyboard where the phone reports each step of it (insulaLift).
  let held = false, own = false, step = 0; const prn = () => innerWidth < 760 ? document.querySelector('dialog.prn[open]') : null, lift = (d, h, glide) => { d.classList.toggle('held', !glide); d.style.setProperty('--lift', Math.round(h) + 'px'); };
  window.insulaLift = px => { step++; const d = prn(); if (d && !own) lift(d, px / devicePixelRatio, false); };
  const set = () => { const p = prn(); if (p) { if (!held) lift(p, H > 60 && typing() ? H : 0, true); return; } const h = H > 60 && typing() ? Math.round(H) : 0, s = document.documentElement; if ((parseFloat(s.style.getPropertyValue('--kb')) || 0) === h) return; s.style.setProperty('--kb', h + 'px'); dispatchEvent(new Event('resize')); if (h) for (const t of [30, 400]) setTimeout(() => { if (document.documentElement.style.getPropertyValue('--kb') === h + 'px') show(document.activeElement); }, t); }; // twice, because the page may settle into its new width in between
  window.insulaKeys = (px, moving) => { H = px / devicePixelRatio; held = !!moving; own = false; const n = step; set(); if (moving) setTimeout(() => { if (held && step === n) { held = false; own = true; set(); } }, 130); /* no steps came: it glides by itself */ }; addEventListener('focusin', set); addEventListener('focusout', () => setTimeout(set, prn() ? 450 : 80)); /* the keyboard needs a moment to start leaving */ }
export const kind = D ? 'desktop' : A ? 'android' : I ? 'ios' : 'web';
export function pickFiles(accept, multiple) { // -> [{name, data, path?}]
  if (D) return D.open(accept, multiple); const got = async l => Promise.all(l.map(async f => ({ name: f.name, path: f.path || null, data: new Uint8Array(await (await fetch(f.url)).arrayBuffer()) })));
  if (A?.pick) return new Promise(r => { const id = String(++seq); waits[id] = r; A.pick(id, accept, !!multiple); }).then(v => got(JSON.parse(v || '[]'))); if (I) return ask('pick', { accept, many: !!multiple }).then(v => got(JSON.parse(v || '[]')));
  return new Promise(r => { const f = document.getElementById('file'); f.value = ''; f.accept = accept; f.multiple = !!multiple; f.onchange = async () => r(await readFiles(f.files)); f.oncancel = () => r([]); f.click(); });
}
export const readFiles = l => Promise.all([...l].map(async f => ({ name: f.name, path: D?.pathOf(f) || null, data: new Uint8Array(await f.arrayBuffer()) })));
// Saves a file. Returns {path,name} once written, or null if the person cancelled.
export async function save(name, data, path) {
  const b = await bytesOf(data);
  if (D) return D.save(name, b, path || null); if (path && (A || I) && await write(path, b, -1) === true) return { name, path };
  if (A) { const id = String(++seq); A.begin(id, name); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); return new Promise(r => { waits[id] = v => r(v ? v[0] === '{' ? JSON.parse(v) : { name: v } : null); A.finish(id, ''); }); }
  if (I) { const v = await ask('save', { name, data: toB64(b) }); return v ? { name } : null; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); return { name };
}
// Autosave: writes to a file that is already open here, without any box. Gives true, false (cannot be written) or 'changed' (another program changed it; size is what it was).
export async function write(path, b, size) { if (D) return D.write(path, b, size); if (A) { const id = String(++seq); A.begin(id, 'part.pdf'); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); return new Promise(r => { waits[id] = r; A.write(id, path, size); }); } if (I) return ask('write', { path, size, data: toB64(b) }); return window.insulaTestWrite ? window.insulaTestWrite(path, b, size) : false; }
export async function share(name, b) { if (A) { const id = String(++seq); A.begin(id, name); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); A.share(id); } else if (I) await ask('share', { name, data: toB64(b) }); }
export const canShare = !!(A || I), nativePrint = !!(A || I);
export async function print(name, b, as) { // as: the paper that was chosen, for the phone's print screen
  if (A) { const id = String(++seq); A.begin(id, name); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); return new Promise(r => { waits[id] = r; if (as && A.printOn) A.printOn(id, as.paper, as.wide); else A.print(id); }); } return await ask('print', { name, data: toB64(b) }); /* iOS answers when its print sheet has gone: false when nothing was printed */ }
// Android opens its print screen a moment after it is asked, sometimes seconds. Answers 'away' once that screen covers the app. Where the app keeps running underneath, it answers 'back' when the person has returned, and '' if no other screen came.
let onAway = null; window.insulaAway = k => onAway?.(k); // from MainActivity: 0 this app is in front again, 1 another screen is on its way, 2 the app is out of sight
export const covered = () => !A ? Promise.resolve('') : new Promise(r => { let left = 0; const end = v => { clearTimeout(t); onAway = null; document.removeEventListener('visibilitychange', f); r(v); }, t = setTimeout(() => { if (!left) end(''); }, 15000), f = () => { if (document.hidden) end('away'); }; onAway = k => { if (k === 2) end('away'); else if (k === 1) left = 1; else if (left) end('back'); }; document.addEventListener('visibilitychange', f); f(); });
export const link = u => { if (!/^(https?|mailto|tel):/i.test(u)) return; if (D) D.link(u); else if (A) A.link(u); else if (I) ask('link', { url: u }); else window.open(u, '_blank', 'noopener'); };
export const speech = {
  ok: !!(A || window.speechSynthesis),
  say(t, rate) { return new Promise(r => { if (A) { const id = String(++seq); waits[id] = r; A.speak(id, t, rate); return; } const u = new SpeechSynthesisUtterance(t); u.rate = rate; if (/[\u0900-\u097f]/.test(t)) u.lang = 'hi-IN'; if (/[\u0a80-\u0aff]/.test(t)) u.lang = 'gu-IN'; u.onend = () => r(true); u.onerror = () => r(false); speechSynthesis.speak(u); }); },
  stop() { A ? A.hush() : window.speechSynthesis?.cancel(); }
};
export function onFiles(cb) { // files handed to the app by the operating system
  D?.onOpen(cb); window.insulaOpen = async (name, url, path) => { const o = []; for (const [n, u, p] of Array.isArray(name) ? name : [[name, url, path]]) try { o.push({ name: n, data: new Uint8Array(await (await fetch(u)).arrayBuffer()), path: p || null }); } catch (e) { console.error(e); } if (o.length) cb(o); }; A?.ready(); if (I) ask('ready');
}
export const onMenu = cb => { D?.onMenu(cb); window.insulaMenu = cb; };
export const setDirty = v => { D?.dirty(v); A?.dirty(!!v); };
/* what 1.1 added */
export const platform = D?.platform || (A ? 'android' : I ? 'ios' : 'web'), arch = D?.arch || '';
export const canUpdate = !!(D || A || I);
export const latest = () => D ? D.latest() : A ? new Promise(r => { const id = String(++seq); waits[id] = r; A.latest(id); }) : I ? ask('latest') : Promise.resolve(null); // the newest release on GitHub, as JSON text
export const certs = async () => (await D?.certs?.()) || []; // certificates in the Windows store, USB tokens included
export const signStore = (id, b) => D.sign(id, b);
export const trust = async l => (await D?.trust?.(l)) || null;
export const officePdf = async (name, b) => (await D?.office?.(name, b)) || null; // Microsoft Office or LibreOffice, when installed
// Turns ready-made pages into a PDF. Every page in one call has the same size, in points.
export async function htmlPdf(html, w, h, margin) { // with a margin, the engine breaks one long text into pages by itself
  if (D) return D.htmlPdf(html, w, h); if (A) { if (!margin) { html = html.replace(/@page\{[^}]*\}/, '@page{margin:0}'); h += 72; } } /* room below, trimmed off afterwards */ const b = new TextEncoder().encode(html); let r;
  if (A) { const id = String(++seq); A.begin(id, 'page.html'); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); r = await new Promise(ok => { waits[id] = ok; A.pdf(id, w, h, 0, 0); /* margins come from the page's own style: with printer margins, web view 133 and later never finishes */ setTimeout(() => { if (waits[id]) { delete waits[id]; ok(null); } }, 180000); }); }
  else if (I) r = await ask('pdf', { data: toB64(b), w, h, mx: margin?.x || 0, my: margin?.y || 0 }); else if (window.insulaTestPdf) return new Uint8Array(await window.insulaTestPdf(html, w, h)); if (!r) throw new Error('this device could not draw the pages'); return new Uint8Array(await (await fetch(r)).arrayBuffer());
}
// Downloads a PDF from an address that the person typed. Returns bytes, or a word that says what went wrong.
export async function grab(url) { if (D) { const r = await D.grab(url); return typeof r === 'string' ? r : new Uint8Array(r); } if (!A && !I) return window.insulaTestGrab ? new Uint8Array(await window.insulaTestGrab(url)) : 'offline'; const r = await (A ? new Promise(r => { const id = String(++seq); waits[id] = r; A.grab(id, url); }) : ask('grab', { url })); return !r || !String(r).includes('/__open/') ? r || 'offline' : new Uint8Array(await (await fetch(r)).arrayBuffer()); }
export const full = on => { if (A) A.full(on); else if (I) ask('full', { on }); else if (on) document.documentElement.requestFullscreen?.().catch(() => { }); else if (document.fullscreenElement) document.exitFullscreen(); };
export const pickFolder = () => D ? D.folder() : Promise.resolve(null), canFolder = !!D; // -> {path, name}
export const saveIn = (dir, name, data) => bytesOf(data).then(b => D.saveIn(dir, name, b));
// Paper scanners, on computers. Pages arrive one at a time as pictures.
export const scanners = D?.scanners ? { find: extra => D.scanners(extra), scan: (id, o, page) => { D.onScanPage(b => page(new Uint8Array(b))); return D.scan(id, o); }, stop: () => D.scanStop() } : window.insulaTestScanners || null;
export const mobile = !!(A || I);
export const tick = () => { try { A?.tick ? A.tick() : I && ask('tick').catch(() => { }); } catch { } }; // a light touch of the motor, if the phone has that switched on
// Why the app is starting: 'crash' after it stopped by accident, 'kill' when the phone closed it to free memory, '' otherwise.
export const again = () => { try { return A?.again ? A.again() : new URLSearchParams(location.search).get('again') || ''; } catch { return ''; } };
export const trouble = async () => (A?.trouble ? A.trouble() : D?.trouble ? await D.trouble() : I ? await ask('trouble') : '') || ''; // what the system itself noted about earlier stops
