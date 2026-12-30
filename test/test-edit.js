// Scenes, transitions and keyframes: the times first, then a real export that is checked frame by frame.
const assert = require('assert'), E = require('../src/edit'), { exportArgs, trimToCommon, layout } = require('../src/core'), ff = require('../src/ffmpeg'), { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
/* Muted by itself: goggles while another camera is heard, but never the last sound, and never against the user. */
{ const { hush, audible } = require('../src/core'), v = (role, more) => ({ role, audio: true, vol: 100, autoMute: true, ...more }), is = list => { hush(list); return list.map(c => +!!c.mute).join(''); };
  require('assert').deepStrictEqual([is([v('DVR')]), is([v('Action cam'), v('DVR')]), is([v('Handcam', { audio: false }), v('DVR'), v('DVR', { main: true })]), is([v('Action cam', { autoMute: false, mute: true }), v('DVR')]), is([v('DVR', { autoMute: undefined, mute: true })])], ['0', '01', '010', '11', '1']);
  require('assert').deepStrictEqual([audible([v('DVR', { mute: true })]), audible([v('DVR', { mute: true })], [{ vol: 50 }]), audible([v('DVR', { vol: 0 })]), audible([v('DVR'), v('DVR', { solo: true, audio: false })])], [false, true, false, false]); }
const near = (a, b, e, t) => assert(Math.abs(a - b) <= e, `${t}: ${a} instead of ${b}`);
// The zoom in the frame is the crop seen in another way: there and back, for all shapes of video and frame.
for (const va of [16 / 9, 4 / 3, 9 / 16]) for (const ba of [16 / 9, 9 / 16, 1, .862]) {
  const full = Math.max(ba / va, 1) / Math.min(ba / va, 1), c = { fit: 'cover' }; near(E.view(c, va, ba).zoom, full, 1e-9, 'a layout that fills its frame'); near(E.view({ fit: 'contain' }, va, ba).zoom, 1, 1e-9, 'whole video');
  for (const zoom of [1, 1.2, full, 2.5, 4]) { const n = { ...c, ...E.frame(c, va, ba, { zoom }) }, v = E.view(n, va, ba); near(v.zoom, zoom, .003, 'zoom'); near(v.x, 0, .003, 'middle'); const m = E.view({ ...n, ...E.frame(n, va, ba, { x: .6 }) }, va, ba); near(m.zoom, zoom, .003, 'moving keeps the zoom'); if (m.see[0] < .99) near(m.x, .6, .003, 'moved'); }
  assert.strictEqual(E.frame(c, va, ba, { zoom: Math.round(full * 100) / 100 }).fit, 'cover', 'whole percents meet the full frame');
}
let s = E.split(null, 10, 30, 5); assert.deepStrictEqual(s, [{ a: 10, b: 15 }, { a: 15, b: 30 }]); assert.strictEqual(E.split(null, 10, 30, .05), null);
s = E.split(s, 10, 30, 12); assert.strictEqual(s.length, 3); s = E.remove(s, 1); near(E.long(E.play(s, 10, 30)), 13, 1e-9, 'gap closed');
near(E.toShared(E.play(s, 10, 30), 6), 23, 1e-9, 'after the cut'); s[1].tr = { type: 'fade', d: 1 }; const p = E.play(s, 10, 30); near(E.long(p), 12, 1e-9, 'overlap'); near(p[1].at, 4, 1e-9, 'start'); near(E.toShared(p, 4.5), 22.5, 1e-9, 'in the transition');
assert.strictEqual(E.move(s, 1, 0)[0].a, 22); near(E.trim(s, 10, 30, 0, 1, 18 - s[0].b)[0].b, 18, 1e-9, 'brings back'); assert.strictEqual(E.remove([{ a: 1, b: 2 }], 0), null);
{ // Speed, direction, gaps and the tools that move cuts. Clock 10 to 30; scenes 10-14, 14-20, 20-30.
  const lo = 10, hi = 30, P = q => E.play(q, lo, hi), S3 = [{ a: 10, b: 14 }, { a: 14, b: 20 }, { a: 20, b: 30 }], shape = q => P(q).map(x => [x.gap ? 'gap' : +x.a.toFixed(3), +x.b.toFixed(3), +x.at.toFixed(3), +x.len.toFixed(3)]), sum = q => E.long(P(q));
  let q = E.pace(S3, lo, hi, 1, 2); near(sum(q), 17, 1e-9, 'twice as fast'); near(E.toShared(P(q), 5), 16, 1e-9, 'inside'); near(E.output(P(q)[1], 16), 1, 1e-9, 'and back');
  q = E.pace(S3, lo, hi, 1, .5, 2, true); const r = P(q)[1]; near(r.len, 4.8, 1e-9, 'ramp length'); for (const u of [0.1, 1, 3, 4.7]) near(E.output(r, E.source(r, u)), u, 1e-6, `ramp at ${u}`); near(E.source(r, 0), 20, .002, 'backwards starts at the end'); assert.strictEqual(E.source({ ...r, gap: true }, 1), -1e9);
  const h = E.split(q, lo, hi, 4 + 2); near(sum(h), sum(q), 1e-6, 'split keeps the length'); for (const t of [4.5, 5.9, 6.1, 8]) near(E.toShared(P(h), t), E.toShared(P(q), t), 1e-6, `same picture at ${t}`);
  assert.deepStrictEqual(shape(E.remove(S3, 1, true, lo, hi)), [[10, 14, 0, 4], ['gap', 6, 4, 6], [20, 30, 10, 10]], 'leaves a gap'); assert.deepStrictEqual(shape(E.remove(S3, 2, true, lo, hi)), [[10, 14, 0, 4], [14, 20, 4, 6]], 'no gap at the end');
  const g = E.remove(S3, 1, true, lo, hi); assert.deepStrictEqual(shape(E.remove(g, 1, true, lo, hi)), [[10, 14, 0, 4], [20, 30, 4, 10]], 'closes the gap'); assert.strictEqual(E.remove(E.remove(g, 2) || g, 0), null, 'never only a gap');
  let [m, k] = E.place(g, lo, hi, 0, 5); assert.deepStrictEqual([shape(m), k], [[['gap', 5, 0, 5], [10, 14, 5, 4], ['gap', 1, 9, 1], [20, 30, 10, 10]], 1], 'free place'); [m, k] = E.place(S3, lo, hi, 0, 30); assert.deepStrictEqual([shape(m).at(-1), k], [[10, 14, 30, 4], 4], 'behind the end');
  [m] = E.place(null, lo, hi, 0, 2); near(sum(m), 22, 1e-9, 'black at the beginning');
  assert.deepStrictEqual(shape(E.trim(S3, lo, hi, 1, 1, -2, true)), [[10, 14, 0, 4], [14, 18, 4, 4], ['gap', 2, 8, 2], [20, 30, 10, 10]], 'free trim'); assert.deepStrictEqual(shape(E.trim(S3, lo, hi, 1, 1, 3, true)), shape(S3), 'stops at the neighbour'); near(E.trim(S3, lo, hi, 1, 0, 1)[1].a, 15, 1e-9, 'ripple trim');
  assert.deepStrictEqual(shape(E.roll(S3, lo, hi, 1, 1.5)), [[10, 15.5, 0, 5.5], [15.5, 20, 5.5, 4.5], [20, 30, 10, 10]], 'roll'); near(sum(E.roll(E.pace(S3, lo, hi, 1, 3), lo, hi, 1, 1)), sum(E.pace(S3, lo, hi, 1, 3)), 1e-9, 'roll keeps the length'); near(sum(E.roll(S3, lo, hi, 1, 99)), 20, 1e-9, 'roll has an end');
  assert.deepStrictEqual(E.slip(S3, lo, hi, 1, 1)[1], { a: 13, b: 19 }); assert.deepStrictEqual(E.slip(S3, lo, hi, 2, -5)[2], { a: 20, b: 30 }, 'nothing left to show'); assert.deepStrictEqual(shape(E.slide(S3, lo, hi, 1, 2)), [[10, 16, 0, 6], [14, 20, 6, 6], [22, 30, 12, 8]], 'slide');
  assert.deepStrictEqual(shape(E.keep(S3, lo, hi, 1, 1, 4)), [[10, 14, 0, 4], [15, 18, 4, 3], [20, 30, 7, 10]]); assert.deepStrictEqual(shape(E.keep(S3, lo, hi, 1, 1, 4, true)), [[10, 14, 0, 4], ['gap', 1, 4, 1], [15, 18, 5, 3], ['gap', 2, 8, 2], [20, 30, 10, 10]]); near(sum(E.duplicate(S3, lo, hi, 0)), 24, 1e-9, 'twice');
  const v = {}; E.setPoint(v, 2, 1); const pt = E.setPoint(v, 4, 0); near(E.envelope(v, 3), .5, 1e-9, 'volume line'); E.setPoint(v, 5, 3, pt); assert.deepStrictEqual(v.env.map(x => x.slice(0, 2)), [[2, 1], [5, 2]]); near(E.envelope({}, 3), 1, 0, 'no points');
}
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
  // Zoom with the wheel: the point under the pointer stays, never past the border, and back out again.
  { const z = E.zoom({ cropL: 0, cropR: 0, cropT: 0, cropB: 0 }, 2, .25, .5); assert.deepStrictEqual(z, { cropL: 12.5, cropR: 37.5, cropT: 25, cropB: 25 }); assert.deepStrictEqual(E.zoom(z, .5, .9, .1), { cropL: 0, cropR: 0, cropT: 0, cropB: 0 }); const deep = E.zoom({ cropL: 0, cropR: 0, cropT: 0, cropB: 0 }, 99, 1, 0); near(deep.cropL, 90, .01, 'deepest'); near(deep.cropR, 0, .01, 'at the border'); }
  // Gfil Profile: action cam on top, stick cam below, and the goggle recording lies on the stick cam, whichever is the main video.
  for (const main of [0, 1, 2]) { const [a, g, h] = ['Action cam', 'DVR', 'Handcam'].map((role, i) => ({ role, main: i === main })); layout([a, g, h], 'stack', true); assert(a.y < .1 && a.h > .4 && h.y === .54 && h.w === 1 && g.y > h.y && g.y + g.h < 1 && g.z > h.z && g.z > a.z, `Gfil ${main}`); layout([g, a], 'stack', true); assert(a.y < .1 && g.y === .54 && g.w === 1, 'without a stick cam'); }
  { // Blurred background: the video stands whole in the middle, its own blurred picture fills the rest; sound is there once.
    x('-f', 'lavfi', '-i', 'color=0x909090:s=120x90:r=30:d=2,drawbox=x=0:y=0:w=60:h=90:color=0x404040:t=fill', '-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*500*t):d=2:s=48000', '-c:v', 'libx264', '-qp', '0', '-c:a', 'aac', at('four.mp4'));
    const c = { ...clip, path: at('four.mp4'), dur: 2, out: 2, offset: 0, fit: 'contain' }, rows = [c, { ...c, main: false, role: 'DVR' }]; layout(rows, 'blur', true); assert(rows[0].behind && !rows[1].behind && rows[0].w === 1 && rows[1].w < .5 && rows[1].z > rows[0].z);
    const loud = () => { const b = x('-i', at('o.mp4'), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'), q = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + 16000)); return Math.sqrt(q.reduce((m, y) => m + y * y, 0) / q.length); };
    make([c], {}); const once = loud(); layout([c], 'blur', false); assert(c.behind); const r = exportArgs([c], { ...o }); assert.strictEqual(r.args.filter(a => a === c.path).length, 1, 'the file is read once');
    let q = make([c], {}); near(loud() / once, 1, .02, 'sound once'); for (const [u, l] of [[.02, 0x40], [.3, 0x40], [.7, 0x90], [.98, 0x90]]) near(q.px(1, u), l, 5, `picture at ${u}`); near(q.px(1, .49), 0x40, 6, 'sharp in front');
    q = make([{ ...c, tf: { opacity: .5 } }], {}); near(q.px(1, .98), 0x48, 6, 'both fade'); q = make([{ ...c, tf: { scale: .5 } }], {}); near(q.px(1, .75, .5), 0x90, 6, 'only the front one is moved'); assert(q.px(1, .56, .5) > 0x80 && q.px(1, .5, .1) > 0x44 && q.px(1, .5, .1) < 0x8c, 'soft behind');
    layout([c], 'side', false); assert(!c.behind); q = make([c], {}); assert(q.px(1, .02) < 20, 'black borders in the other layouts');
  }
  // Loudness per piece, and a camera that is heard but not shown.
  const loudness = () => { const b = x('-i', at('o.mp4'), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'), p = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), rms = (a, z) => Math.sqrt(p.slice(a * 8000, z * 8000).reduce((q, v) => q + v * v, 0) / (z - a) / 8000); return [rms(.5, 1.5), rms(2.5, 3.5), rms(4.5, 5.5)]; };
  const soft = { ...clip, uid: 'a', vol: 10 }; make([soft], { sections: E.split([{ a: 100, b: 104 }, { a: 110, b: 112, vol: { a: 100 } }], 100, 120, 2).map((q, i) => i === 1 ? { ...q, vol: { a: 50 } } : q) });
  const [q1, q2, q3] = loudness(); near(q2 / q1, 5, .4, 'second piece'); near(q3 / q1, 10, .8, 'third piece'); make([{ ...soft, vol: 1000 }], {}); assert(loudness()[0] > q3 * 1.4, '1000 percent is louder, held by the limiter');
  assert.deepStrictEqual(E.split([{ a: 0, b: 9, vol: { a: 5 } }], 0, 9, 4).map(q => q.vol.a), [5, 5], 'both halves keep the volume');
  const { MINE } = require('../src/core'); MINE['my:t'] = { name: 't', tall: true, boxes: { DVR: { x: .5, y: .5, w: .5, h: .5, z: 0, fit: 'cover' } } };
  const two = [{ ...clip, role: 'Action cam' }, { ...clip, role: 'DVR', main: false, audio: false }]; layout(two, 'my:t', false); assert(two[0].hide && !two[1].hide && two[1].x === .5);
  v = make(two, {}); assert(v.px(3, .2, .2) < 5 && v.px(3, .8, .8) > 40 && v.pcm > 19, 'hidden camera is only heard'); layout(two, 'side', false); assert(!two[0].hide);
  { // Speed, direction, gaps, borders, rotation and sound tools in the finished file. Second 2 to 6 of the file.
    const four = { a: 102, b: 106 }, lum = t => 16 + 10 * t;
    v = make([clip], { sections: [{ ...four, speed: [2, 2] }, { ...four, speed: [.25, .25] }] }); near(v.n, 540, 2, 'speed'); near(v.pcm, 18, .1, 'speed sound'); near(v.px(1), lum(4), 2, 'fast'); near(v.px(2 + 8), lum(4), 2, 'slow');
    const ramp = { ...four, speed: [.5, 2] }; v = make([clip], { sections: [ramp] }); near(v.n, 96, 2, 'ramp'); near(v.pcm, 3.2, .1, 'ramp sound'); for (const t of [.5, 1.6, 2.8]) near(v.px(t), lum(E.toShared(E.play([ramp], 100, 120), t) - 100), 2, `ramp at ${t}`);
    for (const speed of [undefined, [1, 3]]) { const back = { a: 101, b: 119, rev: true, speed }; v = make([clip], { sections: [{ a: 102, b: 104 }, { ...back, tr: { type: 'fade', d: 1 } }] }); const l = E.play([{ a: 102, b: 104 }, { ...back, tr: { type: 'fade', d: 1 } }], 100, 120); near(v.n, E.long(l) * 30, 2, 'backwards'); near(v.pcm, E.long(l), .1, 'backwards sound'); for (const t of [3, 6, 7.7, 9]) near(v.px(t), lum(E.toShared(l, t) - 100), 2.5, `backwards at ${t}`); }
    v = make([clip], { sections: [four, { a: 0, b: 2, gap: true }, four] }); near(v.n, 300, 2, 'gap'); assert(v.px(5) < 3 && v.px(4.2) < 3 && v.px(6.2) > 30, 'black in the gap');
    x('-f', 'lavfi', '-i', 'color=white:s=160x90:r=30:d=4,drawbox=x=0:y=0:w=80:h=90:color=black:t=fill', '-f', 'lavfi', '-i', 'aevalsrc=0.3*sin(2*PI*500*t)|0.3*sin(2*PI*500*t):d=4:s=48000', '-c:v', 'libx264', '-c:a', 'aac', at('half.mp4')); const half = { ...clip, path: at('half.mp4'), dur: 4, out: 4 };
    v = make([half], {}); assert(v.px(1, .25) < 40 && v.px(1, .75) > 200); v = make([{ ...half, cropL: 50, cropR: 0, cropT: 0, cropB: 0 }], {}); assert(v.px(1, .1) > 200, 'border cut away'); v = make([{ ...half, tf: { rot: 180 } }], {}); assert(v.px(1, .25) > 200 && v.px(1, .75) < 40, 'upside down');
    v = make([{ ...half, keys: { rot: [[1, 0, 'linear'], [2, 180, 'linear']], scale: [[1, 1], [2, .5]] } }], {}); assert(v.px(.5, .75) > 200 && v.px(3, .35) > 200 && v.px(3, .6) < 40 && v.px(3, .1) < 40 && v.px(3, .5, .85) < 20, "turns and shrinks, nothing left behind"); v = make([{ ...half, blur: 100 }], {}); assert(v.px(1, .5) > 60 && v.px(1, .5) < 200, 'blurred'); make([{ ...half, sharp: 80 }], {});
    const ears = () => { const b = x('-i', at('o.mp4'), '-vn', '-ac', '2', '-ar', '8000', '-f', 's16le', '-'), p = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); return [0, 1].flatMap(k => [[.5, 1.5], [2.5, 3.5]].map(([a, z]) => Math.sqrt(p.slice(a * 16000, z * 16000).filter((_, i) => i % 2 === k).reduce((q, v) => q + v * v, 0) / (z - a) / 8000))); };
    make([half], {}); const [flat] = ears(); make([{ ...half, pan: 100 }], {}); let e = ears(); assert(e[0] < 30 && e[2] > flat * 1.8, `right side only ${e}`); make([{ ...half, env: [[1.6, 1, 'linear'], [2.4, .2, 'linear']] }], {}); e = ears(); near(e[1] / e[0], .2, .03, 'volume points');
    make([{ ...half, eqL: -12, eqM: -12, eqH: -12, comp: true }], {}); assert(ears()[0] > 100, 'tone and compressor run'); make([{ ...half, den: true }], {}); near(ears()[1] / flat, 1, .1, 'noise reduction keeps a tone');
    x('-f', 'lavfi', '-i', 'color=gray:s=160x90:r=30:d=4', '-f', 'lavfi', '-i', 'anoisesrc=a=0.05:d=4:r=48000', '-c:a', 'pcm_s16le', at('hiss.mov')); const hiss = { ...half, path: at('hiss.mov') }; make([hiss], {}); const [loud] = ears(); make([{ ...hiss, den: true }], {}); assert(ears()[1] < loud / 2, 'less noise'); make([half, { ...half, vol: 10, solo: true }], {}); near(ears()[0] / flat, .1, .02, 'solo'); assert(!exportArgs([half, { ...half, solo: true, mute: true }], o).args.includes('[a]'), 'silent');
  }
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

// A sound recording is only heard: no box in any layout, and it does not shorten the videos.
{
  const C = require('../src/core'), a = require('assert'), v = { role: 'Action cam', dur: 27, offset: 0, rate: 1, nudge: 0 }, rec = { role: 'Sound', sound: true, dur: 20, offset: 3.2, rate: 1, nudge: 0 };
  for (const mode of Object.keys(C.LAYOUTS)) { C.layout([v, rec], mode, true); a.ok(rec.hide && !v.hide, mode); }
  C.trimToCommon([v, rec]); a.deepStrictEqual([v.in, v.out, rec.in, rec.out], [0, 27, 0, 20]);
  console.log('sound recording ok');
}

// The cleanup takes only what the timeline still shows, and only once; the export lays every clean stretch over the original.
{
  const C = require('../src/core'), a = require('assert'), c = { in: 0, out: 200, dur: 200, offset: 0, rate: 1, nudge: 0 }, cut = list => list.map(([x, y]) => ({ a: x, b: y }));
  const scenes = cut([[10, 28]]);
  a.deepStrictEqual(C.uncleaned(c, scenes), [[9, 29]]);
  a.deepStrictEqual(C.uncleaned(c, cut([[10, 20], [100, 110]])), [[9, 21], [99, 111]]); // highlights far apart are cleaned one by one
  a.deepStrictEqual(C.uncleaned(c, cut([[10, 20], [21, 30]])), [[9, 31]]);
  c.clean = { path: 'a', from: 9, to: 29, on: true };
  a.deepStrictEqual(C.uncleaned(c, scenes), []);
  a.deepStrictEqual(C.uncleaned(c, cut([[10, 29.05]])), []); // the little room around it is not worth a second run
  a.deepStrictEqual(C.uncleaned(c, cut([[10, 40]])), [[29, 41]]); // only the missing piece
  c.clean.more = [{ path: 'b', from: 99, to: 111 }];
  const layers = C.withClean(c);
  a.deepStrictEqual(layers.map(l => [l.file, l.in, l.out, !!l.hide, l.base]), [[undefined, 0, 200, false, undefined], ['a', 9, 29, false, 9], ['b', 99, 111, false, 99]]);
  a.strictEqual(C.withClean({ ...c, in: 10, out: 28 })[0].hide, true); // the original only gives the sound there
  console.log('cleanup stretches ok');
}
