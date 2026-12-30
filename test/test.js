// End to end without the UI: sync two recordings offset by 2 s, then export.
const { execFileSync: x } = require('child_process'), assert = require('assert'), os = require('os'), path = require('path');
const c = require('../src/core');
let ff = 'ffmpeg'; try { ff = require('../src/ffmpeg'); } catch {}
const d = os.tmpdir(), A = path.join(d, 't-a.mp4'), B = path.join(d, 't-b.mp4'), out = path.join(d, 't-out.mp4');
let probe = 'ffprobe'; try { probe = require('ffprobe-static').path; } catch {}
const S = require('../src/sync');
const near = (is, want, by, what) => { console.log(what, is.toFixed(4), 'expected', want); assert(Math.abs(is - want) <= by, what); };

/* Sound: motors whose pitch wanders, heard close by and far away (quiet, noisy, dull, with other gain). */
const random = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2147483648 - 1; };
const wander = (seed, every, n) => { const r = random(seed), p = Array.from({ length: Math.ceil(n / every) + 2 }, r); return i => { const k = Math.floor(i / every), t = i / every - k, u = t * t * (3 - 2 * t); return p[k] * (1 - u) + p[k + 1] * u; }; };
const motors = (seed, sec) => { const n = sec * S.RATE, w = wander(seed, 9000, n); let ph = 0; return Float32Array.from({ length: n }, (_, i) => { ph += (650 + 330 * w(i)) / S.RATE; return [1, 2, 3, 4].reduce((s, k) => s + Math.sin(2 * Math.PI * k * ph) / k, 0); }); };
const record = (x, from, to, gain, noise, seed) => { const r = random(seed); return Int16Array.from(x.subarray(from * S.RATE, to * S.RATE), v => Math.max(-32767, Math.min(32767, v * gain + r() * noise))); };
const side = (pcm, still) => ({ pcm, sound: S.spectrum(pcm), dur: pcm.length / S.RATE, still });
const flight = motors(11, 70), drone = side(record(flight, 0, 60, 9000, 800, 1)), hand = side(record(flight, 12, 48, 300, 900, 2), true);
const heard = S.match(drone, hand);
assert(heard.ok); near(heard.offset, 12.03, .02, 'sound (plus the way to the drone at its closest)');
near(S.match(hand, drone).offset, -12.03, .02, 'sound, other way round');
near(S.match(drone, side(record(flight, 5, 40, 60000, 0, 3), true)).offset, 5.03, .02, 'clipped sound');
const beep = (pcm, at) => { for (let i = 0; i < 4000; i++) pcm[at + i] = 20000 * Math.sin(i * .9) * (i % 1000 < 600); return pcm; };
for (let k = 0; k < 6; k++) { const m = S.match(side(beep(record(motors(100 + k, 40), 0, 40, 9000, 800, 1), 90000)), side(beep(record(motors(200 + k, 30), 0, 30, 5000, 900, 2), 200000), true)); assert(!m.ok, `other flight with the same beep: ${JSON.stringify(m)}`); }

/* Picture: turns of the drone against pictures of the hands and against a second camera with a wrong clock. */
const sig = (seed, n) => { const a = wander(seed, 14, n), b = wander(seed + 50, 33, n); return i => a(i) + .7 * b(i); };
const N = 60 * S.FPS, axes = [1, 2, 3].map(k => sig(k, N * 1.1)), camera = (from, len, clock, mix, noise, seed) => {
  const r = random(seed); return mix.map(m => Float32Array.from({ length: len }, (_, i) => m.reduce((s, v, k) => s + v * axes[k](from + i * clock), 0) + r() * noise));
};
const air = { turns: S.turns(camera(0, N, 1, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], .3, 5)), dur: 60 };
const small = new Uint8Array(40 * 30 * 20 * 12).map((_, i) => {
  const t = Math.floor(i / 240), x = i % 20, y = Math.floor(i / 20) % 12, at = 300 + t; // hands move with the sticks
  const blob = (cx, cy) => 90 * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 6);
  return 60 + blob(5 + 1.3 * axes[0](at), 6 + 1.3 * axes[1](at)) + blob(14 + 1.3 * axes[2](at), 6) + (i * 7919 % 13);
});
const sticks = { hands: S.hands(small, 240), still: true, dur: 40 }, seen = S.match(air, sticks);
assert(seen.ok); near(seen.offset, 10 - .1, .02, 'hands (minus reaction time)');
const dvr = { turns: S.turns(camera(150, 1500, .9955, [[.9, .1, 0], [-.2, 1.1, .1], [0, .2, .8]], .8, 6)), dur: 50, loose: true }, clock = S.match(air, dvr);
assert(clock.ok); near(clock.offset, 5, .02, 'goggle recorder'); near(clock.offset + clock.rate * 50, 5 + .9955 * 50, .02, 'goggle recorder, end');
const strange = { turns: S.turns([21, 22, 23].map(k => Float32Array.from({ length: 1500 }, (_, i) => sig(k, 1500)(i)))), dur: 50, loose: true };
assert(!S.match(air, strange).ok); assert(!S.match(strange, sticks).ok);
/* A recorder that wrote a pause of 0.5 s into its clock which never happened. */
const jump = [{ at: 30, len: .5 }], late = air.turns.map(v => { const o = new Float32Array(N + 15); o.set(v.subarray(0, 900)); o.set(v.subarray(900), 915); return o; }), mended = S.match({ turns: late, dur: 60.5, gaps: jump }, sticks);
assert(mended.ok && mended.cut[0] && !mended.cut[1]); near(mended.offset, 9.9, .02, 'clock that jumped');
assert(!S.match({ ...air, gaps: jump }, sticks).cut); // a real pause stays
/* Nothing in common but a take-off: used as last resort, marked as weak and never counted as a match. */
const fly = [0, 1, 2].map(() => Float32Array.from({ length: 600 }, (_, i) => i < 150 ? 0 : .05 * Math.sin(i / 5))); near(S.takeoff(fly), 5, .3, 'take-off');
near(S.motorStart(record(motors(5, 20).map((v, i) => i < 8 * S.RATE ? 0 : v), 0, 20, 6000, 60, 4)), 8, .15, 'motors start');
const alone = S.match({ ...strange, loose: false, start: 5 }, { ...sticks, start: 9 }), lined = S.connect(2, [{ a: 0, b: 1, ...alone }], 0)[1];
assert(!alone.ok && lined.ok && lined.weak); near(lined.offset, -4, 2.7, 'lined up by the take-off');
/* All together: the sticks only fit the drone camera, the recorder is found through it. */
const edge = (a, b, e) => ({ a, b, ...e }), all = [air, sticks, dvr, strange];
const placed = S.connect(4, all.flatMap((p, a) => all.slice(a + 1).map((q, k) => edge(a, a + 1 + k, S.match(p, q)))), 1);
assert(placed[0].ok && placed[2].ok && !placed[2].weak && placed[3].weak && placed[3].apart && placed[3].places.length > 1, 'a stranger gets the likeliest place, marked as a guess'); near(placed[2].offset, 5 - 9.9, .03, 'recorder relative to the sticks');
/* Eight seconds without sound are too short for judge(), but not for the second look. */
const piece = (c, from, len) => ({ turns: S.turns(c.map(s => s.slice(from * 30, (from + len) * 30))), dur: len, loose: true }), flightMove = [1.7, 2.3, .9].map((f, k) => Float32Array.from({ length: 1500 }, (_, i) => .05 * Math.sin(i / 30 * f * 3 + 2 * Math.sin(i / 30 * (.7 + k * .23)) + k)));
const short = S.match({ ...piece(flightMove, 0, 50), loose: false }, piece(flightMove, 21, 8)); assert(!S.judge({ ...piece(flightMove, 0, 50), loose: false }, piece(flightMove, 21, 8)).ok); near(short.ok ? short.offset : short.places[0], 21, .05, 'short clip');
const guessed = S.connect(3, [{ a: 0, b: 1, ok: false, places: [5, 9], lead: 1 }, { a: 1, b: 2, ok: true, offset: 3, rate: 1, strength: 2 }, { a: 0, b: 2, ok: false, places: [], lead: 0 }], 0);
assert(guessed[1].weak && guessed[2].weak && guessed[1].offset === 5 && guessed[2].offset === 8, 'what belongs to a guessed recording comes along');
assert(!S.connect(2, [{ a: 0, b: 1, ok: false, places: [], lead: 0 }], 0)[1].ok, 'nothing to compare at all');

/* The real thread with real files. */
const src = `aevalsrc='0.4*sin(2*PI*(600*t+40*sin(1.7*t)*4+90*sin(0.9*t)))+0.2*sin(4*PI*(600*t+160*sin(1.7*t)+90*sin(0.9*t)))':s=48000:d=40`;
const make = (file, ss, size) => x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=s=${size}:d=40`, '-f', 'lavfi', '-i', src, '-ss', ss, '-t', '30', '-c:v', 'libx264', '-c:a', 'aac', file]);
make(A, '0', '1280x720'); make(B, '2', '480x640');
const thread = data => new Promise((ok, no) => { const w = new (require('worker_threads').Worker)(path.join(__dirname, '../src/sync-worker.js'), { workerData: { ...data, ffmpeg: ff } }); w.on('message', m => m.progress === undefined && ok(m)); w.on('error', no); });

(async () => {
const found = await Promise.all([A, B].map(p => thread({ job: 'read', clip: { path: p, dur: 30, audio: true, role: 'Other', h: 720 } })));
const { edges } = await thread({ job: 'match', found }), r = S.connect(2, edges, 0)[1];
console.log('files', r); assert(Math.abs(r.offset - 2) < .04);

/* A file whose clock jumps by 0.5 s after 2 s, as written by some goggles. */
const J = path.join(d, 't-j.mp4');
x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=64x64:r=60:d=4', '-c:v', 'libx264', '-bf', '0', `${J}.mp4`]);
x(ff, ['-v', 'error', '-y', '-i', `${J}.mp4`, '-c', 'copy', '-bsf:v', 'setts=ts=TS+gte(TS*TB\\,2)*.5/TB', J]);
const [hole, ...more] = await thread({ job: 'jumps', path: J }); assert(!more.length); near(hole.at, 2.5, .01, 'jump at'); near(hole.len, .5, .01, 'jump length');
assert.equal((await thread({ job: 'jumps', path: A })).length, 0);

/* Export: every frame at its own time, also between two frames and with a wrong clock. The clip counts its frames in grey. */
const G = path.join(d, 't-g.mkv'), raw = path.join(d, 't-raw.mkv');
x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', "nullsrc=s=64x64:r=25:d=8,geq=lum='16+N':cb=128:cr=128", '-c:v', 'ffv1', G]);
for (const [cutAt, rate] of [[1.013, 1], [1.013, 1.004]]) {
  const one = { path: G, main: true, in: cutAt, out: 7, dur: 8, offset: 0, rate, vol: 100, audio: false, x: 0, y: 0, w: 1, h: 1, z: 0, fit: 'cover' };
  const { args } = c.exportArgs([one], { height: 180, fps: 50, mbps: 5, codec: 'h264', encoder: 'libx264', out: raw });
  x(ff, ['-v', 'error', ...args]);
  const px = x(ff, ['-v', 'error', '-i', raw, '-vf', 'crop=2:2,format=gray', '-f', 'rawvideo', '-']);
  for (const at of [.5, 5]) near(px[Math.round(at * 50) * 4] * 219 / 255, (at / rate + cutAt) * 25, .9, `export frame at ${at} s, rate ${rate}`);
}

const clips = [A, B].map((p, i) => ({ path: p, main: !i, in: 0, out: 8, offset: i * r.offset, vol: 100, fi: 1, fo: 1, audio: true, fit: 'contain' }));
for (const mode of Object.keys(c.LAYOUTS)) {
  c.layout(clips, mode);
  x(ff, ['-v', 'error', ...c.exportArgs(clips, { height: 1080, fps: 30, mbps: 8, codec: 'h264', encoder: 'libx264', out }).args]);
  c.layout(clips, mode, true);
  x(ff, ['-v', 'error', ...c.exportArgs(clips, { tall: true, height: 1080, fps: 30, mbps: 8, codec: 'h264', encoder: 'libx264', out }).args]);
  const size = String(x(probe, ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out])).trim();
  assert.strictEqual(size, '1080,1920');
  console.log('export ok (16:9 and 9:16):', mode);
}
})().catch(e => { console.error(e); process.exit(1); });
