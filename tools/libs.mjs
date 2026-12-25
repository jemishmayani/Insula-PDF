// Copies the third party libraries and fonts the app uses into src/lib.
import fs from 'node:fs'; import path from 'node:path';
const N = 'node_modules/', L = 'src/lib/'; fs.rmSync(L, { recursive: true, force: true }); for (const d of ['', 'cmaps', 'fonts14', 'fonts', 'ocr']) fs.mkdirSync(L + d, { recursive: true });
const cp = (a, b) => fs.copyFileSync(N + a, L + b), P = 'pdfjs-dist/';
cp(P + 'legacy/build/pdf.min.mjs', 'pdf.js'); cp(P + 'legacy/build/pdf.worker.min.mjs', 'pdf.worker.js'); cp('@cantoo/pdf-lib/dist/pdf-lib.esm.min.js', 'pdf-lib.js');
for (const [d, o] of [['cmaps', 'cmaps'], ['standard_fonts', 'fonts14']]) for (const f of fs.readdirSync(N + P + d)) cp(`${P}${d}/${f}`, `${o}/${f}`);
cp('node-forge/dist/forge.min.js', 'forge.js'); fs.existsSync(N + 'qrcode-generator/dist/qrcode.js') ? cp('qrcode-generator/dist/qrcode.js', 'qr.js') : cp('qrcode-generator/qrcode.js', 'qr.js'); cp('jszip/dist/jszip.min.js', 'jszip.js'); cp('docx-preview/dist/docx-preview.min.js', 'docx.js'); cp('ssf/ssf.js', 'ssf.js');
fs.mkdirSync(L + 'foliate/vendor', { recursive: true }); for (const f of ['epub.js', 'epubcfi.js', 'mobi.js', 'fb2.js', 'vendor/fflate.js']) cp('foliate-js/' + f, 'foliate/' + f);
fs.writeFileSync(L + 'version.js', `export default '${JSON.parse(fs.readFileSync('package.json')).version}';\n`);
cp('tesseract.js/dist/tesseract.min.js', 'ocr/tesseract.js'); cp('tesseract.js/dist/worker.min.js', 'ocr/worker.js'); cp('tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'ocr/core.js');
for (const l of ['eng', 'hin', 'guj']) cp(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `ocr/${l}.bin`);
let css = ''; const add = (fam, pkg, file, w, st = 'normal') => { cp(`${pkg}/files/${file}`, 'fonts/' + file); css += `@font-face{font-family:'${fam}';font-weight:${w};font-style:${st};src:url(fonts/${file}) format('woff2')}\n`; };
for (const [f, p] of [['Arimo', 'arimo'], ['Tinos', 'tinos'], ['Cousine', 'cousine'], ['Carlito', 'carlito'], ['Caladea', 'caladea']]) for (const w of [400, 700]) for (const s of ['normal', 'italic']) add(f, `@fontsource/${p}`, `${p}-latin-${w}-${s}.woff2`, w, s);
for (const [f, p] of [['Caveat', 'caveat'], ['Dancing Script', 'dancing-script'], ['Great Vibes', 'great-vibes']]) add(f, `@fontsource/${p}`, `${p}-latin-400-normal.woff2`, 400);
add('Archivo Variable', '@fontsource-variable/archivo', 'archivo-latin-wght-normal.woff2', '100 900'); fs.writeFileSync(L + 'fonts.css', css);

// Licence texts of everything that ships inside the app.
let lic = 'Insula PDF includes these open source parts. Their licences follow.\n'; for (const p of ['pdfjs-dist', '@cantoo/pdf-lib', 'tesseract.js', 'tesseract.js-core', 'node-forge', 'jszip', 'docx-preview', 'ssf', 'foliate-js', 'qrcode-generator', 'lucide-static', '@fontsource/carlito', '@fontsource/caladea', '@fontsource/arimo', '@fontsource/tinos', '@fontsource/cousine', '@fontsource/caveat', '@fontsource/dancing-script', '@fontsource/great-vibes', '@fontsource-variable/archivo']) { const d = N + p, f = fs.readdirSync(d).find(x => /^licen[cs]e/i.test(x)), j = JSON.parse(fs.readFileSync(d + '/package.json')); lic += `\n\n===== ${p} ${j.version} (${j.license}) =====\n\n${f ? fs.readFileSync(path.join(d, f), 'utf8') : 'See https://www.npmjs.com/package/' + p}`; } fs.writeFileSync(L + 'licences.txt', lic + '\n\n===== Tesseract language data (Apache-2.0) =====\n\nhttps://github.com/tesseract-ocr/tessdata\n');
