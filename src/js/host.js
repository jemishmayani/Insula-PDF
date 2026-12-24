// The one place that knows which device we run on: desktop shell, Android, iOS or a plain browser (tests).
const D = window.insulaDesktop, A = window.InsulaAndroid, I = window.webkit?.messageHandlers?.insula;
const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
const waits = {}; let seq = 0;
window.insulaReply = (id, v) => { waits[id]?.(v); delete waits[id]; };
const ask = (msg, extra = {}) => new Promise(r => { const id = String(++seq); waits[id] = r; I.postMessage({ id, msg, ...extra }); });
const bytesOf = async d => d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : typeof d === 'string' ? new TextEncoder().encode(d) : d;
export const kind = D ? 'desktop' : A ? 'android' : I ? 'ios' : 'web';
export function pickFiles(accept, multiple, capture) { // -> [{name, data, path?}]
  if (D && /pdf/.test(accept) && !capture) return D.open(accept, multiple);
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
