// Video cleanup: a neural network repairs analog recordings in a separate process, one job after the other. The original file stays as it is.
const { app, ipcMain, utilityProcess } = require('electron');
const path = require('path'), fs = require('fs'), { createHash } = require('crypto'), { pathToFileURL } = require('url'), { execFile } = require('child_process');
const bin = p => p.replace('app.asar', 'app.asar.unpacked'), hash = s => createHash('sha1').update(s).digest('hex').slice(0, 16);
const HOME = bin(path.join(__dirname, 'cleanup')), folder = () => path.join(app.getPath('userData'), 'cleanup');
module.exports = (encoder, tidy) => {
  app.whenReady().then(async () => (await tidy())(folder())).catch(console.error);
  let host = null, active = null, line = Promise.resolve(); const versions = {};
  const dropped = new Set();
  function start() {
    const mine = host = utilityProcess.fork(path.join(HOME, 'host.mjs'), [], { serviceName: 'Quad Sync cleanup', env: { ...process.env, FFMPEG_PATH: bin(require('ffmpeg-static')), FFPROBE_PATH: bin(require('ffprobe-static').path) } });
    mine.on('message', m => m.done ? active?.end(active.ok, m.done) : m.error ? active?.end(active.no, new Error(m.error)) : active?.report(m));
    mine.on('exit', () => { if (host === mine) host = null; if (active?.host === mine) active.end(active.no, new Error(dropped.delete(active.id) ? 'Cancelled.' : 'The cleanup stopped unexpectedly. Please try again.')); });
    return mine;
  }
  const work = (id, data, report) => {
    if (process.platform === 'darwin' && process.arch === 'x64') return Promise.reject(new Error('Cleanup does not run on Macs with an Intel chip.')); // ONNX Runtime has no build for them
    const job = line.then(() => new Promise((ok, no) => {
      if (dropped.delete(id)) return no(new Error('Cancelled.'));
      active = { id, ok, no, report, host: host || start(), end(f, v) { active = null; f(v); } };
      active.host.postMessage(data);
    }));
    line = job.catch(() => {});
    return job;
  };
  app.on('will-quit', () => host?.kill());
  ipcMain.handle('cleanup-cancel', (_, id) => { dropped.add(id); if (active?.id === id) active.host.kill(); });
  ipcMain.handle('cleanup-exists', (_, p) => { try { const t = new Date(); fs.utimesSync(p, t, t); return true; } catch { return false; } }); // a file that is used counts as fresh again
  ipcMain.handle('cleanup-still', (_, id, video, at, model) => work(id, { video, at, model }));
  // Small pictures from all over the video, to work out the automatic colours.
  ipcMain.handle('cleanup-colors', async (_, file, len) => Buffer.concat(await Promise.all([.08, .22, .36, .5, .64, .78, .92].map(p => new Promise((ok, no) =>
    execFile(bin(require('ffmpeg-static')), ['-v', 'error', '-threads', '1', '-ss', (p * len).toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=96:72,format=rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer', windowsHide: true }, (e, out) => e ? no(new Error('The colors of this video could not be read.')) : ok(out)))))));
  ipcMain.handle('cleanup', async (ev, id, video, from, to, model) => {
    const s = fs.statSync(video), dir = folder(); fs.mkdirSync(dir, { recursive: true });
    const version = versions[model] ||= hash(Buffer.concat({ lux: ['model.onnx'], miko: ['specks.onnx'], soren: ['soren.onnx', 'repair.onnx'] }[model].map(f => fs.readFileSync(path.join(HOME, f)))));
    const out = path.join(dir, `${hash(`${version}|${path.resolve(video)}|${s.size}|${s.mtimeMs}|${from.toFixed(3)}|${to.toFixed(3)}`)}.mp4`), info = `${out}.json`, part = `${out}.part.mp4`;
    try { const r = JSON.parse(fs.readFileSync(info, 'utf8')), t = new Date(); fs.utimesSync(out, t, t); fs.utimesSync(info, t, t); return r; } catch {} // not there yet
    try {
      const got = await work(id, { video, from, to, model, out: part, encoder: await encoder('h264') }, m => ev.sender.isDestroyed() || ev.sender.send('cleanup-progress', id, m.value)), r = { path: out, ...got };
      fs.renameSync(part, out); fs.writeFileSync(info, JSON.stringify(r)); return r;
    } finally { await fs.promises.rm(part, { force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}); }
  });
};
