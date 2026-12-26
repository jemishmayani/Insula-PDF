// A short record of what went wrong. It stays on this device. The person can copy it from Settings when asking for help.
// It never holds file names, words from a file, or anything typed.
import * as host from './host.js';
import VERSION from '../lib/version.js';
const KEY = 'insulaLog', MAX = 80; let list; try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { list = []; } if (!Array.isArray(list)) list = [];
let t = 0; const keep = () => { clearTimeout(t); t = 0; try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { } };
let names = () => []; export const hideNames = f => { names = f; };
const clean = s => { s = String(s); for (const n of names()) if (n && n.length > 2) s = s.split(n).join('[file]'); return s.replace(/data:[^\s"')]{40,}/g, '[data]').replace(/(content|file):\/\/[^\s"')]+/g, '[file]').replace(/[^\s"'(]*[\\/](?:Users|home|storage|Documents|Downloads)[\\/][^"'\n)]*/gi, '[file]').replace(/https?:\/\/[^\s"')]*?\/(js|lib)\//g, '$1/').slice(0, 700); };
export function note(kind, what) {
  const m = clean(what instanceof Error ? what.stack || what.message : what), l = list[list.length - 1]; if (l && l.k === kind && l.m === m) { l.n = (l.n || 1) + 1; l.t = Date.now(); } else { list.push({ t: Date.now(), k: kind, m }); if (list.length > MAX) list.splice(0, list.length - MAX); }
  if (kind === 'did') t ||= setTimeout(keep, 1500); else keep();
}
for (const [f, k] of [['error', 'error'], ['warn', 'warning']]) { const was = console[f].bind(console); console[f] = (...a) => { was(...a); try { note(k, a.map(x => x instanceof Error ? x.stack || x.message : typeof x === 'object' ? JSON.stringify(x) : x).join(' ')); } catch { } }; }
addEventListener('pagehide', () => { if (t) keep(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && t) keep(); });
export const wipe = () => { list = []; keep(); };
export async function report(files) {
  const n = navigator, mb = b => (b / 1048576).toFixed(1) + ' MB', at = x => new Date(x).toLocaleString('sv'); let sys = ''; try { sys = clean(await host.trouble()).trim(); } catch { }
  return [`Insula PDF ${VERSION}, ${host.platform} ${host.arch}`.trim(), `Made ${at(Date.now())}`, `Screen ${innerWidth} x ${innerHeight}, ${devicePixelRatio} dots a point${n.deviceMemory ? `, ${n.deviceMemory} GB memory or more` : ''}`, n.userAgent, `Open now: ${files.length ? files.map(f => `${f.pages} pages, ${mb(f.bytes)}, ${f.marks} marks`).join('; ') : 'nothing'}`, ...(sys ? ['', 'From the system', sys] : []), '', 'What happened, newest last', ...(list.length ? list.map(l => `${at(l.t)}  ${l.k}${l.n ? ` x${l.n}` : ''}: ${l.m}`) : ['nothing noted'])].join('\n');
}
