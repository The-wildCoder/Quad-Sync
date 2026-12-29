// Web export: the parts that need no browser. Which moment a picture shows, sound at another speed, noise reduction.
const assert = require('assert'), fs = require('fs'), path = require('path'), E = require('../src/edit');
const near = (a, b, e, t) => assert(Math.abs(a - b) <= e, `${t}: ${a} instead of ${b}`);
globalThis.window = { webVersion: true };
const X = new Function(`${fs.readFileSync(path.join(__dirname, '../src/web-export.js'), 'utf8')};return WebExport;`)(), RATE = 48000;
const wave = (n, f) => Float32Array.from({ length: n }, (_, i) => .3 * Math.sin(2 * Math.PI * f * i / RATE)), rms = (x, a, b) => Math.sqrt(x.subarray(a * RATE, b * RATE).reduce((p, v) => p + v * v, 0) / (b - a) / RATE);
const pitch = (x, a, b) => { let n = 0; for (let i = a * RATE; i < b * RATE; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return n / (b - a); };
{ // Pictures: the same moments as the preview, to a picture (two when it turns round); backwards from the end; slow motion uses every picture of a faster camera.
  const scene = more => E.play([{ a: 0, b: 1 }, { a: 2, b: 6, ...more }], 0, 10)[1], see = (s, k) => X.clock(s, 30).at(k);
  for (const more of [{}, { speed: [2, 2] }, { speed: [.4, .4] }, { speed: [.5, 2] }, { rev: true }, { rev: true, speed: [1, 3] }]) {
    const s = scene(more); for (let k = 30; k < (1 + s.len) * 30 - 1; k++) near(s.a + see(s, k), E.source(s, k / 30 - 1), (s.rev ? 2 : 1.01) * Math.max(1, E.paceAt(s, k / 30 - 1)) / 30, `${JSON.stringify(more)} at ${k}`);
  }
  near(see(scene({}), 30), 0, 1e-9, 'first'); near(see(scene({ rev: true }), 30), 4 - 1 / 30, 1e-9, 'last one first'); near(see(scene({ speed: [2, 2] }), 40), 20 / 30, 1e-9, 'twice as fast');
}
(async () => {
  // Another speed keeps the pitch and the loudness, also while it changes.
  for (const speed of [[2, 2], [.4, .4], [.5, 2]]) {
    const [s] = E.play([{ a: 0, b: 3, speed }], 0, 3), tone = wave(3 * RATE, 440), [l, r] = await X.stretch([tone, tone.map(v => v / 2)], s, RATE), end = s.len - .1;
    near(l.length / RATE, s.len, 1e-3, 'length'); near(pitch(l, .1, end), 440, 6, `pitch at ${speed}`); near(rms(l, .1, end) / rms(tone, 0, 3), 1, .03, `loudness at ${speed}`); near(rms(r, .1, end) / rms(l, .1, end), .5, .01, 'sides');
  }
  const steps = Float32Array.from({ length: 4 * RATE }, (_, i) => i < 2 * RATE ? 0 : .3 * Math.sin(i / 20)), [s] = E.play([{ a: 0, b: 4, speed: [2, 2] }], 0, 4), [fast] = await X.stretch([steps, steps], s, RATE);
  near(fast.findIndex(v => Math.abs(v) > .05) / RATE, 1, .03, 'sound stays with the picture');
  // Hiss goes down by up to 14 dB, a loud tone stays.
  let seed = 1; const hiss = Float32Array.from({ length: 2 * RATE }, () => ((seed = seed * 16807 % 2147483647) / 2147483647 - .5) * .05), tone = wave(2 * RATE, 600);
  near(20 * Math.log10(rms(await X.denoise(hiss, RATE), .5, 1.5) / rms(hiss, .5, 1.5)), -14, 1, 'less noise'); near(rms(await X.denoise(tone, RATE), .5, 1.5) / rms(tone, .5, 1.5), 1, .05, 'keeps a tone');
  console.log('web export ok');
})();
