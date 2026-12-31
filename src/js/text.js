// Text understanding: lines, words, search, reading order, and plain text. Tables and Word files are in tables.js.
import { measure } from './core.js';
const cache = new WeakMap();
export function getLines(pg) { if (!cache.has(pg)) cache.set(pg, load(pg)); return cache.get(pg); }
async function load(pg) {
  const tc = await pg.getTextContent(), lines = []; let L = null;
  for (const it of tc.items) {
    if (!it.str) { if (it.hasEOL) L = null; continue; }
    const [a, b, c, d, e, f] = it.transform, n = Math.hypot(a, b) || 1, u = [a / n, b / n], size = Math.hypot(c, d) || n, sty = tc.styles[it.fontName] || {}, fam = sty.fontFamily || '', nm = sty.name || '', fl = (sty.bold || /bold|black|heavy|demi/i.test(nm) ? 1 : 0) + (sty.italic || /italic|oblique/i.test(nm) ? 2 : 0);
    const w = it.width, blank = !it.str.trim(); if (blank && w > size * 1.3) { L = null; continue; } let gap = 0, same = false;
    if (L) { const dx = e - L.o[0], dy = f - L.o[1], along = dx * L.u[0] + dy * L.u[1], perp = Math.abs(-dx * L.u[1] + dy * L.u[0]); gap = along - L.w; same = Math.abs(L.u[0] - u[0]) < .02 && Math.abs(L.u[1] - u[1]) < .02 && perp < L.size * .35 && gap > -L.size * .6 && gap < L.size * 1.6; }
    if (!same) { if (blank) continue; L = { o: [e, f], u, size, w: 0, str: '', xs: [], xe: [], font: it.fontName, fam, fl: '' }; /* fl: 1 bold, 2 italic, for each letter */ lines.push(L); gap = 0; }
    else if (gap > L.size * .18 && !/\s$/.test(L.str) && !/^\s/.test(it.str)) { L.str += ' '; L.fl += fl; L.xs.push(L.w); L.xe.push(L.w + gap); }
    const st = { font: /mono/.test(fam) ? 'mono' : /^serif/.test(fam) ? 'serif' : 'sans' }, base = L.w + gap, tot = measure(it.str, st, 10) || 1; let p = 0;
    for (let i = 0; i < it.str.length; i++) { const q = measure(it.str.slice(0, i + 1), st, 10); L.str += it.str[i]; L.fl += fl; L.xs.push(base + p / tot * w); L.xe.push(base + q / tot * w); p = q; }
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
  for (const [i, l] of lines.entries()) {
    const wide = Math.max(...lines.slice(Math.max(0, i - 4), i + 4).filter(q => Math.abs(q.o[0] - l.o[0]) < l.size * 3).map(q => q.w), 0); // a line much shorter than the ones around it ends there: a list, not running text
    const dy = prev ? prev.o[1] - l.o[1] : 0, join = p && Math.abs(l.size - prev.size) < 1 && dy > 0 && dy < l.size * 1.75 && Math.abs(l.o[0] - prev.o[0]) < l.size * 3 && !/^\s*([•▪◦*-]|\d+[.)])\s/.test(l.str) && prev.w > Math.max(p.maxw, wide) * .72, sameRow = p && Math.abs(dy) < l.size * .3;
    if (join || sameRow) { const gap = sameRow ? '\t' : /-$/.test(p.text) ? '' : ' '; p.text += gap + l.str; p.fl += gap && (l.fl?.[0] || '0'); p.fl += (l.fl || '').padEnd(l.str.length, '0').slice(0, l.str.length); p.maxw = Math.max(p.maxw, l.w); p.n++; }
    else { p = { text: l.str, fl: (l.fl || '').padEnd(l.str.length, '0').slice(0, l.str.length), size: l.size, font: l.font, fam: l.fam, maxw: l.w, x: l.o[0], y: l.o[1], n: 1 }; out.push(p); }
    prev = l;
  } return out;
}
export const csv = rs => rs.map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\r\n');
export function diff(a, b) { // Myers word diff -> [deleted indexes, inserted indexes]
  let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++; let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e), N = A.length, M = B.length, MAX = Math.min(N + M, 1500), V = { 1: 0 }, tr = []; const del = new Set, ins = new Set; let found = false;
  outer: for (let d = 0; d <= MAX; d++) { tr.push({ ...V }); for (let k = -d; k <= d; k += 2) { let x = k === -d || (k !== d && V[k - 1] < V[k + 1]) ? V[k + 1] : V[k - 1] + 1, y = x - k; while (x < N && y < M && A[x] === B[y]) { x++; y++; } V[k] = x; if (x >= N && y >= M) { found = true; break outer; } } }
  if (!found) { A.forEach((_, i) => del.add(i + s)); B.forEach((_, i) => ins.add(i + s)); return [del, ins]; }
  let x = N, y = M; for (let d = tr.length - 1; d > 0; d--) { const v = tr[d], k = x - y, pk = k === -d || (k !== d && v[k - 1] < v[k + 1]) ? k + 1 : k - 1, px = v[pk], py = px - pk; while (x > px && y > py) { x--; y--; } if (x === px) { y--; ins.add(y + s); } else { x--; del.add(x + s); } }
  return [del, ins];
}
