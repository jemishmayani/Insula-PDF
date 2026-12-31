// Reading and writing PDF files: true text removal, annotations, forms, redaction, OCR text, encryption.
import * as L from '../lib/pdf-lib.js';
import { FACE, fileOf } from './faces.js';
import { shapes, shapeBounds, corners, boxPt, mul, ap, inPoly, quadPoly, rgb, hex, dstr, cssFont, measureLabel, boundsOf, measure, uid, ends } from './core.js';
import GLYPHLESS from './glyphless.js';
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFString, PDFHexString, PDFRef, PDFRawStream, PDFStream, decodePDFRawStream, StandardFonts, degrees } = L;
const N = s => PDFName.of(s), KEY = 'InsulaData', WIN = /^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;
export const isWin = s => WIN.test(s);
const enc = s => new TextEncoder().encode(s), lat = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const dataBytes = u => b64(u.slice(u.indexOf(',') + 1));
export const loadLib = (bytes, o = {}) => PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false, ...o });
// A protected file without its protection. Its old index and packed objects have to go: the index still says that the file is locked.
export async function unlocked(bytes, password = '') { const pdf = await loadLib(bytes, { password }), c = pdf.context; for (const [r, o] of c.enumerateIndirectObjects()) if (o instanceof PDFRawStream ? ['/XRef', '/ObjStm'].includes(String(o.dict.get(N('Type')))) : o?.data instanceof Uint8Array && /\/XRef\b/.test(new TextDecoder('latin1').decode(o.data.subarray(0, 2048)))) c.delete(r); return saveLib(pdf); }
const saveLib = (pdf, o = {}) => pdf.save({ updateFieldAppearances: false, useObjectStreams: true, ...o }).catch(e => { if (/PDF\/A-1/.test(e.message)) return pdf.save({ updateFieldAppearances: false, ...o, useObjectStreams: false }); throw e; }); // archive files do not allow packed objects
const streamBytes = s => s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getUnencodedContents ? s.getUnencodedContents() : s.getContents();

/* ---------- content streams ---------- */
const WS = new Set([0, 9, 10, 12, 13, 32]), DL = new Set([...'()<>[]{}/%'].map(c => c.charCodeAt(0)));
function* ops(b) {
  let i = 0; const n = b.length;
  const skip = () => { while (i < n) { if (WS.has(b[i])) i++; else if (b[i] === 37) while (i < n && b[i] !== 10 && b[i] !== 13) i++; else break; } };
  const word = () => { const s = i; while (i < n && !WS.has(b[i]) && !DL.has(b[i])) i++; return lat(b.subarray(s, i)); };
  const val = () => {
    skip(); if (i >= n) return null; const c = b[i];
    if (c === 40) { const o = []; let d = 1; i++; while (i < n) { let x = b[i++]; if (x === 92) { x = b[i++]; if (x >= 48 && x < 56) { let v = x - 48; for (let k = 0; k < 2 && b[i] >= 48 && b[i] < 56; k++) v = v * 8 + b[i++] - 48; o.push(v & 255); } else if (x === 13) { if (b[i] === 10) i++; } else if (x !== 10) o.push({ 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }[x] ?? x); continue; } if (x === 40) d++; if (x === 41 && !--d) break; o.push(x); } return { t: 's', v: o }; }
    if (c === 60 && b[i + 1] !== 60) { let h = ''; i++; while (i < n && b[i] !== 62) { if (!WS.has(b[i])) h += String.fromCharCode(b[i]); i++; } i++; if (h.length % 2) h += '0'; const o = []; for (let k = 0; k < h.length; k += 2) o.push(parseInt(h.substr(k, 2), 16) || 0); return { t: 's', v: o }; }
    if (c === 60) { i += 2; const o = []; for (;;) { skip(); if (i >= n) break; if (b[i] === 62) { i += 2; break; } o.push(val()); } return { t: 'd', v: o }; }
    if (c === 91) { i++; const o = []; for (;;) { skip(); if (i >= n) break; if (b[i] === 93) { i++; break; } o.push(val()); } return { t: 'a', v: o }; }
    if (c === 47) { i++; return { t: 'n', v: word().replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) }; }
    if (DL.has(c)) { i++; return { t: 'x' }; }
    const w = word(); if (/^[+-]?[\d.]/.test(w) || /^[+-]\.?\d/.test(w)) return { t: 'f', v: parseFloat(w) || 0 };
    return { t: 'o', v: w };
  };
  let args = [], s = -1;
  while (i < n) {
    skip(); if (i >= n) break; if (s < 0) s = i;
    const v = val(); if (!v) break;
    if (v.t !== 'o') { args.push(v); continue; }
    if (['true', 'false', 'null'].includes(v.v)) { args.push(v); continue; }
    if (v.v === 'BI') { // inline image: find the EI that ends it
      while (i < n && !(b[i] === 73 && b[i + 1] === 68 && WS.has(b[i + 2]))) i++; i += 3;
      while (i < n && !(b[i] === 69 && b[i + 1] === 73 && WS.has(b[i - 1]) && (i + 2 >= n || WS.has(b[i + 2])))) i++; i += 2;
      yield { op: 'BI', args: [], s, e: i };
    } else yield { op: v.v, args, s, e: i };
    args = []; s = -1;
  }
}
function fontInfo(res, name, cache) {
  const f = res?.lookupMaybe(N('Font'), PDFDict)?.lookupMaybe(N(name), PDFDict); if (!f) return { cid: false, w: () => .5 };
  if (cache.has(f)) return cache.get(f);
  let r; const num = x => x?.asNumber ? x.asNumber() : 0;
  if (String(f.lookup(N('Subtype'))) === '/Type0') {
    const d = f.lookupMaybe(N('DescendantFonts'), PDFArray)?.lookup(0), W = d?.lookupMaybe(N('W'), PDFArray), dw = num(d?.lookup(N('DW'))) || 1000, m = {};
    if (W) for (let i = 0; i < W.size();) { const c = num(W.lookup(i)), x = W.lookup(i + 1); if (x instanceof PDFArray) { for (let k = 0; k < x.size(); k++) m[c + k] = num(x.lookup(k)); i += 2; } else { const e = Math.min(num(x), c + 70000), w = num(W.lookup(i + 2)); for (let k = c; k <= e; k++) m[k] = w; i += 3; } }
    r = { cid: true, w: c => (m[c] ?? dw) / 1000 };
  } else {
    const W = f.lookupMaybe(N('Widths'), PDFArray), fc = num(f.lookup(N('FirstChar'))), mw = num(f.lookupMaybe(N('FontDescriptor'), PDFDict)?.lookup(N('MissingWidth'))), fm = f.lookupMaybe(N('FontMatrix'), PDFArray), k = fm ? num(fm.lookup(0)) : .001, base = String(f.lookup(N('BaseFont')) || '');
    const fam = { font: /cour|mono/i.test(base) ? 'mono' : /tim|serif|roman/i.test(base) ? 'serif' : 'sans', bold: /bold/i.test(base), italic: /ital|obli/i.test(base) };
    r = { cid: false, w: c => W ? (c - fc >= 0 && c - fc < W.size() ? num(W.lookup(c - fc)) : mw) * k : measure(String.fromCharCode(c), fam, 1) };
  }
  cache.set(f, r); return r;
}
// Walks a content stream. Glyphs whose centre lies in one of `polys` are cut out; image number `img` is cut out.
function walk(ctx, bytes, res, ctm, job, depth = 0) {
  let g = { m: ctm, f: null, fs: 1, tc: 0, tw: 0, th: 1, tl: 0, ts: 0 }, tm = [1, 0, 0, 1, 0, 0], lm = tm; const stack = [], edits = [], xo = {}, marks = []; // marks: the marked parts that are open, with the words written beside them
  const nl = (x, y) => { lm = mul([1, 0, 0, 1, x, y], lm); tm = lm; };
  const show = arr => {
    let hit = false; const out = [], f = g.f || { cid: false, w: () => .5 };
    for (const a of arr) {
      if (a.t === 'f') { tm = mul([1, 0, 0, 1, -a.v / 1000 * g.fs * g.th, 0], tm); out.push(String(a.v)); continue; }
      if (a.t !== 's') continue; let keep = ''; const step = f.cid ? 2 : 1;
      for (let i = 0; i < a.v.length; i += step) {
        const c = f.cid ? a.v[i] * 256 + (a.v[i + 1] || 0) : a.v[i], w = f.w(c), sp = g.tc + (!f.cid && c === 32 ? g.tw : 0), T = mul(mul([g.fs * g.th, 0, 0, g.fs, 0, g.ts], tm), g.m), p = ap(T, w / 2, .28);
        if (job.polys && job.polys.some(q => inPoly(p, q))) { if (keep) out.push(`<${keep}>`); keep = ''; hit = true; job.removed++; out.push((-(w * 1000 + sp * 1000 / (g.fs || 1))).toFixed(2)); }
        else for (let k = 0; k < step; k++) keep += (a.v[i + k] || 0).toString(16).padStart(2, '0');
        tm = mul([1, 0, 0, 1, (w * g.fs + sp) * g.th, 0], tm);
      }
      if (keep) out.push(`<${keep}>`);
    }
    if (hit) for (const m of marks) if (m?.r) { edits.push(m); marks[marks.indexOf(m)] = null; } // or the words that were cut out could still be read there
    return hit ? `[${out.join(' ')}] TJ` : null;
  };
  const image = o => { const k = job.count++, q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(p => ap(g.m, ...p)); job.images?.push({ n: k, poly: q }); if (job.img === k) { edits.push({ s: o.s, e: o.e, r: '' }); job.removed++; } };
  for (const o of ops(bytes)) {
    const v = o.args.map(a => a.v);
    switch (o.op) {
      case 'q': stack.push({ ...g }); break;
      case 'Q': if (stack.length) g = stack.pop(); break;
      case 'cm': g.m = mul(v, g.m); break;
      case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break;
      case 'Tf': g.f = fontInfo(res, v[0], job.fonts); g.fs = v[1]; break;
      case 'Tc': g.tc = v[0]; break; case 'Tw': g.tw = v[0]; break; case 'Tz': g.th = v[0] / 100; break;
      case 'TL': g.tl = v[0]; break; case 'Ts': g.ts = v[0]; break;
      case 'Td': nl(v[0], v[1]); break; case 'TD': g.tl = -v[1]; nl(v[0], v[1]); break;
      case 'Tm': tm = lm = v.slice(0, 6); break; case 'T*': nl(0, -g.tl); break;
      case 'Tj': case 'TJ': { const r = show(o.op === 'TJ' ? v[0] || [] : [o.args[0]]); if (r) edits.push({ s: o.s, e: o.e, r }); break; }
      case "'": { nl(0, -g.tl); const r = show([o.args[0]]); if (r) edits.push({ s: o.s, e: o.e, r: 'T* ' + r }); break; }
      case '"': { g.tw = v[0]; g.tc = v[1]; nl(0, -g.tl); const r = show([o.args[2]]); if (r) edits.push({ s: o.s, e: o.e, r: `${v[0]} Tw ${v[1]} Tc T* ${r}` }); break; }
      case 'BI': image(o); break;
      case 'BMC': marks.push(null); break; case 'EMC': marks.pop(); break;
      case 'BDC': { const a = o.args[1], d = a?.t === 'd' ? a.v : null, at = d ? d.findIndex((x, i) => i % 2 === 0 && x?.v === 'MCID') : -1, x = a?.t === 'n' ? res?.lookupMaybe(N('Properties'), PDFDict)?.lookupMaybe(N(a.v), PDFDict) : null, id = d ? at >= 0 ? d[at + 1]?.v : undefined : x?.lookup(N('MCID'))?.asNumber?.(), has = d ? d.some((k, i) => i % 2 === 0 && /^(ActualText|Alt|E)$/.test(k?.v)) : ['ActualText', 'Alt', 'E'].some(k => x?.get(N(k))); marks.push(has ? { s: o.s, e: o.e, r: `/${v[0] || 'Span'} ${Number.isInteger(id) ? `<</MCID ${id}>> BDC` : 'BMC'}` } : null); break; }
      case 'Do': {
        const x = res?.lookupMaybe(N('XObject'), PDFDict)?.lookup(N(v[0])); if (!(x instanceof PDFStream)) break;
        if (String(x.dict.lookup(N('Subtype'))) === '/Image') { image(o); break; }
        if (depth > 6) break;
        const M = x.dict.lookupMaybe(N('Matrix'), PDFArray), m = M ? M.asArray().map((_, i) => M.lookup(i).asNumber()) : [1, 0, 0, 1, 0, 0], before = job.removed;
        const r = walk(ctx, streamBytes(x), x.dict.lookupMaybe(N('Resources'), PDFDict) || res, mul(m, g.m), job, depth + 1);
        if (job.removed > before) { const d = x.dict.clone(ctx); for (const k of ['Filter', 'DecodeParms', 'Length']) d.delete(N(k)); const s = ctx.flateStream(r.bytes); for (const [k, w] of d.entries()) if (!['/Length', '/Filter'].includes(String(k))) s.dict.set(k, w); { const R = r.res || x.dict.lookupMaybe(N('Resources'), PDFDict), t = R && (tidyRes(ctx, R, r.bytes) || r.res); if (t) s.dict.set(N('Resources'), t); } const nm = 'Qx' + uid(); xo[nm] = ctx.register(s); edits.push({ s: o.s, e: o.e, r: `/${nm} Do` }); }
      }
    }
  }
  if (!edits.length) return { bytes };
  edits.sort((a, b) => a.s - b.s); const parts = []; let at = 0; for (const e of edits) { parts.push(bytes.subarray(at, e.s), enc(` ${e.r} `)); at = e.e; } parts.push(bytes.subarray(at));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let k = 0; for (const p of parts) { out.set(p, k); k += p.length; }
  let nres = null; if (Object.keys(xo).length) { nres = res.clone(ctx); const d = nres.lookupMaybe(N('XObject'), PDFDict).clone(ctx); for (const k in xo) d.set(N(k), xo[k]); nres.set(N('XObject'), d); }
  return { bytes: out, res: nres };
}
function pageBytes(page) {
  const c = page.node.Contents(); if (!c) return new Uint8Array(); const list = c instanceof PDFArray ? c.asArray().map((_, i) => c.lookup(i)) : [c];
  const parts = list.filter(s => s instanceof PDFStream).flatMap(s => [streamBytes(s), new Uint8Array([10])]), out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let k = 0; for (const p of parts) { out.set(p, k); k += p.length; } return out;
}
export async function dropAnnot(bytes, idx, num) { const pdf = await loadLib(bytes), A = pdf.getPage(idx).node.lookupMaybe(N('Annots'), PDFArray); let n = 0; if (A) for (let i = A.size() - 1; i >= 0; i--) { const r = A.get(i), d = A.lookup(i), up = d instanceof PDFDict && (d.get(N('Parent')) || d.get(N('IRT'))); if ((r instanceof PDFRef && r.objectNumber === num) || (up instanceof PDFRef && up.objectNumber === num)) { A.remove(i); n++; } } if (!n) throw new Error('that item is locked inside the page'); gc(pdf); return saveLib(pdf); }
export async function listImages(bytes, idx) { const pdf = await loadLib(bytes), p = pdf.getPage(idx), job = { images: [], count: 0, removed: 0, fonts: new Map() }; walk(pdf.context, pageBytes(p), p.node.Resources(), [1, 0, 0, 1, 0, 0], job); return job.images; }
// jobs: [{idx, polys?, img?}] -> {bytes, removed}
export async function cut(bytes, jobs) {
  const pdf = await loadLib(bytes); let removed = 0;
  for (const j of jobs) {
    const p = pdf.getPage(j.idx), job = { ...j, count: 0, removed: 0, fonts: new Map() }, r = walk(pdf.context, pageBytes(p), p.node.Resources(), [1, 0, 0, 1, 0, 0], job); if (!job.removed) continue;
    removed += job.removed; p.node.set(N('Contents'), pdf.context.register(pdf.context.flateStream(r.bytes))); { const R = r.res || p.node.Resources(), t = tidyRes(pdf.context, R, r.bytes) || r.res; if (t) p.node.set(N('Resources'), t); }
  }
  if (!removed) return { bytes, removed }; gc(pdf); return { bytes: await saveLib(pdf), removed };
}
// A page lists its pictures and drawings by name. What it no longer shows is taken off that list, or it would stay in the file.
function tidyRes(ctx, R, bytes) {
  const X = R?.lookupMaybe(N('XObject'), PDFDict); if (!X) return null; const used = new Set(), all = X.entries(); for (const o of ops(bytes)) if (o.op === 'Do') used.add(o.args[0]?.v); const mine = ([k]) => used.has(k.decodeText()); if (all.every(mine)) return null;
  if (all.filter(mine).some(([k]) => { const x = X.lookup(k); return x instanceof PDFStream && String(x.dict.lookup(N('Subtype'))) === '/Form' && !x.dict.get(N('Resources')); })) return null; // an old kind of drawing that borrows from this list
  const r = R.clone(ctx), x = X.clone(ctx); for (const e of all) if (!mine(e)) x.delete(e[0]); r.set(N('XObject'), x); return r;
}
// Gives a function that finds the place a link or a chapter leads to, as [page, ...], also when it is given by name.
function whereTo(pdf) {
  const c = pdf.context, root = pdf.catalog, dests = new Map(), named = root.lookupMaybe(N('Dests'), PDFDict), tree = (r, n) => { const d = c.lookup(r); if (!(d instanceof PDFDict) || n > 40) return; const a = d.lookupMaybe(N('Names'), PDFArray), k = d.lookupMaybe(N('Kids'), PDFArray); if (a) for (let i = 0; i + 1 < a.size(); i += 2) dests.set(a.lookup(i)?.decodeText?.(), a.get(i + 1)); if (k) for (const x of k.asArray()) tree(x, n + 1); };
  const names = root.lookupMaybe(N('Names'), PDFDict)?.get(N('Dests')); if (names) tree(names, 0); const find = (d, n = 0) => { d = c.lookup(d); if (d instanceof PDFDict) d = d.lookup(N('D')); if (d instanceof PDFArray) return d.size() ? d : null; const k = d?.decodeText?.(), v = k !== undefined && (dests.get(k) || named?.get(N(k))); return v && n < 4 ? find(v, n + 1) : null; }; return d => find(d);
}
const goal = d => { const A = d.lookup(N('A')); return d.get(N('Dest')) || (A instanceof PDFDict && String(A.lookup(N('S'))) === '/GoTo' && A.get(N('D'))) || null; };
// The contents list of a file as [{title, level, i: number of the page, url}].
function tocFrom(pdf) {
  const c = pdf.context, find = whereTo(pdf), at = new Map(pdf.getPages().map((p, i) => [p.ref.tag, i])), o = [], go = (up, level) => { let r = up.get(N('First')), n = 0; while (r && n++ < 20000 && level < 40) { const d = c.lookup(r); if (!(d instanceof PDFDict)) break; const t = goal(d), p = t && find(t)?.get(0), A = d.lookup(N('A')), url = A instanceof PDFDict && A.lookup(N('URI')); o.push({ title: d.lookup(N('Title'))?.decodeText?.() || '', level, i: p instanceof PDFRef ? at.get(p.tag) : p instanceof PDFNumber ? p.asNumber() : undefined, url: url?.decodeText?.() || '' }); go(d, level + 1); r = d.get(N('Next')); } };
  try { const O = pdf.catalog.lookupMaybe(N('Outlines'), PDFDict); if (O) go(O, 0); } catch (e) { console.warn('contents', e); } return o;
}
// Copies pages from one file into another. Links between these pages lead to the copies, and nothing of the pages that stay behind comes along.
async function copyIn(pdf, lib, idx) {
  const src = lib.getPages(), at = new Map(src.map((p, i) => [p.ref.tag, i])), find = whereTo(lib), back = [], links = new Map(), take = (d, k) => { const v = d.get(N(k)); if (v) { d.delete(N(k)); back.push(() => d.set(N(k), v)); } };
  for (const i of new Set(idx)) { const n = src[i].node, A = n.lookupMaybe(N('Annots'), PDFArray), l = []; links.set(i, l); take(n, 'B'); if (A) for (let k = 0; k < A.size(); k++) { const d = A.lookup(k); if (!(d instanceof PDFDict)) continue; take(d, 'P'); const t = String(d.lookup(N('Subtype'))) === '/Link' && goal(d); if (!t) continue; const w = find(t), p = w?.get(0); l.push([k, p instanceof PDFRef ? at.get(p.tag) : p instanceof PDFNumber ? p.asNumber() : -1, w ? w.asArray().slice(1).filter(x => !(x instanceof PDFRef)) : []]); take(d, 'Dest'); take(d, 'A'); } }
  let out; try { out = await pdf.copyPages(lib, idx); } finally { back.forEach(f => f()); }
  out.forEach((p, n) => { const A = p.node.lookupMaybe(N('Annots'), PDFArray); if (!A) return; for (let k = 0; k < A.size(); k++) { const d = A.lookup(k); if (d instanceof PDFDict) d.set(N('P'), p.ref); } for (const [k, t, rest] of links.get(idx[n])) { const m = idx.indexOf(t), to = m >= 0 ? out[m].ref : lib === pdf ? src[t]?.ref : null, d = A.lookup(k); if (to && d instanceof PDFDict) d.set(N('Dest'), pdf.context.obj([to, ...rest])); } }); return out;
}
// Pages that were taken out. Contents lists, links, form fields and the structure of the file still point at them, and would keep them inside. So they are taken out of all of these.
function forgetPages(pdf, gone, keep) {
  if (!gone.length) return; const c = pdf.context, dead = new Set(gone.map(p => p.ref.tag)), root = pdf.catalog, kill = new Set(), refs = a => a instanceof PDFArray ? a.asArray() : a ? [a] : [];
  // form fields that stand only on those pages
  for (const p of gone) for (const r of refs(p.node.lookupMaybe(N('Annots'), PDFArray))) if (r instanceof PDFRef) kill.add(r.tag); const prune = a => { for (let i = a.size() - 1; i >= 0; i--) { const r = a.get(i), d = a.lookup(i), k = d instanceof PDFDict && d.lookupMaybe(N('Kids'), PDFArray); if ((r instanceof PDFRef && kill.has(r.tag)) || (k && k.size() && !prune(k))) a.remove(i); } return a.size(); };
  const form = root.lookupMaybe(N('AcroForm'), PDFDict), F = form?.lookupMaybe(N('Fields'), PDFArray); if (F && !prune(F)) root.delete(N('AcroForm')); else if (form) form.delete(N('CO'));
  // the structure for screen readers: the parts that describe those pages
  const st = root.lookupMaybe(N('StructTreeRoot'), PDFDict), seen = new Set(), walkS = (r, pg) => { const d = c.lookup(r); if (!(d instanceof PDFDict)) return !(d instanceof PDFNumber) || !pg || !dead.has(pg.tag); if (r instanceof PDFRef) { if (seen.has(r.tag)) return true; seen.add(r.tag); } const P = d.get(N('Pg')) || pg, K = d.lookup(N('K')), own = !d.get(N('S')); if (own || !K) return !(P instanceof PDFRef && dead.has(P.tag)); if (K instanceof PDFArray) { const n = K.size(); for (let i = n - 1; i >= 0; i--) if (!walkS(K.get(i), P)) K.remove(i); if (n && !K.size()) { if (r instanceof PDFRef) c.delete(r); return false; } return true; } if (walkS(d.get(N('K')), P)) return true; if (r instanceof PDFRef) c.delete(r); return false; };
  if (st) try { const K = st.lookup(N('K')); if (K instanceof PDFArray) { for (let i = K.size() - 1; i >= 0; i--) if (!walkS(K.get(i))) K.remove(i); } else if (K && !walkS(st.get(N('K')))) st.delete(N('K')); } catch (e) { console.warn('structure', e); for (const k of ['StructTreeRoot', 'MarkInfo']) root.delete(N(k)); }
  // the contents list: a chapter that is gone leaves, one that still has parts here points to the first of them
  const find = whereTo(pdf), page0 = d => { const p = find(d)?.get(0); return p instanceof PDFRef ? p.tag : p ? '' : null; };
  const lives = d => { const t = goal(d); return t ? page0(t) : undefined; }, list = (up, n) => { const o = []; let r = up.get(N('First')), guard = 0; while (r && guard++ < 20000) { const d = c.lookup(r); if (!(d instanceof PDFDict)) break; const next = d.get(N('Next')), kids = d.get(N('First')) && n < 40 ? list(d, n + 1) : [], pg = lives(d), lost = typeof pg === 'string' && pg && dead.has(pg); if (!lost || kids.length) { if (lost) { d.delete(N('A')); d.delete(N('Dest')); const k = kids[0].d; for (const x of ['Dest', 'A']) if (k.get(N(x))) d.set(N(x), k.get(N(x))); } o.push({ r, d, kids }); } r = next; } return o; };
  const link = (up, R, l, top) => { for (const k of ['First', 'Last', 'Count']) up.delete(N(k)); l.forEach((x, i) => { x.d.set(N('Parent'), R); i ? x.d.set(N('Prev'), l[i - 1].r) : x.d.delete(N('Prev')); l[i + 1] ? x.d.set(N('Next'), l[i + 1].r) : x.d.delete(N('Next')); link(x.d, x.r, x.kids); }); if (l.length) { up.set(N('First'), l[0].r); up.set(N('Last'), l.at(-1).r); up.set(N('Count'), PDFNumber.of(top ? l.length : -l.length)); } };
  if (keep !== 'toc') try { const O = root.lookupMaybe(N('Outlines'), PDFDict); if (O?.get(N('First'))) { const R = root.get(N('Outlines')), l = list(O, 0); if (!l.length) root.delete(N('Outlines')); else link(O, R instanceof PDFRef ? R : (() => { const n = c.register(O); root.set(N('Outlines'), n); return n; })(), l, true); } } catch (e) { console.warn('contents', e); root.delete(N('Outlines')); }
  for (const k of ['Threads', 'OpenAction']) { const v = root.lookup(N(k)); if (k === 'Threads' ? v : v instanceof PDFArray && v.get(0) instanceof PDFRef && dead.has(v.get(0).tag)) root.delete(N(k)); }
  for (const p of gone) c.delete(p.ref); // and what still points there finds nothing
}
// Drops every object the file no longer uses, so deleted content is not left hiding in it.
export function gc(pdf) {
  const ctx = pdf.context, seen = new Set(), todo = [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt].filter(Boolean);
  while (todo.length) { const o = todo.pop(); if (o instanceof PDFRef) { if (seen.has(o.tag)) continue; seen.add(o.tag); const x = ctx.lookup(o); if (x) todo.push(x); } else if (o instanceof PDFArray) todo.push(...o.asArray()); else if (o instanceof PDFDict) for (const [, v] of o.entries()) todo.push(v); else if (o instanceof PDFStream) todo.push(o.dict); }
  let n = 0; for (const [r] of ctx.enumerateIndirectObjects()) if (!seen.has(r.tag)) { ctx.delete(r); n++; } return n;
}

/* ---------- painting ---------- */
// The font library's subset has a method called encode that means something else than the PDF library thinks. Hiding it makes the two agree.
let kit0; const fontkit = async () => { if (kit0) return kit0; const K = (await import('../lib/fontkit.js')).default; return kit0 = { create(b, n) { const f = K.create(b, n), make = f.createSubset.bind(f); f.createSubset = () => { const s = make(); return { includeGlyph: g => s.includeGlyph(g), encodeStream: () => s.encodeStream() }; }; return f; } }; };
class Env {
  constructor(pdf, imgs) { this.pdf = pdf; this.ctx = pdf.context; this.imgs = imgs; this.fonts = {}; this.im = {}; this.gsc = {}; }
  // A font from the list is stored in the file with only the letters that are used. The three standard ones are in every PDF reader already.
  async own(s) { const f = fileOf(s); if (!f) return null; let F = this.fonts[f.file]; if (F === undefined) { try { if (!this.kit) { this.kit = await fontkit(); this.pdf.registerFontkit(this.kit); } const b = new Uint8Array(await (await fetch(new URL(`../lib/fonts/${f.file}`, import.meta.url))).arrayBuffer()); F = await this.pdf.embedFont(b, { subset: true, features: { liga: false, clig: false, dlig: false, calt: false } }); F._has = new Set(F.getCharacterSet()); } catch (e) { console.warn('font', f.file, e); F = null; } this.fonts[f.file] = F; } return F && [...s.str].every(c => F._has.has(c.codePointAt(0))) ? { F, ...f } : null; }
  async font(s) { const f = s.font || 'sans', b = s.bold, i = s.italic, k = f === 'serif' ? (b ? i ? 'TimesRomanBoldItalic' : 'TimesRomanBold' : i ? 'TimesRomanItalic' : 'TimesRoman') : (f === 'mono' ? 'Courier' : 'Helvetica') + (b ? i ? 'BoldOblique' : 'Bold' : i ? 'Oblique' : ''); return this.fonts[k] ||= await this.pdf.embedFont(StandardFonts[k]); }
  async image(id, url) { if (!this.im[id]) { const u = url || this.imgs[id], b = dataBytes(u); this.im[id] = /^data:image\/png/.test(u) ? await this.pdf.embedPng(b) : await this.pdf.embedJpg(b); } return this.im[id]; }
  gs(op, mult) { const k = op + (mult ? 'm' : ''); return this.gsc[k] ||= this.ctx.register(this.ctx.obj({ Type: 'ExtGState', ca: op, CA: op, BM: mult ? 'Multiply' : 'Normal', AIS: false })); }
  hidden() { return this.hf ||= hiddenFont(this.pdf); }
}
const n2 = v => +v.toFixed(3), col = (h, o) => rgb(h).map(n2).join(' ') + (o ? ' RG' : ' rg');
async function paint(env, list) {
  const res = { Font: {}, XObject: {}, ExtGState: {} }; let o = '', k = 0;
  for (const s of list) {
    const g = 'G' + k, x = 'X' + k, f = 'F' + k; k++; res.ExtGState[g] = env.gs(s.op ?? 1, s.mult); o += `q /${g} gs `;
    if (s.k === 'path') {
      if (s.fill) o += col(s.fill) + ' '; if (s.stroke) o += `${col(s.stroke, 1)} ${n2(s.w)} w 1 J 1 j ${s.dash ? `[${s.dash.join(' ')}] 0 d ` : ''}`;
      o += s.d.map(c => c.slice(1).map(n2).join(' ') + ({ M: ' m', L: ' l', C: ' c', Z: 'h' }[c[0]])).join(' ') + (s.fill && s.stroke ? ' B' : s.fill ? ' f' : ' S');
    } else if (s.k === 'text') {
      const t = s.rot * Math.PI / 180, c = Math.cos(t), n = Math.sin(t);
      const own = await env.own(s), F = own?.F || (isWin(s.str) && await env.font(FACE[s.font]?.file ? { ...s, font: FACE[s.font].group === 'With serifs' ? 'serif' : FACE[s.font].group === 'Typewriter' ? 'mono' : 'sans' } : s));
      if (F) {
        const k = own?.slant ? .23 : 0, sp = s.ls || 0, m = [...s.str].length, real = own ? F.widthOfTextAtSize(s.str, s.size) : [...s.str].reduce((w, c) => w + F.widthOfTextAtSize(c, s.size), 0), z = real > 0 ? Math.min(120, Math.max(80, (s.w - sp * m) / real * 100)) : 100, bw = own?.bold ? s.size * .035 : 0, lw = (s.ow || 0) + bw; res.Font[f] = F.ref; // Tz brings the width to exactly what the screen showed
        o += `BT /${f} ${n2(s.size)} Tf ${col(s.color)} ${Math.abs(z - 100) > .02 ? n2(z) + ' Tz ' : ''}${sp ? n2(sp / z * 100) + ' Tc ' : ''}${lw ? `${col(s.ow ? s.ol : s.color, 1)} ${n2(lw)} w 1 J 1 j 2 Tr ` : ''}${n2(c)} ${n2(n)} ${n2(c * k - n)} ${n2(n * k + c)} ${n2(s.x)} ${n2(s.y)} Tm ${F.encodeText(s.str)} Tj ET`; }
      else { // other scripts: draw with the device's own fonts, with searchable text underneath
        const q = 4, cv = document.createElement('canvas'), W = s.w + s.size * .4, H = s.size * 1.7, scale = Math.max(q, 40 / s.size); cv.width = Math.ceil(W * scale); cv.height = Math.ceil(H * scale); const C = cv.getContext('2d'); C.scale(scale, scale); C.font = cssFont(s, s.size); C.fillStyle = s.color; if (s.ls && 'letterSpacing' in C) C.letterSpacing = s.ls + 'px'; C.fillText(s.str, s.size * .2, s.size * 1.2); if (s.ow) { C.strokeStyle = s.ol; C.lineWidth = s.ow; C.lineJoin = 'round'; C.strokeText(s.str, s.size * .2, s.size * 1.2); }
        const id = 't' + uid(); res.XObject[x] = (await env.image(id, cv.toDataURL('image/png'))).ref; const l = [-s.size * .2, -s.size * .5];
        o += `q ${n2(c * W)} ${n2(n * W)} ${n2(-n * H)} ${n2(c * H)} ${n2(s.x + l[0] * c - l[1] * n)} ${n2(s.y + l[0] * n + l[1] * c)} cm /${x} Do Q `; res.Font[f] = env.hidden(); o += hiddenOps(f, [{ str: s.str, x: s.x, y: s.y, w: s.w, size: s.size, rot: s.rot }]);
      }
    } else { res.XObject[x] = (await env.image(s.id)).ref; o += `${s.m.map(n2).join(' ')} cm /${x} Do`; }
    o += ' Q\n';
  }
  for (const kk of Object.keys(res)) if (!Object.keys(res[kk]).length) delete res[kk];
  return { ops: o, res };
}
// A small self-contained drawing, used for what a certificate signature looks like on the page.
export async function paintForm(pdf, list, imgs, box, matrix) { const env = new Env(pdf, imgs), r = await paint(env, list), c = pdf.context; return c.register(c.flateStream(enc(r.ops), { Type: 'XObject', Subtype: 'Form', BBox: box, Matrix: matrix, Resources: r.res })); }
function hiddenFont(pdf) {
  const c = pdf.context, ff = c.register(c.flateStream(b64(GLYPHLESS))), map = c.register(c.flateStream(new Uint8Array(131072)));
  const fd = c.register(c.obj({ Type: 'FontDescriptor', FontName: 'GlyphLess', Flags: 5, FontBBox: [0, 0, 500, 1000], Ascent: 800, Descent: -200, CapHeight: 800, StemV: 80, ItalicAngle: 0, FontFile2: ff }));
  const cid = c.register(c.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'GlyphLess', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: fd, DW: 500, CIDToGIDMap: map }));
  const tu = c.register(c.flateStream(enc('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n1 beginbfrange\n<0000> <FFFF> <0000>\nendbfrange\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend')));
  return c.register(c.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'GlyphLess', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: tu }));
}
const hiddenOps = (f, ws) => 'BT 3 Tr ' + ws.filter(w => w.str && w.w > 0).map(w => { const t = (w.rot || 0) * Math.PI / 180, c = Math.cos(t), n = Math.sin(t), h = [...Array(w.str.length)].map((_, i) => w.str.charCodeAt(i).toString(16).padStart(4, '0')).join(''); return `/${f} ${n2(w.size)} Tf ${n2(w.w / (w.str.length * .5 * w.size) * 100)} Tz ${n2(c)} ${n2(n)} ${n2(-n)} ${n2(c)} ${n2(w.x)} ${n2(w.y)} Tm <${h}> Tj`; }).join('\n') + ' ET';
export async function addHiddenText(bytes, pages) { // pages: [{idx, words}]
  const pdf = await loadLib(bytes), F = hiddenFont(pdf);
  for (const p of pages) if (p.words.length) { const pg = pdf.getPage(p.idx); stampPage(pdf, pg, hiddenOps('QOcr', p.words), { Font: { QOcr: F } }); }
  return saveLib(pdf);
}
// Adds drawing operators on top of (or under) a page, isolated from the page's own graphics state.
function stampPage(pdf, page, opsStr, res, under) {
  const ctx = pdf.context, b = page.getMediaBox(), form = ctx.register(ctx.flateStream(enc(opsStr), { Type: 'XObject', Subtype: 'Form', BBox: [b.x - 2000, b.y - 2000, b.x + b.width + 2000, b.y + b.height + 2000], Resources: res })), nm = 'Qs' + uid();
  const old = page.node.Resources(), R = old ? old.clone(ctx) : ctx.obj({}), X = R.lookupMaybe(N('XObject'), PDFDict)?.clone(ctx) || ctx.obj({}); X.set(N(nm), form); R.set(N('XObject'), X); page.node.set(N('Resources'), R);
  const c = page.node.get(N('Contents')), cur = page.node.Contents(), list = cur instanceof PDFArray ? cur.asArray() : c ? [c] : [], S = s => ctx.register(ctx.stream(s));
  page.node.set(N('Contents'), ctx.obj(under ? [S(`q /${nm} Do Q\n`), ...list] : [S('q\n'), ...list, S(`\nQ q /${nm} Do Q\n`)]));
}

/* ---------- annotations ---------- */
const SUB = { hl: 'Highlight', ul: 'Underline', so: 'StrikeOut', sq: 'Squiggly', ink: 'Ink', marker: 'Ink', line: 'Line', rect: 'Square', ellipse: 'Circle', polygon: 'Polygon', cloud: 'Polygon', polyline: 'PolyLine', tri: 'Polygon', diam: 'Polygon', hexa: 'Polygon', star: 'Polygon', barrow: 'Polygon', bubble: 'Polygon', brace: 'PolyLine', text: 'FreeText', callout: 'FreeText', note: 'Text', stamp: 'Stamp', mark: 'Stamp', img: 'Stamp', measure: 'Line', redact: 'Redact' };
const pdfDate = t => PDFString.of(`D:${new Date(t || Date.now()).toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`);
const uni = s => PDFHexString.fromText(String(s ?? ''));
async function writeAnnot(env, page, a, imgs) {
  const { ctx } = env;
  if (a.type === 'link') { const b = boundsOf(corners(a)), d = { Type: 'Annot', Subtype: 'Link', Rect: b, Border: [0, 0, 0], F: 4 }; if (a.goto) { const t = env.pageRef(a.goto); if (!t) return; d.Dest = [t, 'Fit']; } else d.A = { Type: 'Action', S: 'URI', URI: PDFString.of(encodeURI(decodeURI(a.url || ''))) }; d[KEY] = uni(JSON.stringify(a)); page.node.addAnnot(ctx.register(ctx.obj(d))); return; }
  const list = shapes(a), { ops: o, res } = await paint(env, list), B = shapeBounds(list).map(n2), form = ctx.register(ctx.flateStream(enc(o), { Type: 'XObject', Subtype: 'Form', BBox: B, Resources: res }));
  let sub = SUB[a.type] || 'Stamp'; if (a.type === 'measure') sub = a.kind === 'area' ? 'Polygon' : a.pts.length > 2 ? 'PolyLine' : 'Line';
  const note = a.type === 'text' || a.type === 'callout' ? a.text : a.note || (a.type === 'measure' ? measureLabel(a) : ''), keep = { ...a }; delete keep.page; if (a.img && imgs[a.img] && imgs[a.img].length < 2e6) keep.data = imgs[a.img];
  const d = { Type: 'Annot', Subtype: sub, Rect: B, F: 4, NM: PDFString.of(a.id), T: uni(a.author || ''), Contents: uni(note), M: pdfDate(a.modified), CreationDate: pdfDate(a.created), C: rgb(a.color).map(n2), CA: a.opacity ?? 1, AP: { N: form }, [KEY]: uni(JSON.stringify({ a: keep, B, note })), P: page.ref };
  if (a.quads) d.QuadPoints = a.quads.flat().map(n2); if (a.fill && !['text', 'callout'].includes(a.type)) d.IC = rgb(a.fill).map(n2);
  if (a.width && !(a.quads && a.type === 'hl')) d.BS = { W: a.width, S: a.dash ? 'D' : 'S' };
  if (a.paths) d.InkList = a.paths.map(p => p.flatMap(q => [n2(q[0]), n2(q[1])]));
  if (sub === 'Line') { d.L = [...a.pts[0].slice(0, 2), ...a.pts[1].slice(0, 2)].map(n2); d.LE = (a.type === 'measure' ? ['none', 'none'] : ends(a)).map(e => ({ sharp: 'ClosedArrow', solid: 'ClosedArrow', open: 'OpenArrow', dot: 'Circle', square: 'Square', diamond: 'Diamond', bar: 'Butt' }[e] || 'None')); }
  if (sub === 'Polygon' || sub === 'PolyLine') d.Vertices = (a.pts || corners(a)).flatMap(p => [n2(p[0]), n2(p[1])]);
  if (sub === 'FreeText') { d.DA = PDFString.of(`/Helv ${a.size} Tf ${col(a.color)}`); delete d.C; if (a.type === 'callout') { d.IT = 'FreeTextCallout'; d.CL = [...a.tip, a.x + a.w / 2, a.y + a.h / 2].map(n2); } }
  if (a.type === 'note') { d.Name = 'Comment'; d.F = 28; }
  if (a.status && a.status !== 'open') { d.StateModel = PDFString.of('Review'); }
  const ref = ctx.register(ctx.obj(d)); page.node.addAnnot(ref);
  for (const r of a.replies || []) page.node.addAnnot(ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [B[0], B[1], B[0] + 1, B[1] + 1], F: 30, IRT: ref, RT: 'R', T: uni(r.author), Contents: uni(r.text), M: pdfDate(r.at), [KEY + 'R']: true })));
}
const txt = o => o?.decodeText ? o.decodeText() : '', nums = (d, k) => { const a = d.lookupMaybe(N(k), PDFArray); return a ? a.asArray().map((_, i) => a.lookup(i)?.asNumber?.() ?? 0) : null; };
const colour = a => !a || !a.length ? null : a.length === 1 ? hex([a[0], a[0], a[0]]) : a.length === 3 ? hex(a) : hex([0, 1, 2].map(i => (1 - a[i]) * (1 - a[3])));
// Lifts annotations out of a file so they can be edited, whoever made them. Types we can't edit stay in place.
// probe: only see whether the file can be worked with
export async function importAnnots(bytes, probe) { try { if (probe) { const p = await loadLib(bytes); p.getPages(); if (!p.getPageCount()) throw new Error('no pages'); return; } return await readAnnots(bytes); } catch (e) { if (probe) throw e; console.warn('opened for reading only', e); return { bytes, annots: [], imgs: {}, locked: true }; } }
async function readAnnots(bytes) {
  const pdf = await loadLib(bytes); if (!pdf.getPageCount()) throw new Error('no pages');
  const annots = [], imgs = {}, byRef = {}; let changed = false; const enc = pdf.isEncrypted;
  for (const [pi, page] of pdf.getPages().entries()) {
    const A = page.node.lookupMaybe(N('Annots'), PDFArray); if (!A) continue; const keep = [], replies = [], kept = [];
    for (let i = 0; i < A.size(); i++) {
      const ref = A.get(i), d = A.lookup(i); if (!(d instanceof PDFDict)) continue; let a = null, alien = false; const F = d.lookup(N('F'))?.asNumber?.() || 0;
      try {
        const sub = String(d.lookup(N('Subtype'))), note = txt(d.lookup(N('Contents'))), raw = d.lookup(N(KEY)), R = nums(d, 'Rect');
        if (sub === '/Popup') { const p = d.lookup(N('Parent')); if (p instanceof PDFDict && !SKIP.has(String(p.lookup(N('Subtype'))))) { changed = true; continue; } keep.push(ref); continue; }
        if (d.get(N('IRT')) && sub === '/Text') { replies.push({ ref, to: d.get(N('IRT')), r: { author: txt(d.lookup(N('T'))), text: note, at: date(d) } }); continue; }
        if (raw) { const j = JSON.parse(txt(raw)); if (sub === '/Link') a = j; else if (j.note === note && j.B.every((v, k) => Math.abs(v - R[k]) < .6)) { a = j.a; if (a.data) { imgs[a.img] = a.data; delete a.data; } } }
        if (!a && !(F & 34) && plainLook(d, sub)) { a = foreign(d, sub, note, R); if (a) alien = true; }
      } catch (e) { a = null; }
      if (!a) { keep.push(ref); continue; }
      changed = true; a = { id: uid(), created: date(d), modified: date(d), author: txt(d.lookup(N('T'))), note: '', replies: [], ...a, page: pi }; annots.push(a); if (ref instanceof PDFRef) { byRef[ref.tag] = a; if (alien) { const pop = d.get(N('Popup')), l = [ref]; if (pop instanceof PDFRef && pdf.context.lookup(pop)) l.push(pop); kept.push([a, l]); } }
    }
    for (const r of replies) { const a = byRef[r.to.tag]; if (a) { changed = true; if (!a.replies.some(x => x.text === r.r.text && x.author === r.r.author)) a.replies = [...a.replies, r.r]; const k = kept.find(x => x[0] === a); if (k) k[1].push(r.ref); } else keep.push(r.ref); }
    if (kept.length) { page.node.set(N(KEPT), pdf.context.obj(kept.map(k => k[1]))); kept.forEach(([a], i) => { a.was = [i, print(a)]; }); }
    if (changed) keep.length ? page.node.set(N('Annots'), pdf.context.obj(keep)) : page.node.delete(N('Annots'));
  }
  if (changed || enc) { gc(pdf); bytes = await saveLib(pdf); }
  return { bytes, annots, imgs };
}
const SKIP = new Set(['/FreeText', '/Stamp', '/FileAttachment', '/Widget', '/Redact']);
const date = d => { const m = /D:(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(txt(d.lookup(N('M')))); return m ? Date.UTC(+m[1], (m[2] || 1) - 1, +m[3] || 1, +m[4] || 0, +m[5] || 0, +m[6] || 0) : Date.now(); };
// What another app added is only taken over if Insula can draw it the same way. A look of its own (no colour given, blending, patterns) stays with the file.
function plainLook(d, sub) {
  if (sub === '/Text') return true; const ap = d.lookupMaybe(N('AP'), PDFDict)?.lookup(N('N')); if (!(ap instanceof PDFRawStream)) return true; if (!d.lookup(N('C'))) return false; if (['/Highlight', '/Underline', '/StrikeOut', '/Squiggly'].includes(sub)) return true;
  const look = (s, deep) => { const r = s.dict.lookupMaybe(N('Resources'), PDFDict); if (!r) return true; for (const k of ['Shading', 'Pattern']) if (r.lookupMaybe(N(k), PDFDict)?.entries().length) return false; for (const [, v] of r.lookupMaybe(N('ExtGState'), PDFDict)?.entries() || []) { const b = String(d.context.lookup(v)?.lookup?.(N('BM')) ?? '/Normal'); if (!/^\/(Normal|Compatible)$/.test(b)) return false; } if (deep) for (const [, v] of r.lookupMaybe(N('XObject'), PDFDict)?.entries() || []) { const x = d.context.lookup(v); if (x instanceof PDFRawStream && String(x.dict.lookup(N('Subtype'))) === '/Form' && !look(x, false)) return false; } return true; };
  try { return look(ap, true); } catch { return true; }
}
// Another app's annotation that nobody has changed is saved again exactly as it was. The page keeps the original under KEPT, and "was" says which one, and what it looked like when it came in.
const KEPT = 'InsulaKept', print = a => { const { was, page, id, ...r } = a, s = JSON.stringify(r); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + s.length; };
function foreign(d, sub, note, R) {
  const color = colour(nums(d, 'C')) || '#e5261f', fill = colour(nums(d, 'IC')), op = d.lookup(N('CA'))?.asNumber?.() ?? 1, bs = d.lookupMaybe(N('BS'), PDFDict), bd = nums(d, 'Border'), width = bs?.lookup(N('W'))?.asNumber?.() ?? bd?.[2] ?? 1, dash = String(bs?.lookup(N('S'))) === '/D', base = { color, opacity: op, note, width, dash };
  const mk = { '/Highlight': 'hl', '/Underline': 'ul', '/StrikeOut': 'so', '/Squiggly': 'sq' }[sub];
  if (mk) { const q = nums(d, 'QuadPoints'); if (!q || q.length < 8) return null; const quads = []; for (let i = 0; i + 7 < q.length; i += 8) quads.push(q.slice(i, i + 8)); const { width: _w, dash: _d, ...look } = base; return { ...look, ...(mk !== 'hl' && bs?.lookup(N('W')) && width > 0 ? { width, dash } : {}), type: mk, quads }; }
  if (sub === '/Ink') { const l = d.lookupMaybe(N('InkList'), PDFArray); if (!l) return null; const paths = l.asArray().map((_, i) => { const p = l.lookup(i, PDFArray), o = []; for (let k = 0; k + 1 < p.size(); k += 2) o.push([p.lookup(k).asNumber(), p.lookup(k + 1).asNumber()]); return o; }); return { ...base, type: 'ink', paths }; }
  const i = width / 2; if (sub === '/Square' || sub === '/Circle') { if (d.lookup(N('BE'))) return null; return { ...base, type: sub === '/Square' ? 'rect' : 'ellipse', fill, x: R[0] + i, y: R[1] + i, w: R[2] - R[0] - width, h: R[3] - R[1] - width }; }
  if (d.lookup(N('Measure')) || d.lookup(N('BE'))) return null;
  if (sub === '/Line') { const l = nums(d, 'L'), le = d.lookupMaybe(N('LE'), PDFArray), e = k => ({ '/ClosedArrow': 'solid', '/OpenArrow': 'open', '/Circle': 'dot', '/Square': 'square', '/Diamond': 'diamond', '/Butt': 'bar' }[le && String(le.lookup(k))] || 'none'); if (!l) return null; return { ...base, type: 'line', pts: [[l[0], l[1]], [l[2], l[3]]], head1: e(0), head2: e(1) }; }
  if (sub === '/Polygon' || sub === '/PolyLine') { const v = nums(d, 'Vertices'); if (!v) return null; const pts = []; for (let k = 0; k + 1 < v.length; k += 2) pts.push([v[k], v[k + 1]]); return { ...base, type: sub === '/Polygon' ? 'polygon' : 'polyline', fill, pts }; }
  if (sub === '/Text') return { ...base, type: 'note', x: R[0], y: R[3] - 20, w: 20, h: 20, color: color };
  return null;
}

/* ---------- building the saved file ---------- */
// Writes one flat page list. (Every page already carries its own size, resources and rotation.)
function setTree(pdf, pages) { const ctx = pdf.context, ref = pdf.catalog.get(N('Pages')), root = ctx.lookup(ref, PDFDict); for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) root.delete(N(k)); root.set(N('Kids'), ctx.obj(pages.map(p => p.ref))); root.set(N('Count'), PDFNumber.of(pages.length)); for (const p of pages) p.node.set(N('Parent'), ref); pdf.pageCount = undefined; pdf.pageCache.invalidate(); }
// st: {pages:[{id,sid,idx,rot,crop}], annots, form, primary, marks, meta}. sources: sid -> bytes
export async function build(st, sources, imgs, o = {}) {
  const pdf = await loadLib(sources[st.primary]), env = new Env(pdf, imgs), orig = pdf.getPages();
  const straight = st.pages.length === orig.length && st.pages.every((p, i) => p.sid === st.primary && p.idx === i); let out;
  if (st.form && Object.keys(st.form).length) await fillForm(pdf, st.form, env); if (o.flatten) await fieldLooks(pdf, env);
  if (straight) out = orig;
  else {
    const used = new Set(), libs = {}; out = [];
    for (const p of orig) for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) { const v = p.node.getInheritableAttribute(N(k)); if (v) p.node.set(N(k), v); }
    const want = {}; st.pages.forEach((p, i) => { if (p.sid === st.primary && !used.has(p.idx)) { used.add(p.idx); out[i] = orig[p.idx]; } else (want[p.sid] ||= []).push(i); });
    for (const sid in want) { let lib = pdf; if (sid !== st.primary) { lib = await loadLib(sources[sid]); try { if (lib.catalog.AcroForm()) fixMarks(lib, '/Widget'); } catch { } } const c = await copyIn(pdf, lib, want[sid].map(i => st.pages[i].idx)); want[sid].forEach((i, k) => out[i] = c[k]); }
    setTree(pdf, out); forgetPages(pdf, orig.filter(p => !out.includes(p)), st.toc && 'toc');
  }
  env.pageRef = id => { const i = st.pages.findIndex(p => p.id === id); return i < 0 ? null : out[i].ref; };
  for (const [i, p] of st.pages.entries()) {
    const pg = out[i]; if (p.rot) pg.setRotation(degrees((((pg.getRotation().angle + p.rot) % 360) + 360) % 360));
    if (p.crop) pg.setCropBox(p.crop[0], p.crop[1], p.crop[2] - p.crop[0], p.crop[3] - p.crop[1]);
    const as = st.annots.filter(a => a.page === p.id && !(o.skipRedact && a.type === 'redact')), under = as.filter(a => a.content && a.under), top = as.filter(a => !(a.content && a.under)); let run = [];
    if (under.length) { const r = await paint(env, under.flatMap(shapes)); stampPage(pdf, pg, r.ops, r.res, true); }
    const flush = async () => { if (run.length) { const r = await paint(env, run); stampPage(pdf, pg, r.ops, r.res); run = []; } };
    const kept = pg.node.lookupMaybe(N(KEPT), PDFArray), old = a => { if (!kept || !a.was || a.was[1] !== print(a)) return false; const l = kept.lookup(a.was[0]); if (!(l instanceof PDFArray)) return false; if (o.flatten && !l.asArray().some(r => pdf.context.lookup(r)?.lookup?.(N('AP'))?.get?.(N('N')))) return false; for (const r of l.asArray()) if (r instanceof PDFRef && pdf.context.lookup(r)) pg.node.addAnnot(r); return true; };
    for (const a of top) if (a.content || (o.flatten && !['field', 'link'].includes(a.type) && !old(a))) run.push(...shapes(a)); await flush();
    for (const a of top) { if (!(o.flatten && !['field', 'link'].includes(a.type)) && old(a)) continue; if (a.type === 'field') addField(pdf, pg, a); else if (!a.content && (!o.flatten || a.type === 'link')) await writeAnnot(env, pg, a, imgs); }
    pg.node.delete(N(KEPT));
  }
  if (o.flatten) fixMarks(pdf);
  writeToc(pdf, st, out); addMarks(pdf, st, out);
  const m = st.meta || {}; if (m.title !== undefined) pdf.setTitle(m.title); if (m.author !== undefined) pdf.setAuthor(m.author); if (m.subject !== undefined) pdf.setSubject(m.subject); if (m.keywords !== undefined) pdf.setKeywords([m.keywords]);
  if (o.clean) clean(pdf);
  pdf.setModificationDate(new Date()); gc(pdf);
  let bytes = await saveLib(pdf); if (o.password || o.ownerPassword) bytes = await encrypt(bytes, o); return bytes;
}
export async function encrypt(bytes, o) { const pdf = await loadLib(bytes), p = o.perms || {}; pdf.encrypt({ userPassword: o.password || '', ownerPassword: o.ownerPassword || o.password || uid() + uid(), permissions: { printing: p.print === false ? false : 'highResolution', modifying: p.modify !== false, copying: p.copy !== false, annotating: p.annotate !== false, fillingForms: p.annotate !== false, contentAccessibility: true, documentAssembly: p.modify !== false } }); return saveLib(pdf); }
function clean(pdf) { for (const k of ['Metadata', 'PieceInfo', 'OpenAction', 'AA', 'AF', 'Collection']) pdf.catalog.delete(N(k)); const nm = pdf.catalog.lookupMaybe(N('Names'), PDFDict); nm?.delete(N('JavaScript')); nm?.delete(N('EmbeddedFiles')); const inf = pdf.context.trailerInfo.Info && pdf.context.lookup(pdf.context.trailerInfo.Info); if (inf instanceof PDFDict) for (const [k] of [...inf.entries()]) inf.delete(k); for (const p of pdf.getPages()) { for (const k of ['Metadata', 'PieceInfo', 'Thumb', 'AA', 'AF']) p.node.delete(N(k)); const A = p.node.lookupMaybe(N('Annots'), PDFArray); if (A) for (let i = A.size() - 1; i >= 0; i--) { const d = A.lookup(i); if (d instanceof PDFDict) { d.delete(N('AF')); if (String(d.lookup(N('Subtype'))) === '/FileAttachment') A.remove(i); } } } for (const [, o] of pdf.context.enumerateIndirectObjects()) { const d = o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : null; for (const k of ['AF', 'Metadata', 'PieceInfo']) d?.delete(N(k)); } }
export async function cleanBytes(bytes) { const pdf = await loadLib(bytes); clean(pdf); gc(pdf); return saveLib(pdf); }
async function fillForm(pdf, vals, env) {
  const form = pdf.getForm(), win = v => isWin(String(v).replace(/[\r\n\t]/g, '')), own = new Set(); for (const [k, v] of Object.entries(vals)) try {
    const f = form.getField(k); if (f instanceof L.PDFTextField) { if (win(v)) f.setText(v || undefined); else { f.acroField.setValue(uni(v)); own.add(k); } } else if (f instanceof L.PDFCheckBox) v ? f.check() : f.uncheck(); else if (f instanceof L.PDFRadioGroup) { if (v) f.select(v); else f.clear(); } else if (f instanceof L.PDFDropdown || f instanceof L.PDFOptionList) { if (v && !win(v)) { f.acroField.setValues([uni(v)]); own.add(k); } else v ? f.select(v) : f.clear(); }
  } catch (e) { console.warn('field', k, e); }
  await fieldLooks(pdf, env, own); const font = form.getDefaultFont(); for (const f of form.getFields()) try { if (!own.has(f.getName()) && f.needsAppearancesUpdate()) f.defaultUpdateAppearances(font); } catch { }
}
// Answers in Hindi, Gujarati and other scripts: the form's own font does not have these letters, so what the field looks like is drawn here. own: the fields that were just changed; without it, those that have no look yet.
async function fieldLooks(pdf, env, own) {
  const { wrap } = await import('./core.js'), c = pdf.context; let all; try { if (!pdf.catalog.lookupMaybe(N('AcroForm'), PDFDict)) return; all = pdf.getForm().getFields(); } catch { return; }
  for (const f of all) try {
    const area = f instanceof L.PDFTextField; if (!area && !(f instanceof L.PDFDropdown)) continue; if (own && !own.has(f.getName())) continue; const v = area ? txt(f.acroField.getValue?.()) : (f.getSelected?.() || [])[0] || '', multi = area && f.isMultiline(); if (!v || isWin(v.replace(/[\r\n\t]/g, ''))) continue;
    for (const w of f.acroField.getWidgets()) {
      if (!own && w.dict.lookup(N('AP'))?.get?.(N('N'))) continue; const R = w.getRectangle(), mk = w.dict.lookupMaybe(N('MK'), PDFDict), turn = ((mk?.lookup(N('R'))?.asNumber?.() || 0) % 360 + 360) % 360, W = turn % 180 ? R.height : R.width, H = turn % 180 ? R.width : R.height, da = txt(w.dict.lookup(N('DA'))) || f.acroField.getDefaultAppearance?.() || '', z = +(/([\d.]+)\s+Tf/.exec(da)?.[1] || 0), rg = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/.exec(da), g1 = /([\d.]+)\s+g\b/.exec(da), color = rg ? hex(rg.slice(1).map(Number)) : g1 ? hex([+g1[1], +g1[1], +g1[1]]) : '#000000', bw = w.dict.lookupMaybe(N('BS'), PDFDict)?.lookup(N('W'))?.asNumber?.() ?? 1, bg = mk && colour(nums(mk, 'BG')), bc = mk && colour(nums(mk, 'BC')), q = f.acroField.dict.lookup(N('Q'))?.asNumber?.() || 0, pad = bw + 2;
      let size = z || Math.min(12, H * (multi ? 1 : .62)); const st = n => ({ text: v.replace(/\r\n?/g, '\n'), font: 'sans', size: n, pad: 0, w: W - 2 * pad }), lines = () => multi ? wrap(st(size)) : [v.replace(/[\r\n]+/g, ' ')]; let l = lines(); if (!z || !multi) for (let n = 0; n < 40 && size > 4 && (multi ? l.length * size * 1.25 > H - 2 * pad : measure(l[0], st(size), size) > W - 2 * pad); n++) { size *= .95; l = lines(); }
      const list = l.map((str, i) => { const wide = measure(str, st(size), size); return { k: 'text', str, rot: 0, x: q === 1 ? (W - wide) / 2 : q === 2 ? W - pad - wide : pad, y: multi ? H - pad - size * (1 + i * 1.25) : (H - size) / 2 + size * .24, w: wide, size, font: 'sans', color }; }).filter(x => x.str), r = await paint(env, list), box = `${bg ? `q ${col(bg)} 0 0 ${n2(W)} ${n2(H)} re f Q\n` : ''}${bc && bw ? `q ${col(bc, 1)} ${n2(bw)} w ${n2(bw / 2)} ${n2(bw / 2)} ${n2(W - bw)} ${n2(H - bw)} re S Q\n` : ''}`;
      const m = turn === 90 ? [0, 1, -1, 0, R.width, 0] : turn === 180 ? [-1, 0, 0, -1, R.width, R.height] : turn === 270 ? [0, -1, 1, 0, 0, R.height] : null; w.dict.set(N('AP'), c.obj({ N: c.register(c.flateStream(enc(`${box}/Tx BMC\nq 0 0 ${n2(W)} ${n2(H)} re W n\n${r.ops}Q\nEMC`), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, W, H], ...(m ? { Matrix: m } : {}), Resources: r.res })) }));
    }
  } catch (e) { console.warn('look of a field', e); }
}
function addField(pdf, page, a) {
  const form = pdf.getForm(); let name = a.name || 'Field', n = 2; while (form.getFields().some(f => f.getName() === name)) name = `${a.name} ${n++}`;
  // pdf-lib places a rotated widget by its corner, so give it the unrotated footprint
  const b = boundsOf(corners(a)), box = { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1], borderWidth: 1, borderColor: L.rgb(.35, .35, .45), backgroundColor: L.rgb(1, 1, 1) };
  if (a.ftype === 'check') form.createCheckBox(name).addToPage(page, box);
  else if (a.ftype === 'drop') { const f = form.createDropdown(name); f.addOptions((a.options || 'Option 1,Option 2').split(',').map(s => s.trim()).filter(Boolean)); f.addToPage(page, box); }
  else { const f = form.createTextField(name); if (a.ftype === 'multi') f.enableMultiline(); f.addToPage(page, box); f.setFontSize(Math.min(11, box.height * .65)); }
}
// Entries whose page was taken out leave too. One that still has parts under it stays, and leads to the first of them.
export function liveToc(l, has) { const o = []; for (let i = l.length - 1; i >= 0; i--) { const x = l[i]; if (x.page == null || x.url || has(x.page)) { o.unshift(x); continue; } if (o[0]?.level > x.level) o.unshift({ ...x, page: o[0].page }); } return o; }
// A contents list changed in the app replaces the one in the file.
function writeToc(pdf, st, out) {
  if (!st.toc) return; const c = pdf.context; pdf.catalog.delete(N('Outlines')); const l = liveToc(st.toc, id => st.pages.some(p => p.id === id)).map(x => ({ ...x, pg: out[st.pages.findIndex(p => p.id === x.page)] })); if (!l.length) return; const root = c.obj({ Type: 'Outlines' }), R = c.register(root), up = [{ d: root, r: R, level: -1, k: [] }];
  for (const x of l) { while (up.at(-1).level >= x.level) up.pop(); const par = up.at(-1), d = c.obj({ Title: uni(x.title), Parent: par.r, ...(x.url ? { A: { Type: 'Action', S: 'URI', URI: PDFString.of(x.url) } } : x.pg ? { Dest: [x.pg.ref, 'Fit'] } : {}) }), r = c.register(d), prev = par.k.at(-1); if (prev) { d.set(N('Prev'), prev.r); prev.d.set(N('Next'), r); } else par.d.set(N('First'), r); par.d.set(N('Last'), r); par.k.push({ d, r }); par.d.set(N('Count'), PDFNumber.of(par.level < 0 ? par.k.length : -par.k.length)); up.push({ d, r, level: x.level, k: [] }); }
  pdf.catalog.set(N('Outlines'), R);
}
function addMarks(pdf, st, out) {
  const ms = (st.marks || []).map(m => ({ t: m.title, p: out[st.pages.findIndex(p => p.id === m.page)] })).filter(m => m.p); if (!ms.length) return; const c = pdf.context;
  let R = pdf.catalog.get(N('Outlines')), root = pdf.catalog.lookupMaybe(N('Outlines'), PDFDict); if (!root) { root = c.obj({ Type: 'Outlines' }); R = c.register(root); pdf.catalog.set(N('Outlines'), R); } else if (!(R instanceof PDFRef)) { R = c.register(root); pdf.catalog.set(N('Outlines'), R); }
  let prev = root.get(N('Last')); for (const m of ms) { const d = c.obj({ Title: uni(m.t), Parent: R, Dest: [m.p.ref, 'Fit'] }), ref = c.register(d); if (prev) { d.set(N('Prev'), prev); c.lookup(prev, PDFDict).set(N('Next'), ref); } else root.set(N('First'), ref); root.set(N('Last'), ref); prev = ref; } root.set(N('Count'), PDFNumber.of(Math.abs(root.lookup(N('Count'))?.asNumber?.() || 0) + ms.length));
}

/* ---------- redaction: the page is redrawn as a picture with the marked areas gone ---------- */
// jobs: [{idx, jpg:Uint8Array, box:[x0,y0,x1,y1], words}]
export async function burn(bytes, jobs) {
  const pdf = await loadLib(bytes), ctx = pdf.context, F = hiddenFont(pdf), dead = new Set();
  for (const j of jobs) {
    const p = pdf.getPage(j.idx), rot = p.getRotation().angle, im = await pdf.embedJpg(j.jpg), [a, b, c, d] = j.box, A = p.node.lookupMaybe(N('Annots'), PDFArray); if (A) for (const r of A.asArray()) if (r instanceof PDFRef) dead.add(r.tag);
    const s = `q ${n2(c - a)} 0 0 ${n2(d - b)} ${n2(a)} ${n2(b)} cm /Im Do Q\n` + hiddenOps('H', j.words), par = p.node.get(N('Parent')); for (const [k] of [...p.node.entries()]) p.node.delete(k);
    for (const [k, v] of Object.entries({ Type: 'Page', MediaBox: [a, b, c, d], CropBox: [a, b, c, d], Rotate: rot, Resources: { XObject: { Im: im.ref }, Font: { H: F } } })) p.node.set(N(k), ctx.obj(v)); p.node.set(N('Parent'), par); p.node.set(N('Contents'), ctx.register(ctx.flateStream(enc(s))));
  }
  const af = pdf.catalog.lookupMaybe(N('AcroForm'), PDFDict), prune = arr => { if (!arr) return 0; for (let i = arr.size() - 1; i >= 0; i--) { const r = arr.get(i), d = arr.lookup(i), kids = d instanceof PDFDict && d.lookupMaybe(N('Kids'), PDFArray); if ((r instanceof PDFRef && dead.has(r.tag)) || (kids && kids.size() && !prune(kids))) arr.remove(i); } return arr.size(); };
  if (af) { prune(af.lookupMaybe(N('Fields'), PDFArray)); af.delete(N('XFA')); }
  for (const k of ['StructTreeRoot', 'MarkInfo', 'Metadata', 'PieceInfo']) pdf.catalog.delete(N(k)); const nm = pdf.catalog.lookupMaybe(N('Names'), PDFDict); nm?.delete(N('EmbeddedFiles'));
  gc(pdf); return saveLib(pdf);
}

/* ---------- helpers ---------- */
export async function blankPdf(w = 595, h = 842, n = 1) { const p = await PDFDocument.create(); for (let i = 0; i < n; i++) p.addPage([w, h]); return p.save(); }
export async function imagesPdf(list) { // [{url,w,h}]
  const p = await PDFDocument.create(), env = new Env(p, {}); for (const [i, im] of list.entries()) { const e = await env.image('i' + i, im.url), k = Math.min(1, 842 / Math.max(im.w, im.h) * 1.2), W = im.w * k, H = im.h * k; p.addPage([W, H]).drawImage(e, { x: 0, y: 0, width: W, height: H }); } return p.save();
}
// Some web engines add an empty sheet after every page. Keeps the first of each group, so there are exactly n pages.
// A sheet drawn taller than asked is trimmed from the bottom to h points.
export async function firstSheets(b, n, h) { const s = await loadLib(b), t = s.getPageCount(); let k = t / n, cut = false; for (const p of s.getPages()) { const m = p.getMediaBox(); if (m.height > h + 9) { cut = true; for (const f of ['setMediaBox', 'setCropBox']) p[f](m.x, m.y + m.height - h, m.width, h); } } if (t < n || k % 1) k = 1; if (k === 1) return cut ? saveLib(s) : b; const p = await PDFDocument.create(); for (const c of await p.copyPages(s, [...Array(n).keys()].map(i => i * k))) p.addPage(c); return saveLib(p); }
export async function keepPages(b, l) { const s = await loadLib(b), k = new Set(l), gone = s.getPages().filter((_, i) => !k.has(i)); for (let i = s.getPageCount() - 1; i >= 0; i--) if (!k.has(i)) s.removePage(i); forgetPages(s, gone); gc(s); return saveLib(s); }
export async function dropLast(b) { const s = await loadLib(b); s.removePage(s.getPageCount() - 1); gc(s); return saveLib(s); }
// Joins files. names: what they are called, for the contents list. Contents, links and forms of each file keep working.
export async function mergeBytes(list, names = []) {
  const p = await PDFDocument.create(), c = p.context, toc = [], tops = new Map(), used = new Set(); let had = false, form = null;
  for (const [k, b] of list.entries()) {
    const s = await loadLib(b), l = tocFrom(s), pages = await copyIn(p, s, s.getPageIndices()), n0 = p.getPageCount(); for (const q of pages) p.addPage(q); had ||= l.length > 0; toc.push({ title: names[k] || `File ${k + 1}`, level: 0, page: n0 }, ...l.map(x => ({ title: x.title, url: x.url, level: x.level + 1, page: x.i === undefined ? null : n0 + x.i })));
    const F = s.catalog.lookupMaybe(N('AcroForm'), PDFDict); if (!F) continue; if (!form) { form = c.obj({ Fields: [] }); const y = L.PDFObjectCopier.for(s.context, c); for (const x of ['DR', 'DA']) { const v = F.get(N(x)); if (v) form.set(N(x), y.copy(v)); } }
    const mine = new Map(); for (const q of pages) for (const r of q.node.lookupMaybe(N('Annots'), PDFArray)?.asArray() || []) { let d = c.lookup(r), t = r; if (!(d instanceof PDFDict) || String(d.lookup(N('Subtype'))) !== '/Widget') continue; for (let up, g = 0; (up = d.get(N('Parent'))) instanceof PDFRef && g < 30; g++) { t = up; d = c.lookup(up); } if (t instanceof PDFRef) mine.set(t.tag, [t, d]); }
    for (const [tag, [r, d]] of mine) { const was = d.lookup(N('T'))?.decodeText?.() || 'Field'; let n = was, i = 2; while (used.has(n)) n = `${was} ${i++}`; used.add(n); if (n !== was) d.set(N('T'), uni(n)); tops.set(tag, r); } // two files may both have a field called Name
  }
  if (form && tops.size) { form.set(N('Fields'), c.obj([...tops.values()])); p.catalog.set(N('AcroForm'), c.register(form)); } if (had) writeToc(p, { toc, pages: p.getPages().map((_, i) => ({ id: i })) }, p.getPages()); return saveLib(p);
}
// A picture that is stored point by point (PNG-like, as many scanners and screenshots do), as a canvas. null: a kind that is better left alone.
function flatPicture(o) {
  const g = k => o.dict.lookup(N(k)), W = g('Width')?.asNumber?.(), H = g('Height')?.asNumber?.(), P = g('DecodeParms'), par = P instanceof PDFArray ? P.lookup(P.size() - 1) : P, pr = par instanceof PDFDict ? par.lookup(N('Predictor'))?.asNumber?.() || 1 : 1; if (!W || !H || W * H > 6e7 || g('BitsPerComponent')?.asNumber?.() !== 8) return null;
  let cs = g('ColorSpace'), pal = null; const parts = x => { const n = x instanceof PDFArray ? String(x.lookup(0)) : String(x); return n === '/DeviceRGB' || n === '/CalRGB' ? 3 : n === '/DeviceGray' || n === '/CalGray' ? 1 : n === '/ICCBased' ? x.lookup(1)?.dict?.lookup(N('N'))?.asNumber?.() : 0; }; if (cs instanceof PDFArray && String(cs.lookup(0)) === '/Indexed') { if (parts(cs.lookup(1)) !== 3) return null; const t = cs.lookup(3); pal = t instanceof PDFStream ? streamBytes(t) : t?.asBytes?.(); if (!pal) return null; }
  const n = pal ? 1 : parts(cs); if (n !== 1 && n !== 3) return null; const row = W * n; let d = decodePDFRawStream(o).decode();
  if (pr > 9) { if (d.length < (row + 1) * H) return null; const u = new Uint8Array(row * H); for (let y = 0; y < H; y++) { const f = d[y * (row + 1)], a = y * (row + 1) + 1, b = y * row; for (let x = 0; x < row; x++) { const v = d[a + x], l = x >= n ? u[b + x - n] : 0, t = y ? u[b + x - row] : 0, c = x >= n && y ? u[b + x - row - n] : 0; let p = 0; if (f === 1) p = l; else if (f === 2) p = t; else if (f === 3) p = l + t >> 1; else if (f === 4) { const q = l + t - c, i = Math.abs(q - l), j = Math.abs(q - t), k = Math.abs(q - c); p = i <= j && i <= k ? l : j <= k ? t : c; } u[b + x] = v + p; } } d = u; }
  else if (pr === 2) { d = d.slice(); for (let y = 0; y < H; y++) for (let x = n; x < row; x++) d[y * row + x] += d[y * row + x - n]; } else if (pr !== 1) return null; if (d.length < row * H) return null;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), I = x.createImageData(W, H), q = I.data; for (let i = 0, k = 0; i < W * H; i++, k += 4) { if (n === 3) { q[k] = d[i * 3]; q[k + 1] = d[i * 3 + 1]; q[k + 2] = d[i * 3 + 2]; } else if (pal) { const v = d[i] * 3; q[k] = pal[v]; q[k + 1] = pal[v + 1]; q[k + 2] = pal[v + 2]; } else q[k] = q[k + 1] = q[k + 2] = d[i]; q[k + 3] = 255; } x.putImageData(I, 0, 0); return c;
}
// Re-encodes photos and scans inside the file at a lower size; text stays as text.
export async function compress(bytes, { max = 1400, q = .6 } = {}, tick) {
  const pdf = await loadLib(bytes), ctx = pdf.context, kind = o => String(o.dict.lookup(N('Filter')) || '/FlateDecode').replace(/[[\]\s]/g, '').replace(/^\/ASCII(85|Hex)Decode(?=\/FlateDecode)/, ''), todo = ctx.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && String(o.dict.lookup(N('Subtype'))) === '/Image' && /^\/(DCTDecode|FlateDecode)$/.test(kind(o)) && o.contents.length > 8000 && !/CMYK|Separation|DeviceN/.test(String(o.dict.lookup(N('ColorSpace')))) && !o.dict.get(N('Decode')) && !(o.dict.lookup(N('Mask')) instanceof PDFArray) && String(o.dict.lookup(N('ImageMask'))) !== 'true'), veil = new Set(ctx.enumerateIndirectObjects().map(([, o]) => o instanceof PDFStream && o.dict.get(N('SMask'))).filter(r => r instanceof PDFRef).map(r => r.tag)); let k = 0;
  for (const [ref, o] of todo) { tick?.(++k, todo.length); if (veil.has(ref.tag)) continue; /* the see-through layer of another picture */ try {
    const cs = o.dict.lookup(N('ColorSpace')), jpg = kind(o) === '/DCTDecode'; if (cs instanceof PDFArray && String(cs.lookup(0)) === '/ICCBased' && cs.lookup(1).dict.lookup(N('N')).asNumber() === 4) continue; if (jpg && /Indexed/.test(String(cs))) continue;
    const bm = jpg ? await createImageBitmap(new Blob([o.contents], { type: 'image/jpeg' })) : flatPicture(o); if (!bm) continue; const s = Math.min(1, max / Math.max(bm.width, bm.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * s)); c.height = Math.max(1, Math.round(bm.height * s)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bm, 0, 0, c.width, c.height); bm.close ? bm.close() : bm.width = 0;
    const nb = dataBytes(c.toDataURL('image/jpeg', q)), wide = c.width, high = c.height; c.width = 0; if (nb.length > o.contents.length * .92) continue; const d = o.dict.clone(ctx); d.set(N('Width'), PDFNumber.of(wide)); d.set(N('Height'), PDFNumber.of(high)); d.set(N('ColorSpace'), N('DeviceRGB')); d.set(N('BitsPerComponent'), PDFNumber.of(8)); d.set(N('Filter'), N('DCTDecode')); d.delete(N('DecodeParms')); ctx.assign(ref, PDFRawStream.of(d, nb)); if (!jpg) await new Promise(r => setTimeout(r));
  } catch (e) { console.warn('picture', e); } }
  gc(pdf); const out = await saveLib(pdf); return out.length < bytes.length ? out : bytes;
}
export async function fromText(text, title) {
  const p = await PDFDocument.create(), env = new Env(p, {}), W = 595, H = 842, M = 56; let pg = p.addPage([W, H]), y = H - M, list = []; const flush = async () => { const r = await paint(env, list); stampPage(p, pg, r.ops, r.res); list = []; }; if (title) p.setTitle(title);
  const { wrap } = await import('./core.js');
  for (const raw of text.replace(/\r/g, '').replace(/\t/g, '    ').split('\n')) { if (raw === '\f') { await flush(); pg = p.addPage([W, H]); y = H - M; continue; } const h = /^(#{1,3})\s+(.*)/.exec(raw), b = /^\s*[-*]\s+(.*)/.exec(raw), size = h ? [22, 17, 14][h[1].length - 1] : 11, a = { text: h ? h[2] : b ? '•  ' + b[1] : raw, size, bold: !!h, font: 'sans', w: W - 2 * M, pad: 0 }; for (const s of wrap(a)) { if (y - size * 1.4 < M) { await flush(); pg = p.addPage([W, H]); y = H - M; } y -= size * 1.4; if (s) list.push({ k: 'text', x: M, y, rot: 0, str: s, w: measure(s, a, size), size, font: 'sans', bold: !!h, color: '#111111' }); } if (h) y -= 5; }
  await flush(); return p.save();
}
export function zip(files) { // plain stored zip: [{name, data}]
  const T = zip.t ||= Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }), crc = b => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; }, parts = [], cen = []; let off = 0;
  for (const f of files) { const nm = enc(f.name), d = typeof f.data === 'string' ? enc(f.data) : f.data, c = crc(d), h = new DataView(new ArrayBuffer(30)); [[0, 0x04034b50, 4], [4, 20, 2], [6, 2048, 2], [12, 0x5d99, 2], [14, c, 4], [18, d.length, 4], [22, d.length, 4], [26, nm.length, 2]].forEach(([p, v, s]) => s === 4 ? h.setUint32(p, v, true) : h.setUint16(p, v, true)); const e = new DataView(new ArrayBuffer(46)); [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 2048, 2], [14, 0x5d99, 2], [16, c, 4], [20, d.length, 4], [24, d.length, 4], [28, nm.length, 2], [42, off, 4]].forEach(([p, v, s]) => s === 4 ? e.setUint32(p, v, true) : e.setUint16(p, v, true)); parts.push(h, nm, d); cen.push(e, nm); off += 30 + nm.length + d.length; }
  const cs = cen.reduce((s, p) => s + p.byteLength, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, cs, true); z.setUint32(16, off, true); return new Blob([...parts, ...cen, z]);
}
export { PDFDocument };
// Draws every annotation that is still loose into its page, stamps, notes and form fields of other apps included. Links stay, and hidden ones stay hidden.
// Only changes what has a look to draw; a form field without one gets it first.
export function fixMarks(pdf, only) {
  const c = pdf.context, K = L.PDFName.of, nums = a => a instanceof L.PDFArray ? a.asArray().map(x => c.lookup(x)?.asNumber?.() ?? 0) : null; let fields = false;
  try { if (pdf.catalog.AcroForm()) for (const f of pdf.getForm().getFields()) if (f.acroField.getWidgets().some(w => !w.dict.lookup(K('AP'))?.get?.(K('N')))) try { f.defaultUpdateAppearances ? f.defaultUpdateAppearances(pdf.getForm().getDefaultFont()) : 0; } catch { } } catch { }
  for (const p of pdf.getPages()) {
    let list; try { list = p.node.Annots(); } catch { } if (!(list instanceof L.PDFArray) || !list.size()) continue; const keep = [], ops = [];
    for (const r of list.asArray()) try {
      const a = c.lookup(r); if (!(a instanceof L.PDFDict)) continue; const sub = String(a.lookup(K('Subtype'))), F = a.lookup(K('F'))?.asNumber?.() ?? 0; if (only && sub !== only) { keep.push(r); continue; } if (sub === '/Popup') continue; if (F & 34) { keep.push(r); continue; }
      const A = a.lookup(K('AP')), get = d => d instanceof L.PDFDict ? d.get(K('N')) : undefined; let n = get(A), s = c.lookup(n); if (s instanceof L.PDFDict) { n = s.get(a.lookup(K('AS')) || K('Off')); s = c.lookup(n); if (!s) { continue; } } if (!(s instanceof L.PDFStream)) { keep.push(r); continue; }
      const R = nums(a.lookup(K('Rect'))), B = nums(s.dict.lookup(K('BBox'))), m = nums(s.dict.lookup(K('Matrix'))) || [1, 0, 0, 1, 0, 0]; if (R?.length !== 4 || B?.length !== 4) { keep.push(r); continue; }
      const q = [[0, 1], [2, 1], [0, 3], [2, 3]].map(([i, j]) => [B[i] * m[0] + B[j] * m[2] + m[4], B[i] * m[1] + B[j] * m[3] + m[5]]), lo = k => Math.min(...q.map(z => z[k])), hi = k => Math.max(...q.map(z => z[k])), w = hi(0) - lo(0), h = hi(1) - lo(1), x = Math.min(R[0], R[2]), y = Math.min(R[1], R[3]), sx = w ? Math.abs(R[2] - R[0]) / w : 1, sy = h ? Math.abs(R[3] - R[1]) / h : 1; if (![sx, sy].every(Number.isFinite)) { keep.push(r); continue; }
      s.dict.set(K('Type'), K('XObject')); s.dict.set(K('Subtype'), K('Form')); if (!(n instanceof L.PDFRef)) n = c.register(s); ops.push([p.node.newXObject('Mark', n), [sx, 0, 0, sy, x - lo(0) * sx, y - lo(1) * sy].map(z => +z.toFixed(5)).join(' '), sub === '/Highlight']); if (sub === '/Widget') fields = true;
    } catch { keep.push(r); }
    if (!ops.length) continue; const g = ops.some(o => o[2]) ? p.node.newExtGState('MarkMul', c.obj({ Type: 'ExtGState', BM: 'Multiply' })) : null, put = t => c.register(c.flateStream(t)); p.node.wrapContentStreams(put('q\n'), put('\nQ\n')); p.node.addContentStream(put(ops.map(([n, cm, mu]) => `q ${cm} cm ${mu ? g + ' gs ' : ''}${n} Do Q\n`).join(''))); if (keep.length) p.node.set(K('Annots'), c.obj(keep)); else p.node.delete(K('Annots'));
  }
  if (fields && !pdf.getPages().some(p => p.node.Annots()?.asArray().some(r => String(c.lookup(r)?.get?.(K('Subtype'))) === '/Widget'))) pdf.catalog.delete(K('AcroForm'));
}
// Page setup: puts pages on sheets as the plan (setup.js) says.
export async function onSheets(bytes, sheets, o = {}) {
  const src = await loadLib(bytes), pdf = await PDFDocument.create(), all = src.getPages(), use = [...new Set(sheets.flatMap(s => s.cells.map(c => c.i)))].filter(i => all[i]?.node.Contents()), num = v => v instanceof PDFNumber ? v.asNumber() : 0;
  const box = i => { const p = all[i], m = p.getMediaBox(), c = p.getCropBox(), x0 = Math.max(m.x, c.x), y0 = Math.max(m.y, c.y), x1 = Math.min(m.x + m.width, c.x + c.width), y1 = Math.min(m.y + m.height, c.y + c.height); return x1 - x0 > 1 && y1 - y0 > 1 ? [x0, y0, x1, y1] : [m.x, m.y, m.x + m.width, m.y + m.height]; }, B = new Map(use.map(i => [i, box(i)]));
  const form = new Map(); { const l = await pdf.embedPages(use.map(i => all[i]), use.map(i => { const [left, bottom, right, top] = B.get(i); return { left, bottom, right, top }; }), use.map(() => [1, 0, 0, 1, 0, 0])); use.forEach((i, k) => form.set(i, l[k])); }
  const grey = o.grey && pdf.context.register(pdf.context.obj({ Type: 'ExtGState', BM: 'Saturation' })), op = (n, ...a) => L.PDFOperator.of(n, a.map(v => typeof v === 'number' ? PDFNumber.of(+v.toFixed(5)) : v));
  for (const s of sheets) {
    const pg = pdf.addPage([s.W, s.H]), out = []; out.push(op('q'), op('rg', 1, 1, 1), op('re', 0, 0, s.W, s.H), op('f'), op('Q')); for (const c of s.cells) {
      const [bx, by, bw, bh] = c.box, f = form.get(c.i); if (f) {
        const [x0, y0, x1, y1] = B.get(c.i), R = ((all[c.i].getRotation().angle % 360) + 360) % 360, side = R % 180, kx = c.w / (side ? y1 - y0 : x1 - x0), ky = c.h / (side ? x1 - x0 : y1 - y0), X = c.x, Y = s.H - c.y - c.h;
        // from the page's own corners to where it stands on the sheet, turned the way it is shown
        const M = R === 90 ? [0, -ky, kx, 0, X - y0 * kx, Y + x1 * ky] : R === 180 ? [-kx, 0, 0, -ky, X + x1 * kx, Y + y1 * ky] : R === 270 ? [0, ky, -kx, 0, X + y1 * kx, Y - x0 * ky] : [kx, 0, 0, ky, X - x0 * kx, Y - y0 * ky];
        out.push(op('q'), op('re', bx, s.H - by - bh, bw, bh), op('W'), op('n'), op('cm', ...M), op('Do', pg.node.newXObject('Pg', f.ref)), op('Q'));
      }
      if (o.line) { const x = Math.max(c.x, bx), y = Math.max(c.y, by), w = Math.min(c.x + c.w, bx + bw) - x, h = Math.min(c.y + c.h, by + bh) - y; out.push(op('q'), op('G', .45), op('w', .6), op('re', x + .3, s.H - y - h + .3, w - .6, h - .6), op('S'), op('Q')); }
    }
    if (grey) out.push(op('q'), op('gs', pg.node.newExtGState('Gs', grey)), op('g', .5), op('re', 0, 0, s.W, s.H), op('f'), op('Q')); pg.pushOperators(...out);
  }
  if (o.title) pdf.setTitle(o.title); await pdf.flush(); return saveLib(pdf);
}
