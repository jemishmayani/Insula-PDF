// Page setup for printing: which page goes where on which sheet. The preview, the printed file and the saved PDF all use this one plan.
export const PAPER = [['A3', 841.89, 1190.55], ['A4', 595.28, 841.89], ['A5', 419.53, 595.28], ['B5', 498.9, 708.66], ['Letter', 612, 792], ['Legal', 612, 1008], ['Tabloid', 792, 1224]], MM = 72 / 25.4;
export const paperName = (w, h) => PAPER.find(p => Math.abs(p[1] - Math.min(w, h)) < 5 && Math.abs(p[2] - Math.max(w, h)) < 5)?.[0] || `${Math.round(w / MM)} × ${Math.round(h / MM)} mm`;
export const UPS = { 1: [[1, 1]], 2: [[1, 2], [2, 1]], 4: [[2, 2]], 6: [[2, 3], [3, 2]], 8: [[2, 4], [4, 2]], 9: [[3, 3]], 16: [[4, 4]] }, EDGE = { none: 0, narrow: 5, normal: 12, wide: 25 };
export const START = { paper: '', turn: '', up: '1', edge: 'none', edgeMm: 10, fit: 'fit', pct: 100, order: 'across', side: '', back: false, line: false };
const own = f => { const k = paperName(f.w, f.h); if (PAPER.some(p => p[0] === k)) return k; try { return /-(US|CA|MX|PH)\b/i.test(navigator.language) && /^America\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'Letter' : 'A4'; } catch { return 'A4'; } }, num = (v, lo, hi, d) => { v = parseFloat(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
export const many = o => o.up === 'book' || +o.up > 1;
export const edgeOf = o => (o.edge === 'own' ? num(o.edgeMm, 0, 80, 10) : EDGE[o.edge] || 0) * MM;
// Nothing is moved or resized: the pages themselves are the sheets.
export const plain = o => !o.paper && !o.turn && !many(o) && !edgeOf(o) && !o.line && (o.fit === 'fit' || (o.fit === 'own' && num(o.pct, 10, 400, 100) === 100) || o.fit === 'real');
// pages: [{i, w, h}] as they are shown. Returns sheets {W, H, cells: [{i, x, y, w, h, box: [x, y, w, h]}]}, all measured in points from the top left corner.
export function plan(pages, o) {
  if (!pages.length) return []; const book = o.up === 'book', up = book ? 2 : +o.up || 1, n = pages.length, first = pages[0], m = edgeOf(o), gap = up > 1 && !book ? 3 * MM : 0; let sets = [];
  if (book) { const N = Math.ceil(n / 4) * 4; for (let k = 0; k < N / 2; k++) sets.push((k % 2 ? [k, N - 1 - k] : [N - 1 - k, k]).map(j => pages[j] || null)); } else for (let k = 0; k < n; k += up) sets.push(pages.slice(k, k + up));
  if (o.side) sets = sets.filter((_, k) => k % 2 === (o.side === 'front' ? 0 : 1)); if (o.back) sets.reverse();
  const P = PAPER.find(p => p[0] === (o.paper || (up > 1 ? own(first) : '')))?.slice(1) || null, wide = p => p.w > p.h, room = (W, H, c, r) => [Math.max(20, (W - 2 * m - gap * (c - 1)) / c), Math.max(20, (H - 2 * m - gap * (r - 1)) / r)], best = (W, H) => (book ? [[2, 1]] : UPS[up]).map(([c, r]) => { const [w, h] = room(W, H, c, r); return { W, H, c, r, k: Math.min(w / first.w, h / first.h) }; }).sort((a, b) => b.k - a.k)[0];
  let job = null; if (up > 1) { const [a, b] = P; job = o.turn === 'p' || (book && o.turn === 'p') ? best(a, b) : o.turn === 'l' || book ? best(b, a) : [best(a, b), best(b, a)].sort((x, y) => y.k - x.k)[0]; }
  return sets.map(set => {
    let W, H, c = 1, r = 1; if (job) ({ W, H, c, r } = job); else { const p = set[0], [a, b] = P || [Math.min(p.w, p.h), Math.max(p.w, p.h)], l = o.turn ? o.turn === 'l' : wide(p); [W, H] = l ? [b, a] : [a, b]; if (!P && !o.turn) [W, H] = [p.w, p.h]; }
    const [cw, ch] = room(W, H, c, r), cells = []; set.forEach((p, k) => { if (!p) return; const down = o.order === 'down' && !book, col = down ? Math.floor(k / r) : k % c, row = down ? k % r : Math.floor(k / c), x = m + col * (cw + gap), y = m + row * (ch + gap), z = up > 1 || o.fit === 'fit' ? Math.min(cw / p.w, ch / p.h) : o.fit === 'own' ? num(o.pct, 10, 400, 100) / 100 : 1, w = p.w * z, h = p.h * z; cells.push({ i: p.i, x: x + (cw - w) / 2, y: y + (ch - h) / 2, w, h, box: [x, y, cw, ch] }); });
    return { W, H, cells };
  });
}
