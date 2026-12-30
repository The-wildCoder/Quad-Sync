// Sponsor overlays: animation timing, export plan, library, and a frame-accurate FFmpeg check.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync: x } = require('child_process');
const S = require('../src/sponsor'), { library, sizeSvg } = require('../src/library'), { layout, exportArgs } = require('../src/core');
let ff = 'ffmpeg'; try { ff = require('../src/ffmpeg'); } catch {}

const W = 1920, H = 1080, logo = S.create('a', { start: 1, end: 4 });
assert.strictEqual(S.pose(logo, .99, W, H, 10), null);
assert.strictEqual(S.pose(logo, 4, W, H, 10), null);
assert.strictEqual(S.pose(logo, 2, W, H, 10).alpha, 1);
assert(Math.abs(S.pose(logo, 1.25, W, H, 10).alpha - .5) < 1e-9, 'half way through the fade');
const slide = S.create('a', { start: 0, end: 4, in: { type: 'slide-left', dur: 1, delay: 0, ease: 'smooth' } });
assert(S.bounds(S.pose(slide, 0, W, H, 10)).r <= 1e-6, 'slide starts fully off screen');
assert.strictEqual(S.pose({ ...slide, continuous: true }, 9, W, H, 10).cx, W / 2);
for (const [name, [, f]] of Object.entries(S.EASE)) assert(f(0) === 0 && Math.abs(f(1) - 1) < 1e-12, name);

const a = S.create('a'), b = S.create('b');
assert(S.collides(a, b, W, H, 10) && S.freeSpot(b, [a], W, H, 10) && !S.collides(a, b, W, H, 10));

const left = S.create('a', { x: .1, y: .1, start: 0, end: 1 }), right = S.create('b', { x: .9, y: .9, start: 1, end: 2 });
const layers = S.plan([left, right], 2, 30, W, H);
assert.strictEqual(layers.length, 2, 'separate logos get separate layers');
for (const l of layers) {
  assert.strictEqual(l.runs.reduce((n, r) => n + r.count, 0), l.to);
  assert([l.x, l.y, l.w, l.h].every(v => v % 2 === 0) && l.w < W / 2);
}
assert.strictEqual(S.plan([{ ...left, visible: false }], 2, 30, W, H).length, 0);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fpv-test-'));
const lib = library(path.join(tmp, 'lib')), svg = path.join(tmp, 'My logo.svg');
fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><rect width="20" height="10"/></svg>');
assert(sizeSvg(fs.readFileSync(svg, 'utf8')).includes('width="2000" height="1000"'));
lib.addFolder('2027');
const added = lib.add([svg, path.join(tmp, 'x.jpg')], '2027');
assert.strictEqual(added.items.length, 1); assert.strictEqual(added.errors.length, 1);
const id = added.added[0];
lib.rename(id, 'Main sponsor');
assert.deepStrictEqual([lib.list().items[0].name, lib.list().items[0].folder], ['Main sponsor', '2027']);
assert.strictEqual(lib.removeFolder('2027').items[0].folder, '');
assert.strictEqual(lib.remove(id).items.length, 0);
// Files copied into the folder by hand appear, subfolders become categories, removed files disappear.
const own = path.join(tmp, 'lib', 'Gold');
fs.mkdirSync(own); fs.copyFileSync(svg, path.join(own, 'Volt.svg'));
const found = lib.list();
assert.deepStrictEqual([found.items[0].name, found.items[0].folder, found.folders], ['Volt', 'Gold', ['Gold']]);
assert(found.items[0].data.startsWith('data:image/svg+xml') && lib.list().items[0].id === found.items[0].id);
assert.strictEqual(lib.add([path.join(own, 'Volt.svg')]).items.length, 1, 'no duplicate of an own file');
fs.rmSync(path.join(own, 'Volt.svg'));
assert.strictEqual(lib.list().items.length, 0);
// Logos from the old hidden library move over with the same id.
const old = path.join(tmp, 'old');
fs.mkdirSync(old); fs.copyFileSync(svg, path.join(old, 'k1.svg'));
fs.writeFileSync(path.join(old, 'library.json'), JSON.stringify({ folders: [], items: [{ id: 'k1', file: 'k1.svg', name: 'Old one', folder: '' }] }));
const moved = library(path.join(tmp, 'new'), old).list();
assert.deepStrictEqual([moved.items[0].id, moved.items[0].file], ['k1', 'Old one.svg']);

// A red layer must appear on exactly frames 30 to 59 of a 60 fps export.
const src = path.join(tmp, 'src.mp4'), red = path.join(tmp, 'r.png'), blank = path.join(tmp, 'b.png'), out = path.join(tmp, 'out.mp4');
x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=2:r=60', '-c:v', 'libx264', src]);
for (const [file, color] of [[red, 'red'], [blank, 'black@0.0']]) x(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=64x64,format=rgba`, '-frames:v', '1', file]);
const list = path.join(tmp, 'frames.txt');
fs.writeFileSync(list, S.concatList([['b.png', 30], ['r.png', 30]], 60));
const clips = [{ path: src, main: true, in: 0, out: 2, offset: 0, vol: 100, fi: 0, fo: 0, audio: false, fit: 'contain' }];
layout(clips, 'side');
x(ff, ['-v', 'error', ...exportArgs(clips, { height: 1080, fps: 60, mbps: 8, codec: 'h264', encoder: 'libx264', out, overlay: [{ list, x: 0, y: 0, from: 30, to: 60 }] }).args]);
const px = x(ff, ['-v', 'error', '-i', out, '-vf', 'crop=2:2:20:20,scale=1:1,format=rgb24', '-f', 'rawvideo', '-']);
const lit = Array.from({ length: px.length / 3 }, (_, i) => i).filter(i => px[i * 3] > 100);
assert.deepStrictEqual([lit[0], lit[lit.length - 1], lit.length], [30, 59, 30]);
fs.rmSync(tmp, { recursive: true, force: true });
const { trimToCommon, span } = require('../src/core');
const pair = [{ offset: 0, nudge: 0, dur: 10 }, { offset: 2, nudge: .5, dur: 5 }];
assert(trimToCommon(pair));
assert.deepStrictEqual(pair.map(span), [[2.5, 7.5], [2.5, 7.5]]);
assert.strictEqual(pair[1].offset, 2, 'fine offset leaves the synchronized value alone');
assert(!trimToCommon([{ offset: 0, dur: 1 }, { offset: 5, dur: 1 }]));
console.log('sponsor overlays ok');
