// Packs the web version (also the content of the Android app) into web-upload/.
const fs = require('fs');
process.chdir(require('path').join(__dirname, '..'));
const FILES = ['index.html', 'mp4audio.js', 'web.js', 'web-media.js', 'web-export.js', 'projects-main.js', 'library.js', 'classify.js', 'classify.json', 'core.js', 'motion.js', 'edit.js', 'timeline.js', 'finder.js', 'sync.js', 'sponsor.js', 'sponsor-ui.js', 'music.js', 'info.js', 'presets.js', 'layout-menu.js', 'layout-editor.js', 'editor.js', 'settings.js', 'projects.js', 'i18n.js', 'manifest.webmanifest', 'icon.png', 'icon-192.png', 'icon.ico', 'LICENSE'];
fs.rmSync('web-upload', { recursive: true, force: true });
fs.mkdirSync('web-upload');
const from = f => f === 'LICENSE' ? f : `src/${f}`;
for (const f of FILES) fs.copyFileSync(from(f), `web-upload/${f}`);
fs.writeFileSync('web-upload/web.js', fs.readFileSync('web-upload/web.js', 'utf8').replace('__VERSION__', require('../package.json').version));
// Libraries the web version loads when it needs them.
const bundle = p => `node_modules/${p}`;
fs.mkdirSync('web-upload/vendor');
for (const [from, to] of [['mediabunny/dist/bundles/mediabunny.min.cjs', 'mediabunny.js'], ['@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.min.js', 'mediabunny-aac-encoder.js'],
  ['@mediabunny/mp3-encoder/dist/bundles/mediabunny-mp3-encoder.min.js', 'mediabunny-mp3-encoder.js'], ['gifenc/dist/gifenc.js', 'gifenc.js']]) {
  const code = fs.readFileSync(bundle(from), 'utf8');
  // gifenc is a CommonJS module: give it a global name.
  fs.writeFileSync(`web-upload/vendor/${to}`, to === 'gifenc.js' ? `var gifenc = {};\n(function (exports) {\n${code}\n})(gifenc);\n` : code);
}
// Browsers ask again before using a stored copy, so an update never mixes old and new files.
fs.writeFileSync('web-upload/.htaccess', '<FilesMatch "\\.(html|js|json|webmanifest)$">\n  Header set Cache-Control "no-cache"\n</FilesMatch>\n');
// Every script of the page must be in the list.
for (const [, f] of fs.readFileSync('src/index.html', 'utf8').matchAll(/<script src="([^"]+)"/g)) if (!FILES.includes(f)) throw new Error(`build-web.js does not list ${f}`);
// A new address for every build: a browser never pairs a stored old script with the new page.
const stamp = require('crypto').createHash('sha1').update(require('../package.json').version);
for (const f of FILES) stamp.update(fs.readFileSync(from(f)));
const page = 'web-upload/index.html', v = stamp.digest('hex').slice(0, 8);
fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(/<script src="([^"]+)"/g, `<script src="$1?v=${v}"`));
console.log(`web-upload: ${FILES.length} files`);
