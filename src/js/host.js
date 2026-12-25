// The one place that knows which device we run on: desktop shell, Android, iOS or a plain browser (tests).
const D = window.insulaDesktop, A = window.InsulaAndroid, I = window.webkit?.messageHandlers?.insula;
const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
const waits = {}; let seq = 0;
window.insulaReply = (id, v) => { waits[id]?.(v); delete waits[id]; };
const ask = (msg, extra = {}) => new Promise(r => { const id = String(++seq); waits[id] = r; I.postMessage({ id, msg, ...extra }); });
const bytesOf = async d => d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : typeof d === 'string' ? new TextEncoder().encode(d) : d;
export const kind = D ? 'desktop' : A ? 'android' : I ? 'ios' : 'web';
export function pickFiles(accept, multiple, capture) { // -> [{name, data, path?}]
  if (D && !capture) return D.open(accept, multiple);
  return new Promise(r => { const f = document.getElementById('file'); f.value = ''; f.accept = accept; f.multiple = !!multiple; capture ? f.setAttribute('capture', 'environment') : f.removeAttribute('capture'); f.onchange = async () => r(await readFiles(f.files)); f.oncancel = () => r([]); f.click(); });
}
export const readFiles = l => Promise.all([...l].map(async f => ({ name: f.name, path: D?.pathOf(f) || null, data: new Uint8Array(await f.arrayBuffer()) })));
// Saves a file. Returns {path,name} once written, or null if the person cancelled.
export async function save(name, data, path) {
  const b = await bytesOf(data);
  if (D) return D.save(name, b, path || null);
  if (A) { const id = String(++seq); A.begin(id, name); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); return new Promise(r => { waits[id] = v => r(v ? { name: v } : null); A.finish(id, path || ''); }); }
  if (I) { const v = await ask('save', { name, data: toB64(b) }); return v ? { name } : null; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); return { name };
}
export async function share(name, b) { if (A) { const id = String(++seq); A.begin(id, name); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); A.share(id); } else if (I) await ask('share', { name, data: toB64(b) }); }
export const canShare = !!(A || I), nativePrint = !!(A || I);
export async function print(name, b) { if (A) { const id = String(++seq); A.begin(id, name); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); A.print(id); } else await ask('print', { name, data: toB64(b) }); }
export const link = u => { if (!/^(https?|mailto|tel):/i.test(u)) return; if (D) D.link(u); else if (A) A.link(u); else if (I) ask('link', { url: u }); else window.open(u, '_blank', 'noopener'); };
export const speech = {
  ok: !!(A || window.speechSynthesis),
  say(t, rate) { return new Promise(r => { if (A) { const id = String(++seq); waits[id] = r; A.speak(id, t, rate); return; } const u = new SpeechSynthesisUtterance(t); u.rate = rate; if (/[\u0900-\u097f]/.test(t)) u.lang = 'hi-IN'; if (/[\u0a80-\u0aff]/.test(t)) u.lang = 'gu-IN'; u.onend = () => r(true); u.onerror = () => r(false); speechSynthesis.speak(u); }); },
  stop() { A ? A.hush() : window.speechSynthesis?.cancel(); }
};
export function onFiles(cb) { // files handed to the app by the operating system
  D?.onOpen(cb); window.insulaOpen = async (name, url) => { const r = await fetch(url); cb([{ name, data: new Uint8Array(await r.arrayBuffer()), path: null }]); }; A?.ready(); if (I) ask('ready');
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
  if (D) return D.htmlPdf(html, w, h); if (A) { html = html.replace(/@page\{[^}]*\}/, margin ? '' : '@page{margin:0}'); if (!margin) h += 72; } /* room below, trimmed off afterwards */ const b = new TextEncoder().encode(html); let r;
  if (A) { const id = String(++seq); A.begin(id, 'page.html'); for (let i = 0; i < b.length; i += 393216) A.chunk(id, toB64(b.subarray(i, i + 393216))); r = await new Promise(ok => { waits[id] = ok; A.pdf(id, w, h, margin?.x || 0, margin?.y || 0); }); }
  else if (I) r = await ask('pdf', { data: toB64(b), w, h, mx: margin?.x || 0, my: margin?.y || 0 }); else if (window.insulaTestPdf) return new Uint8Array(await window.insulaTestPdf(html, w, h)); if (!r) throw new Error('this device could not draw the pages'); return new Uint8Array(await (await fetch(r)).arrayBuffer());
}
// Ask Claude. The native part holds the key and is the only one that can use it, and only towards api.anthropic.com.
const talks = {}; window.insulaAsk = (id, what, v) => talks[id]?.(what, v); D?.onAsk?.((id, what, v) => talks[id]?.(what, v));
export const claude = {
  can: !!(D?.ask || A?.ask || I || window.insulaTestAsk),
  hasKey: async () => D ? D.hasKey() : A ? A.keyHas() : I ? !!(await ask('keyHas')) : !!window.insulaTestAsk,
  setKey: async k => D ? D.setKey(k) : A ? A.keySave(k) : I ? !!(await ask('keySave', { key: k })) : true, // '' removes it
  // Sends one request; calls head(status), then data(bytes) for each piece. Resolves with '' when it ended well, or with what went wrong.
  ask: (body, head, data, signal) => new Promise(ok => { const id = 'a' + (++seq); talks[id] = (w, v) => { if (w === 'head') head(+v); else if (w === 'data') data(typeof v === 'string' ? Uint8Array.from(atob(v), c => c.charCodeAt(0)) : new Uint8Array(v)); else { delete talks[id]; ok(w === 'fail' ? String(v || 'failed') : ''); } }; const stop = () => { if (D) D.askStop(id); else if (A) A.askStop(id); else if (I) ask('askStop', { of: id }); talks[id]?.('fail', 'stopped'); }; signal?.addEventListener('abort', stop, { once: true }); if (D) D.ask(id, body); else if (A) A.ask(id, body); else if (I) I.postMessage({ id, msg: 'ask', body }); else window.insulaTestAsk(body, (w, v) => talks[id]?.(w, v)); })
};
// Downloads a PDF from an address that the person typed. Returns bytes, or a word that says what went wrong.
export async function grab(url) { if (D) { const r = await D.grab(url); return typeof r === 'string' ? r : new Uint8Array(r); } if (!A && !I) return window.insulaTestGrab ? new Uint8Array(await window.insulaTestGrab(url)) : 'offline'; const r = await (A ? new Promise(r => { const id = String(++seq); waits[id] = r; A.grab(id, url); }) : ask('grab', { url })); return !r || !String(r).includes('/__open/') ? r || 'offline' : new Uint8Array(await (await fetch(r)).arrayBuffer()); }
export const full = on => { if (A) A.full(on); else if (I) ask('full', { on }); else if (on) document.documentElement.requestFullscreen?.().catch(() => { }); else if (document.fullscreenElement) document.exitFullscreen(); };
export const pickFolder = () => D ? D.folder() : Promise.resolve(null), canFolder = !!D; // -> {path, name}
export const saveIn = (dir, name, data) => bytesOf(data).then(b => D.saveIn(dir, name, b));
