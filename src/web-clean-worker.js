// Web and Android: runs the cleanup network next to the page. The same window over neighbouring pictures as in cleanup/host.mjs.
// Every message { picture } is answered once and in order: with the next clean picture, or with nothing while more pictures are needed.
import * as ort from './vendor/ort.js';
import { rgb, i420, weights } from './web-pixels.js';
import { around, soren } from './cleanup/soren.js';
import { fit } from './cleanup/graph.js';
const H = 480, REACH = 4, FILES = { lux: ['model.onnx'], miko: ['specks.onnx'], soren: ['soren-fast.onnx', 'repair.onnx'] };
const WEIGHTS = ['soren-1.0-a.bin', 'soren-1.0-b.bin']; // no build number: Soren 1.1 has the same weights, so an update does not load them again
let job, nets, two, chip, end, k, have, space, line = Promise.resolve(); // line: the runtime takes one call at a time, also from two networks

// i420() of web-pixels.js on the graphics chip, which is several times faster: RGB bytes (p.n wide) to an I420 picture (p.w wide, never narrower).
// Every run writes four bytes of the answer. A wider picture is made with straight lines between two pixels.
const I420 = `
struct P { w: u32, h: u32, n: u32, ratio: f32, k: vec3f, y1: f32, cu: f32, cv: f32 }
@group(0) @binding(0) var<storage, read> rgb: array<u32>;
@group(0) @binding(1) var<storage, read_write> yuv: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
fn one(i: u32) -> f32 { return f32((rgb[i >> 2u] >> ((i & 3u) * 8u)) & 255u); }
fn there(x: u32, y: u32) -> vec3f { let i = (y * p.n + x) * 3u; return vec3f(one(i), one(i + 1u), one(i + 2u)); }
fn wide(x: u32, y: u32) -> vec3f {
  if (p.w == p.n) { return there(x, y); }
  let at = clamp((f32(x) + .5) * p.ratio - .5, 0., f32(p.n - 1u));
  let i = u32(at);
  return floor(mix(there(i, y), there(min(i + 1u, p.n - 1u), y), at - f32(i)) + .5);
}
fn value(i: u32) -> u32 {
  let luma = p.w * p.h;
  if (i < luma) { return u32(16.5 + dot(wide(i % p.w, i / p.w), p.k) * p.y1); }
  var j = i - luma;
  let red = j >= luma / 4u;
  if (red) { j -= luma / 4u; }
  let x = j % (p.w / 2u) * 2u;
  let y = j / (p.w / 2u) * 2u;
  let c = (wide(x, y) + wide(x + 1u, y) + wide(x, y + 1u) + wide(x + 1u, y + 1u)) / 4.;
  let l = dot(c, p.k);
  return u32(128.5 + select((c.b - l) * p.cu, (c.r - l) * p.cv, red));
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&yuv)) { return; }
  let i = id.x * 4u;
  yuv[id.x] = value(i) | (value(i + 1u) << 8u) | (value(i + 2u) << 16u) | (value(i + 3u) << 24u);
}`;
/** to: { w, matrix, n, h } of the I420 picture to make from the RGB buffer. */
function converter(gpu) {
  const pipeline = gpu.createComputePipeline({ layout: 'auto', compute: { module: gpu.createShaderModule({ code: I420 }), entryPoint: 'main' } });
  const uniform = gpu.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); let yuv = null;
  return (e, from, { w, matrix, n, h }) => {
    const length = w * h * 3 / 2, [kr, kb] = weights(matrix), p = new ArrayBuffer(48);
    new Uint32Array(p, 0, 3).set([w, h, n]); new Float32Array(p, 12, 7).set([n / w, kr, 1 - kr - kb, kb, 219 / 255, 224 / 255 / 2 / (1 - kb), 224 / 255 / 2 / (1 - kr)]);
    gpu.queue.writeBuffer(uniform, 0, p);
    if (yuv?.size < length || !yuv) { yuv?.destroy(); yuv = gpu.createBuffer({ size: Math.ceil(length / 16) * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); }
    const group = gpu.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [from, yuv, uniform].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const pass = e.beginComputePass(); pass.setPipeline(pipeline); pass.setBindGroup(0, group); pass.dispatchWorkgroups(Math.ceil(length / 256)); pass.end();
    return [yuv, length];
  };
}

/** The network as run(inputs) -> bytes. inputs: { name: [bytes, shape] }, always of the same size. big: how much larger than the input the picture gets. */
async function quick(session, big, W) {
  // The steps are recorded once and then only replayed (not with Soren: two recorded networks in one runtime mix up their memory), always with the same places in the memory of the graphics chip. What is sent runs in that
  // order, so the next picture may follow at once; only the way back takes a buffer of its own each time.
  const gpu = await ort.env.webgpu.device, size = n => Math.ceil(n / 16) * 16, spare = [], bytes = H * W * 3 * big * big, convert = converter(gpu); let places = null, out = null;
  const place = (n, dims) => { const buffer = gpu.createBuffer({ size: size(n), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); return { buffer, tensor: ort.Tensor.fromGpuBuffer(buffer, { dataType: 'uint8', dims }) }; };
  return Object.assign(async (inputs, video) => { // video: { w, matrix } answers I420 of that width, otherwise RGB
    let back, length = bytes;
    const sent = line = line.catch(() => {}).then(async () => {
      if (!places) { places = Object.fromEntries(Object.entries(inputs).map(([name, [d, dims]]) => [name, place(d.length, dims)])); out = place(bytes, [H * big, W * big, 3]); }
      for (const [name, [d]] of Object.entries(inputs)) { let b = d; if (d.length % 4) (b = new Uint8Array(size(d.length))).set(d); gpu.queue.writeBuffer(places[name].buffer, 0, b); }
      await session.run(Object.fromEntries(Object.entries(places).map(([name, p]) => [name, p.tensor])), { [session.outputNames[0]]: out.tensor });
      back = spare.pop() || gpu.createBuffer({ size: size(bytes), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const e = gpu.createCommandEncoder(); let from = out.buffer;
      if (video) [from, length] = convert(e, from, { ...video, n: W * big, h: H * big });
      e.copyBufferToBuffer(from, 0, back, 0, size(length)); gpu.queue.submit([e.finish()]);
    });
    await sent; await back.mapAsync(GPUMapMode.READ);
    const data = new Uint8Array(back.getMappedRange()).slice(0, length); back.unmap(); spare.push(back); return data;
  }, { converts: true });
}
const plain = session => inputs => line = line.catch(() => {}).then(async () => (await session.run(Object.fromEntries(Object.entries(inputs).map(([name, [d, dims]]) => [name, new ort.Tensor('uint8', d, dims)])))).clean.data);

const blank = (W, n) => new Uint8Array(W * H * 3 * n), frames = (d, W) => ({ frames: [d, [7, H, W, 3]] }), repairs = (was, now, dead, W) => ({ was: [was, [5, H, W, 3]], now: [now, [5, H, W, 3]], dead: [dead, [5]] });
async function open({ runtime, build, model, W, slow }) {
  // The runtime is stored packed; the browser unpacks it.
  ort.env.wasm.wasmBinary = await new Response((await fetch(runtime)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if (self.crossOriginIsolated) ort.env.wasm.numThreads = Math.min(8, navigator.hardwareConcurrency || 1);
  const get = async f => { const r = await fetch(`cleanup/${f}`); if (!r.ok) throw new Error('The cleanup model could not be loaded.'); return new Uint8Array(await r.arrayBuffer()); };
  const graphs = await Promise.all(FILES[model].map(f => get(`${f}?v=${build}`))), weights = model === 'soren' ? await Promise.all(WEIGHTS.map(async path => ({ path, data: await get(path) }))) : [];
  const start = async (ep, record, replay) => {
    const all = [];
    for (const [n, g] of graphs.entries()) {
      const session = await ort.InferenceSession.create(record ? fit(g) : g, { executionProviders: [{ name: ep }], freeDimensionOverrides: { h: H, w: W }, logSeverityLevel: 3, ...(record && { enableGraphCapture: replay && graphs.length < 2, preferredOutputLocation: 'gpu-buffer' }), ...(!n && weights.length && { externalData: weights }) });
      const run = record ? await quick(session, model === 'soren' && !n ? 1 : 2, W) : plain(session); all.push(run);
      // Two runs: the first records the steps, the second replays them. Both show whether this browser can do it.
      let probe; if (record) for (let i = 0; i < 2; i++) probe = await run(n ? repairs(blank(W, 5), blank(W, 5), new Uint8Array(5), W) : frames(blank(W, 7), W));
      // A shader that fails does so silently, and the video would be green: then the processor converts.
      if (run.converts && graphs.length < 2) { const a = await run(frames(blank(W, 7), W), { w: W * 2, matrix: 'bt709' }), b = i420(probe, W * 2, H * 2, W * 2, 'bt709'); run.converts = a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 3); if (!run.converts) console.warn('The graphics chip converts wrongly.'); }
    }
    return all;
  };
  const gpu = !slow && await navigator.gpu?.requestAdapter().catch(() => null);
  if (gpu) for (const [record, replay] of [[true, true], [true, false], [false]]) try { nets = await start('webgpu', record, replay); return 'webgpu'; } catch (e) { console.warn(e); }
  nets = await start('wasm'); return 'wasm'; // no usable graphics chip: very slow, but it works
}
const one = (input, video) => nets[0](frames(input, job.W), video), mend = ({ was, now, dead }) => nets[1](repairs(was, now, dead, job.W));
/** Begins the next picture. The answer comes later, so more pictures can be read and begun meanwhile. */
function clean() {
  const seen = two ? new Map(have) : null, now = k, stop = end, input = two || around(k, have, job.first, end, job.W * H * 3), { w, W, matrix, first } = job;
  have.delete(k++ - REACH);
  const video = !two && nets[0].converts && w >= W * 2 ? { w, matrix } : null; // else the processor converts below
  return (two ? two(now, seen, first, stop) : one(input, video)).then(data => ({ data: video ? data : w ? i420(data, W * 2, H * 2, w, matrix) : new Uint8Array(data), space }));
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
