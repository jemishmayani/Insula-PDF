// Geometry, text metrics and the drawing model. Every annotation becomes a list of simple shapes,
// which are painted either as SVG (on screen) or as PDF operators (in the saved file).
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
export const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const inv = m => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const rgb = h => { h = (h || '#000000').replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
export const hex = a => '#' + a.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
export const inPoly = (p, q) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) r = !r; } return r; };
// A quad is [TL, TR, BL, BR] flattened to 8 numbers, like PDF QuadPoints.
export const quadPoly = q => [[q[0], q[1]], [q[2], q[3]], [q[6], q[7]], [q[4], q[5]]];
export const boundsOf = pts => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };

export const FONTS = { sans: "'Arimo','Liberation Sans',Arial,sans-serif", serif: "'Tinos','Times New Roman',serif", mono: "'Cousine','Courier New',monospace" };
export const cssFont = (a, size) => `${a.italic ? 'italic ' : ''}${a.bold ? '700 ' : '400 '}${size}px ${FONTS[a.font || 'sans']}`;
const mctx = document.createElement('canvas').getContext('2d');
export const measure = (s, a, size) => { mctx.font = cssFont(a, 100); return mctx.measureText(s).width * size / 100; };

export function wrap(a) {
  const pad = a.pad ?? 3, W = a.w - pad * 2, out = [];
  for (const para of String(a.text || '').split('\n')) {
    if (a.auto || measure(para, a, a.size) <= W) { out.push(para); continue; }
    let line = '';
    for (let w of para.split(/(?<=\s)/)) {
      if (measure((line + w).trimEnd(), a, a.size) <= W) { line += w; continue; }
      if (line) out.push(line.trimEnd());
      while (measure(w.trimEnd(), a, a.size) > W && w.length > 1) { let n = w.length - 1; while (n > 1 && measure(w.slice(0, n), a, a.size) > W) n--; out.push(w.slice(0, n)); w = w.slice(n); }
      line = w;
    }
    out.push(line.trimEnd());
  }
  return out;
}
export const LH = 1.2;
export function fitText(a) { // grows the box to hold its text, keeping the top left corner still
  const pad = a.pad ?? 3, ls = wrap(a), b = { ...a };
  if (a.auto) b.w = Math.max(12, ...ls.map(l => measure(l, a, a.size) + pad * 2 + 1));
  b.h = a.auto ? ls.length * a.size * LH + pad * 2 : Math.max(a.minh || 0, ls.length * a.size * LH + pad * 2);
  const tl = boxPt(a, 0, 0), t2 = boxPt(b, 0, 0); b.x += tl[0] - t2[0]; b.y += tl[1] - t2[1];
  return b;
}
/* Tables: rows of text cells. Column widths are shares of the whole; rows grow with their text. */
const cellOf = (a, r, c, W) => ({ text: a.rows[r]?.[c] || '', size: a.size, font: a.font, bold: a.head && !r, italic: false, w: W, pad: 4 });
export function tableOf(a) { const n = a.cols.length, t = a.cols.reduce((x, y) => x + y, 0), W = a.cols.map(c => a.w * c / t), H = a.rows.map((_, r) => Math.max(1, ...[...Array(n).keys()].map(c => wrap(cellOf(a, r, c, W[c])).length)) * a.size * LH + 8); return { W, H, h: H.reduce((x, y) => x + y, 0) }; }
export function fitTable(a) { const b = { ...a, h: tableOf(a).h }, p = boxPt(a, 0, 0), q = boxPt(b, 0, 0); b.x += p[0] - q[0]; b.y += p[1] - q[1]; return b; }
// (u right, v down) from the top left corner of a rotated box -> page space
export function boxPt(a, u, v) {
  const t = (a.rot || 0) * Math.PI / 180, dx = u - a.w / 2, dy = a.h / 2 - v, c = Math.cos(t), s = Math.sin(t);
  return [a.x + a.w / 2 + dx * c - dy * s, a.y + a.h / 2 + dx * s + dy * c];
}
export const corners = a => [boxPt(a, 0, 0), boxPt(a, a.w, 0), boxPt(a, a.w, a.h), boxPt(a, 0, a.h)];
export const isBox = a => a.w !== undefined && a.x !== undefined;

const poly = (pts, close) => pts.map((p, i) => [i ? 'L' : 'M', ...p]).concat(close ? [['Z']] : []);
function ellipse(a) {
  const k = .5523, W = a.w / 2, H = a.h / 2, p = (x, y) => boxPt(a, W + x * W, H + y * H);
  return [['M', ...p(1, 0)], ['C', ...p(1, k), ...p(k, 1), ...p(0, 1)], ['C', ...p(-k, 1), ...p(-1, k), ...p(-1, 0)], ['C', ...p(-1, -k), ...p(-k, -1), ...p(0, -1)], ['C', ...p(k, -1), ...p(1, -k), ...p(1, 0)], ['Z']];
}
function smooth(pts) {
  if (pts.length < 3) return poly(pts.length === 1 ? [pts[0].slice(0, 2), [pts[0][0] + .01, pts[0][1]]] : pts.map(p => p.slice(0, 2)));
  const d = [['M', pts[0][0], pts[0][1]]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(pts.length - 1, i + 2)];
    d.push(['C', b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]]);
  }
  return d;
}
function pressure(pts, w) { // outline of a stroke whose width follows pen pressure
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, r = w * (.25 + (pts[i][2] ?? .5)) / 1.5, nx = -(b[1] - a[1]) / n * r, ny = (b[0] - a[0]) / n * r;
    L.push([pts[i][0] + nx, pts[i][1] + ny]); R.unshift([pts[i][0] - nx, pts[i][1] - ny]);
  }
  return poly([...L, ...R], true);
}
export function cloud(pts, r = 7) {
  let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) pts = [...pts].reverse(); // counter clockwise, so the bumps face out
  const d = []; let first = true;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], L = dist(a, b), n = Math.max(1, Math.round(L / (r * 1.7))), ux = (b[0] - a[0]) / n, uy = (b[1] - a[1]) / n;
    for (let k = 0; k < n; k++) { const x = a[0] + ux * k, y = a[1] + uy * k; if (first) { d.push(['M', x, y]); first = false; } const ox = uy * .75, oy = -ux * .75; d.push(['C', x + ox, y + oy, x + ux + ox, y + uy + oy, x + ux, y + uy]); }
  });
  d.push(['Z']); return d;
}
/* Lines and arrows. A line can bend, and each end can carry its own head. */
export const HEADS = [['none', 'Plain'], ['sharp', 'Sharp'], ['solid', 'Solid'], ['open', 'Open'], ['dot', 'Dot'], ['square', 'Square'], ['diamond', 'Diamond'], ['bar', 'Bar']];
export const ends = a => [a.head1 ?? (a.arrow === 'both' ? 'sharp' : 'none'), a.head2 ?? (a.arrow === 'end' || a.arrow === 'both' ? 'sharp' : 'none')];
export const bendPt = a => { const [p, q] = a.pts, k = a.bend || 0; return [(p[0] + q[0]) / 2 - (q[1] - p[1]) * k, (p[1] + q[1]) / 2 + (q[0] - p[0]) * k]; }; // where the middle of the line is
const dashOf = a => !a.dash ? null : a.dash === 'dot' ? [.01, Math.max(1.6, a.width * 2.2)] : [a.width * 3, a.width * 2.5];
function lineShapes(a, st) {
  const [p, q] = a.pts, w = a.width, m = bendPt(a), c = [2 * m[0] - (p[0] + q[0]) / 2, 2 * m[1] - (p[1] + q[1]) / 2], B = t => [0, 1].map(i => (1 - t) ** 2 * p[i] + 2 * t * (1 - t) * c[i] + t * t * q[i]), L = dist(p, m) + dist(m, q) || 1, E = ends(a), n = E.filter(e => e !== 'none').length, s = Math.min((w * 3.2 + 5) * (a.hs || 1), L * (n > 1 ? .42 : .8)), o = [], cut = [0, 0];
  for (const [i, e] of E.entries()) { if (e === 'none') continue; const tip = i ? q : p, inset = { solid: .85, sharp: .66, dot: .3, square: .3, diamond: .38 }[e] * s || 0, along = d => { let lo = 0, hi = 1; for (let k = 0; k < 24; k++) { const t = (lo + hi) / 2; dist(B(i ? 1 - t : t), tip) < d ? lo = t : hi = t; } return lo; }; cut[i] = inset ? along(inset) : 0; const b = B(i ? 1 - along(s * .8) : along(s * .8)), N = dist(tip, b) || 1, ux = (tip[0] - b[0]) / N, uy = (tip[1] - b[1]) / N, P = (u, v) => [tip[0] - ux * u * s - uy * v * s, tip[1] - uy * u * s + ux * v * s], F = d => o.push({ k: 'path', d, fill: a.color, op: st.op }), T = d => o.push({ k: 'path', d, ...st, dash: null });
    if (e === 'solid') F(poly([P(0, 0), P(1, .42), P(1, -.42)], true)); if (e === 'sharp') F(poly([P(0, 0), P(1.08, .42), P(.78, 0), P(1.08, -.42)], true)); if (e === 'open') T(poly([P(.85, .48), P(0, 0), P(.85, -.48)])); if (e === 'dot') F(ellipse({ x: tip[0] - s * .33, y: tip[1] - s * .33, w: s * .66, h: s * .66 })); if (e === 'square') F(poly([P(.32, .32), P(-.32, .32), P(-.32, -.32), P(.32, -.32)], true)); if (e === 'diamond') F(poly([P(.44, 0), P(0, .44), P(-.44, 0), P(0, -.44)], true)); if (e === 'bar') T(poly([P(0, .5), P(0, -.5)])); }
  const t0 = cut[0], t1 = 1 - cut[1], A = B(t0), Z = B(t1), mix = (u, v) => [0, 1].map(i => (1 - u) * (1 - v) * p[i] + (u * (1 - v) + v * (1 - u)) * c[i] + u * v * q[i]), k = mix(t0, t1); o.unshift({ k: 'path', d: a.bend ? [['M', ...A], ['C', A[0] + (k[0] - A[0]) * 2 / 3, A[1] + (k[1] - A[1]) * 2 / 3, Z[0] + (k[0] - Z[0]) * 2 / 3, Z[1] + (k[1] - Z[1]) * 2 / 3, ...Z]] : poly([A, Z]), ...st }); return o;
}
/* Shapes drawn inside a box */
export const SHAPES = ['rect', 'ellipse', 'cloud', 'tri', 'diam', 'hexa', 'star', 'barrow', 'bubble', 'brace'];
function boxShape(a) {
  const P = (u, v) => boxPt(a, u, v), w = a.w, h = a.h, pl = l => poly(l.map(([u, v]) => P(u * w, v * h)), true), rr = (H, r, tail) => { const k = r * .4477, L = (u, v) => ['L', ...P(u, v)], C = (...q) => ['C', ...P(q[0], q[1]), ...P(q[2], q[3]), ...P(q[4], q[5])]; return [['M', ...P(r, 0)], L(w - r, 0), C(w - k, 0, w, k, w, r), L(w, H - r), C(w, H - k, w - k, H, w - r, H), ...(tail ? [L(w * .42, H), L(w * .2, h), L(w * .22, H)] : []), L(r, H), C(k, H, 0, H - k, 0, H - r), L(0, r), C(0, k, k, 0, r, 0), ['Z']]; }, m = Math.min(w, h);
  switch (a.type) {
    case 'rect': return a.round ? rr(h, m * a.round / 2) : poly(corners(a), true);
    case 'tri': return pl([[.5, 0], [1, 1], [0, 1]]); case 'diam': return pl([[.5, 0], [1, .5], [.5, 1], [0, .5]]);
    case 'hexa': { const s = Math.min(.5, h * .29 / w); return pl([[s, 0], [1 - s, 0], [1, .5], [1 - s, 1], [s, 1], [0, .5]]); }
    case 'star': return pl([...Array(10).keys()].map(i => { const t = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .4 : 1; return [.5 + Math.cos(t) * r * .5257, .5528 + Math.sin(t) * r * .5528]; }));
    case 'barrow': { const s = Math.min(.55, h * .6 / w); return pl([[0, .27], [1 - s, .27], [1 - s, 0], [1, .5], [1 - s, 1], [1 - s, .73], [0, .73]]); }
    case 'bubble': return rr(h * .78, Math.min(w, h * .78) * (a.round ?? .4) / 2, true);
    case 'brace': { const r = Math.min(w / 2, h / 4), C = (...q) => ['C', ...P(q[0], q[1]), ...P(q[2], q[3]), ...P(q[4], q[5])], x = w / 2; return [['M', ...P(w, 0)], C(x, 0, x, 0, x, r), ['L', ...P(x, h / 2 - r)], C(x, h / 2, x, h / 2, 0, h / 2), C(x, h / 2, x, h / 2, x, h / 2 + r), ['L', ...P(x, h - r)], C(x, h, x, h, w, h)]; }
  }
}
function head(tip, from, w) {
  const n = dist(tip, from) || 1, s = Math.max(7, w * 4), ux = (tip[0] - from[0]) / n, uy = (tip[1] - from[1]) / n, bx = tip[0] - ux * s, by = tip[1] - uy * s, h = s * .42;
  return poly([tip, [bx - uy * h, by + ux * h], [bx + uy * h, by - ux * h]], true);
}
const angle = (a, b) => { let t = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; return t > 90 ? t - 180 : t <= -90 ? t + 180 : t; };
export const polyArea = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
export function measureLabel(a) {
  const sc = a.scale || 1 / 72 * 2.54, u = a.unit || 'cm', f = v => v.toFixed(v < 10 ? 2 : 1);
  if (a.kind === 'area') return `${f(polyArea(a.pts) * sc * sc)} ${u}²`;
  let L = 0; for (let i = 1; i < a.pts.length; i++) L += dist(a.pts[i - 1], a.pts[i]);
  return `${f(L * sc)} ${u}`;
}
function textShapes(a, color) {
  const pad = a.pad ?? 3, rot = a.rot || 0;
  return wrap(a).map((str, i) => {
    const w = measure(str, a, a.size), x = a.align === 'center' ? (a.w - w) / 2 : a.align === 'right' ? a.w - pad - w : pad, [px, py] = boxPt(a, x, pad + a.size * (LH * i + .92));
    return { k: 'text', x: px, y: py, rot, str, w, size: a.size, font: a.font || 'sans', bold: a.bold, italic: a.italic, color };
  }).filter(s => s.str);
}
export const MARKS = { tick: [[.08, .55], [.38, .85], [.94, .14]], cross: [[[.12, .12], [.88, .88]], [[.88, .12], [.12, .88]]] };

export function shapes(a) {
  const st = { stroke: a.color, w: a.width ?? 1.5, op: a.opacity ?? 1, dash: dashOf(a) }, fill = a.fill || null, both = d => fill && (a.fo ?? 1) < 1 ? [{ k: 'path', d, fill, op: st.op * a.fo }, { k: 'path', d, ...st }] : [{ k: 'path', d, ...st, fill }];
  switch (a.type) {
    case 'hl': return joinQuads(a.quads).map(q => ({ k: 'path', d: poly(quadPoly(q), true), fill: a.color, op: a.opacity ?? 1, mult: true }));
    case 'ul': return a.quads.map(q => { const h = Math.hypot(q[0] - q[4], q[1] - q[5]), t = .06; return { k: 'path', d: [['M', q[4] + (q[0] - q[4]) * t, q[5] + (q[1] - q[5]) * t], ['L', q[6] + (q[2] - q[6]) * t, q[7] + (q[3] - q[7]) * t]], stroke: a.color, w: Math.max(.8, h * .07), op: a.opacity ?? 1 }; });
    case 'so': return a.quads.map(q => { const h = Math.hypot(q[0] - q[4], q[1] - q[5]), t = .42; return { k: 'path', d: [['M', q[4] + (q[0] - q[4]) * t, q[5] + (q[1] - q[5]) * t], ['L', q[6] + (q[2] - q[6]) * t, q[7] + (q[3] - q[7]) * t]], stroke: a.color, w: Math.max(.8, h * .07), op: a.opacity ?? 1 }; });
    case 'sq': return a.quads.map(q => { const L = Math.hypot(q[6] - q[4], q[7] - q[5]), n = Math.max(2, Math.round(L / 2.4)), d = []; for (let i = 0; i <= n; i++) { const t = i / n, u = i % 2 ? .1 : 0; d.push([i ? 'L' : 'M', q[4] + (q[6] - q[4]) * t + (q[0] - q[4]) * u, q[5] + (q[7] - q[5]) * t + (q[1] - q[5]) * u]); } return { k: 'path', d, stroke: a.color, w: .9, op: a.opacity ?? 1 }; });
    case 'ink': if (a.pressure) return a.paths.map(p => p.length < 3 ? { k: 'path', d: smooth(p), ...st } : { k: 'path', d: pressure(p, a.width), fill: a.color, op: st.op }); return [{ k: 'path', d: a.paths.flatMap(smooth), ...st }];
    case 'marker': return [{ k: 'path', d: a.paths.flatMap(smooth), ...st, mult: true }];
    case 'line': return lineShapes(a, st);
    case 'rect': case 'tri': case 'diam': case 'hexa': case 'star': case 'barrow': case 'bubble': return both(boxShape(a)); case 'brace': return [{ k: 'path', d: boxShape(a), ...st }];
    case 'ellipse': return both(ellipse(a));
    case 'polygon': return both(poly(a.pts, true));
    case 'polyline': return [{ k: 'path', d: poly(a.pts), ...st }];
    case 'cloud': return both(cloud(corners(a).reverse()));
    case 'white': return [{ k: 'path', d: poly(corners(a), true), fill: a.color, op: 1 }];
    case 'table': { const { W, H, h } = tableOf(a), k = a.h / h, o = [], P = (u, v) => boxPt(a, u, v * k), line = (u, v, x, y) => o.push({ k: 'path', d: poly([P(u, v), P(x, y)]), stroke: a.color, w: a.width, op: 1 }), box = (u, v, w, g, f) => o.push({ k: 'path', d: poly([P(u, v), P(u + w, v), P(u + w, v + g), P(u, v + g)], true), fill: f, op: 1 }); if (a.fill) box(0, 0, a.w, h, a.fill); if (a.head) box(0, 0, a.w, H[0], a.tint || '#e8ecef'); const nums = /^[-+\u20b9$€£]?\s?[\d,.]+\s?%?$/, right = a.cols.map((_, c) => { const l = a.rows.slice(a.head ? 1 : 0).map(q => (q[c] || '').trim()).filter(Boolean); return l.length > 0 && l.every(x => nums.test(x)); }); let v = 0; for (const [r, g] of H.entries()) { let u = 0; for (const [c, w] of W.entries()) { const t = cellOf(a, r, c, w); wrap(t).forEach((str, i) => { if (str) { const m = measure(str, t, a.size), num = right[c], [x, y] = P(u + (num ? w - 4 - m : 4), v + 4 + a.size * (LH * i + .92)); o.push({ k: 'text', x, y, rot: a.rot || 0, str, w: m, size: a.size, font: a.font || 'sans', bold: t.bold, color: a.ink || '#17161f' }); } }); u += w; } v += g; } if (a.width) { v = 0; line(0, 0, a.w, 0); for (const g of H) { v += g; line(0, v, a.w, v); } let u = 0; line(0, 0, 0, h); for (const w of W) { u += w; line(u, 0, u, h); } } return o; }
    case 'text': case 'callout': {
      const o = [];
      if (a.type === 'callout') { const c = [a.x + a.w / 2, a.y + a.h / 2], t = a.tip, m = [boxPt(a, 0, a.h / 2), boxPt(a, a.w, a.h / 2), boxPt(a, a.w / 2, 0), boxPt(a, a.w / 2, a.h)].sort((x, y) => dist(x, t) - dist(y, t))[0] || c; o.push({ k: 'path', d: poly([m, t]), stroke: a.border || a.color, w: 1.2, op: 1 }, { k: 'path', d: head(t, m, 1.4), fill: a.border || a.color, op: 1 }); o[0].d = poly([m, [t[0] + (m[0] - t[0]) * Math.min(.9, 5 / (dist(m, t) || 1)), t[1] + (m[1] - t[1]) * Math.min(.9, 5 / (dist(m, t) || 1))]]); }
      if (a.fill || a.border) o.push({ k: 'path', d: poly(corners(a), true), fill: a.fill, stroke: a.border, w: 1, op: a.opacity ?? 1 });
      return o.concat(textShapes(a, a.color));
    }
    case 'note': { const b = { x: a.x, y: a.y, w: 20, h: 20, rot: a.rot || 0 }, p = (u, v) => boxPt(b, u, v); return [{ k: 'path', d: poly([p(1, 1), p(19, 1), p(19, 14), p(10, 14), p(5, 19), p(5, 14), p(1, 14)], true), fill: a.color, stroke: '#1b1b22', w: .8, op: 1 }, { k: 'path', d: [['M', ...p(4.5, 5.5)], ['L', ...p(15.5, 5.5)], ['M', ...p(4.5, 9.5)], ['L', ...p(12, 9.5)]], stroke: '#1b1b22', w: 1, op: 1 }]; }
    case 'stamp': {
      const o = [{ k: 'path', d: poly(corners(a), true), stroke: a.color, w: Math.max(1.2, a.h * .06), fill: '#ffffff', op: .92 }], sub = !!a.sub, H = sub ? a.h * .62 : a.h; let sz = H * .62; const f = { bold: true, font: 'sans' }, mw = measure(a.text, f, sz); if (mw > a.w * .88) sz *= a.w * .88 / mw;
      const w = measure(a.text, f, sz), [x, y] = boxPt(a, (a.w - w) / 2, H / 2 + sz * .36 + (sub ? a.h * .03 : 0)); o.push({ k: 'text', x, y, rot: a.rot || 0, str: a.text, w, size: sz, color: a.color, ...f });
      if (sub) { let s2 = a.h * .2; const g = { font: 'sans' }, m2 = measure(a.sub, g, s2); if (m2 > a.w * .88) s2 *= a.w * .88 / m2; const w2 = measure(a.sub, g, s2), [x2, y2] = boxPt(a, (a.w - w2) / 2, a.h * .85); o.push({ k: 'text', x: x2, y: y2, rot: a.rot || 0, str: a.sub, w: w2, size: s2, color: a.color, ...g }); }
      return o;
    }
    case 'mark': { const P = ([u, v]) => boxPt(a, u * a.w, v * a.h), w = Math.max(1.2, a.w * .12); if (a.sym === 'dot') return [{ k: 'path', d: ellipse({ ...a, x: a.x + a.w * .2, y: a.y + a.h * .2, w: a.w * .6, h: a.h * .6 }), fill: a.color, op: 1 }]; return [{ k: 'path', d: a.sym === 'tick' ? poly(MARKS.tick.map(P)) : MARKS.cross.flatMap(s => poly(s.map(P))), stroke: a.color, w, op: 1 }]; }
    case 'img': { const o = boxPt(a, 0, a.h), x = boxPt(a, a.w, a.h), y = boxPt(a, 0, 0); return [{ k: 'img', id: a.img, m: [x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1], o[0], o[1]], op: a.opacity ?? 1 }]; }
    case 'measure': {
      const label = measureLabel(a), o = [{ k: 'path', d: poly(a.pts, a.kind === 'area'), ...st, fill: a.kind === 'area' ? fill : null }], size = a.size || 10, f = { bold: true, font: 'sans' }, w = measure(label, f, size); let c, t = 0;
      if (a.kind === 'area') { const b = boundsOf(a.pts); c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }
      else { const p = a.pts[a.pts.length - 2] || a.pts[0], q = a.pts[a.pts.length - 1]; c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; t = a.pts.length === 2 ? angle(p, q) : 0; if (a.pts.length === 2) for (const e of [p, q]) { const n = dist(p, q) || 1, nx = -(q[1] - p[1]) / n * 5, ny = (q[0] - p[0]) / n * 5; o.push({ k: 'path', d: poly([[e[0] + nx, e[1] + ny], [e[0] - nx, e[1] - ny]]), ...st, dash: null }); } }
      if ((a.rot || 0) && a.kind === 'area') t = a.rot;
      const bx = { x: c[0] - w / 2 - 3, y: c[1] - size * .7, w: w + 6, h: size * 1.4, rot: t }; o.push({ k: 'path', d: poly(corners(bx), true), fill: '#ffffff', op: .92 }); const [x, y] = boxPt(bx, 3, size * 1.05); o.push({ k: 'text', x, y, rot: t, str: label, w, size, color: a.color, ...f }); return o;
    }
    case 'redact': return (a.quads ? a.quads.map(quadPoly) : [corners(a)]).map(p => ({ k: 'path', d: poly(p, true), fill: '#000000', stroke: '#e5261f', w: 1, op: .45 }));
    case 'field': { const o = [{ k: 'path', d: poly(corners(a), true), fill: '#fdf0cc', stroke: '#c98a00', w: .8, op: .7 }], size = clamp(a.h * .5, 5, 9), f = { font: 'sans' }; if (a.ftype !== 'check') { const [x, y] = boxPt(a, 3, a.h / 2 + size * .35); o.push({ k: 'text', x, y, rot: a.rot || 0, str: a.name, w: measure(a.name, f, size), size, color: '#6b4a00', ...f }); } return o; }
    case 'link': return [{ k: 'path', d: poly(corners(a), true), stroke: '#c98a00', w: 1, op: .9, dash: [3, 2], fill: null }];
  }
  return [];
}
const f2 = v => +v.toFixed(2);
export const dstr = d => d.map(c => c[0] + c.slice(1).map(f2).join(' ')).join('');
export function toSvg(list, imgs) {
  return list.map(s => {
    if (s.k === 'path') return `<path d="${dstr(s.d)}" fill="${s.fill || 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.w}" stroke-linecap="round" stroke-linejoin="round"` : ''}${s.dash ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''}${s.op < 1 ? ` opacity="${s.op}"` : ''}${s.mult ? ' style="mix-blend-mode:multiply"' : ''}/>`;
    if (s.k === 'text') { const t = s.rot * Math.PI / 180, c = Math.cos(t), n = Math.sin(t); return `<text transform="matrix(${c} ${n} ${n} ${-c} ${f2(s.x)} ${f2(s.y)})" xml:space="preserve" style="font:${esc(cssFont(s, s.size))};white-space:pre" fill="${s.color}">${esc(s.str)}</text>`; }
    if (s.k === 'img') { const m = s.m; return `<image href="${imgs[s.id] || ''}" width="1" height="1" preserveAspectRatio="none" transform="matrix(${m[0]} ${m[1]} ${-m[2]} ${-m[3]} ${m[4] + m[2]} ${m[5] + m[3]})"${s.op < 1 ? ` opacity="${s.op}"` : ''}/>`; }
    return '';
  }).join('');
}
export function shapeBounds(list) {
  const pts = []; let p = 1;
  for (const s of list) {
    if (s.k === 'path') { for (const c of s.d) for (let i = 1; i < c.length; i += 2) pts.push([c[i], c[i + 1]]); if (s.stroke) p = Math.max(p, s.w); }
    if (s.k === 'text') { const t = s.rot * Math.PI / 180, c = Math.cos(t), n = Math.sin(t); for (const [u, v] of [[0, -.3], [s.w / s.size, -.3], [0, 1], [s.w / s.size, 1]]) pts.push([s.x + (u * c - v * n) * s.size, s.y + (u * n + v * c) * s.size]); }
    if (s.k === 'img') for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) pts.push(ap(s.m, u, v));
  }
  const b = boundsOf(pts); return [b[0] - p, b[1] - p, b[2] + p, b[3] + p];
}
export function moveBy(a, dx, dy) {
  const b = { ...a }, mv = p => [p[0] + dx, p[1] + dy, ...p.slice(2)];
  if (b.x !== undefined) { b.x += dx; b.y += dy; }
  if (b.pts) b.pts = b.pts.map(mv);
  if (b.tip) b.tip = mv(b.tip);
  if (b.paths) b.paths = b.paths.map(p => p.map(mv));
  if (b.quads) b.quads = b.quads.map(q => q.map((v, i) => v + (i % 2 ? dy : dx)));
  return b;
}
// Turns a rough hand drawn stroke into a line, rectangle, triangle or ellipse, if it looks like one.
export function recognise(pts) {
  const p = pts.map(q => [q[0], q[1]]), b = boundsOf(p), w = b[2] - b[0], h = b[3] - b[1], D = Math.hypot(w, h); if (D < 14 || p.length < 5) return null;
  const a = p[0], z = p[p.length - 1], L = dist(a, z);
  const off = q => Math.abs((z[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (z[1] - a[1])) / (L || 1);
  if (L > D * .85 && Math.max(...p.map(off)) < D * .07) return { type: 'line', pts: [a, z] };
  if (L > D * .3) return null;
  const r = polyArea(p) / (w * h || 1);
  if (r > .87) return { type: 'rect', x: b[0], y: b[1], w, h };
  if (r > .66) return { type: 'ellipse', x: b[0], y: b[1], w, h };
  if (r > .36 && r < .62) { const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], A = p.reduce((m, q) => dist(q, c) > dist(m, c) ? q : m), B = p.reduce((m, q) => dist(q, A) > dist(m, A) ? q : m), n = q => Math.abs((B[0] - A[0]) * (A[1] - q[1]) - (A[0] - q[0]) * (B[1] - A[1])); return { type: 'polygon', pts: [A, B, p.reduce((m, q) => n(q) > n(m) ? q : m)] }; }
  return null;
}
// Joins pieces of a highlight that sit side by side on one line, such as a row of dots.
export function joinQuads(l) { const o = []; for (const q of l) { const a = o.at(-1); if (a) { const h = dist([a[0], a[1]], [a[4], a[5]]) || 1, h2 = dist([q[0], q[1]], [q[4], q[5]]), n = dist([a[4], a[5]], [a[6], a[7]]) || 1, ux = (a[6] - a[4]) / n, uy = (a[7] - a[5]) / n, dx = q[4] - a[6], dy = q[5] - a[7], along = dx * ux + dy * uy, off = Math.abs(dy * ux - dx * uy); if (off < h * .25 && along > -h && along < h * 1.6 && Math.abs(h - h2) < h * .35) { a[2] = q[2]; a[3] = q[3]; a[6] = q[6]; a[7] = q[7]; continue; } } o.push([...q]); } return o; }
