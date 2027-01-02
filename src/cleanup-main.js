// Video cleanup: a neural network repairs analog recordings in separate processes, one job after the other. The original file stays as it is.
const { app, BrowserWindow, ipcMain, utilityProcess } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), { createHash } = require('crypto'), { pathToFileURL } = require('url'), { execFile } = require('child_process');
const { fastest, stopwatch, watchdog } = require('./cleanup-speed');
const bin = p => p.replace('app.asar', 'app.asar.unpacked'), hash = s => createHash('sha1').update(s).digest('hex').slice(0, 16);
const HOME = bin(path.join(__dirname, 'cleanup')), folder = () => path.join(app.getPath('userData'), 'cleanup');
/** Puts the parts one after the other without encoding again. */
const join = (files, [n, d], out) => new Promise((ok, no) => execFile(require('./ffmpeg'), ['-v', 'error', '-y', '-f', 'h264', '-framerate', `${n}/${d}`, '-i', `concat:${files.join('|')}`, '-c', 'copy', '-bsf:v', `setts=ts=round(N*${d}/(${n}*TB))`, '-movflags', '+faststart', out], { windowsHide: true }, (e, _, log) => e ? no(new Error(String(log).slice(-600))) : ok()));
exports = module.exports = (encoder, tidy) => {
  app.whenReady().then(async () => (await tidy())(folder())).catch(console.error);
  // One process leaves the graphics card half idle. More of them, each with its own part of the video, keep it busy. How many, and which way of
  // computing is the fastest, differs too much, so every computer finds out for itself (tune). On Linux the processor does the work and one network
  // already uses all of it.
  // SHORT: below this many seconds, starting three costs more than it gains.
  const MAC = process.platform === 'darwin', WAYS = { darwin: ['webgpu', 'program', 'coreml'], win32: ['whole', 'steps'] }[process.platform], SHORT = { lux: 12, miko: 12, soren: 3 }, hosts = []; let active = null, line = Promise.resolve(); const versions = {};
  const dropped = new Set(), stop = () => hosts.forEach(h => h?.kill());
  function start(k) {
    const mine = hosts[k] = utilityProcess.fork(path.join(HOME, 'host.mjs'), [], { serviceName: 'Quad Sync cleanup', env: { ...process.env, FFMPEG_PATH: require('./ffmpeg'), FFPROBE_PATH: bin(require('ffprobe-static').path) } });
    const end = (f, v) => { const t = mine.task; mine.task = null; t?.[f](v); };
    mine.on('message', m => m.done ? end('ok', m.done) : m.error ? end('no', new Error(m.error)) : mine.task?.report(m.value));
    mine.on('exit', () => { if (hosts[k] === mine) hosts[k] = null; end('no', new Error('The cleanup stopped unexpectedly. Please try again.')); });
    return mine;
  }
  // What was learned about this computer: { runtime, [model]: { way, parts, tried, pace: { [parts]: { start, each } } } }, each: seconds per picture and pixel of its width.
  const file = path.join(app.getPath('userData'), 'cleanup-speed.json'), runtime = `${require('onnxruntime-node/package.json').version} c`; // the letter changes when everything has to be measured anew
  let speeds = {}; try { speeds = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {} if (speeds.runtime !== runtime) speeds = { runtime };
  const known = model => speeds[model] ||= {}, wayOf = model => known(model).way || WAYS?.at(MAC ? 0 : -1) /* not tested yet: on Windows the way that runs everywhere */, save = () => { try { fs.writeFileSync(file, JSON.stringify(speeds)); } catch {} };
  const partsFor = (model, seconds) => seconds < SHORT[model] ? 1 : known(model).parts || 1;
  /** jobs run side by side, one per process. The answer is the list of their answers. */
  const work = (id, jobs, report) => {
    if (process.platform === 'darwin' && process.arch === 'x64') return Promise.reject(new Error('Cleanup does not run on Macs with an Intel chip.')); // ONNX Runtime has no build for them
    const job = line.then(async () => {
      if (dropped.delete(id)) throw new Error('Cancelled.');
      active = id; const share = jobs.map(() => 0), dog = watchdog(jobs.length); let stuck = false; report?.(0, share);
      const guard = setInterval(() => { if (!MAC && dog.stuck()) { stuck = true; stop(); } }, 1000);
      const all = jobs.map((data, k) => new Promise((ok, no) => { const h = hosts[k] || start(k); h.task = { ok: v => { dog.seen(k, true); ok(v); }, no, report: v => { dog.seen(k); share[k] = v; report?.(share.reduce((a, b) => a + b) / jobs.length, share); } }; h.warm = data.model; h.postMessage(data); }));
      try { return await Promise.all(all); }
      catch (e) { stop(); await Promise.allSettled(all); throw dropped.delete(id) ? new Error('Cancelled.') : stuck ? new Error('The graphics card did not answer.') : e; }
      finally { clearInterval(guard); active = null; }
    });
    line = job.catch(() => {});
    return job;
  };
  /** Cleans from … to into pieces side by side, and remembers how fast it went. */
  async function make(id, { video, from, to, model, encoder, way = wayOf(model) }, pieces, report) {
    const watch = stopwatch(), n = pieces.length, warm = pieces.every((_, k) => hosts[k]?.warm === model);
    const got = await work(id, pieces.map((out, k) => ({ video, from, to, model, way, out, encoder, part: k, parts: n })), (v, share) => { watch.see(share); report?.(v); });
    const { start, each } = watch.end((got.at(-1).to - got[0].from) * got[0].rate[0] / got[0].rate[1]), pace = known(model).pace ||= {}, old = pace[n];
    if (way === wayOf(model)) { pace[n] = { start: warm && old ? old.start : start, each: each / got[0].W }; save(); }
    return { got, each };
  }
  /** The first pictures as a test. */
  async function sample(id, { video, from, to, fps, model, way }, n) {
    const dir = folder(), pieces = Array.from({ length: n }, (_, k) => path.join(dir, `test-${process.pid}-${k}.h264`)); fs.mkdirSync(dir, { recursive: true });
    try { return (await make(id, { video, from, to: Math.min(to, from + n * (model === 'soren' ? 15 : 30) / fps), model, way, encoder: await encoder('h264') }, pieces)).each; }
    finally { await Promise.all(pieces.map(f => fs.promises.rm(f, { force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}))); }
  }
  /**
   * Windows: all steps as one, or one by one? Measured after the installation and after every update (see early).
   * Macs: Metal through WebGPU, or one of the two formats of Core ML? And how many parts side by side? Tried once for each model. Core ML leaves
   * steps it does not know to the processor, which can make it a hundred times slower, so WebGPU comes first and is used until this is known.
   */
  // One test at a time: a test started while the cancelled one was still busy skipped the way that one was on, for good.
  let tuning = Promise.resolve();
  const tune = (id, o, tell, s) => { const next = tuning.then(() => tuneNow(id, o, tell, s)); tuning = next.catch(() => {}); return next; };
  /** tell: somebody is waiting for the clean video and hears what takes so long. s: where the results go. */
  async function tuneNow(id, o, tell, s = known(o.model)) {
    if (!WAYS || s.ready) return; tell?.('test');
    const see = way => work(id, [{ video: o.video, at: (o.from + o.to) / 2, model: o.model, way }]).then(r => r[0].data); let first = null;
    const best = () => Math.min(...Object.values(s.tried || {}).filter(v => v > 0));
    await fastest(s, { ways: WAYS, safe: WAYS.at(-1), most: !MAC ? 3 : Math.max(1, Math.min(3, Math.floor(os.totalmem() / 7.5e9))), save,
      measure: async (way, n) => { let timer; try { return await Promise.race([sample(id, { ...o, way }, n), new Promise((_, no) => timer = setTimeout(() => { stop(); no(new Error('Too slow.')); }, Math.min(9e4, 25e3 + best() * 6e4)))]); } finally { clearTimeout(timer); } },
      alike: async way => { const b = await see(way), a = first ||= await see(MAC ? 'cpu' : 'steps').catch(e => { if (/Cancelled/.test(e.message)) throw e; return b; }); let sum = 0; for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2; return sum / a.length < 10; } }); // 38 dB
    delete s.pace; speeds[o.model] = s; save(); // the pace was measured with other ways, too
  }
  /** The test before anybody waits for it: at the first start after the installation and after every update. Whoever cleans a video meanwhile goes first; the test goes on later. */
  let test = null;
  const aside = () => { if (test?.id) { dropped.add(test.id); if (active === test.id) stop(); } };
  async function early() {
    if (!WAYS || speeds.version === app.getVersion() || test) return; const win = BrowserWindow.getAllWindows()[0], tell = text => win?.isDestroyed() || win?.webContents.send('sync-progress', text);
    test = { id: '' }; const video = path.join(folder(), 'speed-test.mp4'), next = speeds.next?.version === app.getVersion() ? speeds.next : speeds.next = { version: app.getVersion() };
    try {
      fs.mkdirSync(folder(), { recursive: true }); tell('Testing once how the cleanup runs fastest on this computer. You can go on working.');
      await new Promise((ok, no) => execFile(require('./ffmpeg'), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x480:r=30:d=12,noise=alls=25:allf=t,format=yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', video], { windowsHide: true }, e => e ? no(e) : ok()));
      for (const model of ['lux', 'soren']) { test.id = `early-${model}-${Date.now()}`; dropped.delete(test.id); await tune(test.id, { video, from: 0, to: 12, model, fps: 30 }, null, next[model] ||= {}); }
      speeds.miko = { ...speeds.lux, pace: undefined }; // the same network as Lux, trained differently
      speeds.version = app.getVersion(); delete speeds.next; save(); if (active === null) stop(); tell('The cleanup is ready.');
    } catch (e) { tell(''); if (/Cancelled/.test(e.message)) setTimeout(later, 3e4); else console.warn(e.message); } // another fault: the next start tries again, and a long video tests by itself
    finally { test = null; fs.rm(video, { force: true }, () => {}); }
  }
  const later = () => active === null ? early() : setTimeout(later, 3e4);
  app.whenReady().then(() => setTimeout(later, 8000));
  app.on('will-quit', stop);
  ipcMain.handle('cleanup-cancel', (_, id) => { dropped.add(id); if (active === id) stop(); });
  ipcMain.handle('cleanup-exists', (_, p) => { try { const t = new Date(); fs.utimesSync(p, t, t); return true; } catch { return false; } }); // a file that is used counts as fresh again
  ipcMain.handle('cleanup-still', (_, id, video, at, model) => aside() || work(id, [{ video, at, model, way: wayOf(model) }]).then(r => r[0]));
  // Small pictures from all over the video, to work out the automatic colours.
  ipcMain.handle('cleanup-colors', async (_, file, len) => Buffer.concat(await Promise.all(require('./core').SPOTS.map(p => new Promise((ok, no) =>
    execFile(require('./ffmpeg'), ['-v', 'error', '-threads', '1', '-ss', (p * len).toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=96:72,format=rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer', windowsHide: true }, (e, out) => e ? no(new Error('The colors of this video could not be read.')) : ok(out)))))));
  /** Seconds the cleanup of from … to will take. The first time for each model, a few pictures are cleaned to find out. */
  ipcMain.handle('cleanup-time', async (_, id, video, from, to, model, { fps, w, h }) => {
    aside(); const o = { video, from, to, model, fps }; await tune(id, o);
    const n = partsFor(model, to - from), pace = () => known(model).pace?.[n]; if (!pace()) await sample(id, o, n);
    return pace().start + pace().each * Math.max(16, Math.round(w * 480 / h / 16) * 16) * (to - from) * fps;
  });
  ipcMain.handle('cleanup', async (ev, id, video, from, to, model) => {
    aside(); const s = fs.statSync(video), dir = folder(); fs.mkdirSync(dir, { recursive: true });
    const version = versions[model] ||= hash(Buffer.concat({ lux: ['model.onnx'], miko: ['specks.onnx'], soren: ['soren.onnx', 'repair.onnx'] }[model].map(f => fs.readFileSync(path.join(HOME, f)))));
    const out = path.join(dir, `${hash(`${version}|${path.resolve(video)}|${s.size}|${s.mtimeMs}|${from.toFixed(3)}|${to.toFixed(3)}`)}.mp4`), info = `${out}.json`, part = `${out}.part.mp4`, pieces = [];
    try { const r = JSON.parse(fs.readFileSync(info, 'utf8')), t = new Date(); fs.utimesSync(out, t, t); fs.utimesSync(info, t, t); return r; } catch {} // not there yet
    try {
      const tell = stage => ev.sender.isDestroyed() || ev.sender.send('cleanup-stage', id, stage);
      // The test takes half a minute, on slow computers more: on Windows that only pays for a longer video. For a short one it is left to the Cleanup pane.
      if (MAC || to - from > 60) await tune(id, { video, from, to, model, fps: 30 }, tell); tell('load');
      const n = partsFor(model, to - from), use = await encoder('h264'); pieces.push(...Array.from({ length: n }, (_, k) => `${out}.part${k}.h264`));
      const run = list => make(id, { video, from, to, model, encoder: use }, list, v => ev.sender.isDestroyed() || ev.sender.send('cleanup-progress', id, v)).then(({ got }) => join(list, got[0].rate, part).then(() => got));
      // A graphics card with little memory may not hold three networks, but it holds one.
      const got = await run(pieces).catch(e => { if (n < 2 || /Cancelled/.test(e.message)) throw e; console.warn(e.message); if (!MAC) { delete known(model).ready; delete known(model).tried; } return run(pieces.slice(0, 1)); }); // and next time it measures anew
      const r = { path: out, from: got[0].from, to: got.at(-1).to };
      fs.renameSync(part, out); fs.writeFileSync(info, JSON.stringify(r)); return { ...r, fresh: true };
    } finally { await Promise.all([part, ...pieces].map(f => fs.promises.rm(f, { force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}))); }
  });
};
exports.join = join;
