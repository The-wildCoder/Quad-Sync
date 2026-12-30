// Cleaning a whole folder: which videos are found, where the copies go, and that the sound comes along.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFile, execFileSync } = require('child_process'), F = require('../src/folder-main'), ff = require('../src/ffmpeg');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-folder-')), at = (...p) => path.join(dir, ...p), put = (...p) => { fs.mkdirSync(path.dirname(at(...p)), { recursive: true }); fs.writeFileSync(at(...p), 'x'); };
const run = args => new Promise((ok, no) => execFile(ff, args, e => e ? no(e) : ok())), info = f => execFileSync(require('ffprobe-static').path, ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', f]).toString().trim().split(/\r?\n/);
(async () => { try {
  put('PICT2.AVI'); put('PICT10.avi'); put('Berlin', 'PICT2.avi'); put('notes.txt'); put('.trash', 'a.mp4'); put(F.OUT, 'PICT2 (Lux).mp4'); put('a.mov'); put('a.mp4'); fs.writeFileSync(at('empty.mp4'), '');
  const list = await F.videos(dir); assert.deepStrictEqual(list.map(f => f.name), ['a.mov', 'a.mp4', path.join('Berlin', 'PICT2.avi'), 'PICT2.AVI', 'PICT10.avi']);
  const outs = list.map(f => F.target(dir, f.name, 'miko', f.twin)); assert.strictEqual(new Set(outs).size, 5, 'no copy overwrites another'); assert.strictEqual(outs[2], at(F.OUT, 'Berlin', 'PICT2 (Miko).mp4')); assert(outs[0].endsWith('a_mov (Miko).mp4'));
  await assert.rejects(F.videos(at('missing')));
  await run(['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=64x48:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'mjpeg', '-c:a', 'pcm_s16le', at('o.avi')]); await run(['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=128x96:r=30:d=2', at('c.mp4')]);
  const before = fs.readFileSync(at('o.avi')); await F.save({ clean: at('c.mp4'), original: at('o.avi'), out: at(F.OUT, 'sub', 'o.mp4'), run });
  const s = info(at(F.OUT, 'sub', 'o.mp4')); assert.deepStrictEqual(s.map(l => l.split(',')[0]), ['video', 'audio']); assert(s.every(l => Math.abs(l.split(',')[1] - 2) < .1), s.join()); assert(before.equals(fs.readFileSync(at('o.avi'))), 'the original is untouched');
  await F.save({ clean: at('c.mp4'), original: at('notes.txt'), out: at(F.OUT, 'n.mp4'), run }); assert.strictEqual(info(at(F.OUT, 'n.mp4')).length, 1, 'without sound if that cannot be read');
  assert.deepStrictEqual(fs.readdirSync(at(F.OUT)).filter(f => /part/.test(f)), []); console.log('folder ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); } })().catch(e => { console.error(e); process.exit(1); });
