// Runs the cleanup network in its own process (see cleanup-main.js). One part of a video or one picture at a time.
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import ort from 'onnxruntime-node';
import { around, soren } from './soren.mjs';
import { fit } from './graph.mjs';

const { FFMPEG_PATH: FF, FFPROBE_PATH: FP } = process.env, H = 480;
const REACH = 4; // the pictures the network looks at, counted from the current one
const QUALITY = { nvenc: ['-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0'], qsv: ['-global_quality', '19'], amf: ['-rc', 'cqp', '-qp_i', '19', '-qp_p', '19'], videotoolbox: ['-q:v', '65'], libx264: ['-preset', 'veryfast', '-crf', '17'] };

const FILES = { lux: ['model.onnx'], miko: ['specks.onnx'], soren: ['soren.onnx', 'repair.onnx'] };
let sessions = [], ready = '';
/** way, on Macs: 'webgpu' (Metal), 'program' (the newer format of Core ML) or 'coreml'; 'cpu' shows how it has to look. */
async function network(w, model, way) {
  const key = `${model} ${w} ${way}`;
  if (ready === key) return sessions;
  const open = async (file, ep, at = fileURLToPath(new URL(file, import.meta.url))) => ort.InferenceSession.create(ep === 'webgpu' || ep.name ? fit(fs.readFileSync(at)) : at, { executionProviders: [ep], freeDimensionOverrides: { h: H, w }, logSeverityLevel: 3,
    ...((ep === 'webgpu' || ep.name) && file.startsWith('soren') && { externalData: ['soren-1.0-a.bin', 'soren-1.0-b.bin'].map(path => ({ path, data: fs.readFileSync(new URL(path, import.meta.url)) })) }) }); // a changed graph has no place on the disk to find its weights from
  const usual = { win32: 'dml', darwin: 'coreml' }[process.platform], gpu = way === 'webgpu' || way === 'cpu' ? way : way === 'program' ? { name: 'coreml', coreMlFlags: 0x10 } : usual;
  // Without a usable graphics card it is slow, but it works. Soren then looks at each picture once instead of four times.
  const slow = file => open(file.replace('soren.', 'soren-fast.'), 'cpu');
  ready = ''; for (const s of sessions.splice(0)) await s.release();
  for (const file of FILES[model]) sessions.push(await (gpu ? open(file, gpu).catch(e => { if (gpu === usual) throw e; console.warn(e.message); return open(file, usual); }).catch(() => slow(file)) : slow(file)));
  ready = key; return sessions;
}
function look(video) {
  const v = JSON.parse(execFileSync(FP, ['-v', 'error', '-select_streams', 'v:0', '-show_streams', '-of', 'json', video], { windowsHide: true })).streams[0], [n, d] = v.avg_frame_rate.split('/').map(Number);
  return { w: v.width, h: v.height, fps: n / d || 30, rate: n / d ? [n, d] : [30, 1], space: /^(bt709|smpte170m|bt470bg)$/.test(v.color_space) ? v.color_space : null, W: Math.max(16, Math.round(v.width * H / v.height / 16) * 16) };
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
async function* clean(video, i, from, count, model, way) {
  const [net, repair] = await network(i.W, model, way), size = i.W * H * 3, first = Math.max(0, from - REACH), source = pictures(video, i, first, from - first + count + REACH), have = new Map(), work = [];
  const ask = async (net, input) => { const { clean: out } = await net.run(input), data = out.data; out.dispose?.(); return data; }, bytes = (d, n) => new ort.Tensor('uint8', d, [n, H, i.W, 3]);
  const one = input => ask(net, { frames: bytes(input, 7) });
  const two = repair && soren(i.W, H, one, ({ was, now, dead }) => ask(repair, { was: bytes(was, 5), now: bytes(now, 5), dead: new ort.Tensor('uint8', dead, [5]) }));
  const run = async (before, next) => { await before; return next(); };
  let end = first, over = false, last = null; // the next picture is always waiting, so the graphics card has no pause
  try {
    for (let k = from; k < from + count; k++) {
      while (!over && end <= k + REACH) { const f = await source.next(); if (f.done) over = true; else have.set(end++, f.value); }
      if (k >= end) break;
      const input = two ? new Map(have) : around(k, have, first, end, size), stop = end;
      have.delete(k - REACH);
      work.push(last = run(last, () => two ? two(k, input, first, stop) : one(input))); last.catch(() => {});
      if (work.length > 2) yield await work.shift();
    }
    while (work.length) yield await work.shift();
  } finally { await Promise.allSettled(work); source.return(); }
}

/** Cleans part number part of parts into a bare H.264 stream; such streams can simply be put one after the other (no B-frames, so every part ends where it should). */
async function whole({ video, from, to, out, encoder, model, way, part, parts }, tell) {
  const i = look(video), first = Math.floor(from * i.fps + 1e-6), all = Math.ceil(to * i.fps - 1e-6) - first, cut = k => first + Math.round(all * k / parts), start = cut(part), count = cut(part + 1) - start, colour = i.space || 'smpte170m'; // untagged pictures were read with this matrix, too
  const p = spawn(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${i.W * 2}x${H * 2}`, '-r', String(i.fps), '-i', '-', '-an',
    '-vf', `scale=${Math.round(i.w * H * 2 / i.h / 2) * 2}:${H * 2}:out_color_matrix=${colour}:out_range=tv,setsar=1,format=yuv420p`, ...(i.space ? ['-colorspace', i.space] : []),
    '-c:v', encoder, ...QUALITY[encoder.replace('h264_', '')], '-g', '30', '-bf', '0', '-f', 'h264', out], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let log = '', n = 0; p.stderr.on('data', d => log = (log + d).slice(-600)); p.stdin.on('error', () => {});
  const closed = once(p, 'close');
  // Soren also uses its own last results. A later part begins a few pictures earlier, so no seam shows where two parts meet.
  const early = model === 'soren' && part ? Math.min(5, start) : 0; let skip = early;
  for await (const f of clean(video, i, start - early, count + early, model, way)) {
    if (skip && skip--) continue;
    if (p.exitCode !== null) break;
    if (!p.stdin.write(f)) await Promise.race([once(p.stdin, 'drain'), closed]);
    if (++n % 5 === 0) tell({ value: n / count });
  }
  p.stdin.end();
  const [code] = await closed;
  if (code || !n) throw new Error(log || 'This video cannot be read.');
  return { from: start / i.fps, to: (start + n) / i.fps, rate: i.rate, W: i.W };
}
async function still({ video, at, model, way }) {
  const i = look(video);
  for await (const f of clean(video, i, Math.max(0, Math.round(at * i.fps)), 1, model, way)) return { w: i.W * 2, h: H * 2, data: f };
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
