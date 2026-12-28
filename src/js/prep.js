// Runs beside the app: unlocks files and reads their annotations, so that the screen stays free while a large file opens.
import { importAnnots, unlocked } from './pdfio.js';
const JOBS = { importAnnots, unlocked };
onmessage = async e => {
  const { id, job, args } = e.data;
  try { let r = await JOBS[job](...args); if (r?.bytes && r.bytes === args[0]) r = { ...r, bytes: null, same: true }; const b = r?.bytes || (r instanceof Uint8Array ? r : null); postMessage({ id, r }, b ? [b.buffer] : []); } catch (x) { postMessage({ id, e: String(x?.message || x) }); }
};
postMessage({ up: true });
