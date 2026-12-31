const { createHash } = require('crypto');
const { app, BrowserWindow, ipcMain, dialog, shell, powerSaveBlocker } = require('electron');
const { spawn, execFile } = require('child_process');
const v8 = require('v8'), path = require('path'), fs = require('fs'), os = require('os');
const { Worker } = require('worker_threads');
const { exportArgs } = require('./core');
const { library, TYPES, PICTURES } = require('./library');
const { projects } = require('./projects-main'), { covers, canShare } = require('./finder'), { loudness } = require('./edit');
// Keep the data folder from before the rename, so the sponsor library is still there.
app.setPath('userData', path.join(app.getPath('appData'), 'fpv-multicam'));
app.setAppUserModelId('Quad Sync');
require('./flight-main');
const bin = p => p.replace('app.asar', 'app.asar.unpacked');
const FF = require('./ffmpeg'), FP = bin(require('ffprobe-static').path);

const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { encoding: 'buffer', maxBuffer: 2 ** 29 },
  (e, out, err) => e ? no(new Error(String(err).slice(-600))) : ok(out)));

app.whenReady().then(() => {
  // Local files only; webSecurity off so Web Audio can read file:// media.
  const win = new BrowserWindow({ width: 1440, height: 900, backgroundColor: '#1b1e23', title: 'Quad Sync', icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false } });
  win.setMenuBarVisibility(false);
  // Links leave the app: only our GitHub page, in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => { if (url === `https://github.com/${REPO}`) shell.openExternal(url); return { action: 'deny' }; });
  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());

// Updates come from the GitHub releases. Windows and Linux fetch and install them; macOS only allows that for apps signed by
// Apple, so there the download page of the new version opens.
const REPO = 'The-wildCoder/Quad-Sync';
let update = null, stopUpdate = null;
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
async function checkUpdate(tell) {
  if (process.platform === 'darwin') {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { signal: AbortSignal.timeout(20e3) });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const r = await res.json(), version = r.tag_name?.replace(/^v/, '');
    const file = r.assets?.find(a => a.name.endsWith(`mac-${process.arch}.dmg`));
    if (version && file && newer(version, app.getVersion())) { update = async () => { await shell.openExternal(file.browser_download_url); return 'browser'; }; tell(version); }
    return;
  }
  const { autoUpdater, CancellationToken } = require('electron-updater');
  autoUpdater.autoDownload = false; // the window asks first and then shows how far it is
  if (!autoUpdater.listenerCount('error')) autoUpdater.on('error', () => {}); // offline, or the release is still being built
  const found = i => {
    update = async ev => {
      const show = p => ev.sender.isDestroyed() || ev.sender.send('update-progress', p);
      stopUpdate = new CancellationToken();
      const step = p => show({ share: p.percent / 100, done: p.transferred, total: p.total });
      autoUpdater.on('download-progress', step);
      try { await autoUpdater.downloadUpdate(stopUpdate); } finally { autoUpdater.off('download-progress', step); }
      show({ installing: true });
      // On Windows the installer shows its own bar (scripts/installer.nsh) and opens the app again.
      setTimeout(() => autoUpdater.quitAndInstall(process.platform !== 'win32', true), 2500);
    };
    tell(i.version);
  };
  autoUpdater.on('update-available', found);
  try { await autoUpdater.checkForUpdates(); } finally { autoUpdater.off('update-available', found); }
}
app.whenReady().then(() => {
  const win = BrowserWindow.getAllWindows()[0];
  if (!app.isPackaged) return;
  const send = (...a) => win.isDestroyed() || win.webContents.send(...a);
  // The search starts at once, not only when the window has loaded. What it finds waits for the window.
  const loaded = new Promise(r => win.webContents.once('did-finish-load', r)), say = async (...a) => { await loaded; send(...a); };
  const look = async () => {
    let found = ''; say('update-state', 'Looking for updates…');
    try { await checkUpdate(v => { found = v; say('update-ready', v); }); say('update-state', found ? `Version ${found} is available` : 'You have the newest version', !found); }
    catch { say('update-state', ''); setTimeout(look, 5 * 60e3); } // no message, just again later while the app is open
  };
  look();
});
ipcMain.handle('update-install', ev => update?.(ev));
ipcMain.handle('update-cancel', () => stopUpdate?.cancel());

// The installed app lives inside a read-only archive, so its logo folder is in the user's data folder.
const logoDir = path.join(app.isPackaged ? app.getPath('userData') : __dirname, 'sponsor-logos');
const sponsors = () => library(logoDir, path.join(app.getPath('userData'), 'sponsors'));
ipcMain.handle('open-logo-folder', () => { sponsors().list(); return shell.openPath(logoDir); });
ipcMain.handle('sponsors', (_, action, ...a) => sponsors()[action](...a));
ipcMain.handle('open-logos', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'],
  filters: [{ name: 'Logo (PNG, SVG, WebP)', extensions: TYPES.map(t => t.slice(1)) }] })).filePaths);

// Images work like logos, but have their own folder and may be photos.
const imageDir = path.join(app.getPath('userData'), 'images'), pictures = () => library(imageDir, null, PICTURES);
ipcMain.handle('open-image-folder', () => { pictures().list(); return shell.openPath(imageDir); });
ipcMain.handle('images', (_, action, ...a) => pictures()[action](...a));
ipcMain.handle('open-images', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'],
  filters: [{ name: 'Image (PNG, JPG, WebP, SVG)', extensions: PICTURES.map(t => t.slice(1)) }] })).filePaths);

ipcMain.handle('open', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'],
  filters: [{ name: 'Video or sound recording', extensions: ['mp4', 'mov', 'avi', 'mkv', 'm4v', 'webm', 'ts', ...AUDIO] }] })).filePaths);
ipcMain.handle('probe', async (_, p) => {
  const j = JSON.parse(await run(FP, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p]));
  const v = j.streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic), sound = !v && j.streams.find(s => s.codec_type === 'audio'); // cover pictures of songs are no video
  if (!v && !sound) throw new Error('No video stream');
  const [n, d] = (v?.avg_frame_rate || '30/1').split('/').map(Number);
  // Recording time by the camera's own clock. Most cameras store local time; the file date is made comparable.
  const made = Date.parse(j.format.tags?.creation_time), saved = fs.statSync(p).mtimeMs - j.format.duration * 1e3;
  // Goggle recorders have no clock and write 1979.
  const start = made > Date.UTC(2010, 0) ? made : saved < Date.UTC(2010, 0) ? null : saved - new Date(saved).getTimezoneOffset() * 6e4;
  // cam: the same for all recordings of one camera with one setting
  const tags = j.format.tags || {}, cam = [tags.firmware || tags['com.apple.quicktime.model'] || tags.encoder || '', v?.tags?.encoder || '', path.basename(p).replace(/\d.*$/, ''), (v || sound).codec_name, v?.width, v?.height].join('|');
  return { cam, codec: (v || sound).codec_name, ...sound && { sound: true }, start, dur: +j.format.duration, w: v?.width || 0, h: v?.height || 0, fps: n / d || 30, audio: j.streams.some(s => s.codec_type === 'audio') };
});
// Synchronization is heavy, so every video gets its own thread; the comparison runs in one more.
const syncJobs = new Set();
const thread = (data, tell) => new Promise((ok, no) => {
  const w = new Worker(path.join(__dirname, 'sync-worker.js'), { workerData: { ...data, ffmpeg: FF } });
  w.job = data.job; w.of = data.of;
  syncJobs.add(w);
  w.on('message', m => m.progress === undefined ? ok(m) : tell(m.progress));
  w.on('error', no); w.on('exit', () => { syncJobs.delete(w); no(new Error('Synchronization stopped.')); });
});
app.on('will-quit', () => syncJobs.forEach(w => w.postMessage('stop')));
// Which one decodes big videos faster differs from computer to computer. Both read ten seconds, once for each kind of video.
// shortcut: remembered for good, delete decode-speed.json after changing the graphics card
const decodeFile = path.join(app.getPath('userData'), 'decode-speed.json'), decoders = new Map();
let decodeSaved = {}; try { decodeSaved = JSON.parse(fs.readFileSync(decodeFile, 'utf8')); } catch {}
function gpuFaster({ path: p, codec, w, h }) {
  const key = `${codec || ''} ${w}x${h}`; if (key in decodeSaved) return Promise.resolve(decodeSaved[key]);
  if (!decoders.has(key)) decoders.set(key, (async () => {
    const time = async (...how) => { const t = performance.now(); await run(FF, ['-v', 'error', ...how, '-i', p, '-t', '10', '-an', '-vf', 'fps=30,scale=192:-2:flags=fast_bilinear,format=gray', '-f', 'null', '-']); return performance.now() - t; };
    try { const cpu = await time(), faster = await time('-hwaccel', 'auto', '-threads', '1') < cpu; decodeSaved[key] = faster; fs.writeFileSync(decodeFile, JSON.stringify(decodeSaved)); return faster; } catch { return false; } finally { decoders.delete(key); }
  })());
  return decoders.get(key);
}
// list = [{ path, name, dur, audio, role, w, h, codec }]. Returns what the pictures are (still) and all pair results.
ipcMain.handle('sync', async (ev, list) => {
  const found = [], open = list.map((c, i) => i), share = list.map(() => 0);
  const tell = text => ev.sender.isDestroyed() || ev.sender.send('sync-progress', text);
  const next = async () => {
    for (let i; (i = open.shift()) !== undefined;) found[i] = await thread({ job: 'read', sync: true, clip: { ...list[i], silent: !list[i].audio }, hw: list[i].w * list[i].h > 2e6 && await gpuFaster(list[i]) }, p => {
      share[i] = p; tell(`Analyzing sound and movement: ${Math.round(share.reduce((a, v) => a + v, 0) / list.length * 100)}%`);
    }).catch(e => { console.warn(list[i].name, e.message); return { dur: list[i].dur, unread: true }; }); // an unreadable video must not stop the others
  };
  await Promise.all([next(), next(), next()]);
  tell('Matching the recordings…');
  return { ...await thread({ job: 'match', found }, tell), unread: found.map(f => !!f.unread) };
});
// A hard disk reads one file after the other eight times as fast as several at once. So every video is read once from start to end, one at
// a time per drive; FFmpeg then gets it from the memory of Windows and the processor has something to do.
const queues = new Map(), driveOf = p => /^\/Volumes\/[^/]+/.exec(p)?.[0] || path.parse(path.resolve(p)).root.toUpperCase();
const inTurn = (drive, job) => { const mine = (queues.get(drive) || Promise.resolve()).then(job); queues.set(drive, mine.catch(() => {})); return mine; };
async function readAhead(p, my, tell) {
  // A bigger one would push the others out of the memory again. macOS counts memory that only holds old files as used.
  if (fs.statSync(p).size > (process.platform === 'darwin' ? os.totalmem() / 2 : os.freemem()) / 3) return;
  const f = await fs.promises.open(p), block = Buffer.allocUnsafe(8 << 20);
  try { for (let t = performance.now(), n; !my.stop && (n = (await f.read(block, 0, block.length, null)).bytesRead); t = performance.now()) tell(n, (performance.now() - t) / 1e3); } finally { await f.close(); }
}
/** GoPro and DJI write a small copy next to each video, with the same length and sound. It shows the movement just as well. */
function smallCopy(p) {
  const { dir, name } = path.parse(p);
  return [`${name}.LRV`, `${name.replace(/^G[XH]/i, 'GL')}.LRV`, `${name}.LRF`].map(n => path.join(dir, n)).find(f => fs.existsSync(f));
}
const sameLength = async (p, dur) => { try { return Math.abs(+await run(FP, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]) - dur) < .15; } catch { return false; } };
const { pace } = require('./pace'), paceFile = path.join(app.getPath('userData'), 'pace.json');
const halt = w => w.job === 'match' ? w.terminate() : w.postMessage('stop'); // comparing listens to nothing until it is done
// Compares many recordings with one drone video, the most likely ones by their clock first. Answers { still, edge } per recording.
let seeking = null;
ipcMain.handle('find-stop', () => { if (seeking) seeking.stop = true; syncJobs.forEach(halt); });
ipcMain.handle('find', async (ev, ref, list) => {
  const my = seeking = { stop: false }, answers = list.map(() => ({})), open = list.map((c, i) => i), clip = i => i < 0 ? ref : list[i];
  const tell = (i, value) => ev.sender.isDestroyed() || ev.sender.send('find-progress', i, value);
  const model = c => [c.role, c.name.replace(/\d.*/, ''), c.w, c.h, Math.round(c.fps)].join(); // the same camera names and films alike
  const mute = c => c.role === 'DVR' || ref.role === 'DVR', cores = os.cpus().length, LANES = Math.max(3, Math.ceil(cores / 2));
  const store = c => { const s = fs.statSync(c.path); return path.join(signals, createHash('sha1').update(`2|${path.resolve(c.path)}|${s.size}|${s.mtimeMs}`).digest('hex').slice(0, 16)); };
  // The time left, from what has to be read and decoded.
  let saved = {}; try { saved = JSON.parse(fs.readFileSync(paceFile)); } catch {}
  const clock = pace(saved, { read: 1.5e8, work: 6e7 * cores });
  const listen = i => ref.audio && !mute(clip(i)) && clip(i).audio; // its sound can be compared
  const plan = (i, quick) => { try {
    const c = clip(i), file = smallCopy(c.path) || c.path, bytes = fs.statSync(file).size;
    if (mute(c) && fs.existsSync(store(c))) return;
    clock.add(`${i}${quick ? 's' : ''}`, driveOf(file), !quick && listen(i) ? 0 : bytes, quick ? 0 : Math.min(c.dur, 1800) * c.fps * (file === c.path ? c.w * c.h : 640 * 480));
  } catch {} };
  for (const i of [-1, ...open]) { if (listen(i)) plan(i, true); plan(i); }
  const ticking = setInterval(() => ev.sender.isDestroyed() || ev.sender.send('find-left', clock.left()), 1000);
  // Few videos are decoded at once, with many threads each: just as fast altogether, but the likeliest ones are done much sooner and often end the
  // search. The graphics card takes three big ones (more do not make it faster), the processor the rest; three small videos count as one.
  // Where the processor is faster, it comes first and the graphics card only helps out.
  let gpu = 3, cpu = Math.max(1, Math.round(cores / 6)), urgent = 0; const waiting = [];
  const next = () => { for (let k = 0; k < waiting.length; k++) {
    const j = waiting[k], hw = j.big && gpu > 0 && (j.fast || cpu < .01); if (urgent && !j.first || !hw && cpu < .01) continue;
    waiting.splice(k--, 1); const cost = j.big ? 1 : 1 / 3; if (hw) gpu--; else cpu -= cost;
    j.go({ hw, threads: j.big ? j.fast ? Math.max(2, Math.ceil(cores / 3)) : cores : 2, free: () => { if (hw) gpu++; else cpu += cost; next(); } });
  } };
  const slot = (big, first, fast) => new Promise(go => { waiting.push({ big, first, fast, go }); waiting.sort((a, b) => !!b.first - !!a.first); next(); });
  // Goggle recordings have no useful sound, so only their picture counts. What was seen is kept: the next search is much faster.
  const watchFile = async (i, data) => {
    const c = data.clip, id = `${i}${data.quick ? 's' : ''}`, copy = smallCopy(c.path), file = copy && await sameLength(copy, c.dur) ? copy : c.path;
    try {
      if (data.quick || !listen(i)) await inTurn(driveOf(file), () => my.stop || readAhead(file, my, (n, s) => clock.read(id, n, s))).catch(() => {}); // after listening it is in memory already
      if (my.stop) throw new Error('Synchronization stopped.');
      const big = c.w * c.h > 2e6 && file === c.path, mine = data.quick ? { free() {} } : await slot(big, i < 0 || data.first, big && await gpuFaster(c));
      try {
        if (my.stop || i >= 0 && over(i)) throw new Error('Not needed any more.');
        clock.start(id);
        return await thread({ ...data, clip: { ...c, file }, of: i, hw: mine.hw, threads: mine.threads }, p => { clock.seen(id, p); tell(i, p); });
      } finally { mine.free(); }
    } finally { clock.end(id); }
  };
  const done = new Map(), hits = new Map(), over = i => { const m = model(list[i]), h = hits.get(m); return done.get(m) || !!h && h.i !== i && !canShare(ref, h, list[i]); };
  const read = async (i, quick, first) => {
    const c = clip(i);
    if (!mute(c)) return watchFile(i, { job: 'read', clip: { ...c, silent: !c.audio }, quick, first });
    const file = store(c);
    try { const seen = v8.deserialize(fs.readFileSync(file)); const t = new Date(); fs.utimesSync(file, t, t); return { ...seen, loose: c.role === 'DVR' && !seen.still }; } catch {}
    const seen = await watchFile(i, { job: 'read', clip: { ...c, audio: false, silent: !c.audio } });
    fs.mkdirSync(signals, { recursive: true }); fs.writeFileSync(`${file}.part`, v8.serialize(seen)); fs.renameSync(`${file}.part`, file);
    return seen;
  };
  const check = (a, b, of, quick) => thread({ job: 'match', found: [a, b], of, quick }, () => {});
  try {
    const hearing = listen(-1) ? read(-1, true).catch(() => null) : null, watching = (async () => { await hearing; return read(-1); })().catch(e => { if (my.stop) return null; throw e; });
    watching.catch(() => {});
    const ear = await hearing;
    // done: cameras that need no more watching: true if their clip covers the whole drone video, so they need no listening either; false if its sound clearly works.
    // hits: their best clip, whose clock rules out others.
    const drop = i => { answers[i] = { skipped: true }; clock.end(`${i}s`); clock.end(`${i}`); tell(i, 1); };
    const look = async i => {
      const c = list[i], camera = model(c); let sure = null;
      if (over(i)) return drop(i);
      if (ear?.pcm && listen(i)) {
        const m = await check(ear, await read(i, true), i, true); if (m.edges[0].ok) answers[i] = sure = { still: false, edge: m.edges[0], cut: m.cut };
      }
      if (!sure && done.has(camera)) return drop(i);
      const drone = await watching; if (!drone) return;
      let m; if (sure) urgent++; // what was heard is watched before all others
      try { const seen = await read(i, false, !!sure); tell(i, null); m = await check(drone, seen, i); } finally { if (sure) { urgent--; next(); } }
      answers[i] = { still: m.still[1], cut: m.cut, edge: m.edges[0].ok || !sure ? m.edges[0] : sure.edge };
      if (!m.still[1] && c.role !== 'DVR') return;
      const { edge } = answers[i]; if (!edge.ok || edge.strength < 2) return;
      if (covers(ref, { ...c, edge })) done.set(camera, true); else if (sure && edge.strength >= 3 && !done.has(camera)) done.set(camera, false);
      if (edge.strength > (hits.get(camera)?.edge.strength ?? 0)) hits.set(camera, { ...c, edge, i });
      syncJobs.forEach(w => w.of >= 0 && w.of !== i && over(w.of) && halt(w)); next();
    };
    await Promise.all(Array.from({ length: LANES }, async () => { for (let i; !my.stop && (i = open.shift()) !== undefined;) await look(i).catch(() => { if (!my.stop && over(i)) drop(i); }).finally(() => { clock.end(`${i}s`); clock.end(`${i}`); }); })); // unreadable or stopped: counts as not checked
    await watching;
  } finally { clearInterval(ticking); if (seeking === my) seeking = null; try { fs.writeFileSync(paceFile, JSON.stringify(clock.rates())); } catch {} }
  return answers;
});
// Some goggle recorders write a gap into their clock that never happened. A copy without it, made in seconds because nothing is encoded again.
const repaired = () => path.join(app.getPath('userData'), 'repaired');
ipcMain.handle('repair', async (_, p) => {
  const s = fs.statSync(p), out = path.join(repaired(), `${createHash('sha1').update(`${path.resolve(p)}|${s.size}|${s.mtimeMs}`).digest('hex').slice(0, 16)}.mp4`), t = new Date();
  try { fs.utimesSync(out, t, t); return out; } catch {} // not there yet
  const gaps = await thread({ job: 'jumps', path: p }, () => {}); fs.mkdirSync(repaired(), { recursive: true });
  const less = gaps.map(g => `gte(DTS*TB,${(g.at - .001).toFixed(4)})*${g.len.toFixed(5)}/TB`).join('+') || '0', part = `${out}.part.mp4`;
  try { await run(FF, ['-v', 'error', '-y', '-i', p, '-map', '0:v:0', '-c', 'copy', '-bsf:v', `setts=pts='PTS-(${less})':dts='DTS-(${less})'`, '-movflags', '+faststart', part]); fs.renameSync(part, out); }
  finally { fs.rmSync(part, { force: true }); }
  return out;
});
ipcMain.handle('stick-sync', async (_, stick, drone, pts, at) => thread({ job: 'sticks', stick, drone, pts, at }, () => {}));
// Loudness peaks for the audio tracks in the timeline, 50 per second.
ipcMain.handle('wave', async (_, p) => {
  const b = await run(FF, ['-v', 'error', '-i', p, '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  const pcm = new Int16Array(b.buffer, b.byteOffset, b.length >> 1);
  const peaks = Array.from({ length: Math.ceil(pcm.length / 160) }, (_, i) => pcm.subarray(i * 160, i * 160 + 160).reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  const top = peaks.reduce((m, v) => Math.max(m, v), 1);
  return peaks.map(v => v / top);
});
// Some goggles record on one side only. Says which side carries the sound: 'L', 'R' or 'both'; mono counts as 'L'.
async function ear(p) {
  const j = JSON.parse(await run(FP, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels:format=duration', '-of', 'json', p])), n = j.streams?.[0]?.channels, dur = +j.format?.duration || 0;
  if (n !== 2) return n === 1 ? 'L' : 'both';
  const parts = await Promise.all((dur > 60 ? [.1, .35, .6, .85] : [0]).map(at => run(FF, ['-v', 'error', '-ss', String(dur * at), '-t', dur > 60 ? '12' : '60', '-i', p, '-vn', '-ar', '8000', '-ac', '2', '-f', 's16le', '-']).catch(() => Buffer.alloc(0))));
  let l = 0, r = 0;
  for (const b of parts) for (let i = 0; i + 3 < b.length; i += 4) { l += b.readInt16LE(i) ** 2; r += b.readInt16LE(i + 2) ** 2; }
  return l > r * 100 ? 'L' : r > l * 100 ? 'R' : 'both'; // 20 dB apart
}
ipcMain.handle('ear', (_, p) => ear(p));
/** How loud a file is in each of these parts ([from, to] in seconds). */
ipcMain.handle('loudness', async (_, p, side, parts) => {
  const from = Math.max(0, Math.min(...parts.map(x => x[0]))), to = Math.max(...parts.map(x => x[1])), pan = side === 'L' ? 'pan=mono|c0=FL+FC' : side === 'R' ? 'pan=mono|c0=FR' : 'pan=mono|c0=0.5*FL+0.5*FR+FC';
  const b = await run(FF, ['-v', 'error', '-ss', String(from), '-t', String(to - from), '-i', p, '-vn', '-af', `${pan},highpass=f=120,aresample=8000`, '-f', 's16le', '-']), pcm = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length - b.length % 2));
  return parts.map(([x, y]) => loudness(pcm.subarray(Math.round((x - from) * 8000), Math.round((y - from) * 8000))));
});
// Preview copies for formats the player cannot read (most goggle recordings). They are kept, so a video opens at once the next time.
const signals = path.join(app.getPath('userData'), 'signals'), previews = path.join(app.getPath('userData'), 'previews'), making = new Map();
app.whenReady().then(async () => {
  const { tidy } = require('./tidy'); tidy(previews); tidy(signals); tidy(repaired());
  for (const f of fs.readdirSync(os.tmpdir())) if (/^fpv-proxy-\d+-\d+\.mp4$/.test(f)) fs.rm(path.join(os.tmpdir(), f), () => {}); // left behind by versions before 1.3
}).catch(console.error);
async function preview(p, dur, out) {
  // Several pieces at the same time use the whole processor; the exact lengths keep every frame at its time.
  const n = dur > 20 ? Math.max(1, Math.min(6, Math.floor(os.cpus().length / 3))) : 1, len = Math.ceil(dur / n), part = i => `${out}.part${i}.mp4`, list = `${out}.part.txt`, sound = `${out}.part.m4a`, whole = `${out}.part.mp4`;
  try {
    const jobs = Array.from({ length: n }, (_, i) => run(FF, ['-v', 'error', '-y', '-ss', String(i * len), ...(i < n - 1 ? ['-t', String(len)] : []), '-i', p, '-an', '-vf', "scale=-2:'min(540,ih)'",
      '-fps_mode', 'passthrough', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-g', '30', '-pix_fmt', 'yuv420p', '-video_track_timescale', '90000', part(i)]));
    const tone = run(FF, ['-v', 'error', '-y', '-i', p, '-vn', '-c:a', 'aac', sound]).then(() => true, () => false); // no sound track
    await Promise.all(jobs);
    fs.writeFileSync(list, `ffconcat version 1.0\n${jobs.map((_, i) => `file '${path.basename(part(i))}'\n${i < n - 1 ? `duration ${len}\n` : ''}`).join('')}`);
    await run(FF, ['-v', 'error', '-y', '-i', list, ...(await tone ? ['-i', sound] : []), '-c', 'copy', whole]);
    fs.renameSync(whole, out);
  } finally { for (const f of [list, sound, whole, ...Array.from({ length: n }, (_, i) => part(i))]) fs.rmSync(f, { force: true }); }
}
// Which camera filmed this? A small network looks at a few moments (classify.js).
const classify = require('./classify'), net = require('./classify.json');
ipcMain.handle('kind', async (_, p, dur, w, h) => {
  // Pictures right at the key frames: going to an exact second would mean decoding everything since the last key frame.
  const size = classify.W * classify.H * 3, shots = await Promise.all(classify.moments(dur).map(t => run(FF, ['-v', 'error', '-threads', '1', '-noaccurate_seek', '-ss', String(t), '-i', p, '-map', '0:v:0', '-frames:v', '2', '-vf', `select=not(mod(n\\,3)),scale=${classify.W}:${classify.H}:flags=area,format=rgb24`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']).catch(() => null)));
  const frames = shots.filter(b => b?.length === size * 2).flatMap(b => [b.subarray(0, size), b.subarray(size)]);
  if (frames.length < 6) return null;
  return classify.predict(net, classify.features(frames, w, h));
});
// Small pictures along the timeline.
ipcMain.handle('strip', async (_, p, dur) => {
  const n = Math.max(6, Math.min(40, Math.round(dur / 4))), out = [], todo = Array.from({ length: n }, (_, i) => i);
  await Promise.all([0, 1, 2, 3].map(async () => { for (let i; (i = todo.shift()) !== undefined;) out[i] = await run(FF, ['-v', 'error', '-ss', String(dur * (i + .5) / n), '-i', p, '-frames:v', '1', '-an', '-vf', 'scale=-2:72', '-q:v', '6', '-f', 'mjpeg', '-']).then(b => b.length ? `data:image/jpeg;base64,${b.toString('base64')}` : null, () => null); }));
  return out.filter(Boolean);
});
ipcMain.handle('proxy', async (_, p, dur) => {
  const s = fs.statSync(p), out = path.join(previews, `${createHash('sha1').update(`${path.resolve(p)}|${s.size}|${s.mtimeMs}`).digest('hex').slice(0, 16)}.mp4`);
  fs.mkdirSync(previews, { recursive: true });
  if (fs.existsSync(out)) { const t = new Date(); fs.utimesSync(out, t, t); return out; }
  if (!making.has(out)) making.set(out, preview(p, dur, out).finally(() => making.delete(out)));
  await making.get(out);
  return out;
});
// The first picture, shown until the video itself is ready.
ipcMain.handle('still', async (_, p) => `data:image/jpeg;base64,${(await run(FF, ['-v', 'error', '-i', p, '-frames:v', '1', '-vf', "scale=-2:'min(540,ih)'", '-q:v', '4', '-f', 'mjpeg', '-'])).toString('base64')}`);

async function encoder(codec) {
  const h = codec === 'h265' ? 'hevc' : 'h264';
  for (const e of ['nvenc', 'qsv', 'amf', 'videotoolbox'].map(g => `${h}_${g}`)) {
    try { await run(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:d=0.1', '-c:v', e, '-f', 'null', '-']); return e; } catch {}
  }
  return codec === 'h265' ? 'libx265' : 'libx264';
}
let job;
require('./cleanup-main')(encoder, async () => require('./tidy').tidy);
{
  const folder = require('./folder-main'), at = (dir, f, model) => folder.target(dir, f.name, model, f.twin); let awake = null;
  ipcMain.handle('folder-pick', async () => (await dialog.showOpenDialog({ properties: ['openDirectory'] })).filePaths[0] || null);
  ipcMain.handle('folder-videos', (_, dir) => folder.videos(dir));
  ipcMain.handle('folder-there', (_, dir, list, model) => list.map(f => !!folder.copy(dir, f, model)));
  ipcMain.handle('folder-place', (_, dir) => folder.place(dir));
  ipcMain.handle('folder-show', (_, dir) => shell.openPath([folder.place(dir), path.join(dir, folder.OLD)].find(p => fs.existsSync(p)) || dir));
  const read = args => new Promise((ok, no) => execFile(FF, args, { encoding: 'buffer', maxBuffer: 1e8, windowsHide: true }, (e, out) => e ? no(e) : ok(out)));
  ipcMain.handle('folder-recorded', (_, file, dur) => folder.recorded(read, file, dur));
  ipcMain.handle('folder-signal', (_, file, dur) => folder.signal(read, file, dur));
  ipcMain.handle('folder-compare', (_, dir, list, model) => folder.compare(read, list.map(f => ({ ...f, clean: folder.copy(dir, f, model) })).filter(f => f.clean)));
  ipcMain.handle('folder-picture', (_, dir, name, data) => fs.promises.writeFile(path.join(folder.place(dir), name), data));
  ipcMain.handle('folder-awake', (_, on) => { if (awake !== null) powerSaveBlocker.stop(awake); awake = on ? powerSaveBlocker.start('prevent-app-suspension') : null; });
  // fresh: made for this folder, not for a project, so the picture without sound is not needed any more
  ipcMain.handle('folder-save', async (_, dir, f, model, { path: clean, fresh, from, to }) => { await folder.save({ clean, from, to, original: path.join(dir, f.name), out: at(dir, f, model), run: args => run(FF, args) }); if (fresh) for (const p of [clean, `${clean}.json`]) await fs.promises.rm(p, { force: true }).catch(() => {}); });
}
ipcMain.handle('cancel', () => { stopped = true; job?.kill('SIGKILL'); });
// Asked before the sponsor frames are rendered, so cancelling the dialog costs nothing.
ipcMain.handle('show-file', (_, p) => shell.showItemInFolder(p));
ipcMain.handle('instagram', () => shell.openExternal('https://www.instagram.com/'));
const store = projects(path.join(app.getPath('userData'), 'projects')), FILE = [{ name: 'Quad Sync project', extensions: ['quadsync'] }];
ipcMain.handle('projects', () => store.list());
ipcMain.handle('project-read', (_, file) => store.read(file));
ipcMain.handle('project-write', (_, p) => store.save(p));
ipcMain.on('project-write-now', (e, p) => { try { store.save(p); } catch (x) { console.error(x); } e.returnValue = null; }); // the window is closing
ipcMain.handle('project-remove', async (_, file) => { store.forget(file); if (store.own(file)) await shell.trashItem(file); });
ipcMain.handle('project-pick', async () => (await dialog.showOpenDialog({ properties: ['openFile'], filters: FILE })).filePaths[0] || null);
ipcMain.handle('project-target', async (_, name) => (await dialog.showSaveDialog({ defaultPath: `${name.replace(/[\\/:*?"<>|]/g, ' ')}.quadsync`, filters: FILE })).filePath || null);
ipcMain.handle('save-path', async (_, sources, type = 'mp4', name = 'fpv-edit') => {
  const { filePath } = await dialog.showSaveDialog({ defaultPath: `${name}.${type}`, filters: [{ name: type.toUpperCase(), extensions: [type] }] });
  if (filePath && sources.some(p => path.resolve(p) === path.resolve(filePath))) throw new Error('Choose a name different from your source videos.');
  return filePath || null;
});
// The music library: copies of the user's own files in the data folder. New audio files in the download folder are offered.
const musicDir = path.join(app.getPath('userData'), 'music'), AUDIO = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'], isAudio = f => AUDIO.includes(path.extname(f).slice(1).toLowerCase()), lengths = new Map();
const SITES = { youtube: 'https://www.youtube.com/audiolibrary', soundcloud: 'https://soundcloud.com/search/sounds?q=fpv&filter.license=to_share', pixabay: 'https://pixabay.com/music/' };
async function songLength(p) {
  const s = fs.statSync(p), key = `${p}|${s.size}|${s.mtimeMs}`;
  if (!lengths.has(key)) { const j = JSON.parse(await run(FP, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p])); if (!j.streams.some(x => x.codec_type === 'audio') || !(+j.format.duration > 0)) throw new Error('No sound'); lengths.set(key, +j.format.duration); }
  return lengths.get(key);
}
async function music() {
  fs.mkdirSync(musicDir, { recursive: true });
  const library = (await Promise.all(fs.readdirSync(musicDir).filter(isAudio).map(async f => { const p = path.join(musicDir, f); try { return { path: p, name: path.parse(f).name, dur: await songLength(p), size: fs.statSync(p).size }; } catch { return null; } }))).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  let fresh = [];
  try { const down = app.getPath('downloads'); fresh = fs.readdirSync(down).filter(isAudio).map(f => { const p = path.join(down, f), s = fs.statSync(p); return { path: p, name: path.parse(f).name, at: s.mtimeMs, size: s.size }; }).filter(f => Date.now() - f.at < 7 * 864e5 && !library.some(l => l.size === f.size)).sort((a, b) => b.at - a.at).slice(0, 5); } catch {} // no download folder
  return { library, fresh };
}
ipcMain.handle('music', async (_, action, arg) => {
  if (action === 'site') return SITES[arg] && shell.openExternal(SITES[arg]);
  if (action === 'exists') return fs.existsSync(arg);
  if (action === 'pick') return (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'], filters: [{ name: 'Music', extensions: AUDIO }] })).filePaths;
  if (action === 'add') {
    fs.mkdirSync(musicDir, { recursive: true }); const added = [], errors = [];
    for (const p of arg) try {
      if (!isAudio(p)) throw new Error('No audio file'); await songLength(p);
      const { name, ext } = path.parse(p), size = fs.statSync(p).size; let to = path.join(musicDir, name + ext);
      for (let n = 2; fs.existsSync(to) && fs.statSync(to).size !== size; n++) to = path.join(musicDir, `${name} (${n})${ext}`);
      if (!fs.existsSync(to)) await fs.promises.copyFile(p, to); added.push(to);
    } catch { errors.push(path.basename(p)); }
    return { added, errors, ...await music() };
  }
  if (action === 'remove' && path.dirname(path.resolve(arg)) === path.resolve(musicDir)) await shell.trashItem(arg);
  return music();
});
let stopped = false, unfinished = null;
app.on('will-quit', () => { job?.kill('SIGKILL'); if (unfinished) try { fs.rmSync(unfinished, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {} });
ipcMain.handle('export', async (ev, clips, o) => {
  stopped = false;
  for (const s of o.songs || []) if (!fs.existsSync(s.path)) throw new Error(`The song "${s.name}" is missing. Remove it or add it again.`);
  for (const c of [...clips.filter(c => c.audio), ...(o.songs || [])]) c.ear ??= await ear(c.path).catch(() => 'both');
  const filePath = o.out, folder = path.dirname(filePath), ext = path.extname(filePath);
  // The video grows in a hidden folder on the same drive and moves to its place in one step, so only the finished file ever shows up.
  const hidden = unfinished = fs.mkdtempSync(path.join(folder, '.quad-sync-')), part = path.join(hidden, `video${ext}`), graph = path.join(hidden, 'filter.txt');
  if (process.platform === 'win32') await run('attrib', ['+h', hidden]).catch(() => {});
  try {
    const enc = /\.(gif|mp3|webm)$/i.test(filePath) ? 'software' : await encoder(o.codec);
    if (stopped) throw new Error('Export cancelled.');
    const { args, dur } = exportArgs(clips, { ...o, encoder: enc, out: part });
    // Many scenes make a long filter, longer than a Windows command line may be.
    const at = args.indexOf('-filter_complex');
    if (args[at + 1].length > 6000) { fs.writeFileSync(graph, args[at + 1]); args.splice(at, 2, '-filter_complex_script', graph); }
    await new Promise((ok, no) => {
      let log = '';
      job = spawn(FF, args);
      job.stderr.on('data', d => {
        log = (log + d).slice(-800);
        const m = [...String(d).matchAll(/time=(\d+):(\d+):([\d.]+)/g)].at(-1);
        if (m && !ev.sender.isDestroyed()) ev.sender.send('progress', Math.min(1, (m[1] * 3600 + m[2] * 60 + +m[3]) / dur));
      });
      job.on('error', no);
      job.on('close', code => { job = null; code === 0 ? ok() : no(new Error(stopped || code === null ? 'Export cancelled.' : log)); });
    });
    // An older file with this name may be open in a player; then the new one gets a number.
    const { dir, name } = path.parse(filePath);
    for (let n = 1; ; n++) {
      const to = n === 1 ? filePath : path.join(dir, `${name} (${n})${ext}`);
      if (n > 1 && fs.existsSync(to)) continue;
      try { fs.renameSync(part, to); return to; } catch (e) { if (n > 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; }
    }
  } finally { unfinished = null; await fs.promises.rm(hidden, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}); }
});
