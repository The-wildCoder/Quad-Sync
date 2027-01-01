// Cleanup: the export takes the picture from the clean file where there is one, and the sound always from the original.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { exportArgs } = require('../src/core'), ff = require('../src/ffmpeg'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-clean-')), at = f => path.join(dir, f), x = (...a) => execFileSync(ff, ['-v', 'error', ...a], { maxBuffer: 1e9 });
(async () => { try {
  x('-f', 'lavfi', '-i', 'color=0x404040:s=160x90:r=30:d=6', '-f', 'lavfi', '-i', 'sine=d=6', '-shortest', at('a.mp4'));
  // Clean from 2 s to 4 s: gets brighter after one second, so a wrong time shows.
  x('-f', 'lavfi', '-i', 'color=0x909090:s=160x90:r=30:d=1', '-f', 'lavfi', '-i', 'color=0xe0e0e0:s=160x90:r=30:d=1', '-filter_complex', 'concat=n=2', at('c.mp4'));
  const clip = { path: at('a.mp4'), dur: 6, offset: 0, in: 1, out: 5, x: 0, y: 0, w: 1, h: 1, z: 0, fit: 'cover', vol: 100, fi: 0, fo: 0, audio: true, ear: 'both', clean: { path: at('c.mp4'), from: 2, to: 4, on: true } };
  const make = c => { const { args, dur } = exportArgs([c], { height: 90, fps: 30, mbps: 1, codec: 'h264', encoder: 'libx264', out: at('o.mp4') }); x(...args); const raw = x('-i', at('o.mp4'), '-vf', 'format=gray', '-f', 'rawvideo', '-'); return { dur, args, light: t => raw[Math.round(t * 30) * 160 * 90 + 45 * 160 + 80], sound: x('-i', at('o.mp4'), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-').length / 16000 }; };
  const near = (is, want, what) => assert(Math.abs(is - want) < 8, `${what}: ${is} instead of ${want}`), low = 0x40, mid = 0x90, high = 0xe0;
  let r = make(clip);
  for (const [t, v] of [[.5, low], [.9, low], [1.1, mid], [1.9, mid], [2.1, high], [2.9, high], [3.1, low]]) near(r.light(t), v, `at ${t} s`);
  assert(Math.abs(r.sound - 4) < .1, 'sound length');
  r = make({ ...clip, in: 2, out: 4 }); near(r.light(.5), mid, 'covered'); near(r.light(1.5), high, 'covered'); assert(Math.abs(r.sound - 2) < .1);
  r = make({ ...clip, clean: { ...clip.clean, on: false } }); near(r.light(1.5), low, 'switched off'); assert(!r.args.includes(at('c.mp4')));
  assert(!exportArgs([{ ...clip, in: 2, out: 4, mute: true }], { height: 90, fps: 30, out: 'x.mp4' }).args.includes(at('a.mp4')), 'a covered and muted original is not opened');
  const [a, b] = ['model', 'specks'].map(n => fs.readFileSync(path.join(__dirname, '../src/cleanup', `${n}.onnx`))); // one network for each choice; the same file twice would make both choices share their result
  assert(!a.equals(b) && Math.abs(a.length - b.length) < 1e4, 'two networks of the same kind');
  { // the lens: nothing at 0, the same size in the middle, pulled towards it at the edges, and before the cut in the export
    const { lensOf } = require('../src/core'), m = (o, r) => 1 + o.k1 * r * r + o.k2 * r ** 4, o = lensOf({ lens: 65 }), a = .975; assert.strictEqual(lensOf({ lens: 0 }), null); assert.strictEqual(lensOf({}), null);
    for (const r of [.25, .5, .75, 1]) assert(Math.abs(m(o, r) - Math.atan(a * r) / (a * r)) < .01, `lens at ${r}`); for (let s = 5; s <= 100; s += 5) { let was = 0; for (let r = .05; r <= 1; r += .05) { const v = r * m(lensOf({ lens: s }), r); assert(v > was && v <= r, `lens ${s}`); was = v; } }
    const f = exportArgs([{ ...clip, clean: null, lens: 65, cropL: 10 }], { height: 90, fps: 30, out: 'x.mp4' }).args.join(' '); assert(/lenscorrection=k1=-0\.\d+:k2=0\.\d+:i=bilinear,crop=/.test(f), f); assert(!/lenscorrection/.test(r.args.join(' ')));
  }
  // Automatic colours: a pale, dark, bluish picture gets the whole range and less blue; a good one stays nearly as it is.
  const { autoGrade, grade, curve, COLOR } = require('../src/core'), ramp = (f, n = 3000) => Uint8Array.from({ length: n * 3 }, (_, i) => f(Math.floor(i / 3) / n, i % 3)), lim = v => Math.max(0, Math.min(1, v));
  const use = (k, p) => { const q = p.map((v, i) => curve(k, i, v / 255)); return k.mix.map(m => 255 * lim(m[0] * q[0] + m[1] * q[1] + m[2] * q[2])); };
  let g = autoGrade(ramp((t, i) => 50 + t * 110 + (i === 2 ? 14 : 0))); const k = grade(g), wide = p => Math.max(...p) - Math.min(...p);
  assert(use(k, [160, 160, 174])[1] - use(k, [50, 50, 64])[1] > 170 && g.temp > 0 && g.temp <= 40 && wide(use(k, [120, 105, 95])) > 40, JSON.stringify(g));
  g = autoGrade(ramp((t, i) => Math.max(0, Math.min(255, 8 + t * 236 + (i - 1) * 60 * Math.sin(t * 40))))); assert(Math.abs(g.br - 100) < 12 && Math.abs(g.ct - 100) < 18 && Math.abs(g.temp) < 6 && Math.abs(g.tint) < 6 && g.sat <= 125, JSON.stringify(g));
  for (const v of [0, 60, 255]) { const q = autoGrade(ramp(() => v)); assert(Object.values(q).every(Number.isFinite)); } assert.deepStrictEqual(autoGrade([]), COLOR); assert.strictEqual(grade({}), null);
  g = autoGrade(ramp(t => t < .6 ? 40 + t * 200 : 252)); assert(g.high > 60 && use(grade(g), [252, 252, 252])[1] < 250 && use(grade(g), [252, 252, 252])[1] - use(grade(g), [225, 225, 225])[1] > 2, `overexposed: ${JSON.stringify(g)}`);
  g = autoGrade(ramp(t => t < .6 ? 40 + t * 200 : 252), false); assert(g.high === 0 && g.sat > 100, `grading without exposure: ${JSON.stringify(g)}`);
  const { SPOTS, clearest } = require('../src/core'), n = 96 * 72, film = Buffer.concat(SPOTS.map((_, k) => Buffer.from(ramp(t => k === 9 && t > .5 ? 235 : 30 + t * 110, n)))); // only picture 9 is overexposed
  assert.strictEqual(clearest(film, [COLOR, autoGrade(film, false), autoGrade(film)]), 9);
  // The export draws the same colours as the formula.
  const look = { sat: 150, br: 120, ct: 115, temp: 12, tint: 8, high: 60, mid: 30, pop: 40 }; x('-f', 'lavfi', '-i', 'color=0x806850:s=160x90:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-shortest', at('flat.mp4'));
  make({ ...clip, clean: null, path: at('flat.mp4'), dur: 2, in: 0, out: 1, ...look });
  { const raw = x('-i', at('o.mp4'), '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'), o = (45 * 160 + 80) * 3, want = use(grade(look), [0x80, 0x68, 0x50]); assert(want.every((v, i) => Math.abs(raw[o + i] - v) < 9), `${[...raw.subarray(o, o + 3)]} instead of ${want.map(Math.round)}`); }
  const soren = async () => {
    const { isStatic } = await import('../src/cleanup/soren.mjs'), W = 640, H = 480, rgb = f => Uint8Array.from({ length: W * H * 3 }, (_, i) => f(Math.floor(i / 3) % W, Math.floor(i / 3 / W), i % 3)), noise = [...Array(W * H)].map(() => Math.random() * 255);
    assert(isStatic(rgb((x, y) => noise[y * W + x]), W, H), 'snow'); assert(!isStatic(rgb((x, y, c) => [200, 90, 30][c]), W, H), 'a plain picture');
    assert(!isStatic(rgb((x, y) => Math.max(0, Math.min(255, (x > 180 && x < 460 && y > 100 && y < 380 ? 190 : 60) + (noise[y * W + x] - 128) * .5))), W, H), 'a grainy picture');
    if (process.platform === 'darwin' && process.arch === 'x64') return; // ONNX Runtime has no build for them
    const ort = require('onnxruntime-node'), w = 64, open = f => ort.InferenceSession.create(path.join(__dirname, '../src/cleanup', f)), t = (n, f) => new ort.Tensor('uint8', Uint8Array.from({ length: n * w * w * 3 }, f), [n, w, w, 3]);
    for (const f of ['soren.onnx', 'soren-fast.onnx']) { const { clean } = await (await open(f)).run({ frames: t(7, () => 120) }); assert.deepStrictEqual([...clean.dims], [w, w, 3]); assert(clean.data.every(v => Math.abs(v - 120) < 40), f); }
    // The picture in the middle is lost: its neighbours fill it.
    const mid = w * w * 6, end = w * w * 9, { clean } = await (await open('repair.onnx')).run({ was: t(5, (_, i) => i >= mid && i < end ? 0 : 150), now: t(5, (_, i) => i >= mid && i < end ? 0 : 150), dead: new ort.Tensor('uint8', Uint8Array.of(0, 0, 1, 0, 0), [5]) });
    assert.deepStrictEqual([...clean.dims], [w * 2, w * 2, 3]); assert(clean.data.every(v => Math.abs(v - 150) < 3), 'repair');
  };
  // The parts of a cleaned video, put together: every picture is there, in order and on time.
  [0x40, 0x90, 0xe0].forEach((c, k) => x('-f', 'lavfi', '-i', `color=0x${(c * 0x10101).toString(16)}:s=160x90:r=60000/1001:d=1`, '-frames:v', String(50 + k), '-bf', '0', '-g', '30', '-f', 'h264', at(`p${k}.h264`)));
  await require('../src/cleanup-main').join([0, 1, 2].map(k => at(`p${k}.h264`)), [60000, 1001], at('j.mp4'));
  const log = x('-i', at('j.mp4'), '-vf', 'format=gray,scale=1:1', '-f', 'framecrc', '-').toString(), lines = log.split('\n').filter(l => /^0,/.test(l)); assert.strictEqual(lines.length, 153);
  const px = x('-i', at('j.mp4'), '-vf', 'format=gray,scale=1:1', '-f', 'rawvideo', '-'); near(px[49], low, 'first part'); near(px[50], mid, 'second part'); near(px[101], high, 'third part');
  assert(Math.abs(+execFileSync(require('ffprobe-static').path, ['-v', 'error', '-show_entries', 'stream=duration', '-of', 'csv=p=0', at('j.mp4')]) - 153 * 1001 / 60000) < .002, 'length');
  await soren(); console.log('cleanup ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); } })();
