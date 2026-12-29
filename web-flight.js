// Web and Android: stands in for the parts of Node.js and FFmpeg that flight/*.mjs uses, so those files run unchanged in a worker
// (build-web.js points their imports here). The page decodes the video and hands over the pictures (see web-clean.js).
import { grey } from './web-pixels.js';

/* ---------- node:fs, node:os ---------- */
const files = new Map();
export const readFileSync = url => { const r = new XMLHttpRequest(); r.open('GET', url, false); r.send(); if (r.status >= 400) throw new Error('A file of Quad Sync is missing.'); return r.responseText; };
export const writeFile = async (p, text) => { files.set(p, text); };
export const rename = async (a, b) => { files.set(b, files.get(a)); files.delete(a); };
export const readFile = async p => files.get(p);
export default { availableParallelism: () => navigator.hardwareConcurrency || 4 };

/* ---------- node:worker_threads ---------- */
const helper = self.name === 'flight-helper', inbox = []; let hear = null, asked = null;
addEventListener('message', ({ data }) => data.reply ? asked(data) : hear ? hear(data) : inbox.push(data));
const listen = f => { hear = f; inbox.splice(0).forEach(f); };
export const parentPort = { postMessage: m => postMessage(m), on: (_, f) => listen(f) };
export const workerData = helper ? await new Promise(ok => listen(d => { hear = null; ok(d); })) : undefined; // the first message; the pictures follow
export class Worker {
  // Android's web view does not serve the app's files to a worker started by a worker, but it does serve what such a worker imports.
  constructor(url, { workerData }) { this.w = new self.Worker(URL.createObjectURL(new Blob([`import '${url}'`], { type: 'text/javascript' })), { type: 'module', name: 'flight-helper' }); this.w.postMessage(workerData); }
  on(type, f) { this.w.addEventListener(type, e => f(type === 'message' ? e.data : new Error(e.message || 'A part of the analysis stopped.'))); }
  postMessage(m) { this.w.postMessage(m); }
  terminate() { this.w.terminate(); }
}
globalThis.process = { parentPort: { postMessage: m => postMessage(m), on: (_, f) => listen(data => f({ data })) } }; // an Electron utility process

/* ---------- media.mjs ---------- */
const ask = m => new Promise((ok, no) => { asked = r => r.error ? no(new Error(r.error)) : ok(r); postMessage(m); });
export const probe = async () => (await ask({ ask: 'probe' })).meta;
/** Calls onFrame(grey, t, number) for every picture, t in seconds from the first one. */
export async function streamGray(_, { w, h }, onFrame, { fps, minGap } = {}) {
  let count = 0, r = await ask({ ask: 'pictures', fps, minGap });
  for (; r.picture; r = await ask({ ask: 'next' })) { const g = await grey(r.picture, w, h); r.picture.close(); await onFrame(g, r.t, count++); }
  return count;
}
