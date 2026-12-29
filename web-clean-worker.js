// Web and Android: runs the cleanup network next to the page. The same window over neighbouring pictures as in cleanup/host.mjs.
// Every message { picture } is answered once: with the next clean picture, or with nothing while more pictures are needed.
import * as ort from './vendor/ort.js';
import { rgb, i420 } from './web-pixels.js';
const H = 480, NEAR = [0, -1, 1, -2, 2, -4, 4], REACH = 4;
let job, session, chip, end, k, have, space;

async function open({ runtime, model, W, slow }) {
  // The runtime is stored packed; the browser unpacks it.
  ort.env.wasm.wasmBinary = await new Response((await fetch(runtime)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const graph = new Uint8Array(await (await fetch(model)).arrayBuffer());
  const start = ep => ort.InferenceSession.create(graph, { executionProviders: [ep], freeDimensionOverrides: { h: H, w: W }, logSeverityLevel: 3 });
  const gpu = !slow && await navigator.gpu?.requestAdapter().catch(() => null);
  if (gpu) try { session = await start('webgpu'); return 'webgpu'; } catch (e) { console.warn(e); }
  session = await start('wasm'); return 'wasm'; // no usable graphics chip: very slow, but it works
}
async function clean() {
  const size = job.W * H * 3, input = new Uint8Array(size * 7);
  NEAR.forEach((o, n) => input.set(have.get(Math.min(Math.max(k + o, job.first), end - 1)), n * size));
  have.delete(k++ - REACH);
  const { clean: out } = await session.run({ frames: new ort.Tensor('uint8', input, [7, H, job.W, 3]) }), data = out.data;
  return { data: job.w ? i420(data, job.W * 2, H * 2, job.w, job.matrix) : new Uint8Array(data), space };
}
onmessage = async ({ data: { start, picture } }) => {
  try {
    let answer = null;
    if (start) { job = start; k = job.from; end = job.first; have = new Map(); space = null; answer = chip ||= await open(job); }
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
