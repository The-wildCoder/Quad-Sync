// Opens the cleanup networks and runs them. ONNX Runtime for Node blocks its thread until the graphics card is done. On Windows this file
// therefore runs in a thread of its own (see host.mjs): the next pictures are read, prepared and saved while the card computes.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort } from 'node:worker_threads';
import ort from 'onnxruntime-node';
import { fit, sized } from './graph.mjs';

const H = 480;
const FILES = { lux: ['model.onnx'], miko: ['specks.onnx'], soren: ['soren.onnx', 'repair.onnx'] };
let sessions = [], ready = '';
/** way, on Windows: 'whole' (the graphics card gets all steps as one) or 'steps' (one by one, for cards that do not get on with it). On Macs: 'webgpu' (Metal), 'program' (the newer format of Core ML) or 'coreml'; 'cpu' shows how it has to look. */
export async function network(w, model, way) {
  const key = `${model} ${w} ${way}`;
  if (ready === key) return sessions;
  const open = async (file, ep, at = fileURLToPath(new URL(file, import.meta.url)), alone = process.platform !== 'darwin' && (ep === 'cpu' || ep === 'dml' && way !== 'steps')) => ort.InferenceSession.create(alone ? sized(fs.readFileSync(at), { h: H, w }) : ep === 'webgpu' || ep.name ? fit(fs.readFileSync(at)) : at, { executionProviders: [ep], logSeverityLevel: 3,
    ...((alone || ep === 'webgpu' || ep.name) && file.startsWith('soren') && { externalData: ['soren-1.0-a.bin', 'soren-1.0-b.bin'].map(path => ({ path, data: fs.readFileSync(new URL(path, import.meta.url)) })) }) }); // a changed graph has no place on the disk to find its weights from
  const usual = { win32: 'dml', darwin: 'coreml' }[process.platform], gpu = way === 'webgpu' || way === 'cpu' ? way : way === 'program' ? { name: 'coreml', coreMlFlags: 0x10 } : usual;
  // Without a usable graphics card it is slow, but it works. Soren then looks at each picture once instead of four times.
  const slow = file => open(file.replace('soren.', 'soren-fast.'), 'cpu');
  ready = ''; for (const s of sessions.splice(0)) await s.release();
  for (const file of FILES[model]) sessions.push(await (gpu ? open(file, gpu).catch(e => { if (gpu === usual) throw e; console.warn(e.message); return open(file, usual); }).catch(() => slow(file)) : slow(file)));
  ready = key; return sessions;
}
/** Runs network number k. input: name -> [bytes, dims]. */
export async function run(k, input) {
  const { clean: out } = await sessions[k].run(Object.fromEntries(Object.entries(input).map(([n, [d, dims]]) => [n, new ort.Tensor('uint8', d, dims)]))), data = out.data; out.dispose?.(); return data;
}
if (!isMainThread) {
  let line = Promise.resolve(); // one after the other, in the order they were asked
  parentPort.on('message', ({ id, open, k, input }) => { line = line.then(async () => {
    try { if (open) { await network(...open); parentPort.postMessage({ id, value: sessions.length }); } else { const value = new Uint8Array(await run(k, input)); parentPort.postMessage({ id, value }, [value.buffer]); } }
    catch (e) { parentPort.postMessage({ id, error: e.message }); }
  }); });
}
