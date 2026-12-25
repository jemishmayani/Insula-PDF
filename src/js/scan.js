// The scanning tools as the rest of the app sees them. The heavy part runs in a worker; without one it runs here.
let w, seq = 0, near; const wait = new Map();
function worker() { if (w !== undefined) return w; try { w = new Worker(new URL('./scanwork.js', import.meta.url), { type: 'module' }); w.onmessage = e => { wait.get(e.data.id)?.(e.data.r); wait.delete(e.data.id); }; w.onerror = () => { w = null; for (const [, f] of wait) f({ error: 'worker' }); wait.clear(); }; } catch { w = null; } return w; }
async function run(op, d, wd, h, o) { const q = worker(); if (q) { const id = ++seq, r = await new Promise(ok => { wait.set(id, ok); q.postMessage({ id, op, d, w: wd, h, o }); }); if (r?.error !== 'worker') { if (r?.error) throw new Error(r.error); return r; } } near ||= await import('./scanwork.js'); return near.work({ op, d, w: wd, h, o }); }
const small = (src, W, H, max) => { const k = Math.min(1, max / Math.max(W, H)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k)); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); return { c, k, d: g.getImageData(0, 0, c.width, c.height).data }; };
export const open = async blob => createImageBitmap(blob, { imageOrientation: 'from-image' });
// Finds the page in a picture. The answer is in fractions of the picture, so it fits any size of it.
export async function find(src, W, H, max = 560) { const s = small(src, W, H, max), r = await run('detect', s.d, s.c.width, s.c.height); return r && { quad: r.quad.map((v, i) => v / (i % 2 ? s.c.height : s.c.width)), score: r.score }; }
export async function map(src, W, H) { const s = small(src, W, H, 900); await run('map', s.d, s.c.width, s.c.height); return [s.c.width, s.c.height]; }
export const snap = (op, o) => run(op, null, 0, 0, o);
export const looks = async (src, W, H, list) => { const s = small(src, W, H, 170), l = await run('looks', s.d, s.c.width, s.c.height, { looks: list }); return l.map(d => { const c = document.createElement('canvas'); c.width = s.c.width; c.height = s.c.height; c.getContext('2d').putImageData(new ImageData(d, c.width, c.height), 0, 0); return c.toDataURL('image/jpeg', .8); }); };
export const plain = p => !p.quad && !p.turn && (p.look || 'none') === 'none' && !p.bright && !p.contrast && !p.sharp;
// A hair inside the edges, so no strip of the table shows. A corner that lies on the edge of the photo stays there.
const tuck = q => { const c = [0, 1].map(k => (q[k] + q[k + 2] + q[k + 4] + q[k + 6]) / 4); return q.map((v, i) => v <= .001 || v >= .999 ? v : c[i % 2] + (v - c[i % 2]) * .994); };
// Makes the finished page: straightened, turned and with its look. Gives a canvas.
export async function make(p, max = 3600, bm) {
  const own = !bm; bm ||= await open(p.blob); try { const lim = Math.max(max * 1.25, 900), s = small(bm, bm.width, bm.height, p.quad ? Math.min(5200, lim * 1.6) : max); if (plain(p)) return s.c;
    const r = await run('make', s.d, s.c.width, s.c.height, { quad: p.quad ? tuck(p.quad).map((v, i) => v * (i % 2 ? s.c.height : s.c.width)) : null, turn: p.turn || 0, max, look: p.look || 'none', bright: p.bright || 0, contrast: p.contrast || 0, sharp: p.sharp || 0 }), c = document.createElement('canvas'); c.width = r.w; c.height = r.h; c.getContext('2d').putImageData(new ImageData(r.d, r.w, r.h), 0, 0); return c;
  } finally { if (own) bm.close?.(); }
}
export const LOOKS = [['none', 'Original'], ['auto', 'Auto'], ['pro', 'Document'], ['bw', 'Black and white'], ['grey', 'Grey'], ['board', 'Whiteboard'], ['bright', 'Brighten'], ['high', 'High contrast'], ['xray', 'X-ray'], ['detail', 'X-ray detail'], ['neg', 'Negative']];
export const fresh = (blob, o = {}) => ({ id: Math.random().toString(36).slice(2, 9), blob, name: '', quad: null, turn: 0, look: 'none', bright: 0, contrast: 0, sharp: 0, ...o });
export const jpeg = (c, q = .88) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('the picture is too large for this device')), 'image/jpeg', q));
// For the build machines: draws a page on a table, finds it, and says how far off the corners were.
export async function selfTest() { const c = document.createElement('canvas'), g = c.getContext('2d'), q = [150, 180, 640, 140, 690, 860, 110, 820]; c.width = 800; c.height = 1000; g.fillStyle = '#7a5a3c'; g.fillRect(0, 0, 800, 1000); g.fillStyle = '#efece4'; g.beginPath(); for (let i = 0; i < 4; i++) g.lineTo(q[2 * i], q[2 * i + 1]); g.fill(); g.fillStyle = '#333'; for (let y = 260; y < 760; y += 40) g.fillRect(200, y, 380, 9); const r = await find(c, 800, 1000); if (!r) return 'none'; const off = Math.max(...r.quad.map((v, i) => Math.abs(v * (i % 2 ? 1000 : 800) - q[i]))), p = await make({ blob: await jpeg(c), quad: r.quad, look: 'bw' }, 900); return `${off < 6 ? 'ok' : Math.round(off)}:${p.width > 300 && p.height > p.width ? 'made' : 'bad'}`; }
