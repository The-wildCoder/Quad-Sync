// End to end without the UI: sync two recordings offset by 2 s, then export.
const { execFileSync: x } = require('child_process'), assert = require('assert'), os = require('os'), path = require('path');
const c = require('./core');
let ff = 'ffmpeg'; try { ff = require('ffmpeg-static'); } catch {}
const d = os.tmpdir(), A = path.join(d, 't-a.mp4'), B = path.join(d, 't-b.mp4'), out = path.join(d, 't-out.mp4');
const src = "anoisesrc=d=12:r=8000:seed=1,volume='if(lt(mod(t*t,3),0.3),1,0.02)':eval=frame";
const make = (file, ss, size) => x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=s=${size}:d=12`, '-f', 'lavfi', '-i', src, '-ss', ss, '-t', '8', '-c:v', 'libx264', '-c:a', 'aac', file]);
make(A, '0', '1280x720'); make(B, '2', '480x640');
const feat = f => { const b = x(ff, ['-v', 'error', '-i', f, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']); return c.features(new Int16Array(b.buffer, b.byteOffset, b.length >> 1)); };
const r = c.correlate(feat(A), feat(B));
assert(r.reliable);
assert(Math.abs(c.correlate(feat(B), feat(A)).offset + 2) < 0.05);
const noise = seed => { let s = seed; return Int16Array.from({ length: 160000 }, () => (s = (s * 48271) % 2147483647) % 20000 - 10000); };
const u = c.correlate(c.features(noise(1)), c.features(noise(999)));
console.log('unrelated', u); assert(!u.reliable);
console.log('sync', r); assert(Math.abs(r.offset - 2) < 0.05);
// Picture only: one moving scene seen with two zoom levels, a static overlay and a 3 s offset.
const gray = (ss, crop, seed) => c.motion(x(ff, ['-v', 'error', '-f', 'lavfi', '-i', `nullsrc=s=96x54:r=25:d=30,geq=lum='random(${seed})*255':cb=128:cr=128,trim=end_frame=1,scale=960:540,loop=-1:1,fps=25`,
  '-vf', `crop=${crop}:x='200+90*sin(1.3*n/25)+60*sin(3.7*n/25*n/300)':y='120+60*sin(2.1*n/25*n/400)',scale=320:180,drawbox=0:0:60:20:white:fill,trim=start=${ss}:duration=20,setpts=PTS-STARTPTS,crop=iw*0.8:ih*0.7,scale=64:36:flags=area,format=gray`, '-t', '20', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 28 }));
const v = c.correlate(gray(0, '480:270', 1), gray(3, '560:315', 1));
console.log('motion', v); assert(Math.abs(v.offset - 3) < 0.1 && v.r >= .25 && v.ratio >= 1.25);

const clips = [A, B].map((p, i) => ({ path: p, main: !i, in: 0, out: 8, offset: i * r.offset, vol: 100, fi: 1, fo: 1, audio: true, fit: 'contain' }));
for (const mode of Object.keys(c.LAYOUTS)) {
  c.layout(clips, mode);
  x(ff, ['-v', 'error', ...c.exportArgs(clips, { height: 1080, fps: 30, mbps: 8, codec: 'h264', encoder: 'libx264', out }).args]);
  c.layout(clips, mode, true);
  x(ff, ['-v', 'error', ...c.exportArgs(clips, { tall: true, height: 1080, fps: 30, mbps: 8, codec: 'h264', encoder: 'libx264', out }).args]);
  const size = String(x('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out])).trim();
  assert.strictEqual(size, '1080,1920');
  console.log('export ok (16:9 and 9:16):', mode);
}
