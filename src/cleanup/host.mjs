// Runs the cleanup network in its own process (see cleanup-main.js). One video or one picture at a time.
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import ort from 'onnxruntime-node';

const { FFMPEG_PATH: FF, FFPROBE_PATH: FP } = process.env, H = 480;
const NEAR = [0, -1, 1, -2, 2, -4, 4], REACH = 4; // the pictures the network looks at, counted from the current one
const QUALITY = { nvenc: ['-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0'], qsv: ['-global_quality', '19'], amf: ['-rc', 'cqp', '-qp_i', '19', '-qp_p', '19'], videotoolbox: ['-q:v', '65'], libx264: ['-preset', 'veryfast', '-crf', '17'] };

let session = null, ready = '';
async function network(w, specks) {
  const file = specks ? 'specks.onnx' : 'model.onnx', key = `${file} ${w}`; // specks: the same network, trained to remove black and white dashes as well
  if (session && ready === key) return session;
  const open = ep => ort.InferenceSession.create(fileURLToPath(new URL(file, import.meta.url)), { executionProviders: [ep], freeDimensionOverrides: { h: H, w }, logSeverityLevel: 3 });
  const gpu = { win32: 'dml', darwin: 'coreml' }[process.platform];
  await session?.release(); session = null;
  session = await (gpu ? open(gpu).catch(() => open('cpu')) : open('cpu')); ready = key; // no usable graphics card: slow, but it works
  return session;
}
function look(video) {
  const v = JSON.parse(execFileSync(FP, ['-v', 'error', '-select_streams', 'v:0', '-show_streams', '-of', 'json', video], { windowsHide: true })).streams[0], [n, d] = v.avg_frame_rate.split('/').map(Number);
  return { w: v.width, h: v.height, fps: n / d || 30, space: /^(bt709|smpte170m|bt470bg)$/.test(v.color_space) ? v.color_space : null, W: Math.max(16, Math.round(v.width * H / v.height / 16) * 16) };
}
async function* pictures(video, i, first, count) {
  const size = i.W * H * 3, p = spawn(FF, ['-v', 'error', '-ss', String(first / i.fps), '-i', video, '-map', '0:v:0', '-vf', `fps=${i.fps}:start_time=0,scale=${i.W}:${H}:flags=area`, '-frames:v', String(count), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let now = new Uint8Array(size), at = 0;
  try {
    for await (const b of p.stdout) for (let k = 0; k < b.length;) {
      const n = Math.min(size - at, b.length - k); now.set(b.subarray(k, k + n), at); at += n; k += n;
      if (at === size) { yield now; now = new Uint8Array(size); at = 0; }
    }
  } finally { p.kill(); }
}
/** Clean pictures number from … from + count - 1. Pictures around that range help, but are not answered. */
async function* clean(video, i, from, count, specks) {
  const net = await network(i.W, specks), size = i.W * H * 3, first = Math.max(0, from - REACH), source = pictures(video, i, first, from - first + count + REACH), have = new Map(), work = [];
  const run = async (before, input) => {
    await before;
    const { clean: out } = await net.run({ frames: new ort.Tensor('uint8', input, [7, H, i.W, 3]) }), data = out.data; out.dispose?.();
    return data;
  };
  let end = first, over = false, last = null; // the next picture is always waiting, so the graphics card has no pause
  try {
    for (let k = from; k < from + count; k++) {
      while (!over && end <= k + REACH) { const f = await source.next(); if (f.done) over = true; else have.set(end++, f.value); }
      if (k >= end) break;
      const input = new Uint8Array(size * 7);
      NEAR.forEach((o, n) => input.set(have.get(Math.min(Math.max(k + o, first), end - 1)), n * size));
      have.delete(k - REACH);
      work.push(last = run(last, input)); last.catch(() => {});
      if (work.length > 2) yield await work.shift();
    }
    while (work.length) yield await work.shift();
  } finally { await Promise.allSettled(work); source.return(); }
}

async function whole({ video, from, to, out, encoder, specks }, tell) {
  const i = look(video), start = Math.floor(from * i.fps + 1e-6), count = Math.ceil(to * i.fps - 1e-6) - start, colour = i.space || 'smpte170m'; // untagged pictures were read with this matrix, too
  const p = spawn(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${i.W * 2}x${H * 2}`, '-r', String(i.fps), '-i', '-', '-an',
    '-vf', `scale=${Math.round(i.w * H * 2 / i.h / 2) * 2}:${H * 2}:out_color_matrix=${colour}:out_range=tv,setsar=1,format=yuv420p`, ...(i.space ? ['-colorspace', i.space] : []),
    '-c:v', encoder, ...QUALITY[encoder.replace('h264_', '')], '-g', '30', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let log = '', n = 0; p.stderr.on('data', d => log = (log + d).slice(-600)); p.stdin.on('error', () => {});
  const closed = once(p, 'close');
  for await (const f of clean(video, i, start, count, specks)) {
    if (p.exitCode !== null) break;
    if (!p.stdin.write(f)) await Promise.race([once(p.stdin, 'drain'), closed]);
    if (++n % 5 === 0) tell({ value: n / count });
  }
  p.stdin.end();
  const [code] = await closed;
  if (code || !n) throw new Error(log || 'This video cannot be read.');
  return { from: start / i.fps, to: (start + n) / i.fps };
}
async function still({ video, at, specks }) {
  const i = look(video);
  for await (const f of clean(video, i, Math.max(0, Math.round(at * i.fps)), 1, specks)) return { w: i.W * 2, h: H * 2, data: f };
  throw new Error('There is no picture here.');
}

try { os.setPriority(os.constants.priority.PRIORITY_HIGH); } catch {} // somebody is waiting for it
let idle;
process.parentPort.on('message', async ({ data }) => {
  clearTimeout(idle);
  try { process.parentPort.postMessage({ done: await (data.out ? whole : still)(data, m => process.parentPort.postMessage(m)) }); }
  catch (e) { process.parentPort.postMessage({ error: e.message }); }
  idle = setTimeout(() => process.exit(), 6e4); // gives the memory of the graphics card back
});
