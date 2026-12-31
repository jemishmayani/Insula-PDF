// Colours with meanings, and a study sheet made from the marks in a PDF.
import { S, cfg, saveCfg, cur, toast, bus, busy } from './state.js';
import { dlg, newDoc, listed, NAME } from './app.js';
import { esc } from './core.js';
import * as host from './host.js';
export const TINTS = [['#ffd84d', 'Yellow'], ['#a5e887', 'Green'], ['#8fd6ff', 'Blue'], ['#ffb0cf', 'Pink'], ['#ffbe78', 'Orange']];
const IDEAS = ['Key fact', 'Management', 'Anatomy or definition', 'Viva question', 'Exception or pitfall'], low = c => String(c || '').toLowerCase();
export const meaning = c => cfg.means?.[low(c)] || '';
export const tint = c => meaning(c) || TINTS.find(t => t[0] === low(c))?.[1] || 'Other colours';
export async function names() {
  const r = await dlg({ title: 'What your colours mean', body: `<p>Give each colour a meaning. You then see it when you pick the colour, and you can sort your annotations by it.</p><div class="mns">${TINTS.map(([c, n], i) => `<label><i style="background:${c}"></i><input type="text" name="m${i}" maxlength="40" value="${esc(meaning(c))}" placeholder="${n}" aria-label="Meaning of ${n.toLowerCase()}"></label>`).join('')}</div><button type="button" class="sb" data-fill>Fill in names for studying</button>`, ok: 'Save', open: d => { d.querySelector('[data-fill]').onclick = () => d.querySelectorAll('.mns input').forEach((x, i) => { if (!x.value.trim()) x.value = IDEAS[i]; }); } });
  if (!r) return; cfg.means = Object.fromEntries(TINTS.map(([c], i) => [c, (r['m' + i] || '').trim()]).filter(x => x[1])); saveCfg(); bus.commentMark?.(); bus.strip?.();
}
// The words that a mark covers, with what was written about it.
const said = a => [a.quote || a.text || '', a.note || '', ...(a.replies || []).map(x => x.text)].map(x => x.replace(/\s+/g, ' ').trim());
export async function sheet() {
  const all = listed().filter(({ a }) => said(a).some(Boolean)); if (!all.length) { toast('Highlight some text first'); return; } const used = [...TINTS.map(t => t[0]).filter(c => all.some(x => low(x.a.color) === c)), ...(all.some(x => !TINTS.some(t => t[0] === low(x.a.color))) ? ['other'] : [])], group = x => TINTS.some(t => t[0] === low(x.a.color)) ? low(x.a.color) : 'other';
  const r = await dlg({ title: 'Study sheet', body: `<p>Everything you marked or wrote in this PDF, on one sheet, with page numbers.</p><label>Put together by<select name="by"><option value="mean">Colour and its meaning</option><option value="page">Page</option></select></label><label>Include</label>${used.map(c => `<label class="ck tn"><input type="checkbox" name="c_${c}" checked><i style="background:${c === 'other' ? 'var(--mut)' : c}"></i><span>${esc(c === 'other' ? 'Other colours' : tint(c))} <small>${all.filter(x => group(x) === c).length}</small></span></label>`).join('')}<label>Make<select name="as"><option value="pdf">A PDF, opened here</option><option value="docx">A Word file</option><option value="md">A text file</option></select></label>`, ok: 'Make it' });
  if (!r) return; const l = all.filter(x => r['c_' + group(x)]); if (!l.length) { toast('Choose at least one colour'); return; } const name = cur().name.replace(/\.pdf$/i, ''), rows = [{ h: 1, t: name }]; let last = null;
  const heads = r.by === 'page' ? l.map(x => [x.n, `Page ${x.n + 1}`, x]) : used.flatMap(c => l.filter(x => group(x) === c).map(x => [c, c === 'other' ? 'Other colours' : tint(c), x]));
  for (const [k, title, { a, n }] of heads) { if (k !== last) { rows.push({ h: 2, t: title }); last = k; } const [q, ...notes] = said(a); rows.push({ t: `${q || NAME[a.type] || 'Mark'}${r.by === 'page' ? '' : ` (p. ${n + 1})`}` }); for (const t of notes) if (t) rows.push({ t, sub: true }); }
  const text = rows.map(x => x.h ? `${x.h === 1 ? '' : '\n'}${'#'.repeat(x.h)} ${x.t}` : x.sub ? `    ${x.t}` : `- ${x.t}`).join('\n'), io = await import('./pdfio.js');
  if (r.as === 'pdf') { const b = await busy('Making your study sheet', () => io.fromText(text, `${name}, study sheet`)); if (innerWidth < 760) S.right = false; if (b) await newDoc(`${name} - study sheet.pdf`, b); return; }
  const data = r.as === 'md' ? text : (await import('./tables.js')).docx([rows.map(x => ({ text: x.h ? x.t : x.sub ? `\t${x.t}` : `•  ${x.t}`, size: x.h === 1 ? 20 : x.h === 2 ? 14 : 11, b: !!x.h }))], p => p.b), s = await host.save(`${name} - study sheet.${r.as}`, data); if (s) toast(`Saved ${s.name || 'the study sheet'}`);
}
