// Scenes, transitions and keyframes: the times first, then a real export that is checked frame by frame.
const assert = require('assert'), E = require('../src/edit'), { exportArgs, trimToCommon, layout } = require('../src/core'), ff = require('ffmpeg-static'), { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const near = (a, b, e, t) => assert(Math.abs(a - b) <= e, `${t}: ${a} instead of ${b}`);
let s = E.split(null, 10, 30, 5); assert.deepStrictEqual(s, [{ a: 10, b: 15 }, { a: 15, b: 30 }]); assert.strictEqual(E.split(null, 10, 30, .05), null);
s = E.split(s, 10, 30, 12); assert.strictEqual(s.length, 3); s = E.remove(s, 1); near(E.long(E.play(s, 10, 30)), 13, 1e-9, 'gap closed');
near(E.toShared(E.play(s, 10, 30), 6), 23, 1e-9, 'after the cut'); s[1].tr = { type: 'fade', d: 1 }; const p = E.play(s, 10, 30); near(E.long(p), 12, 1e-9, 'overlap'); near(p[1].at, 4, 1e-9, 'start'); near(E.toShared(p, 4.5), 22.5, 1e-9, 'in the transition');
assert.strictEqual(E.move(s, 1, 0)[0].a, 22); near(E.trim(s, 10, 30, 0, 1, 18)[0].b, 18, 1e-9, 'brings back'); assert.strictEqual(E.remove([{ a: 1, b: 2 }], 0), null);
const c = {}; E.setKey(c, 'scale', 1, 1); E.setKey(c, 'scale', 3, 2); near(E.value(c, 'scale', 2), 1.5, 1e-9, 'middle'); near(E.value(c, 'scale', 9), 2, 0, 'after'); near(E.value(c, 'scale', 1.5), 1.15625, 1e-9, 'smooth');
const run = t => Function('t', 'lt', 'If', `return ${E.expression(c, 'scale', x => x).replaceAll('if(', 'If(')}`)(t, (a, b) => a < b, (q, a, b) => q ? a : b); for (const t of [0, 1.2, 2, 2.9, 5]) near(run(t), E.value(c, 'scale', t), 1e-4, `expression at ${t}`);
E.dropKeys(c, 1); E.dropKeys(c, 3); assert.deepStrictEqual(c.keys, {}); near(E.value(c, 'scale', 0), 2, 0, 'keeps the last value');
// Two clips of one camera share a lane.
{ // Time left: silent at first, close to the truth, follows when the second half is slower.
  const left = E.remaining(); assert.strictEqual(left(0, 0), null); let v = null; for (let t = 500; t <= 20000; t += 500) v = left(t / 40000, t); near(v, 20, .5, 'time left');
  for (let t = 20500; t <= 40000; t += 500) v = left(.5 + (t - 20000) / 80000, t); assert(v > 14 && v < 24, `slower: ${v}`);
}
{ // Automatic mix: quiet far microphone up, loud drone down; clicks and pauses do not count.
  const tone = (db, sec) => Int16Array.from({ length: sec * 8000 }, (_, i) => 32768 * Math.SQRT2 * 10 ** (db / 20) * Math.sin(i * .7)), quiet = tone(-40, 20); near(E.loudness(quiet), -40, .3, 'loudness');
  for (let i = 0; i < 20; i += 4) quiet.fill(30000, i * 8000, i * 8000 + 200); near(E.loudness(quiet), -40, .6, 'clicks'); const half = tone(-14, 20); half.fill(0, 0, 80000); near(E.loudness(half), -14, .3, 'pauses');
  assert.deepStrictEqual([E.mix(true, -40), E.mix(true, -55), E.mix(true, -26), E.mix(false, -14), E.mix(false, -30), E.mix(true, E.loudness(new Int16Array(8000)))], [1000, 1000, 200, 75, 150, null]);
}
const lane = [{ role: 'DVR', dur: 100, offset: 0 }, { role: 'Action cam', main: true, lane: 'A', dur: 20, offset: 10 }, { role: 'Action cam', lane: 'A', dur: 20, offset: 50 }];
layout(lane, 'side', false); assert.deepStrictEqual([lane[1].x, lane[1].w, lane[1].z], [lane[2].x, lane[2].w, lane[2].z]); assert(lane[0].w < .4); assert(trimToCommon(lane)); near(lane[0].in, 10, 1e-9, 'lane start'); near(lane[0].out, 70, 1e-9, 'lane end'); near(lane[2].out, 20, 0, 'whole clip');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quad-edit-')), at = f => path.join(dir, f), x = (...a) => execFileSync(ff, ['-v', 'error', '-y', ...a], { maxBuffer: 2 ** 28 });
try {
  // Brightness rises with time, so every exported frame tells which moment it shows.
  x('-f', 'lavfi', '-i', "color=black:s=160x90:r=30:d=20,format=gray,geq=lum='16+T*10'", '-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*(200+40*floor(t))*t)':d=20:s=48000", '-c:v', 'libx264', '-qp', '0', '-pix_fmt', 'yuv420p', '-c:a', 'aac', at('a.mp4'));
  const clip = { path: at('a.mp4'), audio: true, main: true, in: 0, out: 20, dur: 20, offset: 100, vol: 100, fi: 0, fo: 0, x: 0, y: 0, w: 1, h: 1, z: 0, fit: 'cover' }, o = { height: 90, fps: 30, mbps: 4, encoder: 'libx264', out: at('o.mp4') };
  const make = (clips, more) => { const { args, dur } = exportArgs(clips, { ...o, ...more }); x(...args.slice(1)); const raw = x('-i', at('o.mp4'), '-vf', 'format=gray', '-f', 'rawvideo', '-'), N = 160 * 90; return { dur, n: raw.length / N, px: (t, u = .5, v = .5) => raw[Math.round(t * 30) * N + Math.floor(v * 90) * 160 + Math.floor(u * 160)], pcm: x('-i', at('o.mp4'), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-').length / 16000 }; };
  let v = make([clip], { sections: [{ a: 102, b: 105 }, { a: 112, b: 115 }] });
  near(v.n, 180, 2, 'frames'); near(v.pcm, 6, .08, 'sound length'); near(v.px(1), 16 + 30, 3, 'first scene'); near(v.px(4), 16 + 130, 3, 'second scene'); near(v.px(2.93), 16 + 49, 3, 'before the cut'); near(v.px(3.07), 16 + 121, 3, 'after the cut');
  for (const type of Object.keys(E.TRANSITIONS)) { v = make([clip], { sections: [{ a: 102, b: 105 }, { a: 112, b: 115, tr: { type, d: 1 } }] }); near(v.n, 150, 2, `${type} length`); near(v.pcm, 5, .1, `${type} sound`); near(v.px(1), 46, 3, `${type} before`); near(v.px(4), 16 + 140, 3, `${type} after`); if (type === 'fade') near(v.px(2.5), (16 + 45 + 16 + 125) / 2, 5, 'mixed'); }
  // Keyframes: shrinks to a quarter, moves right, fades out. Shared clock 102 = second 2 of the file.
  const k = { ...clip, keys: { scale: [[2, 1, 'linear'], [4, .5, 'linear']], x: [[4, 0, 'linear'], [6, .25, 'linear']], opacity: [[6, 1, 'linear'], [8, 0, 'linear']] } };
  v = make([k], { sections: [{ a: 102, b: 110 }] });
  assert(v.px(.1, .03) > 30 && v.px(1.95, .03) < 20 && v.px(1.95, .3) > 30, 'shrinks'); assert(v.px(3.95, .3) < 20 && v.px(3.95, .95) > 40, 'moves'); near(v.px(5, .75), (16 + 70) / 2, 4, 'half faded'); assert(v.px(6.5, .75) < 20, 'gone');
  // Loudness per piece, and a camera that is heard but not shown.
  const loudness = () => { const b = x('-i', at('o.mp4'), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'), p = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), rms = (a, z) => Math.sqrt(p.slice(a * 8000, z * 8000).reduce((q, v) => q + v * v, 0) / (z - a) / 8000); return [rms(.5, 1.5), rms(2.5, 3.5), rms(4.5, 5.5)]; };
  const soft = { ...clip, uid: 'a', vol: 10 }; make([soft], { sections: E.split([{ a: 100, b: 104 }, { a: 110, b: 112, vol: { a: 100 } }], 100, 120, 2).map((q, i) => i === 1 ? { ...q, vol: { a: 50 } } : q) });
  const [q1, q2, q3] = loudness(); near(q2 / q1, 5, .4, 'second piece'); near(q3 / q1, 10, .8, 'third piece'); make([{ ...soft, vol: 1000 }], {}); assert(loudness()[0] > q3 * 1.4, '1000 percent is louder, held by the limiter');
  assert.deepStrictEqual(E.split([{ a: 0, b: 9, vol: { a: 5 } }], 0, 9, 4).map(q => q.vol.a), [5, 5], 'both halves keep the volume');
  const { MINE } = require('../src/core'); MINE['my:t'] = { name: 't', tall: true, boxes: { DVR: { x: .5, y: .5, w: .5, h: .5, z: 0, fit: 'cover' } } };
  const two = [{ ...clip, role: 'Action cam' }, { ...clip, role: 'DVR', main: false, audio: false }]; layout(two, 'my:t', false); assert(two[0].hide && !two[1].hide && two[1].x === .5);
  v = make(two, {}); assert(v.px(3, .2, .2) < 5 && v.px(3, .8, .8) > 40 && v.pcm > 19, 'hidden camera is only heard'); layout(two, 'side', false); assert(!two[0].hide);
  // Music: its own place, trimmed, faded, over clips with and without sound, never longer than the video.
  x('-f', 'lavfi', '-i', 'aevalsrc=0.3*sin(2*PI*900*t):d=30:s=44100', at('m.mp3'));
  const tune = { path: at('m.mp3'), start: 2, in: 5, out: 25, vol: 100, fi: 0, fo: 0 };
  make([{ ...clip, audio: false }], { sections: [{ a: 100, b: 106 }], songs: [tune] }); let l = loudness(); assert(l[0] < 20 && l[1] > 5000 && l[2] > 5000, `music alone ${l}`);
  v = make([{ ...clip, vol: 5 }], { sections: [{ a: 100, b: 106 }], songs: [{ ...tune, out: 9, fo: 2 }] }); near(v.pcm, 6, .1, 'length with music'); l = loudness(); assert(l[0] > 100 && l[1] > 5000 && l[2] < l[1] * .85, `fades out ${l}`);
  // Sound on one side only (some goggles) reaches both ears, equally loud; mono and normal stereo keep their loudness.
  const sides = () => { const b = x('-i', at('o.mp4'), '-vn', '-ac', '2', '-ar', '8000', '-f', 's16le', '-'); let a = 0, c = 0; for (let i = 0; i + 3 < b.length; i += 4) { a += b.readInt16LE(i) ** 2; c += b.readInt16LE(i + 2) ** 2; } return [a, c].map(v => Math.sqrt(v / (b.length / 4))); };
  for (const [name, sound, ear] of [['right only', '0|0.3*sin(2*PI*500*t)', 'R'], ['left only', '0.3*sin(2*PI*500*t)|0', 'L'], ['mono', '0.3*sin(2*PI*500*t)', 'L'], ['stereo', '0.3*sin(2*PI*500*t)|0.3*sin(2*PI*500*t)', 'both']]) {
    x('-f', 'lavfi', '-i', 'color=black:s=160x90:r=30:d=4', '-f', 'lavfi', '-i', `aevalsrc=${sound}:d=4:s=48000`, '-c:v', 'libx264', '-c:a', 'aac', at('ear.mp4')); make([{ ...clip, path: at('ear.mp4'), dur: 4, out: 4, ear }], {});
    const [l, r] = sides(); near(l / 6951, 1, .1, `${name} left`); near(r / 6951, 1, .1, `${name} right`);
  }
  console.log('edit ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
