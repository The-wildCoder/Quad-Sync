// "Clean a DVR folder": finds the videos of a folder and saves the clean copies, with the sound of the original, in a new folder beside it.
const fs = require('fs'), path = require('path');
const VIDEO = /\.(mp4|mov|avi|mkv|m4v|webm|ts)$/i, OLD = 'Cleaned', NAMES = { lux: 'Lux', miko: 'Miko', soren: 'Soren' };
/** The folder for the clean copies: "cleaned X" beside X. A whole drive has nothing beside it, so there it is a folder inside. */
const place = dir => { const at = path.resolve(dir), up = path.dirname(at); return up === at ? path.join(at, 'cleaned') : path.join(up, `cleaned ${path.basename(at)}`); };
/** Where the clean copy of dir/name goes. The kind of file stays in the name if another video differs only in that. */
const target = (dir, name, model, twin, home = place(dir)) => path.join(home, path.dirname(name), `${twin ? path.basename(name).replace('.', '_') : path.basename(name, path.extname(name))} (${NAMES[model]}).mp4`);
/** The clean copy, if there is one. Up to version 2.4.4 they were inside the folder. */
const copy = (dir, { name, twin }, model) => [target(dir, name, model, twin), target(dir, name, model, twin, path.join(dir, OLD))].find(p => fs.existsSync(p));
/** All videos of a folder and up to four folders below it: { name (with its folder), path, size, twin }. */
async function videos(dir, deep = 4) {
  const found = [];
  async function walk(at, left) {
    const list = await fs.promises.readdir(path.join(dir, at), { withFileTypes: true }).catch(e => { if (!at) throw e; return []; }); // a folder that is locked does not stop the others
    const there = new Set(list.map(e => `cleaned ${e.name}`));
    for (const e of list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      if (e.name.startsWith('.') || e.isDirectory() && (e.name.toLowerCase() === 'cleaned' || there.has(e.name))) continue; const name = path.join(at, e.name);
      if (e.isDirectory()) { if (left) await walk(name, left - 1); } else if (e.isFile() && VIDEO.test(e.name)) { const s = await fs.promises.stat(path.join(dir, name)).catch(() => null); if (s?.size) found.push({ name, path: path.join(dir, name), size: s.size }); }
    }
  }
  await walk('', deep);
  const key = f => f.name.slice(0, -path.extname(f.name).length).toLowerCase(), often = new Map(); for (const f of found) often.set(key(f), (often.get(key(f)) || 0) + 1);
  return found.map(f => ({ ...f, twin: often.get(key(f)) > 1 }));
}
/** run(args): starts FFmpeg. clean: the picture without sound, original: the recording it comes from. */
async function save({ clean, original, out, run, from = 0, to }) {
  const part = `${out}.part.mp4`, args = sound => ['-v', 'error', '-y', '-i', clean, ...(sound ? [...(to ? ['-ss', from.toFixed(3), '-t', (to - from).toFixed(3)] : []), '-i', original, '-map', '0:v:0', '-map', '1:a:0?', '-c:a', 'aac', '-b:a', '192k'] : ['-map', '0:v:0']), '-c:v', 'copy', '-movflags', '+faststart', part];
  await fs.promises.mkdir(path.dirname(out), { recursive: true });
  try { await run(args(true)).catch(() => run(args(false))); await fs.promises.rename(part, out); } finally { await fs.promises.rm(part, { force: true }).catch(() => {}); }
}
// Analog goggles keep recording when there is no signal. W, H: the size in which a picture is checked for that.
const W = 640, H = 480, STEP = 5;
/** One picture of a video. read(args): starts FFmpeg and answers what it writes. */
const picture = (read, file, at, ...as) => read(['-v', 'error', '-threads', '1', '-ss', at.toFixed(4), '-i', file, '-frames:v', '1', ...as, '-']).catch(() => null);
/** Does the video show something at this time? null: no picture could be read there. */
async function shows(read, file, at) {
  const { isStatic } = await import('./cleanup/soren.mjs'), d = await picture(read, file, at, '-vf', `scale=${W}:${H},format=rgb24`, '-f', 'rawvideo');
  return d?.length === W * H * 3 ? !isStatic(d, W, H, true) : null;
}
/** A time at which something was recorded, or null if there is only noise. Looks every few seconds, first at places far apart. */
async function recorded(read, file, dur) {
  const n = Math.max(4, Math.ceil(dur / STEP)), mix = k => k * .618034 % 1; let seen = false;
  const at = [...Array(n).keys()].sort((a, b) => mix(a) - mix(b)).map(k => (k + .5) / n * dur);
  for (let i = 0; i < n; i += 3) { const some = at.slice(i, i + 3), s = await Promise.all(some.map(t => shows(read, file, t))); if (s.includes(true)) return some[s.indexOf(true)]; if (s.includes(false)) seen = true; }
  return seen ? null : 0; // nothing could be read: the cleanup will tell what is wrong
}
/**
 * [from, to] without the noise before the first and after the last picture of the recording. Noise in between stays, for example between two packs.
 * One picture in the noise does not count: the next one half a second further has to show something too.
 */
async function signal(read, file, dur) {
  const edge = async (start, dir) => {
    const on = async t => t >= 0 && t < dur && await shows(read, file, t) === true;
    for (let k = 0; k < dur; k++) {
      const t = start + dir * k; if (!(await on(t) && await on(t + dir * .5))) continue;
      let e = t; while (await on(e - dir * .25) && Math.abs(e - t) < 1) e -= dir * .25;
      return e;
    }
    return null;
  };
  const [a, b] = await Promise.all([edge(0, 1), edge(Math.max(0, dur - .2), -1)]);
  if (a === null || b === null || b <= a) return [0, dur];
  return [a < .5 ? 0 : a - .25, b > dur - 1 ? dur : Math.min(dur, b + .25)]; // less than that is not worth a cut
}
/** Three random places with a real picture, before and after. list: { path, clean, dur, fps, real }, from different videos if there are enough. */
async function compare(read, list, n = 3) {
  const mixed = list.map(f => [Math.random(), f]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  return (await Promise.all([...Array(n).keys()].map(async k => {
    const f = mixed[k % mixed.length]; let at = f.real;
    for (let i = 0; i < 12; i++) { const lo = f.from || 0, t = lo + ((f.to || f.dur) - lo) * (i < 6 ? (k + Math.random()) / n : Math.random()) * .98; if (await shows(read, f.path, t)) { at = t; break; } }
    at = (Math.floor(at * f.fps) + .5) / f.fps; // between two pictures, so rounding cannot pick different ones
    // Goggles leave out pictures. The clean copy holds the one before instead, so the original is asked for the last one up to that time.
    const jpg = ['-c:v', 'mjpeg', '-q:v', '2', '-f', 'image2pipe'], back = Math.min(1, at), last = picture(read, f.path, at - back, '-t', '3', '-vf', `select=lte(t\\,${(back + .98 / f.fps).toFixed(4)}),reverse`, ...jpg);
    const [before, after] = await Promise.all([last.then(b => b?.length ? b : picture(read, f.path, at, ...jpg)), picture(read, f.clean, at - (f.from || 0), ...jpg)]);
    return before?.length && after?.length && { before, after, at, name: f.name };
  }))).filter(Boolean);
}
module.exports = { videos, place, target, copy, save, recorded, signal, compare, OLD };
