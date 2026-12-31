// Cleaning a whole folder: which videos are found, where the copies go, and that the sound comes along.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFile, execFileSync } = require('child_process'), F = require('../src/folder-main'), ff = require('../src/ffmpeg');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-folder-')), out = F.place(dir), at = (...p) => path.join(dir, ...p), put = (...p) => { fs.mkdirSync(path.dirname(at(...p)), { recursive: true }); fs.writeFileSync(at(...p), 'x'); };
const run = args => new Promise((ok, no) => execFile(ff, args, e => e ? no(e) : ok())), info = f => execFileSync(require('ffprobe-static').path, ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', f]).toString().trim().split(/\r?\n/);
(async () => { try {
  put('PICT2.AVI'); put('PICT10.avi'); put('Berlin', 'PICT2.avi'); put('notes.txt'); put('.trash', 'a.mp4'); put(F.OLD, 'PICT2 (Lux).mp4'); put('cleaned Berlin', 'PICT2 (Lux).mp4'); put('a.mov'); put('a.mp4'); fs.writeFileSync(at('empty.mp4'), '');
  const list = await F.videos(dir); assert.deepStrictEqual(list.map(f => f.name), ['a.mov', 'a.mp4', path.join('Berlin', 'PICT2.avi'), 'PICT2.AVI', 'PICT10.avi']);
  const outs = list.map(f => F.target(dir, f.name, 'miko', f.twin)); assert.strictEqual(new Set(outs).size, 5, 'no copy overwrites another'); assert.strictEqual(outs[2], path.join(out, 'Berlin', 'PICT2 (Miko).mp4'));
  assert.strictEqual(F.place(path.parse(dir).root), path.join(path.parse(dir).root, 'cleaned')); assert.strictEqual(F.copy(dir, { name: 'PICT2.AVI' }, 'lux'), at(F.OLD, 'PICT2 (Lux).mp4')); assert.strictEqual(F.copy(dir, { name: 'PICT2.AVI' }, 'miko'), undefined); assert(outs[0].endsWith('a_mov (Miko).mp4'));
  await assert.rejects(F.videos(at('missing')));
  await run(['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=64x48:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'mjpeg', '-c:a', 'pcm_s16le', at('o.avi')]); await run(['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=128x96:r=30:d=2', at('c.mp4')]);
  const before = fs.readFileSync(at('o.avi')); await F.save({ clean: at('c.mp4'), original: at('o.avi'), out: path.join(out, 'sub', 'o.mp4'), run });
  const s = info(path.join(out, 'sub', 'o.mp4')); assert.deepStrictEqual(s.map(l => l.split(',')[0]), ['video', 'audio']); assert(s.every(l => Math.abs(l.split(',')[1] - 2) < .1), s.join()); assert(before.equals(fs.readFileSync(at('o.avi'))), 'the original is untouched');
  await F.save({ clean: at('c.mp4'), original: at('notes.txt'), out: path.join(out, 'n.mp4'), run }); assert.strictEqual(info(path.join(out, 'n.mp4')).length, 1, 'without sound if that cannot be read');
  assert.deepStrictEqual(fs.readdirSync(out).filter(f => /part/.test(f)), []);
  // Noise with a short recording in it is found, noise alone is not, and the comparison shows only what was recorded.
  const read = args => new Promise((ok, no) => execFile(ff, args, { encoding: 'buffer', maxBuffer: 1e8 }, (e, o) => e ? no(e) : ok(o))), make = (src, f) => run(['-v', 'error', '-f', 'lavfi', '-i', src, '-c:v', 'mjpeg', '-q:v', '3', at(f)]), snow = d => `nullsrc=s=640x480:r=10:d=${d},geq=lum='random(1)*255':cb=128:cr=128`;
  await Promise.all([make(snow(6), 'snow.avi'), make('color=white:s=640x480:r=10:d=6', 'white.avi'), make(`${snow(12)}[a];testsrc2=s=640x480:r=10:d=12[b];[a][b]overlay=enable='between(t,4,8)'`, 'part.avi')]);
  assert.strictEqual(await F.recorded(read, at('snow.avi'), 6), null); assert.strictEqual(await F.recorded(read, at('white.avi'), 6), null); const real = await F.recorded(read, at('part.avi'), 12); assert(real > 4 && real < 8, String(real));
  const three = await F.compare(read, [{ name: 'part.avi', path: at('part.avi'), clean: at('part.avi'), dur: 12, fps: 10, real }]); assert.strictEqual(three.length, 3); assert(three.every(p => p.at >= 3.9 && p.at <= 8.1 && p.before.length > 1000 && p.after.length > 1000), three.map(p => p.at).join()); console.log('folder ok');
  // Two packs: the noise before the first and after the last one is cut off, the noise between them stays. The sound is cut the same way.
  await make(`${snow(18)}[a];testsrc2=s=640x480:r=10:d=18[b];[a][b]overlay=enable='between(t,4,8)+between(t,12,14)'`, 'packs.avi');
  const [from, to] = await F.signal(read, at('packs.avi'), 18); assert(from > 3.5 && from <= 4.05 && to >= 13.95 && to < 14.6, `${from} ${to}`);
  assert.deepStrictEqual(await F.signal(read, at('snow.avi'), 6), [0, 6], 'nothing found: nothing cut');
  await F.save({ clean: at('c.mp4'), original: at('o.avi'), out: path.join(out, 'cut.mp4'), run, from: .5, to: 1.5 }); assert(Math.abs(info(path.join(out, 'cut.mp4'))[1].split(',')[1] - 1) < .1, 'sound of the kept part only');
} finally { fs.rmSync(out, { recursive: true, force: true }); fs.rmSync(dir, { recursive: true, force: true }); } })().catch(e => { console.error(e); process.exit(1); });
