// Autosave. A change goes into the open file a moment after the last touch, so there is nothing to press.
// It never writes when that could lose something: signed files, unapplied redactions, or a file that another program changed.
import { S, cfg, cur, bus, toast, stash } from './state.js';
import { build } from './app.js';
import * as host from './host.js';
let warned = false; const waits = new Map();
export const can = d => cfg.autosave !== false && !!d?.path && d.size > 0 && !d.noauto && !d.book && !(d.signed && !d.unsign) && !d.st.annots.some(a => a.type === 'redact');
export const why = d => d.book ? 'Marks in books are kept in the app' : !d.path ? 'Not in a file yet' : cfg.autosave === false ? '' : d.signed && !d.unsign ? 'Signed file: save it yourself' : d.st.annots.some(a => a.type === 'redact') ? 'Waiting for you to apply the redactions' : d.noauto === 'changed' ? 'Another app changed this file' : d.noauto ? 'This file cannot be written to' : '';
bus.auto = d => { clearTimeout(waits.get(d)); if (can(d)) waits.set(d, setTimeout(() => flush(d), Math.min(45000, Math.max(cfg.autowait || 2200, (d.saveMs || 0) * 8)))); };
export async function flush(d) {
  clearTimeout(waits.get(d)); waits.delete(d); if (!d?.dirty || !can(d)) return !d?.dirty; if (d.saving) { await d.saving; return d.dirty ? flush(d) : true; } if (S.cur === d && (S.editing || bus.acting?.() || bus.pend?.())) { bus.auto(d); return false; }
  let done; d.saving = new Promise(r => done = r); const st = d.st, t = performance.now();
  try { const b = await build({}, d), r = await host.write(d.path, b, d.size); d.saveMs = performance.now() - t;
    if (r === true) { d.size = b.length; d.savedAt = Date.now(); if (d.st === st) { d.dirty = false; host.setDirty(S.docs.some(x => x.dirty)); stash(d, true); } else bus.auto(d); }
    else { d.noauto = r === 'changed' ? 'changed' : true; if (r === 'changed') toast('Another app changed this file, so Insula stopped saving into it. Use Save as.'); else if (!warned) { warned = true; toast('Insula cannot write to this file. Your changes stay in the app. Use Save as to put them in a file.'); } }
  } catch (e) { console.error('autosave', e); d.noauto = true; toast('Saving by itself did not work. Use Save in the menu.'); } finally { d.saving = null; done(); }
  if (cur() === d) bus.chrome(); return !d.dirty;
}
export const flushAll = () => Promise.all(S.docs.map(flush));
document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
