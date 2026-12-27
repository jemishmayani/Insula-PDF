// The mouse pointer shows the tool in use: a pen in its colour, an eraser, a highlighter and so on.
import I from './icons.js';
// icon, and the point of the picture (0 to 24) that does the work
const C = { ink: ['ink', 2.5, 21.5], marker: ['hl', 3.5, 20], hl: ['hl', 3.5, 20], eraser: ['eraser', 7, 20], note: ['note', 2.5, 21], redact: ['redact', 12, 12], eimg: ['eimg', 12, 12], stamp: ['stamp', 12, 21], signature: ['ink', 2.5, 21.5] };
const LINE = { ul: 'M2 0h10M7 0v17M2 17h10', so: 'M2 0h10M7 0v17M2 17h10', sq: 'M2 0h10M7 0v17M2 17h10', rtext: 'M2 0h10M7 0v17M2 17h10' };
const url = (svg, w, h, x, y, back) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${svg}</svg>`)}") ${Math.round(x)} ${Math.round(y)}, ${back}`;
const tidy = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#1f6feb', pale = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 235; };
// Every line is drawn twice, white and wide below, dark on top, so the pointer is seen on any page.
export function cursor(tool, color) {
  const c = tidy(color); if (LINE[tool]) { const d = LINE[tool], extra = { ul: `<path d="M1 22h12" stroke="${c}" stroke-width="2.5"/>`, so: `<path d="M0 9h14" stroke="${c}" stroke-width="2.5"/>`, sq: `<path d="M0 22q1.75-3 3.5 0t3.5 0 3.5 0 3.500 0" stroke="${c}" stroke-width="1.8"/>`, rtext: '<path d="M0 8.500h14" stroke="#111" stroke-width="5"/>' }[tool]; return url(`<g fill="none" transform="translate(2 2)"><path d="${d}" stroke="#fff" stroke-width="3.6"/><path d="${d}" stroke="#15191d" stroke-width="1.5"/>${extra}</g>`, 18, 28, 9, 11, 'text'); }
  const t = C[tool]; if (!t) return ''; const k = 26 / 24, p = I[t[0]].replace(/ class="[^"]*"/g, ''), body = tool === 'eraser' ? '<path d="m5.100 11.100 8.800 8.800-1.800 1.800H8a2 2 0 0 1-1.400-.6l-4-4a2 2 0 0 1 0-2.800z" fill="#ffb0cf" stroke="none"/>' : '', tip = ['ink', 'hl', 'marker', 'signature'].includes(tool) ? `<circle cx="${t[1] + 1.2}" cy="${t[2] - 1.2}" r="2.600" fill="${c}" stroke="${pale(c) ? '#15191d' : '#fff'}" stroke-width=".8"/>` : '';
  return url(`<g transform="translate(1 1) scale(${k})" stroke-linecap="round" stroke-linejoin="round"><g fill="#fff" stroke="#fff" stroke-width="4.500">${p}</g>${body}<g fill="none" stroke="#15191d" stroke-width="1.700">${p}</g>${tip}</g>`, 30, 30, 1 + t[1] * k, 1 + t[2] * k, 'crosshair');
}
