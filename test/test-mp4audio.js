// The sound pulled out of an MP4/MOV must decode to the same samples FFmpeg reads from the video itself.
const { execFileSync: x } = require('child_process'), assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { sound } = require('../src/mp4audio');
let ff = 'ffmpeg'; try { ff = require('../src/ffmpeg'); } catch {}
const at = f => path.join(os.tmpdir(), `t-mp4audio-${f}`);
const pcm = file => x(ff, ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '44100', '-f', 's16le', '-'], { maxBuffer: 2 ** 27 });

(async () => {
  for (const [out, extra] of [['a.mp4', []], ['b.mov', []], ['c.mp4', ['-movflags', '+faststart', '-ac', '1', '-ar', '44100']]]) {
    x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=d=5:s=320x240', '-f', 'lavfi', '-i', 'aevalsrc=sin(2*PI*(300+40*t)*t)|sin(500*t):d=5',
      ...extra, '-c:a', 'aac', '-shortest', at(out)]);
    const got = await sound(new Blob([fs.readFileSync(at(out))]));
    fs.writeFileSync(at('out.aac'), got.data);
    const want = pcm(at(out)), have = pcm(at('out.aac')).subarray(Math.round(got.skip * 44100) * 2);
    let diff = 0, n = 0;
    for (let i = 4000; i + 1 < Math.min(want.length, have.length) - 4000; i += 2, n++) diff += Math.abs(want.readInt16LE(i) - have.readInt16LE(i));
    console.log(out, 'mean difference', (diff / n).toFixed(1), 'samples', n);
    assert(n > 150000 && diff / n < 100, out);
  }
  x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=d=1:s=320x240', at('mute.mp4')]);
  assert.strictEqual((await sound(new Blob([fs.readFileSync(at('mute.mp4'))]))).data, null);
  assert.strictEqual(await sound(new Blob([Buffer.from('RIFF....AVI LIST')])), null);
  console.log('mp4 sound ok');
})().catch(e => { console.error(e); process.exit(1); });
