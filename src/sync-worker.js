// Reads one video or compares all of them, outside the main process.
const { parentPort, workerData: d } = require('worker_threads'), { spawn } = require('child_process');
const S = require('./sync'), { track } = require('./core');
const LIMIT = 1800, W = 96, H = 72, w = 48, h = 27, SIZE = W * (H + h);
const running = new Set();
parentPort.on('message', () => { running.forEach(p => p.kill()); process.exit(); });

function read(args, onData) {
  return new Promise((ok, no) => {
    const p = spawn(d.ffmpeg, ['-v', 'error', ...args, '-'], { windowsHide: true }); let log = '';
    running.add(p);
    p.stdout.on('data', onData); p.stderr.on('data', e => log = (log + e).slice(-600));
    p.on('error', no); p.on('close', code => { running.delete(p); code ? no(new Error(log || `FFmpeg ${code}`)) : ok(); });
  });
}
async function sound(path) {
  const parts = [];
  // first_pts=0 keeps audio aligned with the picture when the audio track starts late.
  await read(['-i', path, '-t', String(LIMIT), '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(S.RATE), '-f', 's16le'], c => parts.push(c)).catch(e => { if (parts.reduce((n, p) => n + p.length, 0) < 6 * S.RATE) throw e; });
  const b = Buffer.concat(parts), pcm = new Int16Array(b.length >> 1);
  for (let i = 0; i < pcm.length; i++) pcm[i] = b.readInt16LE(i * 2);
  let sum = 0, power = 0;
  for (const v of pcm) { sum += v; power += v * v; }
  // Goggle recorders without a microphone write a constant.
  return Math.sqrt(Math.max(0, power / pcm.length - (sum / pcm.length) ** 2)) > 3 ? pcm : null;
}
// hw: let the graphics card decode (the pictures are the same); without a usable one FFmpeg takes the processor by itself.
async function picture(path, dur, tell, hw) {
  const mover = S.motionTracker(W, H), small = [];
  let rest = Buffer.alloc(0), n = 0;
  await read([...hw ? ['-hwaccel', 'auto', '-threads', '1'] : d.threads ? ['-threads', String(d.threads)] : [], '-i', path, '-t', String(LIMIT), '-an', '-vf',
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
  }).catch(e => { if (n < 3 * S.FPS) throw e; }); // a damaged end: what came before it counts
  const move = mover.done(), speed = move[0].map((v, i) => Math.hypot(v, move[1][i], move[2][i])).sort();
  // Handcams over the radio stay below .003, drones on the bench and in the air above .03. A worn camera also gets carried around
  // before and after the flight; it differs from a drone waiting on the ground by never being perfectly still.
  const part = q => speed[Math.floor(n * q)], still = n > 60 && (part(.9) < .012 || part(.9) < .03 && part(.75) < .008 && part(.5) > .001), frames = new Uint8Array(still ? n * w * h : 0);
  if (still) small.forEach((s, i) => frames.set(s, i * w * h));
  // A camera on the chest or head sways a little with the arms, which helps the hands.
  return { still, turns: still ? null : S.turns(move), hands: still ? [...S.hands(frames, w * h), ...S.turns(move)] : null, start: still ? S.grab(frames, w * h) : S.takeoff(move) };
}
/** Jumps in the clock of a recording without sound: [{ at, len }] in seconds. With sound the clock can be trusted. */
async function jumps(path) {
  let log = ''; await read(['-i', path, '-map', '0:v:0', '-c', 'copy', '-f', 'framecrc'], c => log += c);
  const [n, d] = (log.match(/#tb 0: (\d+)\/(\d+)/) || [0, 1, 1]).slice(1).map(Number), t = log.split('\n').filter(l => /^0,/.test(l)).map(l => +l.split(',')[1] * n / d);
  const steps = t.slice(1).map((v, i) => v - t[i]), usual = [...steps].sort((a, b) => a - b)[steps.length >> 1];
  const found = steps.flatMap((v, i) => v > Math.max(.1, 4 * usual) ? [{ at: t[i + 1], len: v - usual }] : []);
  return found.length <= 3 && found.every(g => g.len < 5) ? found : []; // more than that is a camera that films whenever it likes
}
const loose = c => c.role === 'DVR';

(async () => {
  if (d.job === 'read') {
    const c = d.clip, file = c.file || c.path, pcm = c.audio ? await sound(file).catch(() => null) : null, tell = p => parentPort.postMessage({ progress: p });
    // Without a picture the sound may still do. Match clips has to know that a video cannot be read.
    const seen = d.quick || c.sound ? { still: false, turns: null, hands: null } : await picture(file, c.dur, tell, d.hw).catch(e => { if (d.hw) return picture(file, c.dur, tell); throw e; }).catch(e => { if (!d.sync || !pcm) throw e; return { still: false, turns: null, hands: null, start: null }; });
    if (seen.still) seen.start = (pcm && S.motorStart(pcm)) ?? (seen.start === null ? null : seen.start + 1); // hands on the sticks, a moment later it flies
    parentPort.postMessage({ dur: c.dur, loose: loose(c) && !seen.still, pcm, sound: pcm && S.spectrum(pcm), gaps: c.silent && !d.quick ? await jumps(c.path).catch(() => []) : [], ...seen });
  } else if (d.job === 'match') {
    const pairs = f => f.flatMap((_, a) => f.slice(a + 1).map((_, k) => ({ a, b: a + 1 + k, ...(d.quick ? S.judge : S.match)(f[a], f[a + 1 + k]) })));
    let edges = pairs(d.found);
    // A recording whose clock jumped is used without the jump everywhere, not only where that was noticed.
    const cut = d.found.map((_, i) => edges.some(e => e.cut?.[i === e.a ? 0 : i === e.b ? 1 : 2]));
    if (cut.includes(true) && d.found.length > 2) edges = pairs(d.found.map((c, i) => cut[i] ? S.whole(c) : { ...c, gaps: null }));
    parentPort.postMessage({ still: d.found.map(c => c.still), edges, cut });
  } else if (d.job === 'jumps') parentPort.postMessage(await jumps(d.path));
  else {
    // A few minutes are plenty to find the offset and keep the memory use low.
    const parts = [], long = Math.max(300, Math.ceil(d.at) + 1);
    await read(['-i', d.stick, '-t', String(long), '-an', '-vf', `fps=${S.FPS},scale=480:270,format=gray`, '-f', 'rawvideo'], c => parts.push(c));
    const hands = S.sticks(track(Buffer.concat(parts), d.pts, Math.round(d.at * S.FPS)));
    const turns = (await picture(d.drone.path, d.drone.dur, () => {})).turns;
    parentPort.postMessage(turns ? S.match({ still: false, turns, dur: d.drone.dur, loose: loose(d.drone) }, { still: true, hands, dur: Math.min(long, hands[0].length / S.FPS) }) : { ok: false });
  }
  parentPort.close();
})().catch(e => { throw e; });
