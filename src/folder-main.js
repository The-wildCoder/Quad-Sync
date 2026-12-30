// "Clean a DVR folder": finds the videos of a folder and saves the clean copies, with the sound of the original, in a folder of their own.
const fs = require('fs'), path = require('path');
const VIDEO = /\.(mp4|mov|avi|mkv|m4v|webm|ts)$/i, OUT = 'Cleaned', NAMES = { lux: 'Lux', miko: 'Miko', soren: 'Soren' };
/** Where the clean copy of dir/name goes. The kind of file stays in the name if another video differs only in that. */
const target = (dir, name, model, twin) => path.join(dir, OUT, path.dirname(name), `${twin ? path.basename(name).replace('.', '_') : path.basename(name, path.extname(name))} (${NAMES[model]}).mp4`);
/** All videos of a folder and up to four folders below it: { name (with its folder), path, size, twin }. */
async function videos(dir, deep = 4) {
  const found = [];
  async function walk(at, left) {
    const list = await fs.promises.readdir(path.join(dir, at), { withFileTypes: true }).catch(e => { if (!at) throw e; return []; }); // a folder that is locked does not stop the others
    for (const e of list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      if (e.name.startsWith('.') || e.name === OUT) continue; const name = path.join(at, e.name);
      if (e.isDirectory()) { if (left) await walk(name, left - 1); } else if (e.isFile() && VIDEO.test(e.name)) { const s = await fs.promises.stat(path.join(dir, name)).catch(() => null); if (s?.size) found.push({ name, path: path.join(dir, name), size: s.size }); }
    }
  }
  await walk('', deep);
  const key = f => f.name.slice(0, -path.extname(f.name).length).toLowerCase(), often = new Map(); for (const f of found) often.set(key(f), (often.get(key(f)) || 0) + 1);
  return found.map(f => ({ ...f, twin: often.get(key(f)) > 1 }));
}
/** run(args): starts FFmpeg. clean: the picture without sound, original: the recording it comes from. */
async function save({ clean, original, out, run }) {
  const part = `${out}.part.mp4`, args = sound => ['-v', 'error', '-y', '-i', clean, ...(sound ? ['-i', original, '-map', '0:v:0', '-map', '1:a:0?', '-c:a', 'aac', '-b:a', '192k'] : ['-map', '0:v:0']), '-c:v', 'copy', '-movflags', '+faststart', part];
  await fs.promises.mkdir(path.dirname(out), { recursive: true });
  try { await run(args(true)).catch(() => run(args(false))); await fs.promises.rename(part, out); } finally { await fs.promises.rm(part, { force: true }).catch(() => {}); }
}
module.exports = { videos, target, save, OUT };
