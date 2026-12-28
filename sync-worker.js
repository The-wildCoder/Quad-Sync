// Reads one video or compares all of them, outside the main process.
const { parentPort, workerData: d } = require('worker_threads'), { spawn } = require('child_process');
const S = require('./sync'), { track } = require('./core');
const LIMIT = 1800, W = 96, H = 72, w = 48, h = 27, SIZE = W * (H + h);
const running = new Set();
parentPort.on('message', () => { running.forEach(p => p.kill()); process.exit(); });

function read(args, onData) {
  return new Promise((ok, no) => {
    const p = spawn(d.ffmpeg, ['-v', 'error', ...args, '-']); let log = '';
    running.add(p);
    p.stdout.on('data', onData); p.stderr.on('data', e => log = (log + e).slice(-600));
    p.on('error', no); p.on('close', code => { running.delete(p); code ? no(new Error(log || `FFmpeg ${code}`)) : ok(); });
  });
}
async function sound(path) {
  const parts = [];
  // first_pts=0 keeps audio aligned with the picture when the audio track starts late.
  await read(['-i', path, '-t', String(LIMIT), '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(S.RATE), '-f', 's16le'], c => parts.push(c));
  const b = Buffer.concat(parts), pcm = new Int16Array(b.length >> 1);
  for (let i = 0; i < pcm.length; i++) pcm[i] = b.readInt16LE(i * 2);
  let sum = 0, power = 0;
  for (const v of pcm) { sum += v; power += v * v; }
  // Goggle recorders without a microphone write a constant.
  return Math.sqrt(Math.max(0, power / pcm.length - (sum / pcm.length) ** 2)) > 3 ? pcm : null;
}
async function picture(path, dur, tell) {
  const mover = S.motionTracker(W, H), small = [];
  let rest = Buffer.alloc(0), n = 0;
  await read(['-i', path, '-t', String(LIMIT), '-an', '-vf',
    `fps=${S.FPS},scale=192:-2:flags=fast_bilinear,format=gray,split[x][y];[x]crop=iw*0.8:ih*0.8,scale=${W}:${H}:flags=area[a];[y]scale=${w}:${h}:flags=area,pad=${W}:${h}[b];[a][b]vstack`, '-f', 'rawvideo'], c => {
    rest = Buffer.concat([rest, c]);
    let o = 0;
    for (; rest.length - o >= SIZE; o += SIZE) {
      mover.push(rest.subarray(o, o + W * H));
      const s = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) s.set(rest.subarray(o + (H + y) * W, o + (H + y) * W + w), y * w);
      small.push(s);
      if (++n % 60 === 0) tell(Math.min(1, n / S.FPS / Math.min(dur, LIMIT)));
    }
    rest = rest.subarray(o);
  });
  const move = mover.done(), speed = move[0].map((v, i) => Math.hypot(v, move[1][i], move[2][i])).sort();
  // Real handcams stay below .003, drones on the bench and in the air above .03.
  const still = n > 60 && speed[Math.floor(n * .9)] < .012, frames = new Uint8Array(still ? n * w * h : 0);
  if (still) small.forEach((s, i) => frames.set(s, i * w * h));
  return { still, turns: still ? null : S.turns(move), hands: still ? S.hands(frames, w * h) : null };
}
const loose = c => c.role === 'DVR';

(async () => {
  if (d.job === 'read') {
    const c = d.clip, pcm = c.audio ? await sound(c.path).catch(() => null) : null;
    const seen = d.quick ? { still: false, turns: null, hands: null } : await picture(c.path, c.dur, p => parentPort.postMessage({ progress: p }));
    parentPort.postMessage({ dur: c.dur, loose: loose(c), pcm, sound: pcm && S.spectrum(pcm), ...seen });
  } else if (d.job === 'match') {
    const f = d.found, edges = [];
    for (let a = 0; a < f.length; a++) for (let b = a + 1; b < f.length; b++) edges.push({ a, b, ...S.match(f[a], f[b]) });
    parentPort.postMessage({ still: f.map(c => c.still), edges });
  } else {
    // A few minutes are plenty to find the offset and keep the memory use low.
    const parts = [], long = Math.max(300, Math.ceil(d.at) + 1);
    await read(['-i', d.stick, '-t', String(long), '-an', '-vf', `fps=${S.FPS},scale=480:270,format=gray`, '-f', 'rawvideo'], c => parts.push(c));
    const hands = S.sticks(track(Buffer.concat(parts), d.pts, Math.round(d.at * S.FPS)));
    const turns = (await picture(d.drone.path, d.drone.dur, () => {})).turns;
    parentPort.postMessage(turns ? S.match({ still: false, turns, dur: d.drone.dur, loose: loose(d.drone) }, { still: true, hands, dur: Math.min(long, hands[0].length / S.FPS) }) : { ok: false });
  }
  parentPort.close();
})().catch(e => { throw e; });
