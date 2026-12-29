// Stick overlay: turning and throttle are read from a video in a separate process, one video after the other.
const { app, ipcMain, utilityProcess } = require('electron');
const path = require('path'), fs = require('fs'), { createHash } = require('crypto'), { tidy } = require('./tidy');
const bin = p => p.replace('app.asar', 'app.asar.unpacked');
const folder = () => path.join(app.getPath('userData'), 'flight');
app.whenReady().then(() => tidy(folder())).catch(console.error);

let active = null, line = Promise.resolve();
const dropped = new Set();
const work = (id, data, report) => new Promise((ok, no) => {
  if (dropped.delete(id)) return no(new Error('Cancelled.'));
  const host = utilityProcess.fork(path.join(bin(__dirname), 'flight', 'host.mjs'), [], { serviceName: 'Quad Sync flight data',
    env: { ...process.env, FFMPEG_PATH: bin(require('ffmpeg-static')), FFPROBE_PATH: bin(require('ffprobe-static').path) } });
  active = { id, host };
  const end = (f, v) => { active = null; host.kill(); f(v); };
  host.on('message', m => m.data ? end(ok, m.data) : m.error ? end(no, new Error(m.error)) : report(m));
  host.on('exit', () => no(new Error(dropped.delete(id) ? 'Cancelled.' : 'Reading the video stopped unexpectedly. Please try again.'))); // no effect after an answer
  host.postMessage(data);
});
ipcMain.handle('flight-cancel', (_, id) => { dropped.add(id); if (active?.id === id) active.host.kill(); });
app.on('will-quit', () => active?.host.kill());
ipcMain.handle('sticks', async (ev, id, video) => {
  const s = fs.statSync(video), out = path.join(folder(), `${createHash('sha1').update(`${path.resolve(video)}|${s.size}|${s.mtimeMs}`).digest('hex').slice(0, 16)}-sticks1.json`);
  fs.mkdirSync(folder(), { recursive: true });
  try { const d = JSON.parse(fs.readFileSync(out, 'utf8')), t = new Date(); fs.utimesSync(out, t, t); return d; } catch {} // not there yet, or damaged
  const job = line.then(() => work(id, { video, out }, m => ev.sender.isDestroyed() || ev.sender.send('flight-progress', id, m)));
  line = job.catch(() => {});
  return job;
});
