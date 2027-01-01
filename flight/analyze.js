// Videoanalyse: OSD-Lage suchen, dann in einem Durchlauf OSD und Bewegung je Bild erfassen.
import { probe, streamGray } from '../web-flight.js';
import os from '../web-flight.js';
import { Worker } from '../web-flight.js';
import { locate, decode, regionOf } from './osd.js';
import { activeRect, createMotion, cleanMotion } from './motion.js';

/** Analysegröße: kürzere Seite höchstens 540 Punkte (Hochkant-Reels behalten so eine lesbare Schrift), gerade Maße. */
export function analysisSize({ width, height }) {
  const s = Math.min(1, 540 / Math.min(width, height), 1280 / Math.max(width, height));
  return { w: Math.max(2, Math.round(width * s / 2) * 2), h: Math.max(2, Math.round(height * s / 2) * 2) };
}

/** Verteilt die Bildauswertung auf mehrere Threads. push() liefert ein Promise, wenn der Rückstau zu groß wird. */
function framePool(data) {
  const out = [], size = Math.min(6, Math.max(1, os.availableParallelism() - 3));
  let open = 0, wake = null, error = null;
  const step = () => { wake?.(); wake = null; };
  const threads = Array.from({ length: size }, () => {
    const t = new Worker(new URL('./osdworker.js', import.meta.url), { workerData: data });
    t.on('message', m => { out[m.i] = m; open--; step(); });
    t.on('error', e => { error = e; step(); });
    return t;
  });
  const until = async limit => { while (open > limit && !error) await new Promise(r => { wake = r; }); if (error) throw error; };
  return {
    out, close: () => threads.forEach(t => t.terminate()), done: () => until(0),
    push(task) { open++; threads[task.i % size].postMessage(task); if (open > size * 4) return until(size * 2); },
  };
}

/** boxes: vom Nutzer markierte Zahlenbereiche, relativ 0..1 zum Bild: {current:{x,y,w,h}, …}. */
export async function analyze(file, { boxes = {} } = {}, progress = () => {}) {
  const meta = await probe(file), { w, h } = analysisSize(meta), samples = [];
  progress('OSD suchen', 0);
  await streamGray(file, { w, h }, f => samples.push(f), { fps: Math.min(4, 60 / meta.duration) });
  if (!samples.length) throw new Error('Das Video enthält keine lesbaren Bilder.');
  const px = Object.fromEntries(Object.entries(boxes).filter(([, b]) => b).map(([k, b]) => [k, { x: b.x * w, y: b.y * h, w: b.w * w, h: b.h * h }]));
  const fields = locate(samples, w, h, px), rect = activeRect(samples, w, h), { shrink } = createMotion(rect, w);
  const pool = framePool({ w, h, fields, rect });
  let last = -Infinity, count = 0, prev = null;
  try {
    await streamGray(file, { w, h }, (img, t) => {
      if (t <= last + 1 / 45) return; // defekte Zeitstempel; über 45 B/s bringt nichts, das OSD wechselt mit ~12 Hz
      const small = shrink(img), wait = pool.push({ i: count++, img, a: prev, b: small, t, dt: t - last });
      last = t; prev = small;
      if (count % 12 === 0) progress('Bilder auswerten', Math.min(1, t / meta.duration));
      return wait;
    }, { minGap: 1 / 45 });
    await pool.done();
  } finally { pool.close(); }
  const limits = { current: { max: 400 }, voltage: { min: 2.5, max: 36 }, voltage2: { min: 2.5, max: 36 }, timer: {}, throttle: { max: 100 } };
  const osd = {}, info = {}, motion = pool.out.map(o => o.motion), cellsOf = k => pool.out.map(o => ({ t: o.motion.t, cells: o.cells[k] }));
  for (const k in fields) {
    osd[k] = decode(cellsOf(k), k, { ...limits[k], pack: k === 'voltage' && fields.voltage2 ? cellsOf('voltage2') : null });
    const r = regionOf(fields[k]);
    info[k] = {
      region: { x: r.x / w, y: r.y / h, w: r.w / w, h: r.h / h }, unit: { current: 'A', voltage: 'V', voltage2: 'V', timer: 's', throttle: '%' }[k],
      coverage: osd[k].filter(x => x.value !== null).length / osd[k].length, match: fields[k].score,
    };
  }
  return { meta, duration: Math.max(meta.duration, last), osd, fields: info, motion: cleanMotion(motion, pool.out.map(o => o.rough)) };
}
