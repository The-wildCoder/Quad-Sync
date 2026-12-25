const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const { spawn, execFile } = require('child_process');
const path = require('path'), os = require('os');
const { features, motion, track, stickSync, exportArgs } = require('./core');
const { library, TYPES } = require('./library');
// Keep the data folder from before the rename, so the sponsor library is still there.
app.setPath('userData', path.join(app.getPath('appData'), 'fpv-multicam'));
app.setAppUserModelId('Quad Sync');
const bin = p => p.replace('app.asar', 'app.asar.unpacked');
const FF = bin(require('ffmpeg-static')), FP = bin(require('ffprobe-static').path);

const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { encoding: 'buffer', maxBuffer: 2 ** 29 },
  (e, out, err) => e ? no(new Error(String(err).slice(-600))) : ok(out)));

app.whenReady().then(() => {
  // Local files only; webSecurity off so Web Audio can read file:// media.
  const win = new BrowserWindow({ width: 1440, height: 900, backgroundColor: '#1b1e23', title: 'Quad Sync', icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false } });
  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());

// The installed app lives inside a read-only archive, so its logo folder is in the user's data folder.
const logoDir = path.join(app.isPackaged ? app.getPath('userData') : __dirname, 'sponsor-logos');
const sponsors = () => library(logoDir, path.join(app.getPath('userData'), 'sponsors'));
ipcMain.handle('open-logo-folder', () => { sponsors().list(); return shell.openPath(logoDir); });
ipcMain.handle('sponsors', (_, action, ...a) => sponsors()[action](...a));
ipcMain.handle('open-logos', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'],
  filters: [{ name: 'Logo (PNG, SVG, WebP)', extensions: TYPES.map(t => t.slice(1)) }] })).filePaths);

ipcMain.handle('open', async () => (await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'],
  filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'avi', 'mkv', 'm4v', 'webm', 'ts'] }] })).filePaths);
ipcMain.handle('probe', async (_, p) => {
  const j = JSON.parse(await run(FP, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p]));
  const v = j.streams.find(s => s.codec_type === 'video');
  if (!v) throw new Error('No video stream');
  const [n, d] = v.avg_frame_rate.split('/').map(Number);
  return { dur: +j.format.duration, w: v.width, h: v.height, fps: n / d || 30, audio: j.streams.some(s => s.codec_type === 'audio') };
});
ipcMain.handle('features', async (_, p) => {
  // first_pts=0 keeps audio aligned with the picture when the audio track starts late.
  const b = await run(FF, ['-v', 'error', '-i', p, '-t', '1800', '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  return features(new Int16Array(b.buffer, b.byteOffset, b.length >> 1));
});
ipcMain.handle('motion', async (_, p) => motion(await run(FF, ['-v', 'error', '-i', p, '-t', '900', '-an',
  '-vf', 'fps=25,crop=iw*0.8:ih*0.7,scale=64:36:flags=area,format=gray', '-f', 'rawvideo', '-'])));
ipcMain.handle('stick-sync', async (_, stick, drone, pts, at, sound = true) => {
  const grey = (p, vf) => run(FF, ['-v', 'error', '-i', p, '-t', '900', '-an', '-vf', vf, '-f', 'rawvideo', '-']);
  const sticks = track(await grey(stick, 'fps=25,scale=320:180,format=gray'), pts, Math.round(at * 25));
  const b = sound ? await run(FF, ['-v', 'error', '-i', drone, '-t', '900', '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']) : Buffer.alloc(0);
  const pcm = new Int16Array(b.buffer, b.byteOffset, b.length >> 1);
  const loud = Float32Array.from({ length: Math.floor(pcm.length / 320) }, (_, i) =>
    Math.log(100 + Math.sqrt(pcm.subarray(i * 320, i * 320 + 320).reduce((a, v) => a + v * v, 0) / 320)));
  const move = motion(await grey(drone, 'fps=25,crop=iw*0.8:ih*0.7,scale=64:36:flags=area,format=gray'));
  return stickSync(sticks, sound ? loud : new Float32Array(Math.floor(move[0].length / 4)), move);
});
// Loudness peaks for the audio tracks in the timeline, 50 per second.
ipcMain.handle('wave', async (_, p) => {
  const b = await run(FF, ['-v', 'error', '-i', p, '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  const pcm = new Int16Array(b.buffer, b.byteOffset, b.length >> 1);
  const peaks = Array.from({ length: Math.ceil(pcm.length / 160) }, (_, i) => pcm.subarray(i * 160, i * 160 + 160).reduce((m, v) => Math.max(m, Math.abs(v)), 0));
  const top = peaks.reduce((m, v) => Math.max(m, v), 1);
  return peaks.map(v => v / top);
});
let proxies = 0;
ipcMain.handle('proxy', async (_, p) => {
  const out = path.join(os.tmpdir(), `fpv-proxy-${process.pid}-${proxies++}.mp4`);
  await run(FF, ['-v', 'error', '-y', '-i', p, '-vf', 'scale=-2:540', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', out]);
  return out;
});

async function encoder(codec) {
  const h = codec === 'h265' ? 'hevc' : 'h264';
  for (const e of ['nvenc', 'qsv', 'amf', 'videotoolbox'].map(g => `${h}_${g}`)) {
    try { await run(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:d=0.1', '-c:v', e, '-f', 'null', '-']); return e; } catch {}
  }
  return codec === 'h265' ? 'libx265' : 'libx264';
}
let job;
ipcMain.handle('cancel', () => job && job.kill('SIGKILL'));
// Asked before the sponsor frames are rendered, so cancelling the dialog costs nothing.
ipcMain.handle('save-path', async (_, sources) => {
  const { filePath } = await dialog.showSaveDialog({ defaultPath: 'fpv-edit.mp4', filters: [{ name: 'MP4', extensions: ['mp4'] }] });
  if (filePath && sources.some(p => path.resolve(p) === path.resolve(filePath))) throw new Error('Choose a name different from your source videos.');
  return filePath || null;
});
ipcMain.handle('export', async (ev, clips, o) => {
  const filePath = o.out;
  const enc = await encoder(o.codec);
  const { args, dur } = exportArgs(clips, { ...o, encoder: enc, out: filePath });
  await new Promise((ok, no) => {
    let log = '';
    job = spawn(FF, args);
    job.stderr.on('data', d => {
      log = (log + d).slice(-800);
      const m = /time=(\d+):(\d+):([\d.]+)/.exec(d);
      if (m) ev.sender.send('progress', Math.min(1, (m[1] * 3600 + m[2] * 60 + +m[3]) / dur));
    });
    job.on('error', no);
    job.on('close', code => code === 0 ? ok() : no(new Error(code === null ? 'Export cancelled.' : log)));
  });
  return `${filePath} (${enc})`;
});
