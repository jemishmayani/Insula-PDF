// Certificate-based signatures: making them, and checking the ones already in a file.
import * as L from '../lib/pdf-lib.js';
import { loadLib, paintForm } from './pdfio.js';
import { uid, measure } from './core.js';
const { PDFName, PDFDict, PDFArray, PDFHexString, PDFString } = L, N = s => PDFName.of(s);
const ROOM = 24000; // bytes kept free in the file for the signature itself
let F; export async function forge() { if (F) return F; if (!window.forge) await new Promise((r, j) => { const s = document.createElement('script'); s.src = new URL('../lib/forge.js', import.meta.url).href; s.onload = r; s.onerror = () => j(new Error('the signing part is missing')); document.head.append(s); }); return F = window.forge; }
const bin = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; }, raw = s => Uint8Array.from(s, c => c.charCodeAt(0)), hexOf = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const join = l => { const o = new Uint8Array(l.reduce((s, p) => s + p.length, 0)); let k = 0; for (const p of l) { o.set(p, k); k += p.length; } return o; };
const hash = async (alg, b) => { if (crypto.subtle) return new Uint8Array(await crypto.subtle.digest(alg, b)); const m = (await forge()).md[alg.replace('-', '').toLowerCase()].create(); for (let i = 0; i < b.length; i += 65536) m.update(bin(b.subarray(i, i + 65536))); return raw(m.digest().bytes()); };

/* ---------- certificates ---------- */
const OID = { '2.5.4.3': 'CN', '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.6': 'C', '1.2.840.113549.1.9.1': 'E' };
function readCert(node) {
  const a = F.asn1, der = raw(a.toDer(node).getBytes()), t = node.value[0].value, o = t[0].tagClass === 128 ? 1 : 0;
  const text = x => { if (x.type === a.Type.BMPSTRING) { let s = ''; for (let i = 0; i + 1 < x.value.length; i += 2) s += String.fromCharCode(x.value.charCodeAt(i) * 256 + x.value.charCodeAt(i + 1)); return s; } try { return x.type === a.Type.UTF8 ? F.util.decodeUtf8(x.value) : x.value; } catch { return String(x.value); } };
  const name = n => { const r = {}; for (const s of n.value) for (const at of s.value) { const k = OID[a.derToOid(at.value[0].value)]; if (k) r[k] ||= text(at.value[1]); } return r; }, when = x => x.type === a.Type.UTCTIME ? a.utcTimeToDate(x.value) : a.generalizedTimeToDate(x.value);
  const spki = t[o + 5]; return { der, serial: hexOf(raw(t[o].value)), issuerDer: a.toDer(t[o + 2]).getBytes(), subjectDer: a.toDer(t[o + 4]).getBytes(), issuer: name(t[o + 2]), subject: name(t[o + 4]), from: when(t[o + 3].value[0]), to: when(t[o + 3].value[1]), spki, spkiDer: raw(a.toDer(spki).getBytes()), alg: a.derToOid(spki.value[0].value[0].value), curve: spki.value[0].value[1]?.type === a.Type.OID ? a.derToOid(spki.value[0].value[1].value) : null };
}
export const printOf = async c => hexOf(await hash('SHA-256', c.der));
export const nameOf = c => c.subject.CN || c.subject.O || c.subject.E || 'Unnamed certificate';
// Opens a .p12 or .pfx file. Returns what is needed to sign with it.
export async function openId(bytes, password) {
  await forge(); let p; try { p = F.pkcs12.pkcs12FromAsn1(F.asn1.fromDer(bin(bytes)), false, password || ''); } catch (e) { throw new Error(/password|MAC/i.test(e.message) ? 'the password for the certificate file is wrong' : /RSA/.test(e.message) ? 'this certificate uses a type of key that Insula can only read from the Windows certificate store' : 'this is not a usable certificate file'); }
  const all = b => Object.values(p.getBags({ bagType: b }))[0] || [], key = [...all(F.pki.oids.pkcs8ShroudedKeyBag), ...all(F.pki.oids.keyBag)].find(b => b.key)?.key, certs = all(F.pki.oids.certBag).map(b => b.cert).filter(Boolean); if (!key) throw new Error('there is no usable private key in this file');
  const mine = certs.find(c => c.publicKey.n && c.publicKey.n.equals(key.n)); if (!mine) throw new Error('the certificate and the key in this file do not belong together');
  return { key, cert: mine, certs, info: readCert(F.pki.certificateToAsn1(mine)) };
}
// Makes a certificate for people who do not have one. It proves the file has not changed, but nobody has checked the name in it.
export async function newId(name, email, password) {
  await forge(); let key;
  if (crypto.subtle) { const k = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']); key = F.pki.privateKeyFromAsn1(F.pki.unwrapRsaPrivateKey ? F.pki.unwrapRsaPrivateKey(F.asn1.fromDer(bin(new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey))))) : F.asn1.fromDer(bin(new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey))))); }
  else key = await new Promise((r, j) => F.pki.rsa.generateKeyPair({ bits: 2048, workers: 0 }, (e, k) => e ? j(e) : r(k.privateKey)));
  const c = F.pki.createCertificate(), who = [{ name: 'commonName', value: name, valueTagClass: F.asn1.Type.UTF8 }, ...(email ? [{ name: 'emailAddress', value: email }] : [])]; c.publicKey = F.pki.setRsaPublicKey(key.n, key.e); c.serialNumber = '00' + hexOf(crypto.getRandomValues(new Uint8Array(16))); c.validity.notBefore = new Date(Date.now() - 864e5); c.validity.notAfter = new Date(); c.validity.notAfter.setFullYear(c.validity.notAfter.getFullYear() + 5); c.setSubject(who); c.setIssuer(who);
  c.setExtensions([{ name: 'basicConstraints', cA: false }, { name: 'keyUsage', digitalSignature: true, nonRepudiation: true, critical: true }, { name: 'subjectKeyIdentifier' }]); c.sign(key, F.md.sha256.create());
  return raw(F.asn1.toDer(F.pkcs12.toPkcs12Asn1(key, [c], password, { algorithm: 'aes256', friendlyName: name, count: 100000 })).getBytes());
}

/* ---------- signing ---------- */
// Adds an empty signature at the end of the file without touching what is already there, so earlier signatures stay valid.
async function prepare(bytes, o) {
  const pdf = await loadLib(bytes, { forIncrementalUpdate: true }), ctx = pdf.context, page = pdf.getPage(o.at?.page || 0), names = new Set(); if (pdf.isEncrypted) throw new Error('remove the password first, then sign');
  let af = pdf.catalog.lookupMaybe(N('AcroForm'), PDFDict); if (!af) { af = ctx.obj({ Fields: [] }); pdf.catalog.set(N('AcroForm'), ctx.register(af)); } let fields = af.lookupMaybe(N('Fields'), PDFArray); if (!fields) { fields = ctx.obj([]); af.set(N('Fields'), fields); }
  for (let i = 0; i < fields.size(); i++) { const f = fields.lookup(i); if (f instanceof PDFDict) names.add(f.lookup(N('T'))?.decodeText?.()); } let n = 1; while (names.has('Signature' + n)) n++; af.set(N('SigFlags'), ctx.obj(3));
  const uni = s => PDFHexString.fromText(s), now = new Date(), d = PDFString.of(`D:${now.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`);
  const sig = ctx.register(ctx.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', ByteRange: [0, 9999999991, 9999999992, 9999999993], Contents: PDFHexString.of('0'.repeat(ROOM * 2)), Name: uni(o.name), M: d, ...(o.reason ? { Reason: uni(o.reason) } : {}), ...(o.place ? { Location: uni(o.place) } : {}), Prop_Build: { App: { Name: 'InsulaPDF' } } }));
  const w = { Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: uni('Signature' + n), V: sig, F: o.at ? 132 : 134, Rect: o.at ? o.at.rect : [0, 0, 0, 0], P: page.ref };
  if (o.at) w.AP = { N: await look(pdf, o, now) };
  const wr = ctx.register(ctx.obj(w)); page.node.addAnnot(wr); fields.push(wr);
  return pdf.commit({ useObjectStreams: false, updateFieldAppearances: false });
}
// What the reader sees on the page: the drawn signature, if any, beside the facts.
async function look(pdf, o, now) {
  const { w, h, turn } = o.at, list = [], half = o.img ? w * .42 : 0, x = half + 6, room = w - x - 6;
  const rows = [['Digitally signed by', 0], [o.name, 1], [now.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), 0], ...(o.reason ? [[o.reason, 0]] : []), ...(o.place ? [[o.place, 0]] : [])]; let size = Math.min(10, (h - 8) / (rows.length * 1.3 + .25));
  list.push({ k: 'path', fill: '#ffffff', stroke: '#b97f0a', w: .8, d: [['M', .5, .5], ['L', w - .5, .5], ['L', w - .5, h - .5], ['L', .5, h - .5], ['Z']] });
  let y = h - (h - rows.length * size * 1.3) / 2; for (const [t, b] of rows) { const k = b ? size * 1.15 : size, m = measure(t, { bold: !!b }, k), s = k * Math.min(1, room / m); y -= size * 1.3; list.push({ k: 'text', str: t, x, y: y + size * .3, rot: 0, w: measure(t, { bold: !!b }, s), size: s, font: 'sans', bold: !!b, color: b ? '#171b20' : '#59626b' }); }
  const imgs = {}; if (o.img) { imgs.s = o.img.url; const k = Math.min((half - 8) / o.img.w, (h - 10) / o.img.h), iw = o.img.w * k, ih = o.img.h * k; list.push({ k: 'img', id: 's', m: [iw, 0, 0, ih, 6 + (half - 8 - iw) / 2, (h - ih) / 2] }); }
  return paintForm(pdf, list, imgs, [0, 0, w, h], { 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, 0, 0], 180: [-1, 0, 0, -1, 0, 0], 270: [0, -1, 1, 0, 0, 0] }[turn || 0]);
}
const find = (b, s, from) => { const p = raw(s); out: for (let i = from; i <= b.length - p.length; i++) { for (let k = 0; k < p.length; k++) if (b[i + k] !== p[k]) continue out; return i; } return -1; };
// id: {key, cert, certs} from openId, or {sign: async bytes -> signature} for the Windows certificate store.
// o: {name, reason, place, img, at: {page, rect, w, h, turn}}
export async function sign(bytes, id, o) {
  const f = await prepare(bytes, o), from = Math.min(bytes.length, f.length), r = find(f, '/ByteRange', from), c = find(f, '<' + '0'.repeat(64), from); if (r < 0 || c < 0) throw new Error('this file is built in a way that cannot be signed');
  const a = c, b = c + ROOM * 2 + 2, end = f.indexOf(93, r), start = f.indexOf(91, r), range = `[0 ${a} ${b} ${f.length - b}`; f.set(raw(range.padEnd(end - start)), start);
  const data = join([f.subarray(0, a), f.subarray(b)]), der = id.sign ? await id.sign(data) : cms(id, await hash('SHA-256', data)); if (!der?.length) return null; if (der.length > ROOM) throw new Error('the signature is larger than expected'); f.set(raw(hexOf(der)), a + 1); return f;
}
// The signature package (CMS). Built by hand because the file's digest is already known.
function cms(id, digest) {
  const a = F.asn1, T = a.Type, U = 0, X = 128, m = (cls, type, con, v) => a.create(cls, type, con, v), seq = v => m(U, T.SEQUENCE, true, v), set = v => m(U, T.SET, true, v), oid = o => m(U, T.OID, false, a.oidToDer(o).getBytes()), nul = () => m(U, T.NULL, false, ''), oct = v => m(U, T.OCTETSTRING, false, v), int = v => m(U, T.INTEGER, false, a.integerToDer(v).getBytes());
  const sha = () => seq([oid('2.16.840.1.101.3.4.2.1'), nul()]), certs = [id.cert, ...id.certs.filter(c => c !== id.cert)].map(c => F.pki.certificateToAsn1(c)), mine = certs[0].value[0].value, o = mine[0].tagClass === X ? 1 : 0, now = new Date();
  const md = F.md.sha256.create(); md.update(a.toDer(certs[0]).getBytes()); // names the exact certificate, so it cannot be swapped
  const attrs = [seq([oid('1.2.840.113549.1.9.3'), set([oid('1.2.840.113549.1.7.1')])]), seq([oid('1.2.840.113549.1.9.5'), set([m(U, T.UTCTIME, false, a.dateToUtcTime(now))])]), seq([oid('1.2.840.113549.1.9.4'), set([oct(bin(digest))])]), seq([oid('1.2.840.113549.1.9.16.2.47'), set([seq([seq([seq([oct(md.digest().getBytes())])])])])])].map(x => [a.toDer(x).getBytes(), x]).sort((p, q) => p[0] < q[0] ? -1 : 1).map(x => x[1]);
  const h = F.md.sha256.create(); h.update(a.toDer(set(attrs)).getBytes()); const sig = id.key.sign(h);
  const info = seq([int(1), seq([mine[o + 2], mine[o]]), sha(), m(X, 0, true, attrs), seq([oid('1.2.840.113549.1.1.1'), nul()]), oct(sig)]);
  return raw(a.toDer(seq([oid('1.2.840.113549.1.7.2'), m(X, 0, true, [seq([int(1), set([sha()]), seq([oid('1.2.840.113549.1.7.1')]), m(X, 0, true, certs), set([info])])])])).getBytes());
}

/* ---------- checking ---------- */
const HASH = { '1.3.14.3.2.26': 'SHA-1', '2.16.840.1.101.3.4.2.1': 'SHA-256', '2.16.840.1.101.3.4.2.2': 'SHA-384', '2.16.840.1.101.3.4.2.3': 'SHA-512' }, SIGH = { '1.2.840.113549.1.1.5': 'SHA-1', '1.2.840.113549.1.1.11': 'SHA-256', '1.2.840.113549.1.1.12': 'SHA-384', '1.2.840.113549.1.1.13': 'SHA-512', '1.2.840.10045.4.1': 'SHA-1', '1.2.840.10045.4.3.2': 'SHA-256', '1.2.840.10045.4.3.3': 'SHA-384', '1.2.840.10045.4.3.4': 'SHA-512' }, CURVE = { '1.2.840.10045.3.1.7': ['P-256', 32], '1.3.132.0.34': ['P-384', 48], '1.3.132.0.35': ['P-521', 66] };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
async function holds(cert, sigAlg, alg, data, sig) { // was `data` signed with this certificate's key?
  const rsa = cert.alg === '1.2.840.113549.1.1.1' || cert.alg === '1.2.840.113549.1.1.10', pss = sigAlg.oid === '1.2.840.113549.1.1.10'; alg = SIGH[sigAlg.oid] || alg;
  if (!crypto.subtle) { if (!rsa || pss) return null; const m = F.md[alg.replace('-', '').toLowerCase()].create(); m.update(bin(data)); try { return F.pki.publicKeyFromAsn1(cert.spki).verify(m.digest().bytes(), bin(sig)); } catch { return false; } }
  if (rsa) { let salt = 20; if (pss) { const p = sigAlg.params?.value || []; for (const x of p) { if (x.type === 0) alg = HASH[F.asn1.derToOid(x.value[0].value[0].value)] || alg; if (x.type === 2) salt = F.util.createBuffer(x.value[0].value).getInt(x.value[0].value.length * 8); } } const n = pss ? 'RSA-PSS' : 'RSASSA-PKCS1-v1_5', k = await crypto.subtle.importKey('spki', cert.spkiDer, { name: n, hash: alg }, false, ['verify']); return crypto.subtle.verify({ name: n, saltLength: salt }, k, sig, data); }
  const c = CURVE[cert.curve]; if (!c) return null; const s = F.asn1.fromDer(bin(sig)).value.map(x => { let v = raw(x.value); while (v.length > c[1]) v = v.subarray(1); const o = new Uint8Array(c[1]); o.set(v, c[1] - v.length); return o; }), k = await crypto.subtle.importKey('spki', cert.spkiDer, { name: 'ECDSA', namedCurve: c[0] }, false, ['verify']); return crypto.subtle.verify({ name: 'ECDSA', hash: alg }, k, join(s), data);
}
// -> [{state: 'good' | 'later' | 'bad' | 'unknown', why, name, reason, place, when, cert, certs}], oldest first
export async function check(bytes) {
  const pdf = await loadLib(bytes), out = [], seen = new Set(), num = x => x?.asNumber?.() ?? NaN, str = x => x?.decodeText?.() || '';
  const af = pdf.catalog.lookupMaybe(N('AcroForm'), PDFDict), sigs = [], visit = (l, ft) => { for (let i = 0; i < (l?.size() || 0); i++) { const f = l.lookup(i); if (!(f instanceof PDFDict) || seen.has(f)) continue; seen.add(f); const t = f.lookup(N('FT')) || ft, v = f.lookup(N('V')); if (String(t) === '/Sig' && v instanceof PDFDict && !seen.has(v)) { seen.add(v); sigs.push(v); } const k = f.lookup(N('Kids')); if (k instanceof PDFArray) visit(k, t); } }; visit(af?.lookupMaybe(N('Fields'), PDFArray)); if (!sigs.length) return out; await forge();
  for (const v of sigs) {
    const s = { name: str(v.lookup(N('Name'))), reason: str(v.lookup(N('Reason'))), place: str(v.lookup(N('Location'))), when: null, state: 'bad', why: '', end: 0 }; out.push(s);
    try {
      const sub = String(v.lookup(N('SubFilter'))), R = v.lookup(N('ByteRange')), r = R instanceof PDFArray ? R.asArray().map((_, i) => num(R.lookup(i))) : []; if (r.length !== 4 || r[0] !== 0 || r.some(x => !(x >= 0)) || r[1] >= r[2] || r[2] + r[3] > bytes.length) { s.why = 'The signature does not say correctly which part of the file it covers.'; continue; } s.end = r[2] + r[3];
      const gap = bin(bytes.subarray(r[1], r[2])).trim(); if (!/^<[0-9a-fA-F\s]*>$/.test(gap)) { s.why = 'Part of the file is not covered by the signature.'; continue; } const h = gap.replace(/[^0-9a-fA-F]/g, ''), der = new Uint8Array(h.length >> 1); for (let i = 0; i < der.length; i++) der[i] = parseInt(h.substr(i * 2, 2), 16);
      if (sub === '/ETSI.RFC3161') { s.state = 'unknown'; s.name = s.name || 'Time stamp'; s.why = 'This is a time stamp from a time service. Insula does not check these.'; continue; } if (!/pkcs7|CAdES/i.test(sub)) { s.state = 'unknown'; s.why = 'This is an old kind of signature that Insula cannot check.'; continue; }
      const a = F.asn1, top = a.fromDer(F.util.createBuffer(bin(der)), { strict: false, parseAllBytes: false }), sd = top.value[1].value[0].value, certs = (sd.find(x => x.tagClass === 128 && x.type === 0)?.value || []).filter(x => x.tagClass === 0).map(readCert), si = sd.at(-1).value[0].value, sid = si[1];
      const cert = certs.find(c => sid.tagClass === 128 ? bin(c.der).includes(sid.value) : a.toDer(sid.value[0]).getBytes() === c.issuerDer && hexOf(raw(sid.value[1].value)).replace(/^(00)+/, '') === c.serial.replace(/^(00)+/, '')); if (!cert) { s.why = "The signer's certificate is missing from the signature."; continue; } s.cert = cert; s.certs = certs; s.name = nameOf(cert); s.fp = hexOf(await hash('SHA-256', cert.der)); s.self = cert.issuerDer === cert.subjectDer;
      const alg = HASH[a.derToOid(si[2].value[0].value)]; if (!alg) { s.state = 'unknown'; s.why = 'The signature uses a method Insula does not know.'; continue; } s.weak = alg === 'SHA-1';
      const signed = si[3].tagClass === 128 ? si[3] : null, k = signed ? 4 : 3, sa = { oid: a.derToOid(si[k].value[0].value), params: si[k].value[1] }, sig = raw(si[k + 1].value), data = join([bytes.subarray(0, r[1]), bytes.subarray(r[2], s.end)]), inner = sub === '/adbe.pkcs7.sha1' ? raw(sd[2].value[1].value[0].value) : null; let ok, body = data;
      if (inner) { if (!same(inner, await hash('SHA-1', data))) { s.why = 'The file was changed after it was signed.'; continue; } body = inner; }
      if (signed) { const at = {}; for (const x of signed.value) at[a.derToOid(x.value[0].value)] = x.value[1].value[0]; const md = at['1.2.840.113549.1.9.4'], t = at['1.2.840.113549.1.9.5']; if (t) s.when = t.type === a.Type.UTCTIME ? a.utcTimeToDate(t.value) : a.generalizedTimeToDate(t.value); if (!md || !same(raw(md.value), await hash(alg, body))) { s.why = 'The file was changed after it was signed.'; continue; } ok = await holds(cert, sa, alg, raw('\x31' + a.toDer(signed).getBytes().slice(1)), sig); }
      else ok = await holds(cert, sa, alg, body, sig);
      if (ok === null) { s.state = 'unknown'; s.why = 'The certificate uses a type of key Insula cannot check.'; continue; } if (!ok) { s.why = 'The signature does not match its certificate.'; continue; }
      if (!s.when) { const m = /D:(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?(\d\d)?/.exec(str(v.lookup(N('M')))); if (m) s.when = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4] || 0, +m[5] || 0, +m[6] || 0)); }
      s.old = s.when && (s.when < cert.from || s.when > cert.to); s.state = 'good';
    } catch (e) { console.warn(e); s.state = 'unknown'; s.why = 'Insula could not read this signature.'; }
  }
  out.sort((a, b) => a.end - b.end); const rest = bin(bytes.subarray(out.at(-1).end)).trim();
  // Anything after a signature is an addition. Another signature is normal; anything else deserves a warning.
  for (const [i, s] of out.entries()) if (s.state === 'good' && (i < out.length - 1 || rest)) { s.state = 'later'; s.more = i < out.length - 1 && !rest; } return out;
}
export const b64 = b => btoa(bin(b)), unb64 = s => raw(atob(s));
