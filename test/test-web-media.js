// Web: pixels like FFmpeg's, clock jumps taken out of a file, and the stick analysis packed for the browser.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const ff = require('../src/ffmpeg'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-web-')), at = f => path.join(dir, f), src = f => path.join(__dirname, '../src', f), x = (...a) => execFileSync(ff, ['-v', 'error', '-y', ...a], { maxBuffer: 1e8 });
(async () => {
  const P = await import(`data:text/javascript,${encodeURIComponent(fs.readFileSync(src('web-pixels.js'), 'utf8'))}`);
  const line = (v, w) => [...P.scale({ data: Uint8Array.from(v), at: 0, stride: v.length, step: 1, w: v.length, h: 1 }, w, 1)];
  assert.deepStrictEqual(line([10, 20, 30, 40], 2), [15, 35]); assert.deepStrictEqual(line([0, 100], 4), [0, 25, 75, 100]);
  // A picture with soft colours, read by FFmpeg and here: the same size, smaller, and both colour matrices.
  for (const [w, h, W, matrix] of [[720, 480, 720, 'smpte170m'], [1280, 720, 848, 'smpte170m'], [1280, 720, 848, 'bt709']]) {
    x('-f', 'lavfi', '-i', `testsrc2=s=${w}x${h}:d=1:r=1,gblur=6,format=yuv420p`, '-frames:v', '1', '-f', 'rawvideo', at('a.yuv'));
    const want = x('-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-colorspace', matrix, '-color_range', 'tv', '-s', `${w}x${h}`, '-i', at('a.yuv'), '-vf', `scale=${W}:480:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'), yuv = fs.readFileSync(at('a.yuv'));
    const frame = { format: 'I420', visibleRect: { width: w, height: h }, colorSpace: { fullRange: false }, allocationSize: () => yuv.length, async copyTo(to) { to.set(yuv); return [[0, w], [w * h, w / 2], [w * h * 5 / 4, w / 2]].map(([offset, stride]) => ({ offset, stride })); } };
    const got = await P.rgb(frame, W, 480, matrix), off = got.reduce((s, v, i) => s + Math.abs(v - want[i]), 0) / want.length; assert(off < 1.2, `${w}x${h} ${matrix}: ${off}`);
    if (W !== w) continue;
    const back = P.i420(got, w, h, w, matrix), y = back.subarray(0, w * h).reduce((s, v, i) => s + Math.abs(v - yuv[i]), 0) / w / h; assert(y < 1.5, `there and back: ${y}`);
  }

  // A recording without sound whose clock jumps by 1.2 s.
  x('-f', 'lavfi', '-i', 'testsrc=s=160x90:r=30:d=6', '-c:v', 'libx264', '-bf', '0', '-bsf:v', "setts=pts='PTS+gte(PTS*TB,3)*1.2/TB':dts='DTS+gte(PTS*TB,3)*1.2/TB'", at('gap.mp4'));
  const files = new Map([['gap', { file: new File([fs.readFileSync(at('gap.mp4'))], 'gap.mp4') }]]); files.get('gap').blob = files.get('gap').file;
  Object.assign(globalThis, { window: { webVersion: true }, Mediabunny: require('mediabunny'), document: { head: { append: s => s.onload() }, createElement: () => ({}) },
    Web: { load: async p => files.get(p) || assert.fail(), register: (f, p) => files.set(p, { file: f, blob: f }), keep() {} } });
  const M = new Function(`${fs.readFileSync(src('web-media.js'), 'utf8')};return WebMedia`)(), big = t => Math.max(...t.slice(1).map((v, i) => v - t[i])), before = await M.stamps('gap'), made = await M.repair('gap'), after = await M.stamps(made);
  { // A goggle recorder that fills every block up to 512 bytes without saying so, and names a lost picture twice in its index; the other file lost power before the lengths were written.
    x('-f', 'lavfi', '-i', 'testsrc=s=160x90:r=30:d=0.4', '-c:v', 'mjpeg', at('p.avi')); const b = fs.readFileSync(at('p.avi')), m = b.indexOf('movi'), head = b.subarray(0, m - 8), body = [], index = []; let size = 4;
    for (let k = m + 4; b.toString('latin1', k, k + 4) === '00dc';) { const n = b.readUInt32LE(k + 4), c = b.subarray(k, k + 8 + n), fill = Buffer.alloc((512 - (size + c.length) % 512) % 512, 'f'), e = Buffer.alloc(16); e.write('00dc'); e.writeUInt32LE(size, 8); e.writeUInt32LE(n, 12); index.push(e); if (index.length === 5) index.push(e); body.push(c, fill); size += c.length + fill.length; k += 8 + n + n % 2; }
    const list = n => { const l = Buffer.alloc(12); l.write('LIST'); l.writeUInt32LE(n, 4); l.write('movi', 8); return l; }, idx = Buffer.alloc(8); idx.write('idx1'); idx.writeUInt32LE(index.length * 16, 4);
    for (const [name, parts, want] of [['full.avi', [head, list(size), ...body, idx, ...index], 13], ['power.avi', [head, list(0), ...body], 12]]) { parts[0] = Buffer.from(head); parts[0].writeUInt32LE(name === 'full.avi' ? Buffer.concat(parts).length - 8 : 0, 4); const file = new File(parts, name); files.set(name, { file, blob: file }); const t = await M.stamps(name); assert.strictEqual(t.length, want, name); assert(Math.abs(t.at(-1) - (want - 1) / 30) < .001, name); }
  }
  assert(big(before) > 1.2); assert(big(after) < .035, `step ${big(after)}`); assert.strictEqual(after.length, 180); assert.strictEqual(await M.repair('gap'), made);
  assert.strictEqual(x('-i', at('gap.mp4'), '-f', 'null', '-').length, 0); fs.writeFileSync(at('out.mp4'), Buffer.from(await files.get(made).blob.arrayBuffer())); x('-xerror', '-i', at('out.mp4'), '-f', 'null', '-');

  // Every import of the packed analysis has to exist: a new one in flight/*.mjs needs its stand-in in web-flight.js.
  execFileSync(process.execPath, [path.join(__dirname, '../scripts/build-web.js'), at('web')]);
  for (const f of fs.readdirSync(at('web/flight')).filter(f => f.endsWith('.js'))) for (const [, names, from] of fs.readFileSync(at(`web/flight/${f}`), 'utf8').matchAll(/import (?:\w+|\{ ([^}]+) \}) from '([^']+)'/g)) {
    const code = fs.readFileSync(path.join(at('web/flight'), from), 'utf8');
    for (const n of names?.split(', ') || []) assert(new RegExp(`export (async )?(const|function|class) ${n}\\b`).test(code), `${f}: ${n} is missing in ${from}`);
  }
  console.log('web media ok');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
