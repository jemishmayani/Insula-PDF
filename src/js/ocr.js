// Text recognition with Tesseract, run entirely on this device.
const at = p => new URL('../lib/' + p, import.meta.url).href;
export async function recognise(langs, job) {
  if (!window.Tesseract) await new Promise((r, j) => { const s = document.createElement('script'); s.src = at('ocr/tesseract.js'); s.onload = r; s.onerror = () => j(new Error('the text recogniser is missing')); document.head.append(s); });
  const text = async p => (await fetch(at(p))).text(), packs = {}; for (const l of langs.split('+')) packs[l] = new Uint8Array(await (await fetch(at(`ocr/${l}.bin`))).arrayBuffer());
  // The worker gets its language files by message instead of over the network.
  const url = URL.createObjectURL(new Blob([`const P={};const F=self.fetch;self.fetch=(u,o)=>{const m=/\\/(\\w+)\\.traineddata/.exec(String(u));return m?new Promise(r=>{const t=()=>P[m[1]]?r(new Response(P[m[1]])):setTimeout(t,20);t()}):F(u,o)};const C=new BroadcastChannel('insula-ocr');C.onmessage=e=>Object.assign(P,e.data);C.postMessage('hi');\n`, await text('ocr/core.js'), '\n', await text('ocr/worker.js')], { type: 'text/javascript' }));
  const ch = new BroadcastChannel('insula-ocr'); ch.onmessage = e => { if (e.data === 'hi') ch.postMessage(packs); };
  const w = await Tesseract.createWorker(langs.split('+'), 1, { workerPath: url, workerBlobURL: false, corePath: at('ocr/core.js'), langPath: 'https://local', cacheMethod: 'none' });
  try { await job(async c => { const r = await w.recognize(c, {}, { blocks: true, text: false }), o = []; for (const b of r.data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) { const h = Math.max(6, (l.rowAttributes?.rowHeight || l.bbox.y1 - l.bbox.y0) * .8); for (const x of l.words) if (x.text.trim() && x.confidence > 25) o.push({ text: x.text, x0: x.bbox.x0, x1: x.bbox.x1, y: l.baseline ? l.baseline.y0 + (l.baseline.y1 - l.baseline.y0) * ((x.bbox.x0 - l.baseline.x0) / Math.max(1, l.baseline.x1 - l.baseline.x0)) : l.bbox.y1, h }); } return o; }); } finally { await w.terminate(); ch.close(); URL.revokeObjectURL(url); }
}
