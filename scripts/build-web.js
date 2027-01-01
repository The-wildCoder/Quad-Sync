// Packs the web version (also the content of the Android app) into web-upload/, or into the new folder given.
const fs = require('fs'), zlib = require('zlib'), OUT = process.argv[2] ? require('path').resolve(process.argv[2]) : 'web-upload';
process.chdir(require('path').join(__dirname, '..'));
const FILES = ['index.html', 'mp4audio.js', 'web.js', 'web-media.js', 'web-watch.js', 'web-export.js', 'web-clean.js', 'lens.js', 'web-clean-worker.js', 'web-pixels.js', 'web-flight.js', 'cleanup/model.onnx', 'cleanup/specks.onnx', 'cleanup/soren-fast.onnx', 'cleanup/repair.onnx', 'cleanup/soren-1.0-a.bin', 'cleanup/soren-1.0-b.bin', 'projects-main.js', 'library.js', 'classify.js', 'classify.json', 'core.js', 'motion.js', 'edit.js', 'timeline.js', 'menu.js', 'finder.js', 'done.ogg', 'sync.js', 'sponsor.js', 'sponsor-ui.js', 'sticks.js', 'sticks-ui.js', 'cleanup-ui.js', 'music.js', 'info.js', 'presets.js', 'magnify.js', 'layout-menu.js', 'layout-editor.js', 'editor.js', 'settings.js', 'projects.js', 'folder-ui.js', 'i18n.js', 'manifest.webmanifest', 'icon.png', 'icon-192.png', 'icon.ico', 'LICENSE', 'NOTICE', 'THIRD-PARTY.md'];
if (OUT === 'web-upload') fs.rmSync(OUT, { recursive: true, force: true });
for (const d of ['vendor', 'cleanup', 'flight']) fs.mkdirSync(`${OUT}/${d}`, { recursive: true });
const from = f => f === 'LICENSE' || f === 'NOTICE' ? f : f === 'THIRD-PARTY.md' ? `docs/${f}` : `src/${f}`;
for (const f of FILES) fs.copyFileSync(from(f), `${OUT}/${f}`);
for (const f of ['soren', 'graph']) fs.copyFileSync(`src/cleanup/${f}.mjs`, `${OUT}/cleanup/${f}.js`);
fs.writeFileSync(`${OUT}/web.js`, fs.readFileSync(`${OUT}/web.js`, 'utf8').replace('__VERSION__', require('../package.json').version));
// Libraries the web version loads when it needs them.
const bundle = p => `node_modules/${p}`;
for (const [from, to] of [['mediabunny/dist/bundles/mediabunny.min.cjs', 'mediabunny.js'], ['@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.min.js', 'mediabunny-aac-encoder.js'],
  ['@mediabunny/mp3-encoder/dist/bundles/mediabunny-mp3-encoder.min.js', 'mediabunny-mp3-encoder.js'], ['gifenc/dist/gifenc.js', 'gifenc.js'], ['onnxruntime-web/dist/ort.webgpu.bundle.min.mjs', 'ort.js']]) {
  const code = fs.readFileSync(bundle(from), 'utf8');
  // gifenc is a CommonJS module: give it a global name.
  fs.writeFileSync(`${OUT}/vendor/${to}`, to === 'gifenc.js' ? `var gifenc = {};\n(function (exports) {\n${code}\n})(gifenc);\n` : code);
}
// The license texts that belong to these libraries.
for (const p of ['mediabunny', '@mediabunny/aac-encoder', '@mediabunny/mp3-encoder', 'gifenc']) for (const f of fs.readdirSync(bundle(p)).filter(f => /^licenses?(\.md)?$/i.test(f))) fs.cpSync(bundle(`${p}/${f}`), `${OUT}/vendor/licenses/${p.split('/').pop()}/${f}`, { recursive: true });
// The runtime of the cleanup network, a quarter of the size when packed; web-clean-worker.js unpacks it.
fs.writeFileSync(`${OUT}/vendor/ort.bin`, zlib.gzipSync(fs.readFileSync(bundle('onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm')), { level: 9 }));
// The analysis of the stick overlay is written for Node.js: in the browser web-flight.js stands in for its modules and for FFmpeg.
const FLIGHT = fs.readdirSync('src/flight').filter(f => f !== 'media.mjs');
for (const f of FLIGHT) fs.writeFileSync(`${OUT}/flight/${f.replace('.mjs', '.js')}`, f.endsWith('.json') ? fs.readFileSync(`src/flight/${f}`)
  : fs.readFileSync(`src/flight/${f}`, 'utf8').replace(/'(node:[\w/]+|\.\/media\.mjs)'/g, "'../web-flight.js'").replace(/'(\.\/\w+)\.mjs'/g, "'$1.js'"));
// Browsers ask again before using a stored copy, so an update never mixes old and new files.
// The two policies let the cleanup use several processor cores where a browser has no WebGPU (Safari before 26). They forbid files from other sites.
fs.writeFileSync(`${OUT}/.htaccess`, '<FilesMatch "\\.(html|js|json|webmanifest)$">\n  Header set Cache-Control "no-cache"\n</FilesMatch>\nHeader set Cross-Origin-Opener-Policy "same-origin"\nHeader set Cross-Origin-Embedder-Policy "require-corp"\n');
fs.cpSync('web/traffic', `${OUT}/traffic`, { recursive: true }); // counts visits on quadsync.space, see web/traffic/hit.php
// Every script of the page must be in the list.
for (const [, f] of fs.readFileSync('src/index.html', 'utf8').matchAll(/<script src="([^"]+)"/g)) if (!FILES.includes(f)) throw new Error(`build-web.js does not list ${f}`);
// A new address for every build: a browser never pairs a stored old script with the new page.
const stamp = require('crypto').createHash('sha1').update(require('../package.json').version);
for (const f of [...FILES.map(from), 'src/cleanup/soren.mjs', 'src/cleanup/graph.mjs', ...FLIGHT.map(f => `src/flight/${f}`)]) stamp.update(fs.readFileSync(f));
const page = `${OUT}/index.html`, v = stamp.digest('hex').slice(0, 8);
for (const f of [page, `${OUT}/web.js`]) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/<script src="([^"]+)"/g, `<script src="$1?v=${v}"`).replace('__BUILD__', v));
console.log(`${OUT}: ${FILES.length} files`);
