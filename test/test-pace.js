const assert = require('assert'), { pace } = require('../src/pace');
// A made-up search: 40 videos of 300 MB on a drive with 100 MB/s, computing 1e9 pixels/s shared by 8 at once, while the app first expects other speeds.
let t = 0; const p = pace({}, { read: 3e8, work: 3e9 }, () => t), jobs = Array.from({ length: 40 }, (_, i) => ({ i, bytes: 3e8, pixels: 2e9, got: 0, done: 0 }));
jobs.forEach(j => p.add(j.i, 'E:', j.bytes, j.pixels));
const said = []; let open = 40;
for (; open; t += .25) {
  const reading = jobs.find(j => j.got < j.bytes); if (reading) { reading.got += 25e6; p.read(reading.i, 25e6, .25); if (reading.got >= reading.bytes) p.start(reading.i); }
  const run = jobs.filter(j => j.got >= j.bytes && j.done < j.pixels).slice(0, 8);
  for (const j of run) { j.done += .25e9 / run.length; p.seen(j.i, Math.min(1, j.done / j.pixels)); if (j.done >= j.pixels) { p.end(j.i); open--; } }
  said.push([t, p.left()]);
}
for (const [at, left] of said) if (at > 30 && t - at > 10) assert(Math.abs(left - (t - at)) / (t - at) < .25, `at ${at} s: said ${left.toFixed(1)}, was ${(t - at).toFixed(1)}`);
assert.strictEqual(p.left(), 0); assert(Math.abs(p.rates()['E:'].read - 1e8) / 1e8 < .15);
console.log('pace ok');
