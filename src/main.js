const { createHash } = require('crypto');
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const { spawn, execFile } = require('child_process');
const v8 = require('v8'), path = require('path'), fs = require('fs'), os = require('os');
const { Worker } = require('worker_threads');
const { exportArgs } = require('./core');
const { library, TYPES, PICTURES } = require('./library');
const { projects } = require('./projects-main'), { covers } = require('./finder'), { loudness } = require('./edit');
// Keep the data folder from before the rename, so the sponsor library is still there.
app.setPath('userData', path.join(app.getPath('appData'), 'fpv-multicam'));
app.setAppUserModelId('Quad Sync');
require('./flight-main');
const bin = p => p.replace('app.asar', 'app.asar.unpacked');
const FF = bin(require('ffmpeg-static')), FP = bin(require('ffprobe-static').path);

const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { encoding: 'buffer', maxBuffer: 2 ** 29 },
  (e, out, err) => e ? no(new Error(String(err).slice(-600))) : ok(out)));

app.whenReady().then(() => {
  // Local files only; webSecurity off so Web Audio can read file:// media.
  const win = new BrowserWindow({ width: 1440, height: 900, backgroundColor: '#1b1e23', title: 'Quad Sync', icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false } });
  win.setMenuBarVisibility(false);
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
    const r = await (await fetch(`https://api.github.com/repos/${REPO}/releases/latest`)).json(), version = r.tag_name?.replace(/^v/, '');
    const file = r.assets?.find(a => a.name.endsWith(`mac-${process.arch}.dmg`));
    if (version && file && newer(version, app.getVersion())) { update = async () => { await shell.openExternal(file.browser_download_url); return 'browser'; }; tell(version); }
    return;
  }
  const { autoUpdater, CancellationToken } = require('electron-updater');
  autoUpdater.autoDownload = false; // the window asks first and then shows how far it is
  autoUpdater.on('error', () => {}); // offline, or the release is still being built
  autoUpdater.on('update-available', i => {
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
  });
  await autoUpdater.checkForUpdates();
}
app.whenReady().then(() => {
  const win = BrowserWindow.getAllWindows()[0];
  if (app.isPackaged) win.webContents.once('did-finish-load', () => checkUpdate(v => win.isDestroyed() || win.webContents.send('update-ready', v)).catch(() => {}));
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
  filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'avi', 'mkv', 'm4v', 'webm', 'ts'] }] })).filePaths);
ipcMain.handle('probe', async (_, p) => {
  const j = JSON.parse(await run(FP, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p]));
  const v = j.streams.find(s => s.codec_type === 'video');
  if (!v) throw new Error('No video stream');
  const [n, d] = v.avg_frame_rate.split('/').map(Number);
  // Recording time by the camera's own clock. Most cameras store local time; the file date is made comparable.
  const made = Date.parse(j.format.tags?.creation_time), saved = fs.statSync(p).mtimeMs - j.format.duration * 1e3;
  // Goggle recorders have no clock and write 1979.
  const start = made > Date.UTC(2010, 0) ? made : saved < Date.UTC(2010, 0) ? null : saved - new Date(saved).getTimezoneOffset() * 6e4;
  return { start, dur: +j.format.duration, w: v.width, h: v.height, fps: n / d || 30, audio: j.streams.some(s => s.codec_type === 'audio') };
});
// Synchronization is heavy, so every video gets its own thread; the comparison runs in one more.
const syncJobs = new Set();
const thread = (data, tell) => new Promise((ok, no) => {
  const w = new Worker(path.join(__dirname, 'sync-worker.js'), { workerData: { ...data, ffmpeg: FF } });
  syncJobs.add(w);
  w.on('message', m => m.progress === undefined ? ok(m) : tell(m.progress));
  w.on('error', no); w.on('exit', () => { syncJobs.delete(w); no(new Error('Synchronization stopped.')); });
});
app.on('will-quit', () => syncJobs.forEach(w => w.postMessage('stop')));
// list = [{ path, name, dur, audio, role }]. Returns what the pictures are (still) and all pair results.
ipcMain.handle('sync', async (ev, list) => {
  const found = [], open = list.map((c, i) => i), share = list.map(() => 0);
  const tell = text => ev.sender.isDestroyed() || ev.sender.send('sync-progress', text);
  const next = async () => {
    for (let i; (i = open.shift()) !== undefined;) found[i] = await thread({ job: 'read', clip: { ...list[i], silent: !list[i].audio } }, p => {
      share[i] = p; tell(`Analyzing sound and movement: ${Math.round(share.reduce((a, v) => a + v, 0) / list.length * 100)}%`);
    }).catch(() => ({ dur: list[i].dur })); // an unreadable video must not stop the others
  };
  await Promise.all([next(), next(), next()]);
  tell('Matching the recordings…');
  return thread({ job: 'match', found }, tell);
});
// Compares many recordings with one drone video, the most likely ones by their clock first. Answers { still, edge } per recording.
let seeking = null;
ipcMain.handle('find-stop', () => { if (seeking) seeking.stop = true; syncJobs.forEach(w => w.postMessage('stop')); });
ipcMain.handle('find', async (ev, ref, list) => {
  const my = seeking = { stop: false }, answers = list.map(() => ({})), open = list.map((c, i) => i);
  const tell = (i, value) => ev.sender.isDestroyed() || ev.sender.send('find-progress', i, value);
  const model = c => [c.role, c.name.replace(/\d.*/, ''), c.w, c.h, Math.round(c.fps)].join(); // the same camera names and films alike
  // Goggle recordings have no useful sound, so only their picture counts. What was seen is kept: the next search is much faster.
  const read = async (clip, i, quick) => {
    if (clip.role !== 'DVR' && ref.role !== 'DVR') return thread({ job: 'read', clip: { ...clip, silent: !clip.audio }, quick }, p => tell(i, p));
    const s = fs.statSync(clip.path), file = path.join(signals, createHash('sha1').update(`2|${path.resolve(clip.path)}|${s.size}|${s.mtimeMs}`).digest('hex').slice(0, 16));
    try { const c = v8.deserialize(fs.readFileSync(file)); const t = new Date(); fs.utimesSync(file, t, t); return { ...c, loose: clip.role === 'DVR' && !c.still }; } catch {}
    const c = await thread({ job: 'read', clip: { ...clip, audio: false, silent: !clip.audio } }, p => tell(i, p));
    fs.mkdirSync(signals, { recursive: true }); fs.writeFileSync(`${file}.part`, v8.serialize(c)); fs.renameSync(`${file}.part`, file);
    return c;
  };
  const check = async (a, b) => (await thread({ job: 'match', found: [a, b] }, () => {}));
  const lanes = Array.from({ length: Math.max(2, Math.min(8, Math.floor(os.cpus().length / 3))) });
  const each = async job => { const todo = [...open]; await Promise.all(lanes.map(async () => { for (let i; !my.stop && (i = todo.shift()) !== undefined;) await job(i).catch(() => {}); })); }; // unreadable or stopped: counts as not checked
  const watching = read(ref, -1).catch(e => { if (my.stop) return null; throw e; });
  watching.catch(() => {});
  // Sound alone takes seconds. Often it already names the clip, and only that one has to be watched too.
  const ear = ref.audio && ref.role !== 'DVR' ? await read(ref, -1, true).catch(() => null) : null;
  if (ear?.pcm) await each(async i => {
    if (!list[i].audio || list[i].role === 'DVR') return;
    const m = await check(ear, await read(list[i], i, true));
    if (m.edges[0].ok) answers[i] = { still: false, edge: m.edges[0], cut: m.cut };
  });
  const drone = await watching, heard = new Set(open.filter(i => answers[i].edge)); // full: camera that needs no more watching, because its clip covers the whole drone video or its sound clearly works
  let full = null;
  const watch = async i => {
    if (full === model(list[i]) && !heard.has(i)) { answers[i] = { skipped: true }; return tell(i, 1); }
    const c = await read(list[i], i);
    tell(i, null);
    const m = await check(drone, c);
    answers[i] = { still: m.still[1], cut: m.cut, edge: m.edges[0].ok || !heard.has(i) ? m.edges[0] : answers[i].edge };
    if ((m.still[1] || list[i].role === 'DVR') && (covers(ref, { ...list[i], ...answers[i] }) || heard.has(i) && answers[i].edge.strength >= 3)) full = model(list[i]);
  };
  if (drone) { const rest = open.filter(i => !heard.has(i)); open.splice(0, open.length, ...heard); await each(watch); open.splice(0, open.length, ...rest); await each(watch); }
  if (seeking === my) seeking = null;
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
  const size = classify.W * classify.H * 3, shots = await Promise.all(classify.moments(dur).map(t => run(FF, ['-v', 'error', '-ss', String(t), '-i', p, '-frames:v', '2', '-an', '-vf', `fps=5,scale=${classify.W}:${classify.H}:flags=area,format=rgb24`, '-f', 'rawvideo', '-']).catch(() => null)));
  const frames = shots.filter(b => b?.length === size * 2).flatMap(b => [b.subarray(0, size), b.subarray(size)]);
  if (frames.length < 6) return null;
  const chance = classify.predict(net, classify.features(frames, w, h)), i = chance.indexOf(Math.max(...chance));
  return { name: classify.KINDS[i], sure: chance[i] };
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
ipcMain.handle('save-path', async (_, sources, type = 'mp4') => {
  const { filePath } = await dialog.showSaveDialog({ defaultPath: `fpv-edit.${type}`, filters: [{ name: type.toUpperCase(), extensions: [type] }] });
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
