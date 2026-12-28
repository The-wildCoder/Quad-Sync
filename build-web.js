// Packs the web version (also the content of the Android app) into web-upload/.
const fs = require('fs');
const FILES = ['index.html', 'mp4audio.js', 'web.js', 'core.js', 'motion.js', 'edit.js', 'timeline.js', 'finder.js', 'sync.js', 'sponsor.js', 'sponsor-ui.js', 'music.js', 'info.js', 'presets.js', 'layout-menu.js', 'layout-editor.js', 'editor.js', 'settings.js', 'projects.js', 'i18n.js', 'manifest.webmanifest', 'icon.png', 'icon-192.png', 'icon.ico', 'LICENSE'];
fs.rmSync('web-upload', { recursive: true, force: true });
fs.mkdirSync('web-upload');
for (const f of FILES) fs.copyFileSync(f, `web-upload/${f}`);
// Every script of the page must be in the list.
for (const [, f] of fs.readFileSync('index.html', 'utf8').matchAll(/<script src="([^"]+)"/g)) if (!FILES.includes(f)) throw new Error(`build-web.js does not list ${f}`);
console.log(`web-upload: ${FILES.length} files`);
