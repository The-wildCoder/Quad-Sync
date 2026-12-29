// FFmpeg/FFprobe: Metadaten lesen, Graustufenbilder streamen, exportieren.
import { spawn as start } from 'node:child_process';
import { isMainThread, parentPort } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = name => {
  const given = process.env[`${name.toUpperCase()}_PATH`]; // Quad Sync bringt eigenes FFmpeg mit
  if (given) return given;
  const local = path.join(root, 'tools', process.platform === 'win32' ? `${name}.exe` : name);
  return existsSync(local) ? local : name;
};
// FFmpeg nicht weiterlaufen lassen, wenn das Programm geschlossen wird. In einem Worker meldet sich der
// Prozess beim Server, denn ein beendeter Worker räumt seine Kindprozesse nicht auf.
const running = new Set();
if (isMainThread) process.on('exit', () => running.forEach(c => c.kill()));
const spawn = (...a) => {
  const c = start(...a);
  running.add(c); if (!isMainThread && c.pid) parentPort?.postMessage({ pid: c.pid });
  c.on('close', () => { running.delete(c); if (!isMainThread && c.pid) parentPort?.postMessage({ pid: c.pid, gone: true }); });
  return c;
};

export const FFMPEG = tool('ffmpeg');
const FFPROBE = tool('ffprobe');

export function run(command, args, onText, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], signal });
    const out = [];
    let err = '';
    child.stdout.on('data', x => { out.push(x); onText?.(String(x)); });
    child.stderr.on('data', x => { err = (err + x).slice(-4000); });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(err.trim() || `Prozess endete mit ${code}`)));
  });
}
const ffmpeg = (args, meta, onProgress, signal) => run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-y', ...args], text => {
  const m = [...text.matchAll(/out_time_ms=(\d+)/g)].at(-1); // trotz des Namens Mikrosekunden
  if (m) onProgress?.(Math.min(.99, m[1] / 1e6 / meta.duration));
}, signal);

/** FFmpeg-Meldung in einen verständlichen Satz übersetzen. */
export function explain(e) {
  const t = String(e?.message ?? e);
  if (/^(Type|Reference|Range|Syntax)Error$/.test(e?.name)) return 'Interner Fehler bei der Berechnung. Bitte noch einmal versuchen.';
  if (/No space left|ENOSPC/i.test(t)) return 'Zu wenig freier Speicherplatz.';
  if (/moov atom not found/i.test(t)) return 'Die Datei ist kein Video oder unvollständig, zum Beispiel nach einer abgebrochenen Aufnahme oder Kopie.';
  if (/decoder .*not found|could not find codec|no decoder|unknown codec|not currently supported/i.test(t)) return 'Dieses Videoformat kann das Programm nicht lesen. Bitte das Video vorher als H.264 speichern.';
  if (/^[A-ZÄÖÜ][^\n]*\.$/.test(t)) return t; // eigene Meldung, schon ein ganzer Satz
  return `Das Video ist beschädigt oder nicht lesbar (${t.split('\n').at(-1).slice(0, 160)}).`;
}

const X264 = ['-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-vsync', '0'];
const even = v => Math.max(2, Math.round(v / 2) * 2);

export async function probe(file) {
  let data;
  try {
    data = JSON.parse(await run(FFPROBE, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]));
  } catch (e) {
    throw new Error(/moov atom/i.test(e.message) ? explain(e) : 'Die Datei ist kein lesbares Video.');
  }
  const format = data.format?.format_name ?? '', v = data.streams?.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (/image2|_pipe$|^tty$/.test(format)) throw new Error('Die Datei ist ein Bild oder Text, kein Video.');
  if (!v) throw new Error('Die Datei enthält keine Videospur.');
  if (!v.codec_name || v.codec_name === 'unknown' || !(v.width > 0)) throw new Error(`Das Videoformat${v.codec_tag_string && !v.codec_tag_string.startsWith('[') ? ` (${v.codec_tag_string})` : ''} kann das Programm nicht lesen. Bitte das Video vorher als H.264 speichern.`);
  let duration = Number(v.duration) || Number(data.format?.duration);
  if (!(duration > 0)) { // z. B. abgebrochene MKV/WebM-Aufnahme ohne Dauerangabe: letztes Paket zählt
    const pts = String(await run(FFPROBE, ['-v', 'error', '-select_streams', String(v.index), '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file]).catch(() => '')).split(/\s+/).map(parseFloat).filter(Number.isFinite);
    duration = pts.length > 1 ? pts.reduce((a, b) => Math.max(a, b)) - pts.reduce((a, b) => Math.min(a, b)) : 0;
  }
  if (!(duration > 0)) throw new Error('Die Videodauer ist nicht lesbar.');
  const rate = s => { const [a, b] = String(s).split('/').map(Number); return b ? a / b : 0; };
  // Drehung im Container: ffmpeg dreht beim Dekodieren automatisch, Maße hier anpassen.
  const rot = Number(v.tags?.rotate ?? v.side_data_list?.find(s => s.rotation !== undefined)?.rotation ?? 0);
  const turned = Math.abs(rot) % 180 === 90, sar = String(v.sample_aspect_ratio ?? '').split(':').map(Number);
  const square = sar[0] > 0 && sar[1] > 0 ? sar[0] / sar[1] : 1, width = Math.round(v.width * square);
  const h264 = v.codec_name === 'h264' && /^yuvj?420p$/.test(v.pix_fmt), audio = data.streams.filter(s => s.codec_type === 'audio');
  // Beginnt das Bild später als die Datei (Ton zuerst), wird es auf null gezogen: alle Zeiten zählen ab dem ersten Bild.
  const offset = (Number(v.start_time) || 0) - (Number(data.format?.start_time) || 0);
  return {
    duration, width: turned ? v.height : width, height: turned ? width : v.height, codec: v.codec_name, offset,
    h264, // sonst entsteht der Export aus der abspielbaren Kopie
    browserVideo: h264 && /mp4/.test(format) && Math.abs(offset) < .005 && audio.every(s => /^(aac|mp3)$/.test(s.codec_name)),
    interlaced: /^(tt|bb|tb|bt)$/.test(v.field_order ?? ''), hdr: /smpte2084|arib-std-b67/.test(v.color_transfer ?? ''),
    fps: rate(v.avg_frame_rate), variableFrameRate: Math.abs(rate(v.avg_frame_rate) - rate(v.r_frame_rate)) > 0.01,
    hasAudio: audio.length > 0,
  };
}

/**
 * Ruft onFrame(gray, t) je Bild auf. t ist der Präsentationszeitstempel aus dem Decoder,
 * gezählt ab dem ersten Bild,
 * daher stimmt die Zeitbasis auch bei variabler Bildrate. Liefert onFrame ein Promise, wartet der
 * Decoder darauf (Rückstau statt wachsendem Speicher). minGap überspringt Bilder, die dichter als
 * so viele Sekunden folgen (1 ms Spielraum für gerundete Zeitstempel), schon vor dem Verkleinern.
 */
export function streamGray(file, { w, h }, onFrame, { fps, minGap } = {}) {
  return new Promise((resolve, reject) => {
    const vf = [fps ? `fps=${fps}` : null, minGap ? `select='isnan(prev_selected_t)+gte(t-prev_selected_t,${minGap - .001})'` : null, `scale=${w}:${h}:flags=area`, 'format=gray', 'setpts=PTS-STARTPTS', 'showinfo'].filter(Boolean).join(',');
    const child = spawn(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', vf, '-vsync', '0', '-f', 'rawvideo', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const size = w * h, frames = [], times = [];
    let cur = Buffer.allocUnsafe(size), fill = 0, tail = '', base = 0, count = 0, log = '', failed = null, closed = null, running = false;
    const finish = () => {
      if (failed) reject(failed);
      else if (closed !== 0 && !count) reject(new Error(log.trim() || 'Video konnte nicht dekodiert werden.'));
      else resolve(count);
    };
    const drain = async () => {
      if (running || failed) return;
      running = true;
      try {
        while (frames.length && times.length) {
          // Ein kompletter Frame kann vor seiner Logzeile ankommen; Rückstau begrenzen.
          if (frames.length > 12) child.stdout.pause(); else child.stdout.resume();
          const wait = onFrame(frames.shift(), times.shift(), count++);
          if (wait) await wait;
        }
        child.stdout.resume();
      } catch (e) { failed = e; child.kill(); }
      running = false;
      if (closed !== null) finish();
    };
    child.stdout.on('data', chunk => {
      let o = 0;
      while (o < chunk.length) {
        const n = Math.min(size - fill, chunk.length - o);
        chunk.copy(cur, fill, o, o + n);
        fill += n; o += n;
        if (fill === size) { frames.push(cur); cur = Buffer.allocUnsafe(size); fill = 0; }
      }
      drain();
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => {
      const lines = (tail + chunk).split(/\r?\n/);
      tail = lines.pop();
      for (const l of lines) {
        const tb = /config in time_base: (\d+)\/(\d+)/.exec(l), m = /\bpts:\s*(-?\d+)\s+pts_time:/.exec(l);
        // pts_time hat nur 6 Stellen und wird nach 1000 s zu grob
        if (tb) base = tb[1] / tb[2]; else if (m) times.push(m[1] * base); else log = (log + l + '\n').slice(-1500);
      }
      drain();
    });
    child.on('error', reject);
    child.on('close', code => {
      closed = code;
      if (running) return; // drain schließt ab, sobald der letzte Frame fertig ist
      if (failed) finish(); else drain();
    });
  });
}

const shifted = meta => Math.abs(meta?.offset ?? 0) > .0005 ? ['-itsoffset', String(-meta.offset)] : [];

/** Setzt den Ton unter das unveränderte Bild (H.264). */
export async function exportMp4(video, wav, output, meta) {
  const temp = `${output}.part.mp4`;
  const args = codec => ['-hide_banner', '-loglevel', 'error', '-y', ...shifted(meta), '-i', video, '-i', wav, '-map', '0:v:0', '-map', '1:a:0',
    ...codec, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', temp];
  let mode = 'copy';
  try {
    try { await run(FFMPEG, args(['-c:v', 'copy'])); } catch (e) {
      if (/No space left/i.test(e.message)) throw e;
      mode = 'x264-crf18';
      await run(FFMPEG, args([...X264, '-bf', '0', '-enc_time_base', '-1']));
    }
    await rename(temp, output);
  } finally { await rm(temp, { force: true }); }
  return mode;
}

/**
 * Bildspur als MP4, die jeder Player abspielt (ohne Ton). H.264 wird nur umgepackt, alles andere
 * (z. B. MJPEG aus Analogbrillen) einmal in hoher Qualität kodiert. Zeitstempel bleiben erhalten.
 */
export async function makePlayable(input, output, meta, onProgress, signal) {
  const temp = `${output}.part.mp4`;
  const convert = (before, codec) => ffmpeg([...before, '-i', input, '-map', '0:v:0', '-an', '-sn', '-dn', ...codec, '-movflags', '+faststart', temp], meta, onProgress, signal);
  const encode = hdr => convert([], ['-vf', [
    'setpts=PTS-STARTPTS', meta.interlaced ? 'yadif' : null,
    // HDR (HLG/PQ) auf normalen Kontrast bringen, sonst wirkt das Bild flau
    hdr ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv' : null,
    `scale=${even(meta.width)}:${even(meta.height)}`, 'setsar=1'].filter(Boolean).join(','),
    // Ohne B-Bilder: sonst schneidet die MP4-Editliste bei variabler Bildrate die letzten Bilder ab
    ...X264, '-bf', '0', '-enc_time_base', '-1']);
  try {
    let done = false;
    if (meta.h264) done = await convert(shifted(meta), ['-c:v', 'copy']).then(() => true, e => { if (signal?.aborted) throw e; return false; });
    if (!done && meta.hdr) done = await encode(true).then(() => true, e => { if (signal?.aborted) throw e; return false; });
    if (!done) await encode(false);
    await rename(temp, output);
  } finally { await rm(temp, { force: true }); }
}

/** Kleines Vorschaubild aus dem ersten Fünftel, ersatzweise vom Anfang. */
export async function makeThumb(input, output, meta) {
  const w = 320, h = even(w * meta.height / meta.width);
  for (const at of [Math.min(5, meta.duration * .2), 0]) {
    await run(FFMPEG, ['-v', 'error', '-y', '-ss', String(at), '-i', input, '-map', '0:v:0', '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-q:v', '4', output]).catch(() => {});
    if (existsSync(output)) return;
  }
  throw new Error('Kein Vorschaubild lesbar.');
}

const SHAPES = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080] };
/** Ausschnitt oder Hochformat aus dem fertigen MP4. Liefert, ob das Bild neu kodiert wurde. */
export async function exportClip(video, wav, output, { from = 0, to, aspect = 'original', fit = 'crop', kind = 'mp4' }, meta, onProgress, signal) {
  const temp = `${output}.part.${kind}`, length = to - from, cut = ['-ss', String(from)], size = SHAPES[aspect];
  const fade = `afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, length - .01).toFixed(4)}:d=0.01`; // kein Knacken an der Schnittkante
  // Kopieren ist nur am Dateianfang bildgenau; sonst müsste der Schnitt auf ein Schlüsselbild fallen
  const copy = kind === 'mp4' && !size && from < .001;
  let picture = copy ? ['-c:v', 'copy'] : X264;
  if (size) {
    const [w, h] = size, cover = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1`;
    picture = [...X264, '-filter_complex', fit === 'crop' ? `[0:v]${cover}[v]`
      : `[0:v]split[a][b];[a]scale=${w / 4}:${even(h / 4)}:force_original_aspect_ratio=increase,crop=${w / 4}:${even(h / 4)},boxblur=8:2,scale=${w}:${h},eq=brightness=-.12[bg];[b]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`];
  }
  const args = kind === 'wav' ? [...cut, '-i', wav, '-t', String(length), '-af', fade, '-c:a', 'pcm_s16le', temp]
    : [...cut, '-i', video, ...cut, '-i', wav, '-t', String(length), ...picture, '-map', size ? '[v]' : '0:v:0', '-map', '1:a:0', '-af', fade, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', temp];
  try { await ffmpeg(args, { duration: length }, onProgress, signal); await rename(temp, output); } finally { await rm(temp, { force: true }); }
  return kind === 'mp4' && !copy;
}
