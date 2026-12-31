// Open documents, undo history, pages on screen, and crash recovery.
import * as pdfjs from '../lib/pdf.js';
import { shapes, toSvg, uid, inv, ap, boxPt, corners, isBox, boundsOf, clamp, quadPoly, measure, bendPt, lacks, loadFonts } from './core.js';
import { importAnnots, loadLib, unlocked } from './pdfio.js';
import { getLines } from './text.js';
import * as host from './host.js';
const reader = () => new pdfjs.PDFWorker({ port: new Worker(new URL('../lib/pdf.worker.js', import.meta.url), { type: 'module' }) }), worker = reader(); // shared by every open file
export { pdfjs };
export const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
export const S = { docs: [], cur: null, tool: 'read', mode: 'read', sel: [], live: null, find: null, spoken: null, zoom: 1, fit: 'w', two: 0, single: false, pageView: '', imgSeq: 0 };
export const bus = {}; // filled in by the other modules
export const cfg = Object.assign({ author: 'Me', theme: '', styles: {}, sigs: [], stamps: [], scale: 2.54 / 72, unit: 'cm', finger: true, smart: false }, JSON.parse(localStorage.getItem('insula') || '{}'));
export const saveCfg = () => { try { localStorage.setItem('insula', JSON.stringify(cfg)); } catch { toast('Settings could not be stored'); } };
export const cur = () => S.cur;
// A short message. It is shown as a popover, because anything else would stay hidden behind an open dialog such as Settings.
let tt; export function toast(m) { const t = $('#toast'), pop = !!t.showPopover, up = () => t.matches(':popover-open'); clearTimeout(tt); if (pop) { t.popover = 'manual'; if (up() && $('dialog[open]')) t.hidePopover(); if (!up()) t.showPopover(); } t.textContent = m; t.classList.add('on'); tt = setTimeout(() => { t.classList.remove('on'); if (pop) tt = setTimeout(() => { if (up()) t.hidePopover(); }, 240); }, 3600); }
export async function busy(label, fn) {
  const b = $('#busy'), p = b.querySelector('progress'); b.querySelector('b').textContent = label; p.removeAttribute('value'); b.hidden = false; await new Promise(r => setTimeout(r, 30));
  try { return await fn((k, n, m) => { p.max = n; p.value = k; if (m) b.querySelector('b').textContent = m; }); } catch (e) { console.error(e); toast(`That didn't work: ${e.message || e}`); return undefined; } finally { b.hidden = true; }
}
const opts = { fontExtraProperties: true /* gives the names of the fonts, so that changed text keeps its own */, cMapUrl: new URL('../lib/cmaps/', import.meta.url).href, cMapPacked: true, standardFontDataUrl: new URL('../lib/fonts14/', import.meta.url).href, wasmUrl: new URL('../lib/wasm/', import.meta.url).href, iccUrl: new URL('../lib/iccs/', import.meta.url).href };
export async function pdfOpen(bytes, password) { const t = pdfjs.getDocument({ data: bytes.slice(), password, worker, ...opts }), d = await t.promise; d.destroy ||= () => t.destroy(); return d; }
// A file full of photos is slow to read, so a second reader works beside the first one, and two pages are read at the same time.
const PHOTOS = 25e4, DUO = (navigator.hardwareConcurrency || 1) > 3; let worker2 = null;
export const heavy = d => !!d && (d.slow ||= Object.values(d.src).some(s => s.pages.length && s.bytes.length / s.pages.length > PHOTOS));
function twin(s) {
  if (!DUO || s.tw || !s.pdf || s.pages.length < 2 || s.bytes.length > (small ? 6e7 : 15e7)) return; const t = s.tw = { pages: [], pdf: null }, end = s.pdf.destroy, main = s.pdf; main.destroy = function () { s.tw = null; t.pdf?.destroy().catch(() => { }); return end.call(main); };
  (async () => { try { const k = pdfjs.getDocument({ data: s.bytes.slice(), worker: worker2 ||= reader(), ...opts }), f = await k.promise; f.destroy ||= () => k.destroy(); if (s.tw !== t || f.numPages !== s.pages.length) { f.destroy().catch(() => { }); return; } t.pdf = f; pump(); } catch (e) { console.warn('no second reader', e); } })();
}
// Which of the two reads this page. A page stays with the one that has read it, because its photos are then ready there.
const pageAt = (p, d = S.cur) => { const s = d.src[p.sid]; return s.tw?.pages[p.idx] || s.pages[p.idx]; };
async function choose(p, d) { const s = d.src[p.sid], t = s.tw; if (!t?.pdf || t.pages[p.idx] || (s.n || 0) <= (t.n || 0) || s.read?.has(p.idx)) return; try { const g = await t.pdf.getPage(p.idx + 1); if (s.tw === t) t.pages[p.idx] = g; } catch { } }
async function paint(p, d, o, keep) { await choose(p, d); const s = d.src[p.sid], g = pageAt(p, d), mine = g === s.pages[p.idx], who = mine ? s : s.tw; who.n = (who.n || 0) + 1; if (mine) (s.read ||= new Set()).add(p.idx); try { const t = g.render(o); keep?.(t); await t.promise; } finally { who.n--; } }
// Both sizes of a heavy page are drawn in the same way (2), so its photos are read once. Elsewhere small pictures also show what is typed in the form fields (1).
const way1 = d => heavy(d) ? 2 : 1;
// Gives the photos of a page out of reach back. Its picture stays.
const free = (p, d = S.cur) => { const s = d?.src[p.sid]; if (!s?.pdf || !heavy(d)) return; try { pageAt(p, d).cleanup(); s.read?.delete(p.idx); if (s.tw) s.tw.pages[p.idx] = undefined; } catch { } };
// stands in for a page that cannot be read
let none; const blank = async () => (await (none ||= pdfOpen(new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R/Size 4>>\n%%EOF')))).getPage(1);
export async function addSource(doc, bytes, sid = uid(), have) {
  const pdf = have || await pdfOpen(bytes), pages = [], bad = []; for (let i = 1; i <= pdf.numPages; i += 32) pages.push(...await Promise.all(Array.from({ length: Math.min(32, pdf.numPages - i + 1) }, (_, k) => pdf.getPage(i + k).catch(e => { bad.push(e); return blank(); }))));
  if (bad.length === pdf.numPages) throw bad[0]; if (bad.length) toast(bad.length === 1 ? 'One page of this file is damaged and stays blank' : `${bad.length} pages of this file are damaged and stay blank`);
  doc.src[sid] = { bytes, pdf, pages }; return sid;
}
// Keeps the exact bytes of a signed file, because rewriting them would break the signature.
function hasSig(b) { const w = [...'/ByteRange'].map(c => c.charCodeAt(0)); for (let i = b.indexOf(47); i >= 0; i = b.indexOf(47, i + 1)) if (b[i + 1] === 66 && w.every((c, k) => b[i + k] === c)) return true; return false; }
// Work that can happen beside the app (prep.js). Small files are done here at once, and so is everything if the helper cannot start.
let aid = null, aidEnd = 0, jobs = 0; const waitsFor = new Map(), HERE = { importAnnots, unlocked };
function helper() { if (aid) return aid; const w = new Worker(new URL('./prep.js', import.meta.url), { type: 'module' }); w.ready = new Promise((ok, no) => { w.onerror = e => { no(new Error('the helper did not start')); for (const f of waitsFor.values()) f({ gone: true }); waitsFor.clear(); aid = null; }; w.onmessage = e => { if (e.data.up) ok(); else { waitsFor.get(e.data.id)?.(e.data); waitsFor.delete(e.data.id); } }; }); return aid = w; }
async function aside(job, bytes, ...more) {
  if (bytes.length < 1.5e6) return HERE[job](bytes, ...more); let r; clearTimeout(aidEnd);
  try { const w = helper(); await Promise.race([w.ready, new Promise((_, no) => setTimeout(no, 8000, new Error('the helper is slow to start')))]); const id = ++jobs; r = await new Promise(ok => { waitsFor.set(id, ok); const c = bytes.slice(); w.postMessage({ id, job, args: [c, ...more] }, [c.buffer]); }); if (r.gone) throw new Error('the helper stopped'); } catch (e) { console.warn(e); return HERE[job](bytes, ...more); }
  aidEnd = setTimeout(() => { if (!waitsFor.size) { aid?.terminate(); aid = null; } }, 20000); if (r.e) throw new Error(r.e); return r.r?.same ? { ...r.r, bytes } : r.r;
}
// For the self test: does the helper really start in this app, and does it answer?
export async function asideTest(b) { const big = new Uint8Array(b.length + 1.6e6).fill(32); big.set(b); const old = console.warn; let here = ''; console.warn = e => { here = String(e?.message || e); }; try { const r = await aside('importAnnots', big); return here ? 'here, ' + here : r.locked ? 'locked' : 'beside'; } catch (e) { return 'failed, ' + e.message; } finally { console.warn = old; } }
// A damaged file, written again from what pdf.js could read of it. The rest of the app can then work with it.
export async function rebuilt(pdf) { try { const b = await pdf.extractPages([{ document: null }]); if (!b?.length) return null; const t = await pdfOpen(b), ok = t.numPages === pdf.numPages; await t.destroy(); return ok ? b : null; } catch (e) { console.warn('could not be rebuilt', e); return null; } }
// peek: called as soon as the pages can be drawn, long before the file is ready to be edited
export async function makeDoc(name, bytes, path, askPw, peek) {
  let password, first; const given = bytes; for (;;) { try { first = await pdfOpen(bytes, password); break; } catch (e) { if (e.name !== 'PasswordException') throw new Error('this file is damaged or is not a PDF'); password = await askPw(e.code === 2); if (password == null) return null; } }
  if (bytes.length > 1.5e6) peek?.(first, bytes.length / first.numPages > PHOTOS ? 2 : 1);
  let enc = false; if (password !== undefined || (await first.getMetadata().catch(() => null))?.info?.EncryptFilterName || /\/Encrypt\b/.test(new TextDecoder('latin1').decode(bytes.subarray(-4096)))) { try { bytes = await aside('unlocked', bytes, password); enc = true; await aside('importAnnots', bytes, true); } catch (e) { console.warn(e); const r = await rebuilt(first); if (r) { bytes = r; enc = true; } else throw new Error('this file uses a protection type that cannot be unlocked here'); } }
  const signed = password === undefined && !enc && hasSig(bytes) ? bytes : null, doc = { id: uid(), name, path, signed, src: {}, imgs: {}, undo: [], redo: [], dirty: false, pw: password || '', page: 0 }; if (bytes !== given) { await first.destroy(); first = null; } await fill(doc, bytes, first); return doc;
}
export async function fill(doc, bytes, have) {
  let r = await aside('importAnnots', bytes); if (r.locked) { const p = have || await pdfOpen(bytes).catch(() => null), b = p && await rebuilt(p); if (b) { const q = await importAnnots(b); if (!q.locked) r = q; } if (p && p !== have) await p.destroy(); } if (r.locked) toast('This file has an unusual structure: you can read it, but saving changes may not work'); Object.assign(doc.imgs, r.imgs);
  if (have && r.bytes !== bytes) { await have.destroy(); have = null; } // nothing in it was changed, so it need not be read twice
  const sid = await addSource(doc, r.bytes, uid(), have), pages = doc.src[sid].pages.map((_, i) => ({ id: uid(), sid, idx: i, rot: 0, crop: null }));
  doc.st = { pages, annots: r.annots.map(a => ({ ...a, page: pages[a.page].id })), form: {}, primary: sid, marks: [], meta: {} }; doc.first = doc.st.annots; await fontsFor(doc.st.annots);
}
export const fontsFor = async l => { const f = lacks(l); if (f.length) await loadFonts(f); };
export function commit(patch, d = S.cur, quiet) { const old = d.st; d.undo.push(old); if (d.undo.length > 200) d.undo.shift(); d.redo = []; d.st = { ...old, ...patch }; changed(d, old, quiet); }
export function changed(d, old, quiet) { d.dirty = true; host.setDirty(true); if (d === S.cur) { S.sel = S.sel.filter(i => d.st.annots.some(a => a.id === i)); if (old.pages !== d.st.pages) layout(); else drawAll(); if (!quiet) bus.panels(); bus.chrome(); } stash(d); bus.auto?.(d); }
export function undo(back = true) { const d = S.cur; if (!d) return; if (bus.pend?.()) { bus.dropPend(); if (back) return; } const a = back ? d.undo : d.redo, b = back ? d.redo : d.undo; if (!a.length) return; const old = d.st; b.push(old); d.st = a.pop(); changed(d, old); if (old.form !== d.st.form) refields(); }
export const refields = () => $$('.pg').forEach(e => { e.querySelector('.flds')?.remove(); if (e._key) fields(e); });
export const stamp = a => ({ id: uid(), author: cfg.author, created: Date.now(), modified: Date.now(), note: '', replies: [], ...a });
export const addAnnots = (l, sel) => { l = l.map(stamp); if (sel) S.sel = l.map(a => a.id); commit({ annots: [...S.cur.st.annots, ...l] }); return l; };
export const patchAnnots = (map, quiet) => commit({ annots: S.cur.st.annots.map(a => map[a.id] ? { ...a, ...map[a.id], modified: Date.now() } : a) }, S.cur, quiet);
export const delAnnots = ids => commit({ annots: S.cur.st.annots.filter(a => !ids.includes(a.id)) });
export const getA = id => S.cur?.st.annots.find(a => a.id === id);
export const pageOf = (id, d = S.cur) => d.st.pages.find(p => p.id === id);

/* geometry of one page as shown */
export function geo(p, d = S.cur) {
  const pg = d.src[p.sid].pages[p.idx], R = ((pg.rotate + p.rot) % 360 + 360) % 360, k = R + String(p.crop); pg._geo ||= {}; if (pg._geo[k]) return pg._geo[k];
  const v = pg.getViewport({ scale: 1, rotation: R }); let x = 0, y = 0, w = v.width, h = v.height;
  if (p.crop) { const r = ((z) => [...v.convertToViewportPoint(z[0], z[1]), ...v.convertToViewportPoint(z[2], z[3])])(p.crop); x = Math.min(r[0], r[2]); y = Math.min(r[1], r[3]); w = Math.abs(r[2] - r[0]); h = Math.abs(r[3] - r[1]); }
  const M = pg.getViewport({ scale: 1, rotation: R, offsetX: -x, offsetY: -y }).transform; return pg._geo[k] = { pg, R, x, y, w, h, fw: v.width, fh: v.height, M, I: inv(M), vp: s => pg.getViewport({ scale: s, rotation: R, offsetX: -x * s, offsetY: -y * s }) };
}
// The pieces of one line (words in different styles) become one line again, so that searching works across them.
function oneLine(l) {
  const by = new Map(); for (const s of l) by.has(s.ln) ? by.get(s.ln).push(s) : by.set(s.ln, [s]); return [...by.values()].map(g => { if (g.length < 2) return g[0]; const a = g[0], t = a.rot * Math.PI / 180, u = [Math.cos(t), Math.sin(t)], xs = [], xe = []; let str = '';
    for (const s of g) { const x0 = (s.x - a.x) * u[0] + (s.y - a.y) * u[1]; let q = 0; for (let i = 1; i <= s.str.length; i++) { xs.push(x0 + q); q = measure(s.str.slice(0, i), s, s.size); xe.push(x0 + q); } str += s.str; } return { o: [a.x, a.y], u, size: Math.max(...g.map(s => s.size)), w: xe.at(-1), str, xs, xe }; });
}
// Text on a page: what the file contains, plus text boxes that were typed or changed here.
export async function linesOf(p, d = S.cur) {
  const own = d.st.annots.filter(a => a.page === p.id && (a.type === 'text' || a.type === 'callout')).flatMap(a => oneLine(shapes(a).filter(s => s.k === 'text' && s.ln !== -9999)).map(s => { if (s.xs) return { ...s, ann: a.id }; const t = s.rot * Math.PI / 180, xs = [], xe = []; let q = 0; for (let i = 1; i <= s.str.length; i++) { xs.push(q); q = measure(s.str.slice(0, i), s, s.size); xe.push(q); } return { o: [s.x, s.y], u: [Math.cos(t), Math.sin(t)], size: s.size, w: s.w, str: s.str, xs, xe, ann: a.id }; }));
  const l = await getLines(d.src[p.sid].pages[p.idx]); return own.length ? [...l, ...own] : l;
}
export const Z = () => S.zoom * 96 / 72;

/* pages on screen */
const small = matchMedia('(pointer:coarse)').matches;
const io = new IntersectionObserver(es => es.forEach(e => { e.target._near = e.isIntersecting; e.target.classList.toggle('near', e.isIntersecting); if (e.isIntersecting) { if (e.target._stale !== false) drawPage(e.target); kept = kept.filter(x => x !== e.target); seed(e.target); queue(e.target); } else leave(e.target); }), { root: $('#view'), rootMargin: small ? '1500px 200px' : '1100px 200px' });
let q = [], working = 0, way = 0, yy = 0, poor = false; // way: 1 while scrolling down, -1 up; pages on that side come first
 const queue = el => { if (!q.includes(el)) q.push(el); if (!pump.on) { pump.on = true; queueMicrotask(() => { pump.on = false; pump(); }); } }; // first all of them, then the choice
// The page that fills the screen comes first, then the ones on the way. While scrolling, only pages in view are drawn, and in a heavy file also the next one, since it takes a while to read.
const lanes = () => small && !Object.values(S.cur?.src || {}).some(s => s.tw?.pdf) ? 1 : 2, turnOf = el => { const v = $('#view'), H = v.clientHeight, a = el.offsetTop - v.scrollTop, b = a + el.offsetHeight, seen = Math.min(b, H) - Math.max(a, 0); return seen > 0 ? -seen : a >= H ? (a - H + 1) * (way < 0 ? 2.5 : 1) : (1 - b) * (way > 0 ? 2.5 : 1); };
async function pump() { while (working < lanes() && q.length) { q = q.filter(e => e.isConnected && e._near); q.sort((a, b) => turnOf(a) - turnOf(b)); const el = q.shift(); if (!el) return; const n = turnOf(el); if (Date.now() - moved < 110 && n > (heavy(S.cur) ? innerHeight : 0)) { q.unshift(el); clearTimeout(pump.t); pump.t = setTimeout(pump, 120); return; } working++; render(el).then(() => { el._bad = 0; }).catch(e => { if (e?.name !== 'RenderingCancelledException') console.error(e); if (el.isConnected && el._near && !el._key && (el._bad = (el._bad || 0) + 1) < 4) setTimeout(() => queue(el), 150 * el._bad); }).finally(() => { working--; pump(); }); } }
// In a heavy file the last pages keep their full picture, because making it again takes long.
let kept = []; const most = () => poor ? 2 : small ? 6 : 12, mini = () => heavy(S.cur) && !poor ? 360 : 200;
function leave(el) { dull(el); if (!el._key || el._done !== el._key || !heavy(S.cur)) { drop(el); return; } kept = kept.filter(x => x !== el); kept.push(el); while (kept.length > most()) drop(kept.shift()); if (small) free(el._p); }
// Small pictures of the pages of a heavy file are stored with it, so it opens with something to see.
const baseOf = (p, d = S.cur) => [p.sid, p.idx, geo(p, d).R, p.crop].join();
async function seed(el) { const d = S.cur, p = el._p, b = p && d?.pvs && baseOf(p), f = b && d.pvs[b]; if (!f || el.querySelector('canvas')) return; try { const m = await createImageBitmap(f), v = document.createElement('canvas'); v.className = 'pv'; v._base = b; v.width = m.width; v.height = m.height; v.getContext('2d', { alpha: false }).drawImage(m, 0, 0); m.close(); if (d === S.cur && el._p === p && el.isConnected && !el.querySelector('canvas')) el.prepend(v); } catch { } }
function remember(p, c, d) { if (!heavy(d) || d.pw || cfg.recent === false) return; const b = baseOf(p, d), l = d.pvs ||= {}; if (l[b] || Object.keys(l).length > 79) return; const v = document.createElement('canvas'); v.width = 360; v.height = Math.max(1, Math.round(360 * c.height / c.width)); v.getContext('2d', { alpha: false }).drawImage(c, 0, 0, v.width, v.height); v.toBlob(f => { v.width = v.height = 0; if (!f) return; l[b] = f; clearTimeout(d.tp); d.tp = setTimeout(() => keepPv(d), 1200); }, 'image/jpeg', .72); }
// A page that scrolls away leaves a small picture of itself, so coming back never shows a blank sheet.
const tiny = (el, c) => { if (el.querySelector('.pv')) return; const v = document.createElement('canvas'); v.className = 'pv'; v.width = mini(); v.height = Math.max(1, Math.round(v.width * c.height / c.width)); v.getContext('2d', { alpha: false }).drawImage(c, 0, 0, v.width, v.height); v._base = el._base; el.prepend(v); };
function drop(el) { dull(el); el._task?.cancel(); el._key = el._done = null; if (kept.includes(el)) kept = kept.filter(x => x !== el); const c = el.querySelector('canvas:not(.pv)'); if (c?.width && el.isConnected) tiny(el, c); el.querySelectorAll('canvas:not(.pv),.tlw,.flds').forEach(n => { if (n.tagName === 'CANVAS') n.width = n.height = 0; n.remove(); }); }
// While nothing else is going on, small pictures of the pages ahead are made too.
let idle = 0; const ahead = () => { clearTimeout(idle); idle = setTimeout(async () => {
  const d = S.cur, l = [...$('#pages').children]; if (!d || working || q.length || S.live || $('#view').hidden || Date.now() - moved < 500) { if (d) ahead(); return; }
  const el = l.map((e, i) => [Math.abs(i - d.page) + ((i - d.page) * way < 0 ? 6 : 0), e]).filter(([n, e]) => n < (poor ? 8 : 40) && !e.querySelector('canvas')).sort((a, b) => a[0] - b[0])[0]?.[1]; if (!el) return; const g = geo(el._p), b = [el._p.sid, el._p.idx, g.R, el._p.crop].join(), c = document.createElement('canvas'); c.className = 'pv'; c.width = mini(); c.height = Math.max(1, Math.round(c.width * g.h / g.w)); c._base = b; await seed(el); if (el.querySelector('canvas')) { ahead(); return; }
  try { working++; await paint(el._p, d, { canvasContext: c.getContext('2d', { alpha: false }), viewport: g.vp(c.width / g.w), annotationMode: way1(d) }); if (d !== S.cur) return; remember(el._p, c, d); if (small && !el._near) free(el._p, d); if (el.isConnected && !el.querySelector('canvas')) el.prepend(c); } catch { return; } finally { working--; pump(); } ahead();
}, 260); };
export function layout() {
  const box = $('#pages'), d = S.cur; if (!d) { box.replaceChildren(); return; } const z = Z(), have = new Map([...box.children].map(e => [e.dataset.p, e])); box.className = (S.two && !S.single ? 'two' : '') + (S.two === 2 ? ' cover' : '');
  const list = S.single ? d.st.pages.slice(d.page, d.page + 1) : d.st.pages;
  const els = list.map(p => { let e = have.get(p.id); if (!e) { e = document.createElement('div'); e.className = 'pg'; e.dataset.p = p.id; e.innerHTML = '<svg class="mu"></svg><svg class="an"></svg><svg class="lv"></svg>'; } const g = geo(p); e._p = p; e.style.width = g.w * z + 'px'; e.style.height = g.h * z + 'px'; return e; });
  for (const e of box.children) if (!els.includes(e)) { io.unobserve(e); drop(e); } const same = box.children.length === els.length && els.every((e, i) => box.children[i] === e); if (!same) box.replaceChildren(...els); if (heavy(d)) Object.values(d.src).forEach(twin); for (const e of els) { io.observe(e); if (e._near) queue(e); } drawAll(); bus.chrome?.();
}

// Close up, a whole page would be far too large a picture (hundreds of megapixels). So the page picture stops growing at a limit,
// and the part that is on the screen is drawn once more on top of it, as sharp as the screen can show.
const LIMIT = small ? 9e6 : 24e6, dots = () => Math.max(1, devicePixelRatio || 1), over = g => g.w * g.h * (Z() * dots()) ** 2 > LIMIT;
let ht = 0, hrun = 0; const dull = el => { const h = el.querySelector(':scope>.hd'); el._ht?.cancel(); el._ht = null; if (h) { h.firstChild.width = h.firstChild.height = 0; h.remove(); } }, sharpen = (ms = 130) => { clearTimeout(ht); ht = setTimeout(sharp, ms); };
async function sharp() {
  const d = S.cur, view = $('#view'); if (!d || view.hidden) return; if (document.body.classList.contains('pinching')) { sharpen(300); return; } const run = ++hrun, z = Z(), r = dots(), v = view.getBoundingClientRect();
  for (const el of [...$('#pages').children]) {
    const old = el.querySelector(':scope>.hd'), p = el._p; if (!old && !el._near) continue; const g = geo(p); if (!over(g) || !el._near) { dull(el); continue; }
    const b = el.getBoundingClientRect(), W = g.w * z, H = g.h * z, x0 = Math.max(0, v.left - b.left), y0 = Math.max(0, v.top - b.top), x1 = Math.min(W, v.right - b.left), y1 = Math.min(H, v.bottom - b.top); if (x1 - x0 < 2 || y1 - y0 < 2) { dull(el); continue; }
    const key = [p.sid, p.idx, g.R, p.crop, z.toFixed(4), r].join(); if (old?._key === key && old._at[0] <= x0 + 1 && old._at[1] <= y0 + 1 && old._at[2] >= x1 - 1 && old._at[3] >= y1 - 1) continue;
    let m = .4; while (m > 0 && (x1 - x0) * (1 + 2 * m) * (y1 - y0) * (1 + 2 * m) * r * r > LIMIT) m -= .1; m = Math.max(0, m); const mx = (x1 - x0) * m, my = (y1 - y0) * m, snap = q => Math.floor(q * r) / r, X = snap(Math.max(0, x0 - mx)), Y = snap(Math.max(0, y0 - my)), w = Math.min(W, x1 + mx) - X, h = Math.min(H, y1 + my) - Y; // a little more than the screen, for the next small movement
    el._ht?.cancel(); const c = document.createElement('canvas'); c.width = Math.ceil(w * r); c.height = Math.ceil(h * r); const s = z * r, t = el._ht = pageAt(p).render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: g.pg.getViewport({ scale: s, rotation: g.R, offsetX: -g.x * s - X * r, offsetY: -g.y * s - Y * r }), annotationMode: 2 });
    try { await t.promise; } catch (e) { if (e?.name !== 'RenderingCancelledException') console.warn('close-up', e); if (run !== hrun) return; continue; } if (run !== hrun) { c.width = c.height = 0; return; } if (el._ht !== t || d !== S.cur || el._p !== p || Math.abs(Z() - z) > 1e-6) { c.width = c.height = 0; continue; }
    const wide = c.width, high = c.height, f = await still(c); if (run !== hrun) { f.width = f.height = 0; return; } const n = document.createElement('div'); n.className = 'hd'; n._key = key; n._at = [X, Y, X + w, Y + h]; n._new = performance.now(); n.style.cssText = `left:${X / W * 100}%;top:${Y / H * 100}%;width:${wide / r / W * 100}%;height:${high / r / H * 100}%`; n.append(f); const base = el.querySelector(':scope>canvas:not(.pv)') || el.querySelector(':scope>canvas'); if (old) { old.firstChild.width = old.firstChild.height = 0; old.remove(); } base ? base.after(n) : el.prepend(n);
  }
}
new ResizeObserver(() => sharpen()).observe($('#view'));
// A finished page never changes again. Handed over as a still picture, it costs nothing while scrolling; an ordinary canvas is copied again and again.
// Some graphics drivers hand over an empty picture. The first pages are compared with the original, and if one comes out empty, ordinary canvases are used from then on.
let trust = 0; const probe = c => { const o = document.createElement('canvas'); o.width = 24; o.height = 32; const x = o.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, 24, 32); const d = x.getImageData(0, 0, 24, 32).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 200 ? 1 + (d[i - 1] + d[i - 2] + d[i - 3]) / 765 : 0; return n; };
window.insulaRedraw = () => { trust = 0; for (const e of $('#pages').children) { drop(e); e.querySelector('.pv')?.remove(); if (e._near) queue(e); } }; // after the graphics driver has started again
async function still(c) { if (trust < 0) return c; try { const b = await createImageBitmap(c), k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.style.cssText = c.style.cssText; k.getContext('bitmaprenderer').transferFromImageBitmap(b); if (trust < 3) { if (Math.abs(probe(k) - probe(c)) > 40) { trust = -1; console.warn('still pictures come out empty here'); return c; } trust++; } c.width = c.height = 0; return k; } catch { return c; } }
async function render(el) {
  const p = el._p, d = S.cur, g = geo(p), z = Z(), full = over(g), r = full ? Math.sqrt(LIMIT / (g.w * g.h)) / z : dots(), key = [p.sid, p.idx, g.R, p.crop, (z * r).toFixed(4)].join(); if (full) sharpen(); else dull(el); if (el._key === key) return; const base = [p.sid, p.idx, g.R, p.crop].join(), swap = el._base !== base; el._key = key; el._base = base; { const v = el.querySelector('.pv'); if (v && v._base !== base) v.remove(); } if (swap) dull(el);
  el._task?.cancel(); const c = document.createElement('canvas'); c.width = Math.ceil(g.w * z * r); c.height = Math.ceil(g.h * z * r); if (full) { c.style.width = c.width / (g.w * z * r) * 100 + '%'; c.style.height = c.height / (g.h * z * r) * 100 + '%'; } const t0 = performance.now();
  try { await paint(p, d, { canvasContext: c.getContext('2d', { alpha: false }), viewport: g.vp(z * r), annotationMode: 2 }, t => { if (el._key !== key) t.cancel(); el._task = t; }); } catch (e) { if (el._key === key) el._key = null; throw e; } if (!d.slow && performance.now() - t0 > 500 && d.src[p.sid].bytes.length / d.src[p.sid].pages.length > 6e4) { d.slow = true; twin(d.src[p.sid]); } if (el._key !== key || d !== S.cur) return;
  remember(p, c, d); const f = await still(c); if (el._key !== key || d !== S.cur) { f.width = f.height = 0; return; } { const o = el.querySelector(':scope>canvas:not(.pv)'); if (o) { o.width = o.height = 0; o.remove(); } } el.prepend(f); el._done = key; { const v = el.querySelector('.pv'); if (v) el.prepend(v); } ahead(); await calm(); if (el._key !== key) return; if (swap || !el.querySelector('.tlw')) await texts(el, g, z); else sizeText(el, z); if (el._key !== key) return; if (swap) { el.querySelector('.flds')?.remove(); drawPage(el, true); } if (!el.querySelector('.flds')) await fields(el); else scaleFields(el);
}
function sizeText(el, z) { const w = el.querySelector('.tlw'); if (!w) return; const g = geo(el._p); w.style.cssText = `left:${-g.x * z}px;top:${-g.y * z}px;width:${g.fw * z}px;height:${g.fh * z}px;--scale-factor:${z};--total-scale-factor:${z}`; }
async function texts(el, g, z) { el.querySelector('.tlw')?.remove(); const w = document.createElement('div'), t = document.createElement('div'); w.className = 'tlw'; t.className = 'textLayer'; w.append(t); el.append(w); sizeText(el, z); const v = g.pg.getViewport({ scale: z, rotation: g.R }); await new pdfjs.TextLayer({ textContentSource: g.pg.streamTextContent(), container: t, viewport: v }).render(); if (g.R % 180) { t.style.width = g.fh * z + 'px'; t.style.height = g.fw * z + 'px'; t.style.inset = '0 auto auto 0'; } else { t.style.width = t.style.height = ''; } }
// The phone is short of memory. Everything here can be made again: pages out of sight, small pictures far away, and files in other tabs.
// hard: the app is in the background, so only the page that was being read keeps its picture.
export function trim(hard) {
  const d = S.cur, v = $('#view'), t = v.scrollTop, h = v.clientHeight; let n = 0; poor = true; clearTimeout(idle); for (const [i, el] of [...$('#pages').children].entries()) { const a = el.offsetTop, b = a + el.offsetHeight, m = hard ? 0 : h * .5; if (el._key && !v.hidden && (b < t - m || a > t + h + m)) { drop(el); n++; } if (d && Math.abs(i - d.page) > (hard ? 3 : 12)) { const q = el.querySelector('.pv'); if (q) { q.width = q.height = 0; q.remove(); } } if (hard) dull(el); }
  for (const x of S.docs) if (x === d || x.dirty || x.pw) Object.values(x.src).forEach(s => { s.pdf?.cleanup().catch(() => { }); s.tw?.pdf?.cleanup().catch(() => { }); }); else sleep(x); bus.trim?.(hard); return n;
}
export const refill = () => { for (const el of $('#pages').children) if (el._near) queue(el); sharpen(); };
function sleep(d) { if (d.asleep) return; d.asleep = true; for (const s of Object.values(d.src)) { s.pdf.destroy().catch(() => { }); s.pdf = null; s.pages = []; s.toc = null; } }
export async function wake(d) { if (!d?.asleep) return d; for (const [sid, s] of Object.entries(d.src)) await addSource(d, s.bytes, sid); d.asleep = false; return d; }
/* form fields and links */
export async function fields(el) {
  const p = el._p, g = geo(p), d = S.cur, an = await g.pg.getAnnotations(); if (el.querySelector('.flds') || !el._key) return; const box = document.createElement('div'); box.className = 'flds'; const ro = p.sid !== d.st.primary;
  for (const a of an) {
    const put = e => { const [x0, y0] = ap(g.M, a.rect[0], a.rect[1]), [x1, y1] = ap(g.M, a.rect[2], a.rect[3]); e._r = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]; box.append(e); };
    if (a.subtype === 'Link') { if (!a.url && !a.dest) continue; const e = document.createElement('a'); e.title = a.url || 'Go to page'; e.onclick = () => a.url ? host.link(a.url) : goDest(a.dest, p.sid); put(e); }
    else if (a.subtype === 'Widget' && !a.hidden) {
      const n = a.fieldName, has = n in d.st.form, set = v => commit({ form: { ...S.cur.st.form, [n]: v } }, S.cur, true); let e;
      if (a.fieldType === 'Tx') { e = document.createElement(a.multiLine ? 'textarea' : 'input'); e.value = has ? d.st.form[n] : a.fieldValue || ''; if (a.maxLen) e.maxLength = a.maxLen; e._fs = a.defaultAppearanceData?.fontSize || 0; if (a.password) e.type = 'password'; e.onchange = () => { set(e.value); sync(n, e.value, e); }; }
      else if (a.checkBox) { e = document.createElement('input'); e.type = 'checkbox'; e.checked = has ? !!d.st.form[n] : a.fieldValue === a.exportValue; e.onchange = () => { set(e.checked); }; }
      else if (a.radioButton) { e = document.createElement('input'); e.type = 'radio'; e.name = 'q' + n; e.checked = (has ? d.st.form[n] : a.fieldValue) === a.buttonValue; e.onchange = () => set(a.buttonValue); }
      else if (a.fieldType === 'Ch') { e = document.createElement('select'); if (!a.options.some(o => o.exportValue === '')) e.append(new Option('', '')); for (const o of a.options) e.append(new Option(o.displayValue, o.displayValue)); const v = has ? d.st.form[n] : [].concat(a.fieldValue || '')[0]; e.value = a.options.find(o => o.exportValue === v || o.displayValue === v)?.displayValue || ''; e.onchange = () => set(e.value); }
      else continue; e.title = a.alternativeText || n || ''; e.dataset.n = n; e.disabled = a.readOnly || ro; put(e);
    }
  }
  for (const a of an) if (['Stamp', 'FreeText', 'Caret', 'FileAttachment', 'Polygon', 'PolyLine', 'Line', 'Square', 'Circle', 'Text', 'Ink'].includes(a.subtype) && !a.hidden && /^\d+R\d*$/.test(a.id)) { const [x0, y0] = ap(g.M, a.rect[0], a.rect[1]), [x1, y1] = ap(g.M, a.rect[2], a.rect[3]), e = document.createElement('button'); e.className = 'alien'; e._r = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]; e.setAttribute('aria-label', 'Item from another app'); e.onclick = () => bus.alien(p, a); box.append(e); }
  el.append(box); scaleFields(el);
}
const sync = (n, v, me) => $$('.flds [data-n]').forEach(e => { if (e !== me && e.dataset.n === n) e.value = v; });
function scaleFields(el) { const z = Z(); el.querySelectorAll('.flds>*').forEach(e => { const r = e._r; e.style.cssText = `left:${r[0] * z}px;top:${r[1] * z}px;width:${r[2] * z}px;height:${r[3] * z}px;font-size:${(e._fs || clamp(r[3] * .62, 6, 11)) * z}px`; }); }
export async function goDest(dest, sid = S.cur.st.primary) { const pdf = S.cur.src[sid].pdf; try { const x = typeof dest === 'string' ? await pdf.getDestination(dest) : dest; if (!x) return; const i = typeof x[0] === 'object' ? await pdf.getPageIndex(x[0]) : x[0], k = S.cur.st.pages.findIndex(p => p.sid === sid && p.idx === i); if (k >= 0) go(k); } catch { } }
export async function goSourceId(sid) { return sid; }

/* drawing layer */
export const drawAll = () => { $$('#pages .pg').forEach(e => drawPage(e)); bus.placeProps?.(); };
const put = (svg, h) => { if (svg._h !== h) { svg._h = h; svg.innerHTML = h; } }, box0 = (svg, g) => { const v = `0 0 ${g.w} ${g.h}`; if (svg._v !== v) { svg._v = v; svg.setAttribute('viewBox', v); } };
// The arrow over a handle points the way that the handle moves on the screen, also when the item or the page is turned.
const WAY = ['ew', 'nwse', 'ns', 'nesw'], TURN = `url('data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26"><g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(1 1)"><g stroke="#fff" stroke-width="4.5"><path d="M21 12a9 9 0 1 1-3-6.700L21 8M21 3v5h-5"/></g><g stroke="#15191d" stroke-width="1.9"><path d="M21 12a9 9 0 1 1-3-6.700L21 8M21 3v5h-5"/></g></g></svg>').replace(/[()']/g, c => '%' + c.charCodeAt(0).toString(16))}') 13 13,grab`;
const sizer = (M, f, k) => { const o = ap(M, ...boxPt(f, 0, 0)), x = ap(M, ...boxPt(f, f.w, 0)), d = Math.atan2(x[1] - o[1], x[0] - o[0]) * 180 / Math.PI + { e: 0, w: 0, nw: 45, se: 45, n: 90, s: 90, ne: 135, sw: 135 }[k]; return WAY[Math.round(((d % 180) + 180) % 180 / 45) % 4] + '-resize'; };
const HS = [['nw', 0, 0], ['n', .5, 0], ['ne', 1, 0], ['e', 1, .5], ['se', 1, 1], ['s', .5, 1], ['sw', 0, 1], ['w', 0, .5]];
export const frame = a => isBox(a) ? a : a.paths ? (b => ({ x: b[0], y: b[1], w: Math.max(1, b[2] - b[0]), h: Math.max(1, b[3] - b[1]), rot: 0 }))(boundsOf(a.paths.flat())) : null;
// Highlighter ink lives in its own layer so it can darken the page like real ink does.
const MU = a => a.type === 'hl' || a.type === 'marker';
export function annSvg(p, d = S.cur, hit, mu, skip) {
  let top = false; const low = new Set(); for (const a of d.st.annots) if (a.page === p.id) { if (a.content && !a.under) top = true; else if (MU(a) && !top) low.add(a.id); } // a highlight over added content has to sit above it
  return d.st.annots.filter(a => a.page === p.id && a.id !== S.editing && !skip?.[a.id] && (hit || low.has(a.id) === !!mu)).map(a => { const l = shapes(a); let h = ''; if (hit) { if (a.quads) h = a.quads.map(q => `<path class="hitf" d="M${quadPoly(q).map(c => c.join(' ')).join('L')}Z"/>`).join(''); else if (isBox(a) && ['text', 'callout', 'note', 'stamp', 'img', 'mark', 'field', 'link', 'redact', 'white', 'table'].includes(a.type)) h = `<path class="hitf" d="M${corners(a).map(c => c.join(' ')).join('L')}Z"/>`; else h = l.filter(s => s.k === 'path').map(s => `<path class="hit" stroke-width="${Math.max(9, (s.w || 1) + 6)}" d="${s.d.map(c => c[0] + c.slice(1).join(' ')).join('')}"/>`).join(''); } return `<g data-id="${a.id}">${hit && low.has(a.id) ? '' : toSvg(l, d.imgs)}${h}</g>`; }).join('');
}
// Three layers: highlighter ink, the marks, and on top what changes while a finger or pen is down. Only the top one is redrawn during a drag, and pages out of sight wait until they come near.
export function drawPage(el, now) {
  const p = el._p; if (!p || !S.cur?.src[p.sid]) return; if (!el._near && !now) { el._stale = true; return; } el._stale = false; const L = S.live, map = L?.map; let t = ''; const g = geo(p), svg = el.querySelector('svg.an'), z = Z(), r = (small ? 9 : 5) / z; const lv = el.querySelector('svg.lv'), mu = el.querySelector('svg.mu'); for (const v of [svg, lv, mu]) box0(v, g); let o = annSvg(p, S.cur, true, false, map);
  const fresh = [...Object.values(map || {}), ...(L?.add || [])].filter(a => a.page === p.id && a.id !== S.editing), dark = fresh.length > 0 && fresh.every(MU); t += fresh.map(a => toSvg(shapes(a), S.cur.imgs)).join('');
  const F = S.find; if (F) o += F.hits.map((h, i) => h.page === p.id ? h.quads.map(q => `<path class="fnd${i === F.i ? ' on' : ''}" d="M${quadPoly(q).map(c => c.join(' ')).join('L')}Z"/>`).join('') : '').join('');
  if (S.spoken?.page === p.id) o += S.spoken.quads.map(q => `<path class="spk" d="M${quadPoly(q).map(c => c.join(' ')).join('L')}Z"/>`).join('');
  if (L?.boxes?.[p.id]) t += L.boxes[p.id];
  if (S.area?.page === p.id && !L) t += `<path class="area" d="M${S.area.pts.map(c => c.join(' ')).join('L')}Z"/>`;
  for (const id of S.sel) { const a = S.live?.map?.[id] || getA(id); if (!a || a.page !== p.id || S.editing === id) continue; const f = frame(a), H = (k, x, y, c = 'pointer') => `<circle class="h" data-h="${k}" data-for="${id}" cx="${x}" cy="${y}" r="${r}" stroke-width="${1.4 / z}" style="cursor:${c}"/>`;
    if (f) { t += `<path class="sbox" d="M${corners(f).map(c => c.join(' ')).join('L')}Z"/>`; if (S.sel.length === 1 && a.type !== 'note') { for (const [k, u, v] of HS) if (a.type !== 'mark' || k.length === 2) t += H(k, ...boxPt(f, u * f.w, v * f.h), sizer(g.M, f, k)); if (isBox(a)) t += H('rot', ...boxPt(f, f.w / 2, -22 / z), TURN); if (a.tip) t += H('tip', a.tip[0], a.tip[1], 'move'); } }
    else if (a.pts && S.sel.length === 1) { a.pts.forEach((c, i) => t += H('p' + i, c[0], c[1], 'crosshair')); if (a.type === 'line') { const b = bendPt(a); t += H('bend', b[0], b[1], 'grab').replace('class="h"', 'class="h hb"'); } } else if (a.quads) t += a.quads.map(q => `<path class="sbox" d="M${quadPoly(q).map(c => c.join(' ')).join('L')}Z"/>`).join(''); else if (a.pts) { const b = boundsOf(a.pts); t += `<path class="sbox" d="M${b[0]} ${b[1]}H${b[2]}V${b[3]}H${b[0]}Z"/>`; } }
  if (S.etext?.[p.id] && S.tool === 'etext') o += S.etext[p.id].map((q, i) => `<path class="lbox" data-l="${i}" d="M${quadPoly(q).map(c => c.join(' ')).join('L')}Z"/>`).join('');
  const M = `<g transform="matrix(${g.M.join(' ')})">`, ink = annSvg(p, S.cur, false, true, map); mu.style.display = ink ? '' : 'none'; put(mu, ink && M + ink + '</g>'); put(svg, o && M + o + '</g>'); lv.style.display = t ? '' : 'none'; lv.classList.toggle('dark', dark); put(lv, t && M + t + '</g>');
}

/* zoom and navigation */
export function setZoom(z, at, fit = '') {
  const v = $('#view'), d = S.cur; if (!d) return; z = clamp(z, .1, 8); const r = v.getBoundingClientRect(), x = at ? at[0] - r.left : r.width / 2, y = at ? at[1] - r.top : 0; let el = [...$('#pages').children].find(e => e.offsetTop + e.offsetHeight > v.scrollTop + y) || $('#pages').firstElementChild; const fx = el ? (v.scrollLeft + x - el.offsetLeft) / el.offsetWidth : 0, fy = el ? (v.scrollTop + y - el.offsetTop) / el.offsetHeight : 0;
  S.zoom = z; S.fit = fit; for (const e of $('#pages').children) { const g = geo(e._p); e.style.width = g.w * Z() + 'px'; e.style.height = g.h * Z() + 'px'; sizeText(e, Z()); scaleFields(e); } if (el) { v.scrollLeft = el.offsetLeft + fx * el.offsetWidth - x; v.scrollTop = el.offsetTop + fy * el.offsetHeight - y; }
  clearTimeout(setZoom.t); setZoom.t = setTimeout(() => { for (const e of $('#pages').children) if (e._near) queue(e); drawAll(); }, 130); bus.chrome();
}
export function fit(k = S.fit || 'w') { const d = S.cur; if (!d) return; const v = $('#view'), g = geo(d.st.pages[clamp(d.page, 0, d.st.pages.length - 1)]), n = S.two && !S.single ? 2 : 1, W = v.clientWidth - (innerWidth < 760 ? 14 : 64), H = v.clientHeight - (innerWidth < 760 ? 150 : 110); const w = W / (g.w * n * 96 / 72); setZoom(k === 'p' ? Math.min(w, H / (g.h * 96 / 72)) : Math.min(w, innerWidth < 760 ? 9 : 1.6), null, k); if (v.scrollWidth > v.clientWidth + 2) v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2; } // pages of different widths: keep them in the middle
export function go(i, y) { const d = S.cur; if (!d) return; i = clamp(i, 0, d.st.pages.length - 1); d.page = i; if (S.single) { layout(); $('#view').scrollTop = 0; } const el = $(`#pages .pg[data-p="${d.st.pages[i].id}"]`); if (el) $('#view').scrollTop = el.offsetTop - 14 + (y || 0); bus.chrome(); }
export function reveal(page, pt) { const i = S.cur.st.pages.findIndex(p => p.id === page); if (i < 0) return; const g = geo(S.cur.st.pages[i]), [, y] = ap(g.M, ...pt), v = $('#view'), el = $(`#pages .pg[data-p="${page}"]`); if (el) { const t = el.offsetTop + y * Z(); if (t > v.scrollTop + 40 && t < v.scrollTop + v.clientHeight - 60) return; } go(i, y * Z() - v.clientHeight / 3); }
// Scrolling only does light work, at most once per frame. Heavy work waits until the page is still.
let moved = 0, sf = 0; const calm = async () => { while (Date.now() - moved < 110) await new Promise(r => setTimeout(r, 60)); };
$('#view').addEventListener('scroll', () => { moved = Date.now(); if (!sf) sf = requestAnimationFrame(() => { sf = 0; scrolled(); }); }, { passive: true });
function scrolled() { sharpen(); const d = S.cur; if (!d || S.single) return; const v = $('#view'), m = v.scrollTop + v.clientHeight * .4, l = $('#pages').children; if (Math.abs(v.scrollTop - yy) > 6) { way = v.scrollTop > yy ? 1 : -1; yy = v.scrollTop; } let a = 0, z = l.length - 1; while (a < z) { const h = (a + z + 1) >> 1; l[h].offsetTop <= m ? a = h : z = h - 1; } const k = a; if (k !== d.page) { d.page = k; bus.pageNo(); bus.thumbMark?.(); } d.scroll = v.scrollTop; bus.scrolled?.(); if (!$('#props').hidden) bus.placeProps?.(); }

/* crash recovery and recents (kept on this device only) */
const db = new Promise((r, j) => { const o = indexedDB.open('insula', 1); o.onupgradeneeded = () => { o.result.createObjectStore('docs', { keyPath: 'id' }); o.result.createObjectStore('src'); }; o.onsuccess = () => r(o.result); o.onerror = () => j(o.error); }); db.catch(() => { });
const tx = async (m, f) => { const t = (await db).transaction(['docs', 'src'], m), v = f(t.objectStore('docs'), t.objectStore('src')); return new Promise((r, j) => { t.oncomplete = () => r(v?.result); t.onerror = t.onabort = () => j(t.error); }); };
export function stash(d, now) { if (d.pw || cfg.recent === false) return; // never keep an unlocked copy of a protected file
  clearTimeout(d.t); d.t = setTimeout(async () => { try { await shot(d); const sids = [...new Set([d.st.primary, ...d.st.pages.map(p => p.sid)])]; await tx('readwrite', (a, b) => { for (const s of sids) { const k = b.getKey(s); k.onsuccess = () => { if (k.result === undefined) b.put(d.src[s].bytes, s); }; } if (d.pvs) { for (const k of Object.keys(d.pvs)) if (!sids.includes(k.split(',')[0])) delete d.pvs[k]; b.put(d.pvs, 'pv:' + d.id); } /* no picture stays of pages that were replaced, for example by a redaction */ a.put({ v: 2, id: d.id, thumb: d.thumb, name: d.name, path: d.path, size: d.size, st: d.st, imgs: d.imgs, sids, dirty: d.dirty, signed: d.signed || null, book: d.book || null, at: Date.now() }); }); await tidy(); } catch (e) { console.warn('recovery copy not stored', e); } }, now ? 0 : 1500); }
// A small picture of a page for the page list. A heavy file has most of them already.
export async function little(p, w, d = S.cur) {
  const g = geo(p, d), c = document.createElement('canvas'), h = heavy(d), f = h && w < 420 && d.pvs?.[baseOf(p, d)]; c.width = w; c.height = w * g.h / g.w; const x = c.getContext('2d', { alpha: false }); if (f) try { const m = await createImageBitmap(f); x.drawImage(m, 0, 0, c.width, c.height); m.close(); return c; } catch { }
  await paint(p, d, { canvasContext: x, viewport: g.vp(w / g.w), annotationMode: way1(d) }); if (h) { remember(p, c, d); const el = d === S.cur && $(`#pages .pg[data-p="${p.id}"]`); if (small && !el?._near) free(p, d); } return c;
}
export const stored = (p, d) => d.pvs?.[baseOf(p, d)];
async function keepPv(d) { if (d.pw || cfg.recent === false) return; try { if (await tx('readonly', a => a.getKey(d.id)) !== undefined) await tx('readwrite', (a, b) => b.put(d.pvs, 'pv:' + d.id)); } catch { } }
export async function shot(d) { const p = d.st.pages[0], k = [p.sid, p.idx, p.rot, p.crop].join(); if (d.thumbKey === k) return; await wake(d); const g = geo(p, d), c = document.createElement('canvas'), w = 260; c.width = w; c.height = Math.min(520, w * g.h / g.w); await pageAt(p, d).render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: g.vp(w / g.w), annotationMode: way1(d) }).promise; d.thumb = c.toDataURL('image/jpeg', .82); d.thumbKey = k; } // small picture for the home screen
async function tidy() { const all = (await tx('readonly', a => a.getAll())).sort((a, b) => b.at - a.at), drop = all.slice(12).filter(d => !S.docs.some(x => x.id === d.id)), keep = new Set(all.filter(d => !drop.includes(d)).flatMap(d => [...d.sids, 'pv:' + d.id])), keys = await tx('readonly', (a, b) => b.getAllKeys()); await tx('readwrite', (a, b) => { drop.forEach(d => a.delete(d.id)); keys.forEach(k => { if (!keep.has(k)) b.delete(k); }); }); }
export const recents = async () => { try { return (await tx('readonly', a => a.getAll())).sort((a, b) => b.at - a.at); } catch { return []; } };
export const forget = async id => { try { await tx('readwrite', a => a.delete(id)); await tidy(); } catch { } };
/* later: read the pages only when its tab is chosen */
export async function restore(id, later) { const r = await tx('readonly', a => a.get(id)), old = !r.v && !r.dirty && r.sids.length === 1; if (old) { const b = await tx('readonly', (a, b) => b.get(r.sids[0])), l = b && await loadLib(b).catch(() => null); if (l && l.context.enumerateIndirectObjects().some(([, o]) => o?.data instanceof Uint8Array && !o.dict && !(o instanceof Uint8Array))) { await forget(id); throw new Error('the copy kept by an older version is damaged. Open the file again from its folder'); } } // up to 1.7.2 the copy of a protected file could lose its fonts and pictures
  const d = { id: r.id, name: r.name, path: r.path, size: r.size, thumb: r.thumb, pw: r.pw || '', src: {}, imgs: r.imgs, undo: [], redo: [], st: r.st, dirty: r.dirty, signed: r.signed || null, book: r.book || null, page: 0 }; d.pvs = await tx('readonly', (a, b) => b.get('pv:' + id)).catch(() => null) || undefined; await fontsFor(d.st.annots); for (const s of r.sids) { const b = await tx('readonly', (a, b) => b.get(s)); if (later && !d.dirty) { d.src[s] = { bytes: b, pdf: null, pages: [] }; d.asleep = true; } else await addSource(d, b, s); } return d; }
