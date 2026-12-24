// Everything that happens when you touch the page: drawing, selecting, moving, typing, editing existing text.
import { S, $, $$, cfg, saveCfg, cur, bus, commit, changed, addAnnots, patchAnnots, delAnnots, getA, pageOf, geo, linesOf, drawAll, drawPage, Z, setZoom, toast, stamp, addSource, frame, busy, undo } from './state.js';
import { ap, inv, boxPt, corners, dist, boundsOf, moveBy, fitText, wrap, measure, recognise, isBox, clamp, cssFont, FONTS, LH, polyArea, uid, quadPoly, inPoly, hex } from './core.js';
import { quad, words } from './text.js';
import { cut, listImages } from './pdfio.js';
import * as host from './host.js';

const HPAL = ['#ffd84d', '#a5e887', '#8fd6ff', '#ffb0cf', '#ffbe78'];
const PAL = ['#17161f', '#e5261f', '#f2b824', '#00a573', '#1f6feb', '#8b3dff', '#ffffff'];
const DEF = { hl: { color: '#ffd84d' }, ul: { color: '#00a573' }, so: { color: '#e5261f' }, sq: { color: '#e5261f' }, note: { color: '#ffd84d' }, ink: { color: '#1f6feb', width: 2, opacity: 1 }, marker: { color: '#ffd84d', width: 12, opacity: .5 }, line: { color: '#e5261f', width: 2, opacity: 1 }, arrow: { color: '#e5261f', width: 2, opacity: 1 }, darrow: { color: '#e5261f', width: 2, opacity: 1 }, rect: { color: '#e5261f', width: 2, opacity: 1, fill: null }, ellipse: { color: '#e5261f', width: 2, opacity: 1, fill: null }, polygon: { color: '#e5261f', width: 2, opacity: 1, fill: null }, polyline: { color: '#e5261f', width: 2, opacity: 1 }, cloud: { color: '#e5261f', width: 1.5, opacity: 1, fill: null }, text: { color: '#17161f', size: 12, font: 'sans' }, callout: { color: '#17161f', size: 11, font: 'sans', border: '#e5261f', fill: '#ffffff' }, mdist: { color: '#8b3dff', width: 1.5, opacity: 1 }, mperi: { color: '#8b3dff', width: 1.5, opacity: 1 }, marea: { color: '#8b3dff', width: 1.5, opacity: 1, fill: null }, mark: { color: '#17161f' }, white: { color: '#ffffff' } };
export const style = t => ({ ...DEF[t], ...cfg.styles[t] });
const setStyle = (t, o) => { cfg.styles[t] = { ...cfg.styles[t], ...o }; saveCfg(); };
const DRAG = new Set(['rect', 'ellipse', 'cloud', 'white', 'redact', 'link', 'ftext', 'fmulti', 'fcheck', 'fdrop', 'crop', 'text']), LINE = new Set(['line', 'arrow', 'darrow', 'mdist', 'cal']), CLICK = new Set(['polygon', 'polyline', 'mperi', 'marea']), MARK = { hl: 'hl', ul: 'ul', so: 'so', sq: 'sq', rtext: 'redact' }, STICKY = new Set(['hl', 'ul', 'so', 'sq', 'rtext', 'redact', 'ink', 'marker', 'eraser', 'mdist', 'white', 'tick', 'cross', 'dot', 'etext', 'eimg', 'ftext', 'fcheck', 'select', 'polygon']);
export function setTool(t, place) { finishPoly(); endEdit(); S.tool = t; if (!['read', 'hand', 'select'].includes(t) && !place?.done) S.edit = true; S.place = place || null; if (t !== 'select') S.sel = []; S.live = null; document.body.dataset.tool = t; document.body.classList.toggle('draw', !['read', 'hand'].includes(t)); S.etext = null; if (t === 'etext') loadLines(); drawAll(); bus.strip(); props(); hideSel(); const h = { etext: 'Click a line of text to change it', eimg: 'Click a picture to lift it off the page', cal: 'Draw along something whose real length you know', polygon: 'Click each corner, then press Enter or click the first point', polyline: 'Click each point, then press Enter', mperi: 'Click each point, then press Enter', marea: 'Click each corner, then press Enter or click the first point', callout: 'Press where the callout points, then drag to where the text goes', crop: 'Drag over the part of the page to keep' }[t] || (place ? 'Click the page to place it' : ''); if (h) toast(h); }

/* pointers */
const view = $('#view'), P = new Map(); let act = null, down = null, polyPts = null, penSeen = false, panFrom = null, pinch = null;
const at = (e, el, g = geo(el._p)) => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * g.w, y = (e.clientY - r.top) / r.height * g.h; return ap(g.I, x, y); };
// box between two page points, upright on screen whatever the page's rotation
function boxOf(p, q, g) { const a = ap(g.M, ...p), b = ap(g.M, ...q), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]), c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; return { x: c[0] - w / 2, y: c[1] - h / 2, w, h, rot: g.R }; }
const boxAt = (p, w, h, g) => ({ x: p[0] - w / 2, y: p[1] - h / 2, w, h, rot: g.R });
export const centre = () => { const d = cur(), p = d.st.pages[d.page], g = geo(p); const el = $(`#pages .pg[data-p="${p.id}"]`), v = view.getBoundingClientRect(), r = el.getBoundingClientRect(); return { p, g, c: ap(g.I, clamp((v.left + v.width / 2 - r.left) / r.width * g.w, 40, g.w - 40), clamp((v.top + v.height / 2 - r.top) / r.height * g.h, 40, g.h - 40)) }; };

view.addEventListener('pointerdown', e => {
  hideSel(); if (e.target.closest('.flds>*,.ted')) return; P.set(e.pointerId, e); const el = e.target.closest('.pg'), id = e.target.closest('[data-id]')?.dataset.id, draw = document.body.classList.contains('draw');
  if (e.pointerType === 'pen') penSeen = true; if (S.editing) { endEdit(); if (S.tool !== 'text' && S.tool !== 'etext') return; }
  if (P.size === 2) { act = null; S.live = null; drawAll(); return; } if (P.size > 2) return;
  if (S.tool === 'hand' || e.button === 1 || (draw && e.pointerType === 'touch' && penSeen && !cfg.finger)) { if (e.pointerType !== 'touch' || draw) { panFrom = { x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop }; view.setPointerCapture(e.pointerId); if (e.button === 1) e.preventDefault(); } return; }
  if (e.button || !el) { if (S.sel.length && !el) { S.sel = []; drawAll(); props(); } return; }
  const g = geo(el._p), p = at(e, el, g), t = S.tool, pg = el._p.id, h = e.target.dataset.h; down = id && !h && !S.place ? { id, x: e.clientX, y: e.clientY } : null; if (t === 'select' && !S.edit && !id && !h) { S.sel = []; setTool('read'); return; }
  if (h) { act = { k: 'handle', h, a: getA(e.target.dataset.for), el, g, p }; cap(e); return; }
  if (t === 'read' || t === 'select') {
    if (id) { const a = getA(id); if (e.shiftKey || e.ctrlKey) S.sel = S.sel.includes(id) ? S.sel.filter(x => x !== id) : [...S.sel, id]; else if (!S.sel.includes(id)) S.sel = [id]; drawAll(); props(); bus.commentMark(id); if (a) act = { k: 'move', el, g, p, ids: S.sel.filter(i => !getA(i).quads) }; cap(e); }
    else { if (S.sel.length) { S.sel = []; drawAll(); props(); } if (t === 'select') { act = { k: 'lasso', el, g, p, q: p }; cap(e); } } return;
  }
  if (!draw) return; e.preventDefault(); cap(e);
  if (S.place) { place(p, pg, g); return; }
  if (MARK[t]) { act = { k: 'mark', el, g, p, t: MARK[t] }; ensureWords(el._p); return; }
  if (t === 'ink' || t === 'marker') { act = { k: 'ink', el, g, t, pts: [[...p, e.pressure || .5]], pen: e.pointerType === 'pen' }; return; }
  if (t === 'eraser') { act = { k: 'erase', el, g, map: {}, del: new Set() }; erase(p); return; }
  if (DRAG.has(t)) { act = { k: 'drag', el, g, p, q: p, t }; return; }
  if (LINE.has(t)) { act = { k: 'line', el, g, p, q: p, t }; return; }
  if (t === 'callout') { act = { k: 'line', el, g, p, q: p, t }; return; }
  if (CLICK.has(t)) { if (polyPts && polyPts.pg !== pg) finishPoly(); if (!polyPts) polyPts = { pg, t, pts: [p], el }; else if (polyPts.pts.length > 2 && dist(p, polyPts.pts[0]) < 9 / Z()) { finishPoly(true); return; } else polyPts.pts.push(p); showPoly(p); return; }
  if (t === 'note') { const [a] = addAnnots([{ type: 'note', page: pg, ...boxAt(p, 20, 20, g), ...style('note') }], true); setTool('select'); S.sel = [a.id]; drawAll(); bus.openComments(a.id); return; }
  if (['tick', 'cross', 'dot'].includes(t)) { addAnnots([{ type: 'mark', sym: t, page: pg, ...boxAt(p, 14, 14, g), ...style('mark') }]); return; }
  if (t === 'etext') { const i = e.target.dataset.l; if (i !== undefined) editLine(el._p, +i); return; }
  if (t === 'eimg') { liftImage(el._p, p); }
});
const cap = e => { try { view.setPointerCapture(e.pointerId); } catch { } };
view.addEventListener('pointermove', e => {
  if (P.has(e.pointerId)) P.set(e.pointerId, e); if (S.ruler) S.ruler.style.top = e.clientY + 'px';
  if (P.size === 2 && document.body.classList.contains('draw')) { const [a, b] = [...P.values()]; pinch = true; gesture([a.clientX, a.clientY], [b.clientX, b.clientY]); return; }
  if (panFrom) { view.scrollLeft = panFrom.l - (e.clientX - panFrom.x); view.scrollTop = panFrom.t - (e.clientY - panFrom.y); return; }
  if (polyPts && !act) { showPoly(at(e, polyPts.el)); return; } if (!act) return;
  const { el, g } = act; let p = at(e, el, g); const pg = el._p.id, only = () => drawPage(el);
  switch (act.k) {
    case 'move': { if (!act.ids.length) break; const dx = p[0] - act.p[0], dy = p[1] - act.p[1]; if (!act.on && Math.hypot(dx, dy) * Z() < 3) return; act.on = true; S.live = { map: Object.fromEntries(act.ids.map(i => [i, moveBy(getA(i), dx, dy)])) }; only(); break; }
    case 'handle': S.live = { map: { [act.a.id]: resize(act.a, act.h, p, act.p, e.shiftKey) } }; act.on = true; only(); break;
    case 'lasso': act.q = p; S.live = { boxes: { [pg]: `<path class="sbox" d="M${corners(boxOf(act.p, p, g)).map(c => c.join(' ')).join('L')}Z"/>` } }; only(); break;
    case 'ink': { for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const q = at(c, el, g), l = act.pts[act.pts.length - 1]; if (dist(q, l) * Z() > 1.2) act.pts.push([...q, c.pressure || .5]); } S.live = { add: [{ id: 'live', page: pg, type: act.t, paths: [act.pts], pressure: act.pen && act.t === 'ink', ...style(act.t) }] }; only(); break; }
    case 'erase': erase(p); break;
    case 'mark': { const q = act.lines && pickWords(act.lines, act.p, p); if (q) { act.quads = q; S.live = { add: [{ id: 'live', page: pg, type: act.t, quads: q, ...style(S.tool) }] }; only(); } break; }
    case 'drag': { act.q = p; const b = boxOf(act.p, p, g); if (e.shiftKey && act.t !== 'text') { const m = Math.max(b.w, b.h); Object.assign(b, { x: b.x + (b.w - m) / 2, y: b.y + (b.h - m) / 2, w: m, h: m }); } act.b = b; S.live = { add: [{ id: 'live', page: pg, ...dragAnn(act.t, b) }] }; only(); break; }
    case 'line': { if (e.shiftKey) { const a = Math.round(Math.atan2(p[1] - act.p[1], p[0] - act.p[0]) / (Math.PI / 4)) * Math.PI / 4, r = dist(p, act.p); p = [act.p[0] + Math.cos(a) * r, act.p[1] + Math.sin(a) * r]; } act.q = p; S.live = { add: [{ id: 'live', page: pg, ...lineAnn(act.t, act.p, p, g) }] }; only(); break; }
  }
});
const up = e => {
  P.delete(e.pointerId); if (P.size < 2 && pinch) { pinch = null; settle(); } if (panFrom) { panFrom = null; return; } const A = act; act = null; if (!A) return; const L = S.live; S.live = null; const pg = A.el._p.id, t = S.tool; const tapped = down && e.type === 'pointerup' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5 && getA(down.id) && down.id; down = null; if (tapped && ['mark', 'ink', 'drag', 'line'].includes(A.k)) { keepSel(tapped); return; } if (tapped && A.k === 'move' && e.pointerType === 'touch' && t === 'read') { setTool('select'); S.sel = [tapped]; drawAll(); props(); return; } if (e.type === 'pointercancel') { drawAll(); return; }
  switch (A.k) {
    case 'move': case 'handle': if (A.on && L?.map) patchAnnots(L.map); else drawAll(); break;
    case 'lasso': { const b = boundsOf(corners(boxOf(A.p, A.q, A.g))); S.sel = cur().st.annots.filter(a => a.page === pg && (c => c[0] > b[0] && c[1] > b[1] && c[2] < b[2] && c[3] < b[3])(boundsOf(isBox(a) ? corners(a) : a.pts || (a.paths || []).flat().concat((a.quads || []).flatMap(quadPoly))))).map(a => a.id); drawAll(); props(); break; }
    case 'ink': { const s = style(A.t); let a = { type: A.t, page: pg, paths: [A.pts], pressure: A.pen && A.t === 'ink', ...s }; if (cfg.smart && A.t === 'ink') { const r = recognise(A.pts); if (r) a = { page: pg, ...r, ...s, arrow: 'none' }; }
      const last = cur().st.annots.at(-1); if (a.paths && last?.type === A.t && last.page === pg && Date.now() - last.modified < 900 && last.color === a.color && last.width === a.width && last.opacity === a.opacity && !!last.pressure === !!a.pressure && A.t === 'ink') patchAnnots({ [last.id]: { paths: [...last.paths, A.pts] } }, true); else addAnnots([a]); break; }
    case 'erase': if (A.del.size || Object.keys(A.map).length) commit({ annots: cur().st.annots.filter(a => !A.del.has(a.id)).map(a => A.map[a.id] || a) }); else drawAll(); break;
    case 'mark': if (A.quads) addAnnots([{ type: A.t, page: pg, quads: A.quads, ...style(t), ...(A.t === 'redact' ? { color: '#000000' } : {}), quote: A.text }]); else drawAll(); break;
    case 'drag': {
      if (t === 'text') { const b = A.b, wide = b && b.w * Z() > 30, s = style('text'), h = s.size * LH + 6; const [a] = [{ type: 'text', page: pg, text: '', ...s, ...(wide ? { ...b, auto: false } : { ...boxAt(A.p, 40, h, A.g), auto: true }), content: S.mode === 'edit' }]; if (!wide) { const o = boxPt(a, 0, a.h / 2); a.x += A.p[0] - o[0]; a.y += A.p[1] - o[1]; } typeNew(a); return; }
      let b = A.b; if (!b || b.w * Z() < 5 || b.h * Z() < 5) { if (t === 'fcheck') b = boxAt(A.p, 14, 14, A.g); else if (/^f/.test(t)) b = boxAt(A.p, 150, 22, A.g); else { drawAll(); return; } }
      if (t === 'crop') { bus.crop(b, pg); return; } const n = dragAnn(t, b); if (t === 'link') { bus.askLink().then(l => l ? (addAnnots([{ ...n, page: pg, ...l }], true), setTool('select')) : drawAll()); return; }
      const [a] = addAnnots([{ page: pg, ...n }], !STICKY.has(t)); if (n.type === 'field') bus.field?.(a); if (!STICKY.has(t)) keepSel(a.id); break; }
    case 'line': { if (dist(A.p, A.q) * Z() < 6) { drawAll(); return; } if (t === 'cal') { drawAll(); bus.calibrate(dist(A.p, A.q)); return; } const n = { page: pg, ...lineAnn(t, A.p, A.q, A.g) }; if (t === 'callout') { typeNew({ ...n, text: '' }); return; } const [a] = addAnnots([n], !STICKY.has(t)); if (!STICKY.has(t)) keepSel(a.id); break; }
  }
};
const keepSel = id => { S.tool = 'select'; document.body.dataset.tool = 'select'; S.sel = [id]; drawAll(); bus.strip(); props(); };
view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
function dragAnn(t, b) { if (/^f(text|multi|check|drop)$/.test(t)) { const n = cur().st.annots.filter(a => a.type === 'field').length + 1, k = t.slice(1); return { type: 'field', ftype: k, name: { text: 'Text', multi: 'Notes', check: 'Check', drop: 'Choice' }[k] + ' ' + n, color: '#1f6feb', ...b }; } if (t === 'text') return { type: 'rect', color: '#1f6feb', width: .7, dash: true, ...b }; if (t === 'crop') return { type: 'rect', color: '#ff5233', width: 1.5, dash: true, ...b }; if (t === 'redact') return { type: 'redact', color: '#000000', ...b }; if (t === 'white') return { type: 'white', content: true, ...style('white'), ...b }; return { type: t, ...style(t), ...b }; }
function lineAnn(t, p, q, g) { if (t === 'callout') { const s = style('callout'), b = boxAt(q, 130, s.size * LH * 2 + 8, g); return { type: 'callout', ...s, pad: 5, ...b, minh: s.size * LH + 10, tip: p, text: ' ' }; } const m = t === 'mdist' || t === 'cal'; return { type: m ? 'measure' : 'line', ...(m ? { kind: 'dist', scale: cfg.scale, unit: cfg.unit } : { arrow: { line: 'none', arrow: 'end', darrow: 'both' }[t] }), pts: [p, q], ...style(t === 'cal' ? 'mdist' : t) }; }
const polyAnn = (t, pts, g) => t === 'mperi' || t === 'marea' ? { type: 'measure', kind: t === 'marea' ? 'area' : 'dist', scale: cfg.scale, unit: cfg.unit, rot: g.R, pts, ...style(t) } : { type: t, pts, ...style(t) };
function showPoly(p) { S.live = { add: [{ id: 'live', page: polyPts.pg, ...polyAnn(polyPts.t, [...polyPts.pts, p], geo(polyPts.el._p)) }] }; drawPage(polyPts.el); }
export function finishPoly() { if (!polyPts) return; const q = polyPts; polyPts = null; S.live = null; const pts = q.pts.filter((p, i) => !i || dist(p, q.pts[i - 1]) > .5); if (pts.length > 1) addAnnots([{ page: q.pg, ...polyAnn(q.t, pts, geo(q.el._p)) }]); else drawAll(); }
view.addEventListener('dblclick', e => { if (polyPts) { finishPoly(); return; } const id = e.target.closest('[data-id]')?.dataset.id, a = id && getA(id); if (!a) return; if (a.type === 'text' || a.type === 'callout') { S.sel = [id]; edit(a); } else if (a.type === 'field') bus.field(a); else if (a.type === 'link') bus.askLink(a).then(l => l && patchAnnots({ [id]: l })); else bus.openComments(id); });
function resize(a, h, p, p0, shift) {
  if (h[0] === 'p') { const pts = [...a.pts]; pts[+h.slice(1)] = p; return { ...a, pts }; } if (h === 'tip') return { ...a, tip: p };
  const f = frame(a), c = [f.x + f.w / 2, f.y + f.h / 2]; if (h === 'rot') { let r = Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI - 90; const g = Math.round(r / (shift ? 15 : 90)) * (shift ? 15 : 90); if (shift || Math.abs(r - g) < 4) r = g; return { ...a, rot: (r + 360) % 360 }; }
  const t = (f.rot || 0) * Math.PI / 180, dx = p[0] - c[0], dy = p[1] - c[1], u = dx * Math.cos(t) + dy * Math.sin(t) + f.w / 2, v = f.h / 2 - (-dx * Math.sin(t) + dy * Math.cos(t)); let l = 0, tp = 0, r = f.w, b = f.h; const m = 6;
  if (h.includes('w')) l = Math.min(u, r - m); if (h.includes('e')) r = Math.max(u, l + m); if (h.includes('n')) tp = Math.min(v, b - m); if (h.includes('s')) b = Math.max(v, tp + m);
  if ((['img', 'stamp', 'mark'].includes(a.type) || shift) && h.length === 2) { const k = Math.max((r - l) / f.w, (b - tp) / f.h); if (h.includes('w')) l = r - f.w * k; else r = l + f.w * k; if (h.includes('n')) tp = b - f.h * k; else b = tp + f.h * k; }
  const nc = boxPt(f, (l + r) / 2, (tp + b) / 2), w = r - l, H = b - tp, n = { x: nc[0] - w / 2, y: nc[1] - H / 2, w, h: H };
  if (a.paths) { const sx = w / f.w, sy = H / f.h; return { ...a, paths: a.paths.map(s => s.map(q => [n.x + (q[0] - f.x) * sx, n.y + (q[1] - f.y) * sy, ...q.slice(2)])) }; }
  if (a.type === 'text' || a.type === 'callout') return { ...a, ...n, auto: false, minh: H, ...(b => ({ x: b.x, y: b.y, h: b.h }))(fitText({ ...a, ...n, auto: false, minh: H })) }; return { ...a, ...n };
}
async function ensureWords(p) { const l = await linesOf(p); if (act?.k === 'mark') act.lines = l; }
function pickWords(lines, a, b) {
  const ws = lines._w ||= words(lines); if (!ws.length) return null; const near = p => { let best = 0, d = 1e9; ws.forEach((w, i) => { const l = lines[w.li], dx = p[0] - l.o[0], dy = p[1] - l.o[1], x = dx * l.u[0] + dy * l.u[1], y = -dx * l.u[1] + dy * l.u[0] - l.size * .3, x0 = l.xs[w.i], x1 = l.xe[w.j - 1], ex = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, ey = Math.max(0, Math.abs(y) - l.size * .5), k = ex + ey * 6; if (k < d) { d = k; best = i; } }); return [best, d]; };
  let [i, di] = near(a), [j] = near(b); if (di > 60) return null; if (i > j) [i, j] = [j, i]; const by = {}; for (let k = i; k <= j; k++) { const w = ws[k]; (by[w.li] ||= [w.i, w.j])[1] = w.j; } if (act) act.text = ws.slice(i, j + 1).map(w => w.str).join(' ').slice(0, 2000); return Object.entries(by).map(([l, r]) => quad(lines[l], r[0], r[1]));
}
function erase(p) {
  const pg = act.el._p.id, r = 7 / Z() * 1.4; for (const a0 of cur().st.annots) { if (a0.page !== pg || a0.type === 'field' || act.del.has(a0.id)) continue; const a = act.map[a0.id] || a0;
    if (a.paths) { let hit = false; const out = []; for (const s of a.paths) { let run = []; for (let i = 0; i < s.length; i++) { const near = dist(s[i], p) < r + a.width / 2 || (i && segDist(p, s[i - 1], s[i]) < r * .6 + a.width / 2); if (near) { hit = true; if (run.length > 1) out.push(run); run = []; } else run.push(s[i]); } if (run.length > 1 || (run.length && s.length === 1)) out.push(run); } if (hit) { if (out.length) act.map[a.id] = { ...a, paths: out, modified: Date.now() }; else { act.del.add(a.id); delete act.map[a.id]; } } }
    else if (a.quads ? a.quads.some(q => inPoly(p, quadPoly(q))) : a.pts ? a.pts.some((q, i) => i && segDist(p, a.pts[i - 1], q) < r) : isBox(a) && !a.content && inPoly(p, corners(a)) && !['rect', 'ellipse', 'cloud'].includes(a.type) || (isBox(a) && ['rect', 'ellipse', 'cloud'].includes(a.type) && corners(a).some((c, i, l) => segDist(p, c, l[(i + 1) % 4]) < r))) act.del.add(a.id); }
  const map = { ...act.map }; for (const i of act.del) map[i] = { ...getA(i), type: 'gone', page: null }; S.live = { map }; drawPage(act.el);
}
const segDist = (p, a, b) => { const l = dist(a, b) ** 2 || 1e-9, t = clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l, 0, 1); return dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); };
function place(p, pg, g) { const o = S.place, keep = o.keep, b = boxAt(p, o.w, o.h, g); if (o.done) { setTool('read'); o.done({ page: pg, ...b }); return; } const { keep: _, ...r } = o; const [a] = addAnnots([{ ...r, page: pg, ...b }], !keep); if (!keep) { S.place = null; keepSel(a.id); } }

/* touch pinch while reading, and wheel zoom */
// While two fingers move, the pages are only scaled as a picture. The real layout happens once, when the fingers lift.
let G = null; const sheet = $('#pages');
function gesture(a, b, kFixed) {
  const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (!G) { const r = sheet.getBoundingClientRect(); G = { d, c0: c, o: [c[0] - r.left, c[1] - r.top], k: 1, c, z: S.zoom }; sheet.style.transformOrigin = `${G.o[0]}px ${G.o[1]}px`; sheet.style.willChange = 'transform'; document.body.classList.add('pinching'); hideSel(); $('#props').hidden = true; }
  G.k = clamp(kFixed || d / G.d, .1 / G.z, 8 / G.z); G.c = c; if (!G.f) G.f = requestAnimationFrame(() => { if (!G) return; G.f = 0; sheet.style.transform = `translate3d(${G.c[0] - G.c0[0]}px,${G.c[1] - G.c0[1]}px,0) scale(${G.k})`; });
}
function settle() { const g = G; if (!g) return; cancelAnimationFrame(g.f); G = null; sheet.style.transform = sheet.style.willChange = sheet.style.transformOrigin = ''; document.body.classList.remove('pinching'); if (Math.abs(g.k - 1) > .015) setZoom(g.z * g.k, g.c0); view.scrollLeft -= g.c[0] - g.c0[0]; view.scrollTop -= g.c[1] - g.c0[1]; props(); }
view.addEventListener('touchmove', e => { if (e.touches.length !== 2 || document.body.classList.contains('draw')) return; e.preventDefault(); const [a, b] = e.touches; gesture([a.clientX, a.clientY], [b.clientX, b.clientY]); }, { passive: false }); for (const n of ['touchend', 'touchcancel']) view.addEventListener(n, e => { if (e.touches.length < 2 && !pinch) settle(); });
// Double tap: closer, and back to the full width.
let tap = null; view.addEventListener('touchend', e => { if (S.tool !== 'read' || e.touches.length || e.changedTouches.length !== 1) { tap = null; return; } const t = e.changedTouches[0], now = Date.now(); if (tap && now - tap.t < 300 && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 26) { e.preventDefault(); tap = null; S.fit ? setZoom(S.zoom * 2, [t.clientX, t.clientY]) : bus.fit(); } else tap = { t: now, x: t.clientX, y: t.clientY }; });
let wt; view.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const c = [e.clientX, e.clientY], k = (G?.k || 1) * Math.exp(-clamp(e.deltaY, -60, 60) / 260); gesture(c, c, k); clearTimeout(wt); wt = setTimeout(settle, 140); }, { passive: false });

/* typing on the page */
let ed = null;
function typeNew(a) { const n = stamp(a); if (n.auto === undefined) n.auto = false; edit(n, true); }
export function edit(a, fresh, before) {
  endEdit(); const el = $(`#pages .pg[data-p="${a.page}"]`); if (!el) return; S.editing = a.id; S.sel = [a.id]; const t = document.createElement('textarea'); t.className = 'ted'; t.value = a.text === ' ' ? '' : a.text; t.spellcheck = true; t.dir = 'auto'; ed = { a: { ...a }, t, el, fresh, before, orig: a.text }; el.append(t); fitEd(); drawAll(); props(); t.oninput = fitEd; t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); endEdit(); } }; setTimeout(() => { t.focus(); if (!fresh || before) t.select(); }); setTimeout(() => t.onblur = e => { if (!e.relatedTarget?.closest?.('#props,dialog') && !document.activeElement?.closest?.('#props,dialog')) endEdit(); }, 60);
}
function fitEd() { const { t, el } = ed, z = Z(), g = geo(el._p); ed.a = fitText({ ...ed.a, text: t.value }); const a = ed.a, c = ap(g.M, a.x + a.w / 2, a.y + a.h / 2), w = Math.max(a.w, 24) + (a.auto ? a.size : 0); t.style.cssText = `left:${(c[0] - a.w / 2) * z - 1.5}px;top:${(c[1] - a.h / 2) * z - 1.5}px;width:${w * z + 3}px;height:${a.h * z + 3}px;padding:${(a.pad ?? 3) * z}px;font:${cssFont(a, a.size * z)};line-height:${LH};color:${a.color};text-align:${a.align || 'start'};transform-origin:${a.w / 2 * z}px ${a.h / 2 * z}px;transform:rotate(${g.R - (a.rot || 0)}deg);${a.auto ? 'white-space:pre;' : ''}${a.fill ? `background:${a.fill};` : a.color === '#ffffff' ? 'background:#444c;' : ''}`; }
export function endEdit() {
  if (!ed) return; const e = ed; ed = null; e.t.onblur = null; const v = e.t.value; e.t.remove(); S.editing = null; const d = cur(); if (!d) return;
  if (e.before) { // editing text that was already in the file
    if (v === e.orig && !e.restyled) { const now = d.st; d.st = e.before; d.dirty = e.was; changedQuiet(d, now); S.sel = []; } else { const now = d.st; d.undo.push(e.before); d.redo = []; d.st = { ...now, annots: v.trim() ? [...now.annots, { ...e.a, text: v }] : now.annots }; S.sel = []; changed(d, { ...now, pages: null }); } if (S.tool === 'etext') loadLines(); return; }
  if (!v.trim()) { S.sel = []; if (e.fresh) drawAll(); else delAnnots([e.a.id]); }
  else if (e.fresh) commit({ annots: [...d.st.annots, { ...e.a, text: v }] }); else if (v !== e.orig || e.restyled) patchAnnots({ [e.a.id]: { ...e.a, text: v } }); else drawAll();
  if (e.fresh && S.tool !== 'etext') { S.tool = 'select'; document.body.dataset.tool = 'select'; bus.strip(); } props();
}
function changedQuiet(d, old) { d.dirty = true; changed(d, { ...old, pages: null }); }

/* editing the text that is already in the file */
export async function loadLines() { const d = cur(); if (!d) return; S.etext = {}; const el = $$('#pages .pg').filter(e => e._near); for (const e of el) { const l = await linesOf(e._p); if (S.tool !== 'etext' || !S.etext) return; S.etext[e._p.id] = l.map(x => quad(x)); drawPage(e); } }
bus.scrolled = () => { clearTimeout(loadLines.t); if (S.tool === 'etext') loadLines.t = setTimeout(loadLines, 200); };
export async function inkOf(q, g) { // the paper and ink colours of a piece of text, sampled from a sharp close-up
  const b = boundsOf(quadPoly(q)), k = clamp(1600 / Math.max(b[2] - b[0], b[3] - b[1], 1), 1, 6), v = g.pg.getViewport({ scale: k, rotation: 0 }), r = v.convertToViewportRectangle(b), x0 = Math.min(r[0], r[2]), y0 = Math.min(r[1], r[3]), c = document.createElement('canvas'), w = c.width = Math.max(1, Math.ceil(Math.abs(r[2] - r[0]))), h = c.height = Math.max(1, Math.ceil(Math.abs(r[3] - r[1]))), x = 0, y = 0;
  await g.pg.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: g.pg.getViewport({ scale: k, rotation: 0, offsetX: -x0, offsetY: -y0 }), annotationMode: 0 }).promise;
  const D = c.getContext('2d').getImageData(x, y, w, h).data, n = {}; for (let i = 0; i < D.length; i += 4) { const s = (D[i] >> 3) << 10 | (D[i + 1] >> 3) << 5 | D[i + 2] >> 3; (n[s] ||= [0, 0, 0, 0]); n[s][0]++; n[s][1] += D[i]; n[s][2] += D[i + 1]; n[s][3] += D[i + 2]; }
  const l = Object.values(n).map(v => [v[0], v[1] / v[0], v[2] / v[0], v[3] / v[0]]).sort((a, b) => b[0] - a[0]), bg = l[0], far = v => Math.hypot(v[1] - bg[1], v[2] - bg[2], v[3] - bg[3]), m = Math.max(...l.map(far)), ink = l.filter(v => far(v) > m * .8).sort((a, b) => b[0] - a[0])[0] || [0, 0, 0, 0]; const H = v => hex(v.slice(1).map(c => c / 255)); return [H(bg), H(ink)];
}
export function fontOf(pg, l) { let n = ''; try { n = pg.commonObjs.get(l.font)?.name || ''; } catch { } return { font: /cour|mono|consol/i.test(n) || l.fam === 'monospace' ? 'mono' : /arial|helv|calib|sans|segoe|verdana|roboto|inter/i.test(n) ? 'sans' : /times|serif|georgia|garamond|roman|cambria|book|minion|cmr/i.test(n) || l.fam === 'serif' ? 'serif' : 'sans', bold: /bold|black|heavy|semibold|demi/i.test(n), italic: /ital|obli/i.test(n) }; }
export function lineBox(l, pg) { // a text box lying exactly over a line of page text
  const a = { type: 'text', text: l.str, size: +l.size.toFixed(2), pad: 0, auto: true, content: true, ...fontOf(pg, l) }, k = measure(l.str, a, a.size); if (k && Math.abs(k / l.w - 1) < .35) a.stretch = 1; a.w = Math.max(l.w, k) + 1; a.h = a.size * LH; const rot = (Math.atan2(l.u[1], l.u[0]) * 180 / Math.PI + 360) % 360; a.rot = Math.round(rot * 100) / 100; const f = { ...a, x: 0, y: 0 }, o = boxPt(f, 0, a.size * .92); a.x = l.o[0] - o[0]; a.y = l.o[1] - o[1]; return a;
}
export async function swapSource(jobs) { // jobs: [{p, polys?, img?}] cuts from the source files; returns the new page list
  const d = cur(), by = {}, out = {}; let removed = 0; for (const j of jobs) (by[j.p.sid] ||= []).push({ ...j, idx: j.p.idx }); for (const sid in by) { const r = await cut(d.src[sid].bytes, by[sid]); removed += r.removed; if (r.removed) out[sid] = await addSource(d, r.bytes); } return { removed, st: { ...d.st, primary: out[d.st.primary] || d.st.primary, pages: d.st.pages.map(p => out[p.sid] ? { ...p, sid: out[p.sid] } : p) } };
}
async function editLine(p, i) {
  const d = cur(), g = geo(p), lines = await linesOf(p), l = lines[i]; if (l?.ann) { edit(getA(l.ann)); return; } const [bg, ink] = await inkOf(quad(l), g), a = stamp({ ...lineBox(l, g.pg), page: p.id, color: ink }), was = d.dirty;
  const r = await busy('Opening this line for editing', () => swapSource([{ p, polys: [quadPoly(quad(l, 0, l.str.length, .8, .15))] }])); if (!r) return; const before = d.st; let st = r.st;
  if (!r.removed) { const q = boundsOf(quadPoly(quad(l))); st = { ...st, annots: [...st.annots, stamp({ type: 'white', content: true, page: p.id, color: bg, x: q[0] - 1, y: q[1], w: q[2] - q[0] + 2, h: q[3] - q[1], rot: 0 })] }; toast('This text is part of a picture or special font, so it is being covered, not removed. Use Redact for anything secret.'); }
  d.st = st; S.etext = null; bus.relayout(); edit(a, true, before); if (ed) ed.was = was;
}
async function liftImage(p, pt) {
  const d = cur(), g = geo(p), l = await listImages(d.src[p.sid].bytes, p.idx), hit = l.filter(i => inPoly(pt, i.poly)).pop(); if (!hit) { toast('No picture found there. Drawings made of lines cannot be lifted.'); return; }
  await busy('Lifting the picture', async () => { const b = boundsOf(hit.poly), s = clamp(1800 / Math.max(b[2] - b[0], b[3] - b[1]), 1, 4), v = g.pg.getViewport({ scale: s, rotation: 0 }), c = document.createElement('canvas'), q = v.convertToViewportRectangle(b), x = Math.min(q[0], q[2]), y = Math.min(q[1], q[3]); c.width = Math.max(1, Math.abs(q[2] - q[0])); c.height = Math.max(1, Math.abs(q[3] - q[1])); await g.pg.render({ canvasContext: c.getContext('2d'), viewport: g.pg.getViewport({ scale: s, rotation: 0, offsetX: -x, offsetY: -y }), annotationMode: 0 }).promise; const id = uid(); d.imgs[id] = c.toDataURL('image/jpeg', .92); const r = await swapSource([{ p, img: hit.n }]); if (!r.removed) throw new Error('that picture is locked inside the page'); const a = stamp({ type: 'img', img: id, content: true, page: p.id, x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1], rot: 0, color: '#000000' }); commit({ ...r.st, annots: [...r.st.annots, a] }); keepSel(a.id); toast('Now you can move, resize or delete it'); });
}

/* properties of the current tool or selection */
const ic = (...a) => bus.icon(...a);
const targetStyle = () => { const a = S.editing ? ed?.a : S.sel.length ? getA(S.sel[0]) : null; if (a) return [a, a.type]; const t = S.tool; return DEF[t] ? [style(t), t] : [null]; };
export function props() {
  const box = $('#props'), [s, t] = targetStyle(); const sel = S.sel.length && !S.editing, txt = t === 'text' || t === 'callout', phone = innerWidth < 760; let o = bus.group(); box.classList.toggle('acts2', !!(sel && phone && !S.more));
  if (sel && phone && !S.more) { const b = (k, i, l) => `<button data-do="${k}">${ic(i)}<span>${l}</span></button>`, one = S.sel.length === 1; box.innerHTML = (one && txt ? b('type', 'etext', 'Edit') : '') + (s?.color && !['redact', 'field', 'link', 'img'].includes(t) ? b('more', 'palette', 'Style') : '') + (one ? b('note', 'note', 'Comment') : '') + b('dup', 'dup', 'Copy') + b('del', 'trash', 'Delete'); box.hidden = S.mode === 'pages'; placeProps(); return; }
  if (s && s.color && !['redact', 'field', 'link', 'img'].includes(t)) o += `<span class="sws">${(['hl', 'marker'].includes(t) ? HPAL : innerWidth < 760 ? PAL.slice(0, 5) : PAL).map(c => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="Colour ${c}" aria-pressed="${s.color.toLowerCase() === c}"></button>`).join('')}<input type="color" id="pcol" value="${s.color}" aria-label="Any colour"></span>`;
  const shape = s && s.width !== undefined, fillable = s && ['rect', 'ellipse', 'polygon', 'cloud', 'marea', 'measure', 'text', 'callout'].includes(t) && !(t === 'measure' && s.kind !== 'area');
  if (shape) o += `<label title="Thickness">${ic('weight')}<input type="range" id="pw" min=".5" max="${t === 'marker' ? 30 : 14}" step=".5" value="${s.width}" aria-label="Thickness"></label>`;
  if (fillable) o += `<label title="Fill"><input type="checkbox" id="pf" ${s.fill ? 'checked' : ''}>Fill<input type="color" id="pfc" value="${s.fill || '#fff2a8'}" aria-label="Fill colour" ${s.fill ? '' : 'hidden'}></label>`;
  if (txt) o += `<select id="pfont" aria-label="Font">${[['sans', 'Sans (Arial)'], ['serif', 'Serif (Times)'], ['mono', 'Mono (Courier)']].map(([v, n]) => `<option value="${v}" ${s.font === v ? 'selected' : ''}>${n}</option>`).join('')}</select><label>Size<input type="number" id="ps" min="4" max="200" step="1" value="${Math.round(s.size * 10) / 10}" style="width:66px;padding:3px 6px"></label><button data-x="bold" aria-pressed="${!!s.bold}" title="Bold"><b>B</b></button><button data-x="italic" aria-pressed="${!!s.italic}" title="Italic"><i>I</i></button>${['left', 'center', 'right'].map(v => `<button data-al="${v}" aria-pressed="${(s.align || 'left') === v}" title="Align ${v}">${ic('al' + v[0])}</button>`).join('')}`;
  if (t === 'line' && sel) o += `<label>Ends<select id="parr">${[['none', 'Plain'], ['end', 'Arrow'], ['both', 'Both ends']].map(([v, n]) => `<option value="${v}" ${s.arrow === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  if (['mdist', 'mperi', 'marea', 'cal'].includes(t) || S.tool === 'cal') o += `<button data-do="scale">${ic('measure')}Set scale</button><span>1 pt = ${+cfg.scale.toPrecision(3)} ${cfg.unit}</span>`;
  if (S.tool === 'ink') o += `<label><input type="checkbox" id="psmart" ${cfg.smart ? 'checked' : ''}>Tidy my shapes</label>`; if (['ink', 'marker', 'eraser'].includes(S.tool) && navigator.maxTouchPoints) o += `<label><input type="checkbox" id="pfing" ${cfg.finger ? 'checked' : ''}>Draw with finger too</label>`;
  const extra = shape || sel; if (extra && (S.more || (phone && sel))) { if (s && s.opacity !== undefined) o += `<label title="Opacity">${ic('water')}<input type="range" id="po" min=".1" max="1" step=".05" value="${s.opacity}" aria-label="Opacity"></label>`; if (shape && !['marker', 'ink'].includes(t)) o += `<label><input type="checkbox" id="pd" ${s.dash ? 'checked' : ''}>Dashed</label>`; if (sel) o += `<span class="g"><button data-do="front" title="Bring to front" aria-label="Bring to front">${ic('front')}</button><button data-do="back" title="Send to back" aria-label="Send to back">${ic('back')}</button></span>`; }
  if (extra) o += `<button data-do="more" title="More options" aria-label="More options" aria-pressed="${!!S.more}">${ic('more')}</button>`;
  if (sel) o += `<span class="g">${txt && S.sel.length === 1 ? `<button data-do="type" title="Edit the text (double-click)" aria-label="Edit the text">${ic('etext')}</button>` : ''}<button data-do="dup" title="Duplicate (Ctrl+D)" aria-label="Duplicate">${ic('dup')}</button><button data-do="note" title="Comment" aria-label="Comment">${ic('note')}</button><button data-do="del" title="Delete (Del)" aria-label="Delete">${ic('trash')}</button></span>`;
  if (polyPts) o += '<button data-do="fin">Finish shape</button>'; if (['redact', 'rtext'].includes(S.tool) || (cur()?.st.annots.some(a => a.type === 'redact') && S.sel.some(i => getA(i)?.type === 'redact'))) o += '<button class="pri" data-do="apply">Apply redactions</button>'; box.innerHTML = o; box.hidden = !o || !cur() || S.mode === 'pages'; placeProps();
}
// The options sit beside the selected item, or just above the toolbar while a tool is in use.
export function placeProps() {
  const box = $('#props'), st = $('#stage'); if (box.hidden) return; if (innerWidth < 760) box.style.left = '0px'; const R = st.getBoundingClientRect(), phone = innerWidth < 760, w = box.offsetWidth, h = box.offsetHeight, bar = (S.edit || S.mode === 'pages' ? $('#strip') : $('#vbar')).offsetHeight + (phone ? 8 : 26), id = S.editing || S.sel[0], a = id && (S.editing ? ed?.a : S.live?.map?.[id] || getA(id)), el = a && $(`#pages .pg[data-p="${a.page}"]`); let x = (R.width - w) / 2, y = R.height - bar - h - 8;
  if (el && !phone) { const g = geo(el._p), r = el.getBoundingClientRect(), z = Z(), b = boundsOf((isBox(a) ? corners(a) : a.paths ? a.paths.flat() : a.quads ? a.quads.flatMap(quadPoly) : a.pts).map(p => ap(g.M, p[0], p[1]))).map(v => v * z), top = r.top - R.top + b[1], bot = r.top - R.top + b[3], mid = r.left - R.left + (b[0] + b[2]) / 2; const above = top - h - (isBox(a) && !S.editing ? 40 : 14), below = bot + 16; if (bot > 0 && top < R.height - bar) { y = above > 8 ? above : below < R.height - bar - h ? below : y; x = mid - w / 2; } }
  box.style.left = clamp(x, 10, Math.max(10, R.width - w - 10)) + 'px'; box.style.top = clamp(y, 8, R.height - h - 8) + 'px';
}
bus.placeProps = placeProps;
function apply(k, live) {
  if (S.editing && ed) { ed.a = { ...ed.a, ...k }; ed.restyled = true; if (k.size && ed.a.type === 'callout') ed.a.minh = 0; fitEd(); if (!live) { setStyle(ed.a.type, k); props(); ed.t.focus(); } return; }
  if (S.sel.length) { const map = Object.fromEntries(S.sel.map(i => { let a = { ...getA(i), ...k }; if (a.type === 'text' || a.type === 'callout') a = fitText(a); return [i, a]; })); if (live) { S.live = { map }; drawAll(); } else { S.live = null; patchAnnots(map); props(); } } else { setStyle(S.tool, k); if (!live) props(); }
}
$('#props').addEventListener('pointerdown', e => { if (S.editing && !e.target.closest('input,select')) e.preventDefault(); });
$('#props').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.cmd) { bus.run(d.cmd); return; } if (d.c) apply({ color: d.c }); if (d.x) apply({ [d.x]: b.getAttribute('aria-pressed') !== 'true' }); if (d.al) apply({ align: d.al }); if (d.do) act2[d.do](); });
for (const [ev, live] of [['input', true], ['change', false]]) $('#props').addEventListener(ev, e => { const t = e.target, v = t.value, m = { pcol: () => ({ color: v }), pw: () => ({ width: +v }), po: () => ({ opacity: +v }), pf: () => ({ fill: t.checked ? $('#pfc').value : null }), pfc: () => ({ fill: v }), pd: () => ({ dash: t.checked }), pfont: () => ({ font: v }), ps: () => ({ size: clamp(+v || 12, 4, 200) }), parr: () => ({ arrow: v }) }[t.id]; if (m) apply(m(), live); else if (!live && t.id === 'psmart') { cfg.smart = t.checked; saveCfg(); } else if (!live && t.id === 'pfing') { cfg.finger = t.checked; saveCfg(); } });
export const act2 = {
  apply() { bus.apply(); }, type() { const a = getA(S.sel[0]); if (a) edit(a); }, more() { S.more = !S.more; props(); },
  del() { if (S.sel.length) { delAnnots(S.sel); props(); } }, dup() { const l = S.sel.map(getA).filter(Boolean).map(a => { const b = moveBy(a, 12, -12); return { ...b, id: uid() }; }); if (l.length) { S.sel = l.map(a => a.id); commit({ annots: [...cur().st.annots, ...l] }); props(); } },
  front() { const a = cur().st.annots; commit({ annots: [...a.filter(x => !S.sel.includes(x.id)), ...a.filter(x => S.sel.includes(x.id))] }); }, back() { const a = cur().st.annots; commit({ annots: [...a.filter(x => S.sel.includes(x.id)), ...a.filter(x => !S.sel.includes(x.id))] }); },
  note() { bus.openComments(S.sel[0]); }, fin() { finishPoly(); props(); }, scale() { bus.scale(); }
};
let clip = []; export const copySel = () => { clip = S.sel.map(getA); return clip.length; }; export function pasteSel() { if (!clip.length) return false; const { p } = centre(); clip = clip.map(a => moveBy(a, 12, -12)); const l = clip.map(a => ({ ...a, id: uid(), page: p.id })); for (const d of S.docs) for (const a of l) if (a.img && d.imgs[a.img]) cur().imgs[a.img] = d.imgs[a.img]; S.sel = l.map(a => a.id); commit({ annots: [...cur().st.annots, ...l] }); props(); return true; }
export const nudge = (dx, dy) => { const ids = S.sel.filter(i => !getA(i).quads); if (!ids.length) return; const g = geo(pageOf(getA(ids[0]).page)), [x0, y0] = ap(g.I, 0, 0), [x1, y1] = ap(g.I, dx, dy); patchAnnots(Object.fromEntries(ids.map(i => [i, moveBy(getA(i), x1 - x0, y1 - y0)])), true); };

/* menu that appears over selected text */
const sm = $('#selmenu'); export const hideSel = () => sm.hidden = true;
export function selQuads() { const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return null; const r = s.getRangeAt(0), out = {}; for (const el of $$('#pages .pg')) { const t = el.querySelector('.textLayer'); if (!t || !r.intersectsNode(t)) continue; const g = geo(el._p), R = el.getBoundingClientRect(), qs = []; for (const sp of t.querySelectorAll('span')) { if (!r.intersectsNode(sp) || !sp.firstChild || sp.firstChild.nodeType !== 3) continue; const q = document.createRange(); q.selectNodeContents(sp); if (sp.contains(r.startContainer)) q.setStart(r.startContainer, r.startOffset); if (sp.contains(r.endContainer)) q.setEnd(r.endContainer, r.endOffset); const b = q.getBoundingClientRect(); if (b.width < 1) continue; const k = R.width / g.w, c = (x, y) => ap(g.I, (x - R.left) / k, (y - R.top) / k), m = b.height * .02; qs.push([...c(b.left, b.top + m), ...c(b.right, b.top + m), ...c(b.left, b.bottom), ...c(b.right, b.bottom)]); } if (qs.length) out[el._p.id] = mergeQ(qs); } return Object.keys(out).length ? { text: s.toString(), pages: out } : null; }
const mergeQ = l => l.reduce((o, q) => { const p = o[o.length - 1]; if (p && Math.abs(p[1] - q[1]) < 3 && Math.abs(p[5] - q[5]) < 3 && q[0] - p[2] < 12 && q[0] >= p[0]) { p[2] = q[2]; p[3] = q[3]; p[6] = q[6]; p[7] = q[7]; } else o.push([...q]); return o; }, []);
export function markSel(t) { const s = selQuads(); if (!s) return false; addAnnots(Object.entries(s.pages).map(([page, quads]) => ({ type: t, page, quads, ...(t === 'redact' ? { color: '#000000' } : style(t)), quote: s.text.slice(0, 2000) }))); getSelection().removeAllRanges(); hideSel(); return true; }
let selT; document.addEventListener('selectionchange', () => { clearTimeout(selT); selT = setTimeout(() => { const s = getSelection(); if (S.tool !== 'read' || s.isCollapsed || !s.rangeCount || !s.anchorNode?.parentElement?.closest('.textLayer')) { hideSel(); return; } const r = s.getRangeAt(0).getBoundingClientRect(); if (!r.width) return; sm.hidden = false; const w = sm.offsetWidth; sm.style.left = clamp(r.left + r.width / 2 - w / 2, 6, innerWidth - w - 6) + 'px'; sm.style.top = clamp(r.top - 52 > 90 ? r.top - 52 : r.bottom + 10, 60, innerHeight - 60) + 'px'; }, 220); });
