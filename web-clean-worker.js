// Web and Android: runs the cleanup network next to the page. The same window over neighbouring pictures as in cleanup/host.mjs.
// Every message { picture } is answered once: with the next clean picture, or with nothing while more pictures are needed.
import * as ort from './vendor/ort.js';
import { rgb, i420 } from './web-pixels.js';
import { around, soren } from './cleanup/soren.js';
const H = 480, REACH = 4, FILES = { lux: ['model.onnx'], miko: ['specks.onnx'], soren: ['soren-fast.onnx', 'repair.onnx'] };
const WEIGHTS = ['soren-1.0-a.bin', 'soren-1.0-b.bin']; // no build number: they stay the same, so an update does not load them again
let job, sessions, two, chip, end, k, have, space;

async function open({ runtime, build, model, W, slow }) {
  // The runtime is stored packed; the browser unpacks it.
  ort.env.wasm.wasmBinary = await new Response((await fetch(runtime)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const get = async f => { const r = await fetch(`cleanup/${f}`); if (!r.ok) throw new Error('The cleanup model could not be loaded.'); return new Uint8Array(await r.arrayBuffer()); };
  const graphs = await Promise.all(FILES[model].map(f => get(`${f}?v=${build}`))), weights = model === 'soren' ? await Promise.all(WEIGHTS.map(async path => ({ path, data: await get(path) }))) : [];
  const start = async ep => { const all = []; for (const [n, g] of graphs.entries()) all.push(await ort.InferenceSession.create(g, { executionProviders: [ep], freeDimensionOverrides: { h: H, w: W }, logSeverityLevel: 3, ...(!n && weights.length && { externalData: weights }) })); return all; };
  const gpu = !slow && await navigator.gpu?.requestAdapter().catch(() => null);
  if (gpu) try { sessions = await start('webgpu'); return 'webgpu'; } catch (e) { console.warn(e); }
  sessions = await start('wasm'); return 'wasm'; // no usable graphics chip: very slow, but it works
}
const bytes = (d, n) => new ort.Tensor('uint8', d, [n, H, job.W, 3]);
const one = async input => (await sessions[0].run({ frames: bytes(input, 7) })).clean.data;
const mend = async ({ was, now, dead }) => (await sessions[1].run({ was: bytes(was, 5), now: bytes(now, 5), dead: new ort.Tensor('uint8', dead, [5]) })).clean.data;
async function clean() {
  const data = await (two ? two(k, have, job.first, end) : one(around(k, have, job.first, end, job.W * H * 3)));
  have.delete(k++ - REACH);
  return { data: job.w ? i420(data, job.W * 2, H * 2, job.w, job.matrix) : new Uint8Array(data), space };
}
onmessage = async ({ data: { start, picture } }) => {
  try {
    let answer = null;
    if (start) { job = start; k = job.from; end = job.first; have = new Map(); space = null; answer = chip ||= await open(job); two = sessions[1] && soren(job.W, H, one, mend); }
    else {
      if (picture) {
        space ||= picture.colorSpace?.toJSON(); // what the browser takes the colours of the original for
        have.set(end++, await rgb(picture, job.W, H, job.matrix)); picture.close();
      }
      if (k < job.to && k < end && (!picture || end > k + REACH)) answer = await clean();
    }
    postMessage({ answer }, answer?.data ? [answer.data.buffer] : []);
  } catch (e) { postMessage({ error: e?.message || String(e) }); }
};
