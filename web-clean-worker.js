// Web and Android: runs the cleanup network next to the page. The same window over neighbouring pictures as in cleanup/host.mjs.
// Every message { picture } is answered once and in order: with the next clean picture, or with nothing while more pictures are needed.
import * as ort from './vendor/ort.js';
import { rgb, i420 } from './web-pixels.js';
import { around, soren } from './cleanup/soren.js';
import { fit } from './cleanup/graph.js';
const H = 480, REACH = 4, FILES = { lux: ['model.onnx'], miko: ['specks.onnx'], soren: ['soren-fast.onnx', 'repair.onnx'] };
const WEIGHTS = ['soren-1.0-a.bin', 'soren-1.0-b.bin']; // no build number: Soren 1.1 has the same weights, so an update does not load them again
let job, nets, two, chip, end, k, have, space, line = Promise.resolve(); // line: the runtime takes one call at a time, also from two networks

/** The network as run(inputs) -> bytes. inputs: { name: [bytes, shape] }, always of the same size. big: how much larger than the input the picture gets. */
async function quick(session, big, W) {
  // The steps are recorded once and then only replayed (not with Soren: two recorded networks in one runtime mix up their memory), always with the same places in the memory of the graphics chip. What is sent runs in that
  // order, so the next picture may follow at once; only the way back takes a buffer of its own each time.
  const gpu = await ort.env.webgpu.device, size = n => Math.ceil(n / 16) * 16, spare = [], bytes = H * W * 3 * big * big; let places = null, out = null;
  const place = (n, dims) => { const buffer = gpu.createBuffer({ size: size(n), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); return { buffer, tensor: ort.Tensor.fromGpuBuffer(buffer, { dataType: 'uint8', dims }) }; };
  return async inputs => {
    let back;
    const sent = line = line.catch(() => {}).then(async () => {
      if (!places) { places = Object.fromEntries(Object.entries(inputs).map(([name, [d, dims]]) => [name, place(d.length, dims)])); out = place(bytes, [H * big, W * big, 3]); }
      for (const [name, [d]] of Object.entries(inputs)) { let b = d; if (d.length % 4) (b = new Uint8Array(size(d.length))).set(d); gpu.queue.writeBuffer(places[name].buffer, 0, b); }
      await session.run(Object.fromEntries(Object.entries(places).map(([name, p]) => [name, p.tensor])), { [session.outputNames[0]]: out.tensor });
      back = spare.pop() || gpu.createBuffer({ size: size(bytes), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const e = gpu.createCommandEncoder(); e.copyBufferToBuffer(out.buffer, 0, back, 0, out.buffer.size); gpu.queue.submit([e.finish()]);
    });
    await sent; await back.mapAsync(GPUMapMode.READ);
    const data = new Uint8Array(back.getMappedRange()).slice(0, bytes); back.unmap(); spare.push(back); return data;
  };
}
const plain = session => inputs => line = line.catch(() => {}).then(async () => (await session.run(Object.fromEntries(Object.entries(inputs).map(([name, [d, dims]]) => [name, new ort.Tensor('uint8', d, dims)])))).clean.data);

const blank = (W, n) => new Uint8Array(W * H * 3 * n), frames = (d, W) => ({ frames: [d, [7, H, W, 3]] }), repairs = (was, now, dead, W) => ({ was: [was, [5, H, W, 3]], now: [now, [5, H, W, 3]], dead: [dead, [5]] });
async function open({ runtime, build, model, W, slow }) {
  // The runtime is stored packed; the browser unpacks it.
  ort.env.wasm.wasmBinary = await new Response((await fetch(runtime)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if (self.crossOriginIsolated) ort.env.wasm.numThreads = Math.min(8, navigator.hardwareConcurrency || 1);
  const get = async f => { const r = await fetch(`cleanup/${f}`); if (!r.ok) throw new Error('The cleanup model could not be loaded.'); return new Uint8Array(await r.arrayBuffer()); };
  const graphs = await Promise.all(FILES[model].map(f => get(`${f}?v=${build}`))), weights = model === 'soren' ? await Promise.all(WEIGHTS.map(async path => ({ path, data: await get(path) }))) : [];
  const start = async (ep, record) => {
    const all = [];
    for (const [n, g] of graphs.entries()) {
      const session = await ort.InferenceSession.create(record ? fit(g) : g, { executionProviders: [{ name: ep }], freeDimensionOverrides: { h: H, w: W }, logSeverityLevel: 3, ...(record && { enableGraphCapture: graphs.length < 2, preferredOutputLocation: 'gpu-buffer' }), ...(!n && weights.length && { externalData: weights }) });
      const run = record ? await quick(session, model === 'soren' && !n ? 1 : 2, W) : plain(session); all.push(run);
      if (record) await run(n ? repairs(blank(W, 5), blank(W, 5), new Uint8Array(5), W) : frames(blank(W, 7), W)); // records the steps, and shows whether this browser can do it
    }
    return all;
  };
  const gpu = !slow && await navigator.gpu?.requestAdapter().catch(() => null);
  if (gpu) for (const record of [true, false]) try { nets = await start('webgpu', record); return 'webgpu'; } catch (e) { console.warn(e); }
  nets = await start('wasm'); return 'wasm'; // no usable graphics chip: very slow, but it works
}
const one = input => nets[0](frames(input, job.W)), mend = ({ was, now, dead }) => nets[1](repairs(was, now, dead, job.W));
/** Begins the next picture. The answer comes later, so more pictures can be read and begun meanwhile. */
function clean() {
  const seen = two ? new Map(have) : null, now = k, stop = end, input = two || around(k, have, job.first, end, job.W * H * 3), { w, W, matrix, first } = job;
  have.delete(k++ - REACH);
  return (two ? two(now, seen, first, stop) : one(input)).then(data => ({ data: w ? i420(data, W * 2, H * 2, w, matrix) : new Uint8Array(data), space }));
}
/** Takes one message. Answers what is to be waited for. */
async function take({ start, picture }) {
  if (start) { job = start; k = job.from; end = job.first; have = new Map(); space = null; const how = chip ||= await open(job); two = nets[1] && soren(job.W, H, one, mend); return { work: how }; }
  if (picture) {
    space ||= picture.colorSpace?.toJSON(); // what the browser takes the colours of the original for
    have.set(end++, await rgb(picture, job.W, H, job.matrix)); picture.close();
  }
  return { work: k < job.to && k < end && (!picture || end > k + REACH) ? clean() : null };
}
let taking = Promise.resolve(), answering = Promise.resolve();
onmessage = ({ data }) => {
  const taken = taking = taking.then(() => take(data)).then(t => { t.work?.catch?.(() => {}); return t; }), before = answering; taken.catch(() => {});
  answering = (async () => {
    await before;
    try { const answer = await (await taken).work; postMessage({ answer }, answer?.data ? [answer.data.buffer] : []); } catch (e) { postMessage({ error: e?.message || String(e) }); }
  })();
};
