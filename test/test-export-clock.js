// The finished file must be as long as the timeline: many cuts, a fast scene, and music over short sound.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync, spawnSync } = require('child_process');
const { exportArgs, layout } = require('../src/core'), ff = require('../src/ffmpeg');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quad-clock-')), at = f => path.join(dir, f), x = (...a) => execFileSync(ff, ['-v', 'error', '-y', ...a], { maxBuffer: 2 ** 28 });
const pictures = f => x('-i', f, '-map', '0:v', '-f', 'framemd5', '-').toString().split('\n').filter(l => l && l[0] !== '#').map(l => l.split(',').at(-1).trim());
const seconds = f => x('-i', f, '-map', '0:a', '-ac', '1', '-ar', '8000', '-f', 's16le', '-').length / 16000;
const wrong = [];
const check = (name, got, want, slack) => { console.log(`${name}: ${got}, wanted ${want}`); if (Math.abs(got - want) > slack) wrong.push(name); };
try {
  x('-f', 'lavfi', '-i', 'testsrc=s=160x90:r=30:d=42', '-f', 'lavfi', '-i', 'sine=d=42', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', at('a.mp4'));
  x('-f', 'lavfi', '-i', 'sine=f=300:d=30', at('song.wav'));
  const clip = { path: at('a.mp4'), role: 'Action cam', main: true, dur: 42, w: 160, h: 90, fps: 30, in: 0, out: 42, offset: 0, vol: 100, audio: true, fit: 'cover' };
  const run = (name, sections, more = {}) => { const c = { ...clip }; layout([c], 'side', false); const o = { sections, songs: [], tall: false, height: 90, fps: 30, codec: 'h264', mbps: 1, encoder: 'libx264', out: at(name), ...more }; const r = spawnSync(ff, ['-v', 'error', '-y', ...exportArgs([c], o).args]); assert.strictEqual(r.status, 0, String(r.stderr).slice(-800)); return at(name); };
  const cuts = run('cuts.mp4', Array.from({ length: 20 }, (_, i) => ({ a: i * 2, b: i * 2 + 1 })));
  check('frames after 20 cuts', pictures(cuts).length, 600, 1); check('sound after 20 cuts', seconds(cuts), 20, .06);
  const fast = pictures(run('fast.mp4', [{ a: 0, b: 10, speed: [2, 2] }]));
  check('frames at double speed', fast.length, 150, 1); check('different pictures at double speed', new Set(fast).size, 150, 3);
  const music = run('music.mp4', [{ a: 0, b: 4 }], { songs: [{ path: at('song.wav'), in: 3, out: 5.5, start: 1, vol: 80, fi: 0, fo: .5 }] });
  check('sound with music', seconds(music), 4, .06);
  assert.deepStrictEqual(wrong, []); console.log('export clock ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
