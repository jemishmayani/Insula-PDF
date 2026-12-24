// Text understanding: lines, words, search, reading order, and exports to Word, CSV and plain text.
import { measure, esc } from './core.js';
import { zip } from './pdfio.js';
const cache = new WeakMap();
export function getLines(pg) { if (!cache.has(pg)) cache.set(pg, load(pg)); return cache.get(pg); }
async function load(pg) {
  const tc = await pg.getTextContent(), lines = []; let L = null;
  for (const it of tc.items) {
    if (!it.str) { if (it.hasEOL) L = null; continue; }
    const [a, b, c, d, e, f] = it.transform, n = Math.hypot(a, b) || 1, u = [a / n, b / n], size = Math.hypot(c, d) || n, fam = tc.styles[it.fontName]?.fontFamily || '';
    const w = it.width, blank = !it.str.trim(); if (blank && w > size * 1.3) { L = null; continue; } let gap = 0, same = false;
    if (L) { const dx = e - L.o[0], dy = f - L.o[1], along = dx * L.u[0] + dy * L.u[1], perp = Math.abs(-dx * L.u[1] + dy * L.u[0]); gap = along - L.w; same = Math.abs(L.u[0] - u[0]) < .02 && Math.abs(L.u[1] - u[1]) < .02 && perp < L.size * .35 && gap > -L.size * .6 && gap < L.size * 1.6; }
    if (!same) { if (blank) continue; L = { o: [e, f], u, size, w: 0, str: '', xs: [], xe: [], font: it.fontName, fam }; lines.push(L); gap = 0; }
    else if (gap > L.size * .18 && !/\s$/.test(L.str) && !/^\s/.test(it.str)) { L.str += ' '; L.xs.push(L.w); L.xe.push(L.w + gap); }
    const st = { font: /mono/.test(fam) ? 'mono' : /^serif/.test(fam) ? 'serif' : 'sans' }, base = L.w + gap, tot = measure(it.str, st, 10) || 1; let p = 0;
    for (let i = 0; i < it.str.length; i++) { const q = measure(it.str.slice(0, i + 1), st, 10); L.str += it.str[i]; L.xs.push(base + p / tot * w); L.xe.push(base + q / tot * w); p = q; }
    L.w = base + w; if (size > L.size) L.size = size; if (it.hasEOL) L = null;
  }
  for (const l of lines) { const t = l.str.trimEnd(); if (t.length < l.str.length) { l.str = t; l.w = l.xe[t.length - 1] ?? l.w; } }
  return lines.filter(l => l.str.trim());
}
export function quad(l, i = 0, j = l.str.length, asc = .86, desc = .24) {
  const a = l.xs[i], b = l.xe[j - 1], [x, y] = l.o, [ux, uy] = l.u, s = l.size, P = (t, v) => [x + ux * t - uy * v, y + uy * t + ux * v];
  return [...P(a, asc * s), ...P(b, asc * s), ...P(a, -desc * s), ...P(b, -desc * s)];
}
export function search(lines, re) { // matches may run over line ends
  let s = ''; const at = []; lines.forEach((l, k) => { at.push(s.length); s += l.str + ' '; }); const out = []; re.lastIndex = 0; let m;
  while ((m = re.exec(s))) { if (!m[0]) { re.lastIndex++; continue; } const a = m.index, b = a + m[0].length, quads = [], parts = []; for (let k = 0; k < lines.length; k++) { const p = Math.max(a, at[k]), q = Math.min(b, at[k] + lines[k].str.length); if (p < q) { quads.push(quad(lines[k], p - at[k], q - at[k])); parts.push([k, p - at[k], q - at[k]]); } } if (quads.length) out.push({ text: m[0], quads, parts, before: s.slice(Math.max(0, a - 24), a), after: s.slice(b, b + 34) }); if (out.length > 5000) break; }
  return out;
}
export function words(lines) { const o = []; lines.forEach((l, li) => { for (const m of l.str.matchAll(/\S+/g)) o.push({ li, i: m.index, j: m.index + m[0].length, str: m[0], q: quad(l, m.index, m.index + m[0].length) }); }); return o; }
export function paragraphs(lines) {
  const out = []; let p = null, prev = null;
  for (const l of lines) {
    const dy = prev ? prev.o[1] - l.o[1] : 0, join = p && Math.abs(l.size - prev.size) < 1 && dy > 0 && dy < l.size * 1.75 && Math.abs(l.o[0] - prev.o[0]) < l.size * 3 && !/^\s*([•▪◦*-]|\d+[.)])\s/.test(l.str) && prev.w > (p.maxw * .72), sameRow = p && Math.abs(dy) < l.size * .3;
    if (join || sameRow) { p.text += (sameRow ? '\t' : /-$/.test(p.text) ? '' : ' ') + l.str; if (join && /-$/.test(p.text)) p.text = p.text; p.maxw = Math.max(p.maxw, l.w); }
    else { p = { text: l.str, size: l.size, font: l.font, maxw: l.w }; out.push(p); }
    prev = l;
  } return out;
}
export function rows(lines) { // cells on one baseline become one row; columns are lined up across rows
  const R = []; for (const l of [...lines].sort((a, b) => b.o[1] - a.o[1])) { const r = R.find(r => Math.abs(r.y - l.o[1]) < l.size * .5); r ? r.c.push(l) : R.push({ y: l.o[1], c: [l] }); }
  const xs = []; for (const r of R) if (r.c.length > 1) for (const c of r.c) { const x = xs.find(x => Math.min(Math.abs(x.a - c.o[0]), Math.abs(x.b - c.o[0] - c.w)) < 8); if (x) { x.a = Math.min(x.a, c.o[0]); x.b = Math.max(x.b, c.o[0] + c.w); } else xs.push({ a: c.o[0], b: c.o[0] + c.w }); }
  xs.sort((p, q) => p.a - q.a); return R.map(r => { const o = Array(Math.max(1, xs.length)).fill(''); for (const c of r.c.sort((a, b) => a.o[0] - b.o[0])) { let k = 0, best = 1e9; xs.forEach((x, i) => { const d = Math.min(Math.abs(x.a - c.o[0]), Math.abs(x.b - c.o[0] - c.w)); if (d < best) { best = d; k = i; } }); o[k] = o[k] ? o[k] + ' ' + c.str : c.str; } return o; });
}
export const csv = rs => rs.map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\r\n');
export function docx(pages, bold = () => false) {
  const X = s => esc(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''), run = p => p.text.split('\t').map(t => `<w:t xml:space="preserve">${X(t)}</w:t>`).join('<w:tab/>');
  const body = pages.map((ps, i) => ps.map(p => `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr>${bold(p) ? '<w:b/>' : ''}<w:sz w:val="${Math.round(Math.max(8, Math.min(48, p.size)) * 2)}"/></w:rPr>${run(p)}</w:r></w:p>`).join('') + (i < pages.length - 1 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '')).join('');
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', P = 'http://schemas.openxmlformats.org/';
  return zip([{ name: '[Content_Types].xml', data: `${H}<Types xmlns="${P}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` }, { name: '_rels/.rels', data: `${H}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="r1" Type="${P}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` }, { name: 'word/document.xml', data: `${H}<w:document xmlns:w="${P}wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>` }]);
}
export function diff(a, b) { // Myers word diff -> [deleted indexes, inserted indexes]
  let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++; let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e), N = A.length, M = B.length, MAX = Math.min(N + M, 1500), V = { 1: 0 }, tr = []; const del = new Set, ins = new Set; let found = false;
  outer: for (let d = 0; d <= MAX; d++) { tr.push({ ...V }); for (let k = -d; k <= d; k += 2) { let x = k === -d || (k !== d && V[k - 1] < V[k + 1]) ? V[k + 1] : V[k - 1] + 1, y = x - k; while (x < N && y < M && A[x] === B[y]) { x++; y++; } V[k] = x; if (x >= N && y >= M) { found = true; break outer; } } }
  if (!found) { A.forEach((_, i) => del.add(i + s)); B.forEach((_, i) => ins.add(i + s)); return [del, ins]; }
  let x = N, y = M; for (let d = tr.length - 1; d > 0; d--) { const v = tr[d], k = x - y, pk = k === -d || (k !== d && v[k - 1] < v[k + 1]) ? k + 1 : k - 1, px = v[pk], py = px - pk; while (x > px && y > py) { x--; y--; } if (x === px) { y--; ins.add(y + s); } else { x--; del.add(x + s); } }
  return [del, ins];
}
